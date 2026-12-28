/*
 * Moteur du simulateur de salle de marché.
 * Ce fichier ne touche pas à l'écran : il fait avancer les prix, exécute les
 * ordres et calcule les gains et les pertes. On peut donc le tester seul.
 */

const CAPITAL_DEPART = 100000; // dinars fictifs
const TAUX_FRAIS = 0.001;      // 0,1 % par ordre exécuté
const TICKS_PAR_JOUR = 8;      // une bougie = un jour = 8 changements de prix
const JOURS_PAR_AN = 252;      // jours de bourse dans une année

/*
 * Les actifs sont inventés.
 * tendance et volatilite : par an. beta : sensibilité au marché.
 * Un beta négatif veut dire que l'actif monte plutôt quand le marché baisse.
 */
const ACTIFS = [
  { code: 'IND', nom: 'Indice Méditerranée',  type: 'Indice',           prix: 1200, tendance: 0.06, volatilite: 0.16, beta: 1.0,  decimales: 2 },
  { code: 'TEC', nom: 'Carthage Tech',        type: 'Action',           prix: 85,   tendance: 0.10, volatilite: 0.34, beta: 1.5,  decimales: 2 },
  { code: 'ENR', nom: 'Jasmin Énergie',       type: 'Action',           prix: 42,   tendance: 0.07, volatilite: 0.26, beta: 0.9,  decimales: 2 },
  { code: 'OR',  nom: 'Or (once)',            type: 'Matière première', prix: 8200, tendance: 0.04, volatilite: 0.15, beta: -0.3, decimales: 2 },
  { code: 'USD', nom: 'Dollar américain',     type: 'Devise',           prix: 3.1,  tendance: 0.00, volatilite: 0.08, beta: -0.1, decimales: 4 },
  { code: 'OBL', nom: 'Obligation d\'État',   type: 'Obligation',       prix: 100,  tendance: 0.03, volatilite: 0.05, beta: -0.1, decimales: 2 },
  { code: 'JET', nom: 'Jeton Sahel',          type: 'Cryptomonnaie',    prix: 240,  tendance: 0.12, volatilite: 0.70, beta: 1.2,  decimales: 2 },
];

/* choc : mouvement moyen du marché par jour. agitation : multiplie la volatilité. */
const SCENARIOS = {
  krach: {
    nom: 'Krach boursier',
    phases: [{ jours: 6, choc: -0.055, agitation: 2.5 }, { jours: 14, choc: 0.008, agitation: 1.8 }],
  },
  achat: {
    nom: 'Achat massif',
    phases: [{ jours: 8, choc: 0.035, agitation: 1.6 }, { jours: 6, choc: -0.012, agitation: 1.6 }],
  },
};

/* Les défis à réussir pendant une partie. */
const DEFIS = [
  { cle: 'achat',      nom: 'Premier pas',         but: 'Faire un premier achat.' },
  { cle: 'protection', nom: 'Bien protégé',        but: 'Acheter avec un stop-loss.' },
  { cle: 'varie',      nom: 'Pas tous ses œufs',   but: 'Posséder 3 types d\'actifs en même temps.' },
  { cle: 'krach',      nom: 'Survivant du krach',  but: 'Investir au moins 30 %, puis perdre moins de 10 % pendant un krach.' },
  { cle: 'indice',     nom: 'Plus fort que l\'indice', but: 'Au jour 30 ou après, faire mieux que l\'indice.' },
];

