/* L'écran du simulateur : il affiche ce que calcule moteur.js et lui envoie les ordres. */

const $ = (id) => document.getElementById(id);
const JOURS_AFFICHES = 60;
const DUREE_TICK = 300; // millisecondes entre deux prix, en vitesse normale

let simu = new Simulateur();
let actif = 'TEC';
let sens = 'achat';
let vitesse = 1;
let survol = null;       // bougie sous la souris
let survolCourbe = null; // jour sous la souris
let signature = '';      // sert à ne reconstruire les tableaux que si leur contenu change

/* ---------- Écriture des nombres ---------- */
const nb = (x, d = 2) => x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const euros = (x, d = 2) => `${nb(x, d)} DT`; // dinars tunisiens
const signe = (x, texte) => (x > 0 ? `+${texte}` : texte);
const eurosSignes = (x) => { const v = Math.round(x * 100) / 100 || 0; return signe(v, euros(v)); };
const pourcent = (x) => { const v = Math.round(x * 10000) / 100 || 0; return signe(v, `${nb(v)} %`); };
const fiche = (code) => simu.marche[code].actif;
const prixTexte = (code, p) => nb(p, fiche(code).decimales);
const numeroJour = (jour) => jour - simu.jourDebut + 1;
/* Accepte « 12,5 » et « 1 200 ». Champ vide : null. */
const lire = (id) => { const t = $(id).value.replace(/\s/g, '').replace(',', '.'); return t === '' ? null : Number(t); };

/* ---------- Graphique en bougies ---------- */
function echelle(min, max, hautPx, basPx) {
  const marge = (max - min) * 0.06 || max * 0.01 || 1;
  const a = min - marge, b = max + marge;
  return { y: (v) => basPx - ((v - a) / (b - a)) * (basPx - hautPx), a, b };
}

/* Graduations rondes : 1, 2 ou 5 fois une puissance de 10. */
function graduations(a, b, combien = 5) {
  const brut = (b - a) / combien;
  const puissance = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 5, 10].map((k) => k * puissance).find((p) => p >= brut);
  const sortie = [];
  for (let v = Math.ceil(a / pas) * pas; v <= b; v += pas) sortie.push(v);
  return { valeurs: sortie, decimales: Math.max(0, -Math.floor(Math.log10(pas))) };
}

