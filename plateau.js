// Règles de l'échiquier, partagées par la TV et les cellulaires.
// Cases 0 à 63 : rangée * 8 + colonne. Braise (camp 0) est en bas, Givre (camp 1) en haut.
const Plateau = (() => {
  const J = typeof Jeu !== 'undefined' ? Jeu : require('./jeu.js');
  const RANG = ['tour', 'cavalier', 'fou', 'reine', 'roi', 'fou', 'cavalier', 'tour'];
  const SOIN = 0.04;       // part de vie que chaque pièce blessée récupère au début de son tour
  // Crépuscule : à partir de ces tours, les 1, 2 puis 4 rangs extérieurs blessent, et plus rien ne guérit
  const CREPUSCULE = [[140, 4], [110, 2], [80, 1]], BRULURE = 0.15;
  const DROIT = [[0, 1], [0, -1], [1, 0], [-1, 0]], DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const SAUTS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const max = t => J.PIECES[t].pv;

  const niveau = n => (CREPUSCULE.find(c => n >= c[0]) || [0, 0])[1];
  const danger = (p, n) => Math.min(n >> 3, 7 - (n >> 3), n & 7, 7 - (n & 7)) < niveau(p.n);

  function creer() {
    const cases = Array(64).fill(null);
    const poser = (n, type, i) => { cases[n] = { type, i, pv: max(type) }; };
    for (let c = 0; c < 8; c++) {
      poser(c, RANG[c], 1); poser(8 + c, 'pion', 1);
      poser(48 + c, 'pion', 0); poser(56 + c, RANG[c], 0);
    }
    return { cases, tour: 0, fini: false, gagnant: null, n: 0, dernier: null, pris: [[], []] };
  }

  // Cases où la pièce peut aller. Il n'y a pas d'échec : le roi peut être attaqué, et se défendre.
  function coups(p, de) {
    const f = p.cases[de], r = [];
    if (!f || f.i !== p.tour || p.fini) return r;
    const y = de >> 3, x = de & 7;
    const voir = (dy, dx, n = 1) => {
      for (let k = 1; k <= n; k++) {
        const b = y + dy * k, a = x + dx * k;
        if (a < 0 || a > 7 || b < 0 || b > 7) return;
        const o = p.cases[b * 8 + a];
        if (!o || o.i !== f.i) r.push(b * 8 + a);
        if (o) return;
      }
    };
    if (f.type === 'pion') {
      const s = f.i ? 1 : -1, libre = n => n >= 0 && n < 64 && !p.cases[n];
      if (libre(de + 8 * s)) {
        r.push(de + 8 * s);
        if (y === (f.i ? 1 : 6) && libre(de + 16 * s)) r.push(de + 16 * s);
      }
      for (const d of [-1, 1]) {
        const n = (y + s) * 8 + x + d, o = x + d >= 0 && x + d < 8 && p.cases[n];
        if (o && o.i !== f.i) r.push(n);
      }
    }
    if (f.type === 'cavalier') SAUTS.forEach(d => voir(...d));
    if (f.type === 'roi') [...DROIT, ...DIAG].forEach(d => voir(...d));
    if (f.type === 'tour' || f.type === 'reine') DROIT.forEach(d => voir(...d, 7));
    if (f.type === 'fou' || f.type === 'reine') DIAG.forEach(d => voir(...d, 7));
    return r;
  }
  const tousLesCoups = p => p.cases.flatMap((f, de) => f && f.i === p.tour ? coups(p, de).map(a => ({ de, a })) : []);

  function promouvoir(p, n) {
    const f = p.cases[n];
    if (f && f.type === 'pion' && (n >> 3) === (f.i ? 7 : 0)) {
      f.pv = f.pv / max('pion') * max('reine'); // elle garde ses blessures, en proportion
      f.type = 'reine';
    }
  }
  function finTour(p) {
    if (p.fini) return;
    p.tour = 1 - p.tour;
    p.n++;
    const nuit = niveau(p.n) > 0;
    p.cases.forEach((f, n) => {
      if (!f || f.i !== p.tour) return;
      if (!nuit) f.pv = Math.min(max(f.type), f.pv + max(f.type) * SOIN);
      else if (danger(p, n) && (f.pv -= max(f.type) * BRULURE) <= 0) {
        p.cases[n] = null; p.pris[f.i].push(f.type);
        if (f.type === 'roi') { p.fini = true; p.gagnant = 1 - f.i; }
      }
    });
    if (p.fini) return;
    if (!tousLesCoups(p).length) {
      p.tour = 1 - p.tour; // aucun coup possible : on passe
      if (!tousLesCoups(p).length) p.fini = true;
    }
  }

  // Joue un coup. Renvoie null s'il est interdit, { duel: false } ou { duel: true } si la case est occupée.
  function jouer(p, de, a) {
    if (!coups(p, de).includes(a)) return null;
    p.dernier = { de, a };
    if (p.cases[a]) return { duel: true };
    p.cases[a] = p.cases[de]; p.cases[de] = null;
    promouvoir(p, a); finTour(p);
    return { duel: false };
  }
  // Applique le résultat du duel en cours (p.dernier) avec la vie restante de chaque camp
  function resoudre(p, pv) {
    const { de, a } = p.dernier, att = p.cases[de], def = p.cases[a];
    att.pv = pv[att.i]; def.pv = pv[def.i];
    const morts = [att, def].filter(f => f.pv <= 0);
    for (const f of morts) p.pris[f.i].push(f.type);
    p.cases[de] = null;
    p.cases[a] = def.pv > 0 ? def : att.pv > 0 ? att : null;
    promouvoir(p, a);
    const rois = morts.filter(f => f.type === 'roi');
    if (rois.length) { p.fini = true; p.gagnant = rois.length === 2 ? null : 1 - rois[0].i; }
    finTour(p);
  }

  // ---------- Ordinateur ----------
  const VALEUR = { pion: 1, cavalier: 3, fou: 3, tour: 5, reine: 9, roi: 60 };
  const FORCE = { pion: 1, cavalier: 2.2, fou: 2.3, tour: 3, reine: 5, roi: 5.2 }; // tiré des simulations
  function chance(a, d) {
    const f = x => (FORCE[x.type] * (0.2 + 0.8 * x.pv / max(x.type))) ** 2;
    return f(a) / (f(a) + f(d));
  }
  function gain(p, { de, a }) {
    const att = p.cases[de], def = p.cases[a];
    if (!def) return 0;
    const c = chance(att, def);
    return c * VALEUR[def.type] - (1 - c) * VALEUR[att.type];
  }
  function choisir(p, hasard = Math.random) {
    let mieux = null, note = -Infinity;
    for (const m of tousLesCoups(p)) {
      const att = p.cases[m.de], def = p.cases[m.a], y = m.a >> 3, x = m.a & 7;
      let n = gain(p, m) + hasard() * 0.25;
      if (att.type === 'pion') n += (att.i ? y : 7 - y) * 0.05;
      else if (att.type !== 'roi') n += (3.5 - Math.abs(x - 3.5) + 3.5 - Math.abs(y - 3.5)) * 0.04;
      else n -= 0.3;
      const apres = { n: p.n + 2 }; // quitter les cases dangereuses, surtout avec le roi
      n -= (danger(apres, m.a) - danger(apres, m.de)) * (att.type === 'roi' ? 4 : VALEUR[att.type] * 0.25);
      // Meilleure réponse adverse, en supposant l'issue la plus probable du duel
      const suite = { ...p, cases: p.cases.slice(), tour: 1 - p.tour };
      suite.cases[m.de] = null;
      if (!def || chance(att, def) >= 0.5) suite.cases[m.a] = att;
      n -= 0.9 * Math.max(0, ...tousLesCoups(suite).map(r => gain(suite, r)));
      if (n > note) { note = n; mieux = m; }
    }
    return mieux;
  }

  return { creer, niveau, danger, coups, tousLesCoups, jouer, resoudre, choisir, chance, max };
})();
if (typeof module !== 'undefined') module.exports = Plateau;