/* Générateur de hasard à graine : la même graine redonne la même partie. */
function creerHasard(graine) {
  let a = graine >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Loi normale centrée réduite (méthode de Box-Muller). */
function tirageNormal(hasard) {
  const u = 1 - hasard();
  const v = hasard();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const centimes = (x) => Math.round(x * 100) / 100;

class Simulateur {
  constructor({ graine = Date.now(), joursHistorique = 60 } = {}) {
    this.hasard = creerHasard(graine);
    this.jour = 0;
    this.tickDuJour = 0;
    this.scenario = null;
    this.marche = {};
    for (const actif of ACTIFS) {
      this.marche[actif.code] = { actif, prix: actif.prix, bougies: [this._nouvelleBougie(0, actif.prix)] };
    }
    this.especes = CAPITAL_DEPART;
    this.positions = {};   // code -> { quantite, prixRevient, stopLoss, takeProfit }
    this.ordres = [];      // ordres en attente
    this.historique = [];  // ordres exécutés ou annulés, le plus récent en premier
    this.gainRealise = 0;
    this.totalFrais = 0;
    this.prochainId = 1;
    this.courbe = [];      // valeur du portefeuille à la fin de chaque jour
    for (let i = 0; i < joursHistorique * TICKS_PAR_JOUR; i++) this.avancer();
    this.jourDebut = this.jour;
    this.prixIndiceDepart = this.prix('IND');
    this.defis = new Set(); // clés des défis réussis
    this.courbe = [{ jour: this.jour, valeur: CAPITAL_DEPART, reference: CAPITAL_DEPART }];
  }

  _nouvelleBougie(jour, prix) {
    return { jour, ouverture: prix, haut: prix, bas: prix, cloture: prix };
  }

  prix(code) { return this.marche[code].prix; }

  /* ---------- Le marché ---------- */

  /* Fait avancer le temps d'un tick, puis vérifie les ordres. */
  avancer() {
    if (this.tickDuJour === TICKS_PAR_JOUR) this._nouveauJour();
    this.tickDuJour++;
    const { choc, agitation } = this._phaseActuelle();
    const dt = 1 / (JOURS_PAR_AN * TICKS_PAR_JOUR);
    // Un même tirage pour tout le marché : il fait bouger les actifs ensemble.
    const zMarche = tirageNormal(this.hasard);
    const volMarche = 0.12;
    for (const m of Object.values(this.marche)) {
      const { tendance, volatilite, beta } = m.actif;
      const volCommune = beta * volMarche;
      const volPropre = Math.sqrt(Math.max(volatilite ** 2 - volCommune ** 2, 0));
      const z = volCommune * zMarche + volPropre * tirageNormal(this.hasard);
      const vol = volatilite * agitation;
      // Mouvement brownien géométrique : le prix ne peut pas devenir négatif.
      const rendement = (tendance - vol ** 2 / 2) * dt
        + agitation * z * Math.sqrt(dt)
        + (beta * choc) / TICKS_PAR_JOUR;
      this._changerPrix(m, m.prix * Math.exp(rendement));
    }
    this._verifierProtections();
    this._verifierOrdres();
  }

  _changerPrix(m, prix) {
    const b = m.bougies[m.bougies.length - 1];
    m.prix = prix;
    b.cloture = prix;
    b.haut = Math.max(b.haut, prix);
    b.bas = Math.min(b.bas, prix);
  }

  _nouveauJour() {
    this.courbe.push({ jour: this.jour, valeur: this.valeurTotale(), reference: this.valeurReference() });
    this.jour++;
    if (this.jour - this.jourDebut + 1 >= 30 && this.historique.some((h) => h.statut === 'exécuté')
      && this.valeurTotale() > this.valeurReference()) this.defis.add('indice');
    this.tickDuJour = 0;
    for (const m of Object.values(this.marche)) {
      m.bougies.push(this._nouvelleBougie(this.jour, m.prix));
      if (m.bougies.length > 400) m.bougies.shift();
    }
    if (this.scenario) {
      this.scenario.joursPasses++;
      const total = this.scenario.phases.reduce((s, p) => s + p.jours, 0);
      if (this.scenario.joursPasses >= total) this._finirScenario();
    }
  }

  _finirScenario() {
    const { cle, valeurDepart, partInvestie } = this.scenario;
    if (cle === 'krach' && partInvestie >= 0.3 && this.valeurTotale() > valeurDepart * 0.9) this.defis.add('krach');
    this.scenario = null;
  }

  _phaseActuelle() {
    if (!this.scenario) return { choc: 0, agitation: 1 };
    let reste = this.scenario.joursPasses;
    for (const phase of this.scenario.phases) {
      if (reste < phase.jours) return phase;
      reste -= phase.jours;
    }
    return { choc: 0, agitation: 1 };
  }

  lancerScenario(cle) {
    const valeur = this.valeurTotale();
    this.scenario = { cle, ...SCENARIOS[cle], joursPasses: 0, valeurDepart: valeur, partInvestie: 1 - this.especes / valeur };
  }

  /* ---------- Les ordres ---------- */

  /* Renvoie un message d'erreur, ou null si l'ordre est correct. */
  verifierOrdre({ code, sens, type, quantite, prixCible, stopLoss, takeProfit }) {
    const prix = this.prix(code);
    const possede = this.positions[code]?.quantite ?? 0;
    if (!Number.isInteger(quantite) || quantite <= 0) return 'La quantité doit être un nombre entier, au moins 1.';
    if (type !== 'marche' && !(prixCible > 0)) return 'Indiquez le prix voulu.';
    if (type === 'limite' && sens === 'achat' && prixCible >= prix) return 'Pour un achat limite, le prix voulu doit être sous le prix actuel.';
    if (type === 'limite' && sens === 'vente' && prixCible <= prix) return 'Pour une vente limite, le prix voulu doit être au-dessus du prix actuel.';
    if (type === 'stop' && sens === 'achat' && prixCible <= prix) return 'Pour un achat stop, le prix voulu doit être au-dessus du prix actuel.';
    if (type === 'stop' && sens === 'vente' && prixCible >= prix) return 'Pour une vente stop, le prix voulu doit être sous le prix actuel.';
    if (sens === 'vente' && quantite > possede) {
      return possede ? `Vous n'avez que ${possede} titre(s) à vendre.` : 'Vous n\'avez pas ce titre : achetez-le d\'abord.';
    }
    const reference = type === 'marche' ? prix : prixCible;
    if (sens === 'achat') {
      if (stopLoss != null && !(stopLoss > 0 && stopLoss < reference)) return 'Le stop-loss doit être sous le prix d\'achat.';
      if (takeProfit != null && !(takeProfit > reference)) return 'Le take-profit doit être au-dessus du prix d\'achat.';
      if (centimes(quantite * reference) * (1 + TAUX_FRAIS) > this.especes) return 'Vous n\'avez pas assez d\'argent pour cet achat.';
    }
    return null;
  }

  /* Passe un ordre. Renvoie { erreur } ou { ordre }. */
  passerOrdre(demande) {
    const erreur = this.verifierOrdre(demande);
    if (erreur) return { erreur };
    const ordre = { stopLoss: null, takeProfit: null, prixCible: null, ...demande, id: this.prochainId++, jour: this.jour, statut: 'en attente' };
    if (ordre.type === 'marche') this._executer(ordre, 'Ordre au marché');
    else this.ordres.push(ordre);
    return { ordre };
  }

  annulerOrdre(id) {
    const i = this.ordres.findIndex((o) => o.id === id);
    if (i >= 0) this._annuler(this.ordres.splice(i, 1)[0], 'Annulé par vous');
  }

  _annuler(ordre, motif) {
    ordre.statut = 'annulé';
    this.historique.unshift({ ...ordre, motif, prix: null, frais: 0, gain: null, jour: this.jour });
  }

  _verifierOrdres() {
    for (const ordre of [...this.ordres]) {
      const prix = this.prix(ordre.code);
      // Limite : on attend un meilleur prix. Stop : on attend que le prix dépasse un seuil.
      const attendBaisse = (ordre.type === 'limite') === (ordre.sens === 'achat');
      const declenche = attendBaisse ? prix <= ordre.prixCible : prix >= ordre.prixCible;
      if (!declenche) continue;
      this.ordres.splice(this.ordres.indexOf(ordre), 1);
      this._executer(ordre, ordre.type === 'limite' ? 'Ordre limite' : 'Ordre stop');
    }
  }

  /* Stop-loss et take-profit : vente automatique de toute la position. */
  _verifierProtections() {
    for (const [code, p] of Object.entries(this.positions)) {
      const prix = this.prix(code);
      let motif = null;
      if (p.stopLoss != null && prix <= p.stopLoss) motif = 'Stop-loss';
      else if (p.takeProfit != null && prix >= p.takeProfit) motif = 'Take-profit';
      if (motif) this._executer({ id: this.prochainId++, code, sens: 'vente', type: 'protection', quantite: p.quantite }, motif);
    }
  }

  _executer(ordre, motif) {
    const { code, sens, quantite } = ordre;
    const prix = this.prix(code);
    const montant = centimes(quantite * prix);
    const frais = centimes(montant * TAUX_FRAIS);
    const position = this.positions[code];
    let gain = null;

    if (sens === 'achat') {
      if (montant + frais > this.especes) return this._annuler(ordre, 'Pas assez d\'argent');
      const ancien = position ?? { quantite: 0, prixRevient: 0, stopLoss: null, takeProfit: null };
      const total = ancien.quantite + quantite;
      this.positions[code] = {
        quantite: total,
        // Prix de revient moyen, frais d'achat compris.
        prixRevient: (ancien.quantite * ancien.prixRevient + montant + frais) / total,
        stopLoss: ordre.stopLoss ?? ancien.stopLoss,
        takeProfit: ordre.takeProfit ?? ancien.takeProfit,
      };
      this.especes = centimes(this.especes - montant - frais);
      this.defis.add('achat');
      if (ordre.stopLoss != null) this.defis.add('protection');
      const types = new Set(Object.keys(this.positions).map((c) => this.marche[c].actif.type));
      if (types.size >= 3) this.defis.add('varie');
    } else {
      if (!position || position.quantite < quantite) return this._annuler(ordre, 'Plus assez de titres');
      gain = montant - frais - quantite * position.prixRevient;
      this.gainRealise += gain;
      this.especes = centimes(this.especes + montant - frais);
      position.quantite -= quantite;
      if (position.quantite === 0) delete this.positions[code];
    }
    this.totalFrais += frais;
    ordre.statut = 'exécuté';
    this.historique.unshift({ ...ordre, motif, prix, frais, gain, jour: this.jour });
  }

  /* ---------- Les calculs ---------- */

  valeurTotale() {
    return Object.entries(this.positions).reduce((s, [code, p]) => s + p.quantite * this.prix(code), this.especes);
  }

  gainLatent(code) {
    const p = this.positions[code];
    return p ? p.quantite * (this.prix(code) - p.prixRevient) : 0;
  }

  /* Ce que vaudrait le capital s'il avait été placé sur l'indice au jour 1, sans rien toucher. */
  valeurReference() { return CAPITAL_DEPART * (this.prix('IND') / (this.prixIndiceDepart ?? this.prix('IND'))); }

  gainTotal() { return this.valeurTotale() - CAPITAL_DEPART; }

  /* Plus forte baisse depuis un sommet, en proportion (0,12 = 12 %). */
  baisseMaximale() {
    let sommet = 0;
    let pire = 0;
    for (const v of [...this.courbe.map((c) => c.valeur), this.valeurTotale()]) {
      sommet = Math.max(sommet, v);
      pire = Math.max(pire, (sommet - v) / sommet);
    }
    return pire;
  }

  variationDuJour(code) {
    const b = this.marche[code].bougies.at(-1);
    return b.cloture / b.ouverture - 1;
  }

  /*
   * Risque d'un achat avant de le valider.
   * perteJour : perte dépassée environ 1 jour sur 20 en marché calme
   * (1,65 écart-type d'une loi normale). perteStop : perte si le stop-loss se déclenche.
   */
  evaluerRisque({ code, quantite, prixCible, stopLoss }) {
    const reference = prixCible ?? this.prix(code);
    const montant = quantite * reference;
    const volJour = this.marche[code].actif.volatilite / Math.sqrt(JOURS_PAR_AN);
    const valeur = this.valeurTotale();
    const perteJour = 1.65 * volJour * montant;
    const part = perteJour / valeur;
    return {
      montant,
      frais: montant * TAUX_FRAIS,
      partPortefeuille: montant / valeur,
      perteJour,
      perteStop: stopLoss != null ? quantite * (reference - stopLoss) + (montant + quantite * stopLoss) * TAUX_FRAIS : null,
      niveau: part < 0.005 ? 'faible' : part < 0.015 ? 'moyen' : 'élevé',
    };
  }

  /* Moyenne des clôtures sur n jours, alignée sur les bougies (null au début). */
  moyenneMobile(code, n = 20) {
    const c = this.marche[code].bougies.map((b) => b.cloture);
    return c.map((_, i) => (i < n - 1 ? null : c.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n));
  }

  /* RSI simple : au-dessus de 70, forte hausse récente ; sous 30, forte baisse. */
  rsi(code, n = 14) {
    const c = this.marche[code].bougies.map((b) => b.cloture).slice(-n - 1);
    if (c.length <= n) return null;
    let hausses = 0;
    let baisses = 0;
    for (let i = 1; i < c.length; i++) {
      const d = c[i] - c[i - 1];
      if (d > 0) hausses += d; else baisses -= d;
    }
    return hausses + baisses === 0 ? 50 : (100 * hausses) / (hausses + baisses);
  }

  /* Historique au format CSV français (point-virgule, virgule décimale). */
  exporterCsv() {
    const nb = (x, d = 2) => (x == null ? '' : x.toFixed(d).replace('.', ','));
    const lignes = this.historique.map((h) => [
      h.jour - this.jourDebut + 1, h.code, h.sens, h.motif, h.statut, h.quantite, nb(h.prix, 4), nb(h.frais), nb(h.gain),
    ].join(';'));
    return ['Jour;Actif;Sens;Motif;Statut;Quantité;Prix;Frais;Gain', ...lignes].join('\r\n');
  }
}

if (typeof module !== 'undefined') module.exports = { Simulateur, ACTIFS, SCENARIOS, DEFIS, CAPITAL_DEPART, TAUX_FRAIS, TICKS_PAR_JOUR };