function dessinerBougies() {
  const svg = $('bougies');
  const L = svg.clientWidth, H = svg.clientHeight, droite = 58, bas = 20;
  const toutes = simu.marche[actif].bougies;
  const debut = Math.max(0, toutes.length - JOURS_AFFICHES);
  const vues = toutes.slice(debut);
  const moyenne = simu.moyenneMobile(actif).slice(debut);
  const position = simu.positions[actif];
  const reperes = [];
  if (position) {
    reperes.push(['Achat', position.prixRevient]);
    if (position.stopLoss != null) reperes.push(['Stop', position.stopLoss]);
    if (position.takeProfit != null) reperes.push(['Objectif', position.takeProfit]);
  }
  const min = Math.min(...vues.map((b) => b.bas)), max = Math.max(...vues.map((b) => b.haut));
  const e = echelle(min, max, 6, H - bas);
  const pas = (L - droite) / JOURS_AFFICHES;
  const x = (i) => (i + 0.5) * pas;
  const large = Math.max(3, Math.min(10, pas - 2));
  const { valeurs, decimales } = graduations(e.a, e.b);
  let s = '';
  for (const v of valeurs) {
    s += `<line x1="0" x2="${L - droite}" y1="${e.y(v)}" y2="${e.y(v)}" stroke="var(--trait)"/><text x="${L - droite + 6}" y="${e.y(v) + 4}">${nb(v, decimales)}</text>`;
  }
  vues.forEach((b, i) => {
    if (numeroJour(b.jour) % 10 === 0) s += `<text x="${x(i)}" y="${H - 4}" text-anchor="middle">J ${numeroJour(b.jour)}</text>`;
    const monte = b.cloture >= b.ouverture;
    const c = monte ? 'var(--hausse)' : 'var(--baisse)';
    const y1 = e.y(Math.max(b.ouverture, b.cloture)), y2 = e.y(Math.min(b.ouverture, b.cloture));
    s += `<line x1="${x(i)}" x2="${x(i)}" y1="${e.y(b.haut)}" y2="${e.y(b.bas)}" stroke="${c}"/>`
      + `<rect x="${x(i) - large / 2}" y="${y1}" width="${large}" height="${Math.max(1, y2 - y1)}" stroke="${c}" fill="${monte ? 'var(--carte)' : c}"/>`;
  });
  const points = moyenne.map((m, i) => (m == null ? null : `${x(i)},${e.y(m)}`)).filter(Boolean).join(' ');
  s += `<polyline points="${points}" fill="none" stroke="var(--doux)" stroke-width="2" stroke-linejoin="round"/>`;
  for (const [nom, v] of reperes) {
    if (v < e.a || v > e.b) continue; // hors du graphique : visible dans le tableau des positions
    s += `<line x1="0" x2="${L - droite}" y1="${e.y(v)}" y2="${e.y(v)}" stroke="var(--encre)" stroke-dasharray="5 4"/>`
      + `<text x="4" y="${e.y(v) - 4}" style="fill:var(--encre);paint-order:stroke;stroke:var(--carte);stroke-width:4px">${nom}</text>`;
  }
  const bulle = $('bulle');
  if (survol != null && vues.length) {
    const i = Math.min(vues.length - 1, Math.max(0, Math.floor(survol / pas)));
    const b = vues[i];
    s += `<line x1="${x(i)}" x2="${x(i)}" y1="0" y2="${H - bas}" stroke="var(--encre)" stroke-width="1" opacity=".5"/>`;
    const j = numeroJour(b.jour);
    bulle.textContent = `${j > 0 ? `Jour ${j}` : `${1 - j} j avant le départ`}\nOuverture ${prixTexte(actif, b.ouverture)}\nPlus haut ${prixTexte(actif, b.haut)}\nPlus bas ${prixTexte(actif, b.bas)}\nClôture ${prixTexte(actif, b.cloture)}`;
    bulle.hidden = false;
    bulle.style.left = x(i) > L / 2 ? '4px' : 'auto';
    bulle.style.right = x(i) > L / 2 ? 'auto' : `${droite + 4}px`;
  } else bulle.hidden = true;
  svg.innerHTML = s;
  svg.setAttribute('aria-label', `Prix de ${fiche(actif).nom} sur ${vues.length} jours, entre ${prixTexte(actif, min)} et ${prixTexte(actif, max)} dinars. Dernier prix : ${prixTexte(actif, simu.prix(actif))}.`);
}

