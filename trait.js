// Un seul trait continu. Chaque projet lui donne une forme qui résume son idée.
(() => {
  const N = 420, toile = document.getElementById('trait'), ctx = toile.getContext('2d');
  const calme = matchMedia('(prefers-reduced-motion: reduce)');

  const courbe = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const arc = (cx, cy, r, a, b, n = 40) => courbe(n, t => [cx + r * Math.cos(a + (b - a) * t), cy + r * Math.sin(a + (b - a) * t)]);
  const PI = Math.PI;

  // Coordonnées entre -1 et 1, y vers le bas.
  const formes = {
    // Les initiales A et H, reliées par la même barre.
    accueil: [[-.95, .62], [-.48, -.62], [-.01, .62], [-.17, .2], [-.79, .2], [.27, .2], [.27, -.62], [.27, .62], [.27, .2], [.91, .2], [.91, -.62], [.91, .62]],
    // Un cours de bourse, son krach et sa reprise.
    traydi: [[-1, .3], [-.86, .12], [-.76, .24], [-.6, -.12], [-.5, .02], [-.34, -.38], [-.24, -.24], [-.1, -.62], [0, -.46], [.08, -.58], [.2, .1], [.27, 0], [.38, .6], [.48, .4], [.56, .5], [.7, .08], [.79, .2], [1, -.3]],
    // Un parapluie : l'assurance.
    amena: [...arc(-.14, .62, .14, PI, 0, 24), [0, 0], ...arc(-.2, 0, .2, 0, -PI, 24), ...arc(-.6, 0, .2, 0, -PI, 24),
      ...arc(0, 0, .8, PI, 2 * PI, 90), ...arc(.6, 0, .2, 0, -PI, 24), ...arc(.2, 0, .2, 0, -PI, 24)],
    // Une agitation qui arrive par vagues.
    crypto: courbe(900, t => {
      const a = .07 + .62 * Math.exp(-(((t - .3) / .09) ** 2)) + .4 * Math.exp(-(((t - .72) / .11) ** 2));
      return [-1 + 2 * t, a * Math.sin(t * 150)];
    }),
    // Un graphique en barres.
    clair: [[-1, .65], [-.9, .65], [-.9, .25], [-.62, .25], [-.62, .65], [-.5, .65], [-.5, 0], [-.22, 0], [-.22, .65], [-.1, .65], [-.1, .12], [.18, .12], [.18, .65], [.3, .65], [.3, -.35], [.58, -.35], [.58, .65], [.7, .65], [.7, -.7], [.98, -.7], [.98, .65]],
    // Une loupe.
    comprendre: [...arc(-.18, -.18, .55, PI / 4, 2 * PI + PI / 4, 120), [.8, .8]],
    // Une bulle de dialogue.
    lien: [...arc(-.62, -.42, .2, PI, 1.5 * PI, 16), ...arc(.62, -.42, .2, -PI / 2, 0, 16), ...arc(.62, .2, .2, 0, PI / 2, 16), [-.15, .4], [-.5, .75], [-.45, .4], ...arc(-.62, .2, .2, PI / 2, PI, 16), [-.82, -.42]],
    // Une maison, porte ouverte.
    ouverte: [[-.2, .7], [-.62, .7], [-.62, -.1], [-.85, -.1], [0, -.8], [.85, -.1], [.62, -.1], [.62, .7], [.2, .7], [.2, .1], [-.2, .1], [-.2, .7], [.02, .84], [.02, .24], [-.2, .1]],
    // Un cercle qui se termine en coche.
    verifiable: [...arc(0, 0, .74, -.4, 2 * PI - .85, 140), [-.08, .3], [-.4, -.02]],
    // Six boucles liées, une équipe.
    equipe: courbe(700, t => { const a = t * 2 * PI; return [.5 * Math.cos(a) + .32 * Math.cos(7 * a), .5 * Math.sin(a) + .32 * Math.sin(7 * a)]; }),
    // Une enveloppe.
    contact: [[-.85, -.55], [0, .12], [.85, -.55], [.85, .55], [-.85, .55], [-.85, -.55], [.85, -.55]],
  };

  // Répartit N points à distance égale le long de la forme.
  function repartir(pts) {
    const d = [0];
    for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = d[d.length - 1], res = [];
    for (let i = 0, j = 1; i < N; i++) {
      const s = total * i / (N - 1);
      while (j < pts.length - 1 && d[j] < s) j++;
      const k = (s - d[j - 1]) / (d[j] - d[j - 1] || 1);
      res.push([pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * k, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * k]);
    }
    return res;
  }
  for (const f in formes) formes[f] = repartir(formes[f]);

  const x = new Float32Array(N), y = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N);
  for (let i = 0; i < N; i++) x[i] = -1.2 + 2.4 * i / (N - 1);
  let cible = formes.accueil, depart = 0, L = 1, H = 1, ech = 1, souris = null, boucle = 0, avant = 0, reste = 0;

  function pas(t) {
    let bouge = false;
    for (let i = 0; i < N; i++) {
      const attente = t - depart < i * 1.1;           // le trait se reforme d'un bout à l'autre
      let ax = 0, ay = 0;
      if (!attente) { ax = (cible[i][0] - x[i]) * .035; ay = (cible[i][1] - y[i]) * .035; }
      if (souris) {
        const dx = x[i] - souris[0], dy = y[i] - souris[1], q = dx * dx + dy * dy;
        if (q < .09) { const f = (.09 - q) * .1 / (Math.sqrt(q) + .05); ax += dx * f; ay += dy * f; }
      }
      vx[i] = (vx[i] + ax) * .8; vy[i] = (vy[i] + ay) * .8;
      x[i] += vx[i]; y[i] += vy[i];
      if (attente || Math.abs(vx[i]) + Math.abs(vy[i]) > .0002) bouge = true;
    }
    return bouge;
  }
  function dessiner() {
    ctx.clearRect(0, 0, L, H);
    ctx.beginPath();
    for (let i = 0; i < N; i++) ctx.lineTo(L / 2 + x[i] * ech, H / 2 + y[i] * ech);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = L < 500 && H < 300 ? 1.8 : 2.4; ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke();
  }
  function image(t) {
    reste = Math.min(reste + t - avant, 66); avant = t;
    let bouge = true;
    while (reste >= 1000 / 60) { bouge = pas(t); reste -= 1000 / 60; }
    dessiner();
    boucle = bouge ? requestAnimationFrame(image) : 0;  // au repos, plus aucun calcul
  }
  function lancer() {
    if (calme.matches) { for (let i = 0; i < N; i++) [x[i], y[i]] = cible[i]; return dessiner(); }
    if (!boucle) { avant = performance.now(); boucle = requestAnimationFrame(image); }
  }
  function mesurer() {
    L = toile.clientWidth; H = toile.clientHeight;
    const r = Math.min(devicePixelRatio || 1, 2);
    toile.width = L * r; toile.height = H * r; ctx.setTransform(r, 0, 0, r, 0, 0);
    ech = Math.min(L * .4, H * .46);
    dessiner();
  }

  // Le projet survolé, sinon le projet ouvert, sinon le dessin d'accueil.
  const projets = [...document.querySelectorAll('details')], mail = document.getElementById('mail');
  let survol = null, montre = 'accueil', minuterie = 0;
  function choisir() {
    const e = survol || projets.find(d => d.open), id = e ? (e === mail ? 'contact' : e.id) : 'accueil';
    if (id === montre) return;
    montre = id;
    document.documentElement.style.setProperty('--scene', e?.dataset.couleur || '#182338');
    cible = formes[id]; depart = performance.now(); lancer();
  }
  const bientot = () => { clearTimeout(minuterie); minuterie = setTimeout(choisir, 110); };
  projets.forEach(d => d.addEventListener('toggle', () => {
    if (d.open) {
      survol = null;
      // Un projet fermé plus haut peut faire remonter celui-ci hors de l'écran : on le ramène.
      setTimeout(() => {
        const tete = document.querySelector('.scene'), haut = getComputedStyle(tete).position === 'sticky' ? tete.offsetHeight : 0;
        if (d.open && d.getBoundingClientRect().top < haut) d.scrollIntoView({ behavior: calme.matches ? 'auto' : 'smooth', block: 'start' });
      }, 480);
    }
    bientot();
  }));
  [...projets.map(d => [d.querySelector('summary'), d]), [mail, mail]].forEach(([zone, e]) => {
    zone.addEventListener('pointerenter', v => { if (v.pointerType === 'mouse') { survol = e; bientot(); } });
    zone.addEventListener('pointerleave', () => { survol = null; bientot(); });
  });
  // Un lien comme #traydi, dans la page ou dans l'adresse, ouvre la bonne ligne.
  const ouvrir = () => { const d = projets.find(p => '#' + p.id === location.hash); if (d) d.open = true; };
  addEventListener('hashchange', ouvrir);
  ouvrir();

  new ResizeObserver(() => { mesurer(); lancer(); }).observe(toile);
  toile.addEventListener('pointermove', e => {
    if (calme.matches) return;
    const b = toile.getBoundingClientRect();
    souris = [(e.clientX - b.left - L / 2) / ech, (e.clientY - b.top - H / 2) / ech]; lancer();
  });
  for (const n of ['pointerleave', 'pointercancel']) toile.addEventListener(n, () => { souris = null; lancer(); });
})();