/* ---------- Courbe de la valeur ---------- */
function dessinerCourbe() {
  const svg = $('courbe');
  const L = svg.clientWidth, H = svg.clientHeight, droite = 64, bas = 20;
  const pts = [...simu.courbe, { jour: simu.jour + 1, valeur: simu.valeurTotale(), reference: simu.valeurReference() }];
  const valeurs = pts.map((p) => p.valeur);
  const tout = [...valeurs, ...pts.map((p) => p.reference)];
  const ecart = Math.max(500, ...tout.map((v) => Math.abs(v - CAPITAL_DEPART)));
  const e = echelle(Math.min(CAPITAL_DEPART - ecart * 0.3, ...tout), Math.max(CAPITAL_DEPART + ecart * 0.3, ...tout), 6, H - bas);
  const x = (i) => (i / (pts.length - 1)) * (L - droite - 6);
  let s = '';
  const g = graduations(e.a, e.b, 4);
  for (const v of g.valeurs) {
    s += `<line x1="0" x2="${L - droite}" y1="${e.y(v)}" y2="${e.y(v)}" stroke="${Math.abs(v - CAPITAL_DEPART) < 1 ? 'var(--doux)' : 'var(--trait)'}"/><text x="${L - droite + 6}" y="${e.y(v) + 4}">${nb(v, 0)}</text>`;
  }
  s += `<polyline points="${pts.map((p, i) => `${x(i)},${e.y(p.reference)}`).join(' ')}" fill="none" stroke="var(--doux)" stroke-width="2" stroke-linejoin="round"/>`;
  s += `<polyline points="${pts.map((p, i) => `${x(i)},${e.y(p.valeur)}`).join(' ')}" fill="none" stroke="var(--or)" stroke-width="2" stroke-linejoin="round"/>`;
  s += `<circle cx="${x(pts.length - 1)}" cy="${e.y(valeurs.at(-1))}" r="4" fill="var(--or)" stroke="var(--fond)" stroke-width="2"/>`;
  s += `<text x="0" y="${H - 4}">Jour 1</text><text x="${L - droite}" y="${H - 4}" text-anchor="end">Aujourd'hui</text>`;
  const bulle = $('bulle-courbe');
  if (survolCourbe != null) {
    const i = Math.min(pts.length - 1, Math.max(0, Math.round((survolCourbe / (L - droite - 6)) * (pts.length - 1))));
    s += `<line x1="${x(i)}" x2="${x(i)}" y1="0" y2="${H - bas}" stroke="var(--encre)" opacity=".5"/>`;
    bulle.textContent = `${i === 0 ? 'Départ' : i === pts.length - 1 ? 'Maintenant' : `Fin du jour ${numeroJour(pts[i].jour)}`}\nVous ${euros(pts[i].valeur)}\nIndice ${euros(pts[i].reference)}`;
    bulle.hidden = false;
    bulle.style.left = x(i) > L / 2 ? '4px' : 'auto';
    bulle.style.right = x(i) > L / 2 ? 'auto' : `${droite + 4}px`;
  } else bulle.hidden = true;
  svg.innerHTML = s;
  svg.setAttribute('aria-label', `Valeur du portefeuille, de ${euros(CAPITAL_DEPART)} au départ à ${euros(valeurs.at(-1))} maintenant. L'indice conservé vaudrait ${euros(pts.at(-1).reference)}.`);
}

/* ---------- Ticket d'ordre ---------- */
function lireOrdre() {
  const type = $('type').value;
  const achat = sens === 'achat';
  return {
    code: actif, sens, type,
    quantite: lire('quantite') ?? NaN,
    prixCible: type === 'marche' ? null : lire('cible') ?? NaN,
    stopLoss: achat ? lire('sl') : null,
    takeProfit: achat ? lire('tp') : null,
  };
}

function afficherRisque() {
  const o = lireOrdre();
  const lignes = [];
  if (Number.isInteger(o.quantite) && o.quantite > 0) {
    const r = simu.evaluerRisque({ ...o, prixCible: o.prixCible > 0 ? o.prixCible : null, stopLoss: o.stopLoss > 0 ? o.stopLoss : null });
    lignes.push(['Montant', euros(r.montant)], ['Frais', euros(r.frais)]);
    if (sens === 'achat') {
      lignes.push(['Part du portefeuille', `${nb(r.partPortefeuille * 100, 1)} %`], ['Perte un mauvais jour', euros(r.perteJour)]);
      if (r.perteStop != null) lignes.push(['Perte si stop-loss', euros(Math.max(0, r.perteStop))]);
      lignes.push(['Risque', r.niveau]);
    } else lignes.push(['Titres possédés', String(simu.positions[actif]?.quantite ?? 0)]);
  }
  $('risque').innerHTML = lignes.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
}

function dire(texte, erreur = false) {
  $('message').textContent = texte;
  $('message').classList.toggle('erreur', erreur);
}

function choisirSens(nouveau) {
  sens = nouveau;
  for (const b of document.querySelectorAll('[data-sens]')) b.setAttribute('aria-pressed', b.dataset.sens === sens);
  $('bloc-protections').hidden = sens === 'vente';
  $('valider').textContent = sens === 'achat' ? 'Acheter' : 'Vendre';
  dire('');
  afficherRisque();
}

function choisirActif(code) {
  if (code !== actif) for (const id of ['cible', 'sl', 'tp']) $(id).value = '';
  actif = code;
  dire('');
  afficher();
}

/* ---------- Tableaux ---------- */
const tableau = (titres, lignes, vide) => `<thead><tr>${titres.map((t) => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${
  lignes.length ? lignes.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td class="vide" colspan="${titres.length}">${vide}</td></tr>`}</tbody>`;
const NOMS = { marche: 'Marché', limite: 'Limite', stop: 'Stop' };

/* Reconstruits seulement quand un ordre change, pour ne pas gêner un clic en cours. */
function construireTableaux() {
  const nouvelle = JSON.stringify([simu.positions, simu.ordres.map((o) => o.id), simu.historique.length, simu.jourDebut]);
  if (nouvelle === signature) return;
  signature = nouvelle;
  const seuil = (code, v) => (v == null ? '–' : prixTexte(code, v));
  $('positions').innerHTML = tableau(
    ['Actif', 'Quantité', 'Prix d\'achat moyen', 'Prix actuel', 'Valeur', 'Gain ou perte', 'Stop-loss', 'Take-profit', ''],
    Object.entries(simu.positions).map(([code, p]) => [
      fiche(code).nom, p.quantite, prixTexte(code, p.prixRevient), `<span data-prix="${code}"></span>`, `<span data-valeur="${code}"></span>`,
      `<span data-gain="${code}"></span>`, seuil(code, p.stopLoss), seuil(code, p.takeProfit), `<button data-fermer="${code}" aria-label="Tout vendre : ${fiche(code).nom}">Tout vendre</button>`,
    ]), 'Aucune position. Choisissez un actif, puis achetez.');
  $('bloc-attente').hidden = simu.ordres.length === 0;
  $('attente').innerHTML = tableau(['Actif', 'Sens', 'Type', 'Quantité', 'Prix voulu', ''],
    simu.ordres.map((o) => [fiche(o.code).nom, o.sens === 'achat' ? 'Achat' : 'Vente', NOMS[o.type], o.quantite, prixTexte(o.code, o.prixCible), `<button data-annuler="${o.id}">Annuler</button>`]), '');
  const codeVoulu = $('filtre-actif').value, resultat = $('filtre-gain').value;
  const lignes = simu.historique.filter((h) => (!codeVoulu || h.code === codeVoulu)
    && (!resultat || (h.gain != null && (resultat === 'gain' ? h.gain > 0 : h.gain < 0))));
  $('historique').innerHTML = tableau(['Jour', 'Actif', 'Ordre', 'Quantité', 'Prix', 'Gain'],
    lignes.slice(0, 50).map((h) => [
      numeroJour(h.jour), fiche(h.code).nom, `${h.sens === 'achat' ? 'Achat' : 'Vente'}, ${h.motif.toLowerCase()}`, h.quantite,
      h.prix == null ? '–' : prixTexte(h.code, h.prix), h.gain == null ? '–' : eurosSignes(h.gain),
    ]), simu.historique.length ? 'Aucun ordre ne correspond à ce filtre.' : 'Vos achats et vos ventes apparaîtront ici.');
}

let defisAffiches = -1;
function construireDefis() {
  if (simu.defis.size === defisAffiches) return;
  defisAffiches = simu.defis.size;
  $('score-defis').textContent = `${simu.defis.size} réussi(s) sur ${DEFIS.length}`;
  $('defis').innerHTML = DEFIS.map((d) => {
    const ok = simu.defis.has(d.cle);
    return `<li class="${ok ? 'reussi' : ''}"><span class="jeton" aria-hidden="true">${ok ? '✓' : ''}</span><div><strong>${d.nom}</strong><p class="doux">${d.but}${ok ? ' Réussi.' : ''}</p></div></li>`;
  }).join('');
}

function repondre(question) {
  // textContent : le texte tapé n'est jamais interprété comme du code.
  $('reponse-titre').textContent = question ? question.q : 'Je n\'ai pas de réponse à cette question.';
  $('reponse').textContent = question ? question.r(simu, actif) : 'Essayez avec d\'autres mots, ou choisissez une question ci-dessous.';
}

function construireListe() {
  $('filtre-actif').innerHTML += ACTIFS.map((a) => `<option value="${a.code}">${a.nom}</option>`).join('');
  $('questions').innerHTML = QUESTIONS.map((q, i) => `<button data-question="${i}">${q.q}</button>`).join('');
  $('actifs').innerHTML = ACTIFS.map((a) => `<button data-actif="${a.code}"><span>${a.nom}</span><span class="nombre" data-prix="${a.code}"></span><small>${a.type}</small><small class="nombre" data-jour="${a.code}"></small></button>`).join('');
}

/* ---------- Rafraîchissement ---------- */
function afficher() {
  construireTableaux();
  construireDefis();
  for (const el of document.querySelectorAll('[data-prix]')) el.textContent = prixTexte(el.dataset.prix, simu.prix(el.dataset.prix));
  for (const el of document.querySelectorAll('[data-jour]')) el.textContent = pourcent(simu.variationDuJour(el.dataset.jour));
  for (const el of document.querySelectorAll('[data-valeur]')) el.textContent = euros(simu.positions[el.dataset.valeur].quantite * simu.prix(el.dataset.valeur));
  for (const el of document.querySelectorAll('[data-gain]')) el.textContent = eurosSignes(simu.gainLatent(el.dataset.gain));
  for (const b of document.querySelectorAll('[data-actif]')) b.setAttribute('aria-pressed', b.dataset.actif === actif);

  $('jour').textContent = `Jour ${numeroJour(simu.jour)}`;
  $('valeur').textContent = euros(simu.valeurTotale());
  $('gain').textContent = `${eurosSignes(simu.gainTotal())} (${pourcent(simu.gainTotal() / CAPITAL_DEPART)})`;
  $('especes').textContent = euros(simu.especes);
  $('baisse').textContent = `${nb(simu.baisseMaximale() * 100, 1)} %`;
  const latent = Object.keys(simu.positions).reduce((t, c) => t + simu.gainLatent(c), 0);
  $('detail-gains').textContent = `Gains encaissés : ${eurosSignes(simu.gainRealise)}. Gains en cours : ${eurosSignes(latent)}. Frais payés, déjà déduits : ${euros(simu.totalFrais)}.`;

  $('titre-actif').textContent = fiche(actif).nom;
  $('type-actif').textContent = fiche(actif).type;
  $('cours').textContent = `${prixTexte(actif, simu.prix(actif))} DT`;
  $('variation').textContent = `${pourcent(simu.variationDuJour(actif))} ce jour`;
  $('rsi').textContent = `RSI sur 14 jours : ${nb(simu.rsi(actif), 0)}`;
  $('table-prix').innerHTML = tableau(['Jour', 'Ouverture', 'Plus haut', 'Plus bas', 'Clôture'],
    simu.marche[actif].bougies.slice(-10).reverse().map((b) => [numeroJour(b.jour), ...[b.ouverture, b.haut, b.bas, b.cloture].map((p) => prixTexte(actif, p))]), '');
  dessinerBougies();
  dessinerCourbe();
  afficherRisque();
}

/* Annonce une crise qui commence ou se termine. */
let scenarioAffiche = null;
function suivreScenario() {
  const cle = simu.scenario?.cle ?? null;
  if (cle === scenarioAffiche) return;
  $('scenario').textContent = cle ? `${SCENARIOS[cle].nom} en cours.` : 'Le marché est redevenu calme.';
  scenarioAffiche = cle;
}

function tick() {
  if (vitesse === 0) return;
  const avant = simu.historique.length;
  for (let i = 0; i < vitesse; i++) simu.avancer();
  const nouveaux = simu.historique.length - avant;
  if (nouveaux > 0) {
    const h = simu.historique[0];
    dire(h.statut === 'annulé' ? `${h.motif} : ordre annulé sur ${fiche(h.code).nom}.` : `${h.motif} exécuté : ${h.quantite} ${fiche(h.code).nom} à ${prixTexte(h.code, h.prix)} DT.`);
  }
  suivreScenario();
  afficher();
}

/* ---------- Actions ---------- */
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.actif) choisirActif(d.actif);
  else if (d.sens) choisirSens(d.sens);
  else if (d.question) repondre(QUESTIONS[Number(d.question)]);
  else if (d.vitesse) {
    vitesse = Number(d.vitesse);
    for (const v of document.querySelectorAll('[data-vitesse]')) v.setAttribute('aria-pressed', v === b);
  } else if (d.scenario) {
    simu.lancerScenario(d.scenario);
    suivreScenario();
    if (vitesse === 0) $('scenario').textContent += ' Relancez le temps pour le voir.';
  } else if (d.annuler) { simu.annulerOrdre(Number(d.annuler)); afficher(); }
  else if (d.fermer) {
    const { ordre } = simu.passerOrdre({ code: d.fermer, sens: 'vente', type: 'marche', quantite: simu.positions[d.fermer].quantite });
    if (ordre) dire(`Vente exécutée : ${ordre.quantite} ${fiche(ordre.code).nom}.`);
    afficher();
  }
});

$('ordre').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const { erreur, ordre } = simu.passerOrdre(lireOrdre());
  if (erreur) return dire(erreur, true);
  const quoi = `${ordre.quantite} ${fiche(ordre.code).nom}`;
  dire(ordre.type === 'marche' ? `${ordre.sens === 'achat' ? 'Achat exécuté' : 'Vente exécutée'} : ${quoi}.` : `Ordre enregistré : ${quoi} à ${prixTexte(ordre.code, ordre.prixCible)} DT.`);
  for (const id of ['cible', 'sl', 'tp']) $(id).value = '';
  afficher();
});
$('ordre').addEventListener('input', () => { dire(''); afficherRisque(); });
$('type').addEventListener('change', () => { $('bloc-cible').hidden = $('type').value === 'marche'; afficherRisque(); });
$('max').addEventListener('click', () => {
  const o = lireOrdre();
  const p = o.prixCible > 0 ? o.prixCible : simu.prix(actif);
  // 0,5 % de marge : le prix peut bouger avant la validation.
  $('quantite').value = sens === 'vente' ? simu.positions[actif]?.quantite ?? 0 : Math.floor((simu.especes * 0.995) / (p * (1 + TAUX_FRAIS)));
  dire('');
  afficherRisque();
});
$('assistant').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if ($('question').value.trim()) repondre(trouverQuestion($('question').value));
});
for (const id of ['filtre-actif', 'filtre-gain']) $(id).addEventListener('change', () => { signature = ''; construireTableaux(); });
$('csv').addEventListener('click', () => {
  const lien = document.createElement('a');
  // Le premier caractère (BOM) permet à Excel de bien lire les accents.
  lien.href = URL.createObjectURL(new Blob(['\ufeff' + simu.exporterCsv()], { type: 'text/csv;charset=utf-8' }));
  lien.download = 'historique-simulateur.csv';
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
});
/* Deux clics pour recommencer : on évite de perdre une partie par erreur. */
let confirmation = null;
$('recommencer').addEventListener('click', () => {
  if (!confirmation) {
    $('recommencer').textContent = 'Effacer cette partie ? Cliquez encore';
    confirmation = setTimeout(() => { confirmation = null; $('recommencer').textContent = 'Recommencer une partie'; }, 4000);
    return;
  }
  clearTimeout(confirmation);
  confirmation = null;
  $('recommencer').textContent = 'Recommencer une partie';
  simu = new Simulateur();
  scenarioAffiche = null;
  defisAffiches = -1;
  $('scenario').textContent = 'Testez votre portefeuille face à une crise.';
  dire('Nouvelle partie.');
  afficher();
});

function suivreSouris(id, ranger, redessiner) {
  const svg = $(id);
  const bouger = (ev) => { ranger(ev.clientX - svg.getBoundingClientRect().left); redessiner(); };
  svg.addEventListener('pointermove', bouger);
  svg.addEventListener('pointerdown', bouger);
  svg.addEventListener('pointerleave', () => { ranger(null); redessiner(); });
}
suivreSouris('bougies', (x) => { survol = x; }, dessinerBougies);
suivreSouris('courbe', (x) => { survolCourbe = x; }, dessinerCourbe);
window.addEventListener('resize', afficher);

construireListe();
afficher();
setInterval(tick, DUREE_TICK);
