// Règles de l'échiquier, partagées par la TV et les cellulaires.
// Cases 0 à 63 : rangée * 8 + colonne. Braise (camp 0) est en bas, Givre (camp 1) en haut.
const Plateau = (() => {
  const J = typeof Jeu !== 'undefined' ? Jeu : require('./jeu.js');
  const RANG = ['tour', 'cavalier', 'fou', 'reine', 'roi', 'fou', 'cavalier', 'tour'];
  // Crépuscule : à partir de ces tours, les 1, 2 puis 4 rangs extérieurs blessent, et plus rien ne guérit
  const CREPUSCULE = [[140, 4], [110, 2], [80, 1]], BRULURE = 0.15;
  const DROIT = [[0, 1], [0, -1], [1, 0], [-1, 0]], DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const SAUTS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const max = t => J.PIECES[t].pv;

  const niveau = n => (CREPUSCULE.find(c => n >= c[0]) || [0, 0])[1];
  const danger = (p, n) => Math.min(n >> 3, 7 - (n >> 3), n & 7, 7 - (n & 7)) < niveau(p.n);

  // Le roi est d'autant plus solide qu'il lui reste d'alliés. Ses blessures suivent en proportion.
  function majRois(p) {
    for (const f of p.cases) {
      if (!f || f.type !== 'roi') continue;
      const m = max('roi') + J.PIECES.roi.parAllie * (p.cases.filter(o => o && o.i === f.i).length - 1);
      f.pv *= m / f.max; f.max = m;
    }
  }

  // premier : le camp qui commence
  function creer(premier = 0) {
    const cases = Array(64).fill(null);
    const poser = (n, type, i) => { cases[n] = { type, i, pv: max(type), max: max(type) }; };
    for (let c = 0; c < 8; c++) {
      poser(c, RANG[c], 1); poser(8 + c, 'pion', 1);
      poser(48 + c, 'pion', 0); poser(56 + c, RANG[c], 0);
    }
    const p = { cases, premier, tour: premier, fini: false, gagnant: null, n: 0, dernier: null, pris: [[], []] };
    majRois(p);
    return p;
  }

  // Roque : déplacement de la tour si le roi va de « de » à « a » (deux colonnes), sinon null.
  // Ni le roi ni la tour ne doivent avoir bougé, et les cases entre eux doivent être vides.
  function roque(p, de, a) {
    const f = p.cases[de];
    if (!f || f.type !== 'roi' || f.bouge || de !== (f.i ? 4 : 60) || Math.abs(a - de) !== 2) return null;
    const s = Math.sign(a - de), coin = s > 0 ? de + 3 : de - 4, t = p.cases[coin];
    if (!t || t.type !== 'tour' || t.i !== f.i || t.bouge) return null;
    for (let n = de + s; n !== coin; n += s) if (p.cases[n]) return null;
    return { de: coin, a: de + s };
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
    if (f.type === 'roi') {
      [...DROIT, ...DIAG].forEach(d => voir(...d));
      for (const a of [de + 2, de - 2]) if (roque(p, de, a)) r.push(a);
    }
    if (f.type === 'tour' || f.type === 'reine') DROIT.forEach(d => voir(...d, 7));
    if (f.type === 'fou' || f.type === 'reine') DIAG.forEach(d => voir(...d, 7));
    return r;
  }
  const tousLesCoups = p => p.cases.flatMap((f, de) => f && f.i === p.tour ? coups(p, de).map(a => ({ de, a })) : []);

  function promouvoir(p, n) {
    const f = p.cases[n];
    if (f && f.type === 'pion' && (n >> 3) === (f.i ? 7 : 0)) {
      f.pv = f.pv / f.max * max('reine'); // elle garde ses blessures, en proportion
      f.type = 'reine'; f.max = max('reine');
    }
  }
  function finTour(p) {
    if (p.fini) return;
    p.tour = 1 - p.tour;
    p.n++;
    const nuit = niveau(p.n) > 0;
    p.cases.forEach((f, n) => {
      if (!f || f.i !== p.tour) return;
      if (!nuit) f.pv = Math.min(f.max, f.pv + f.max * J.PARTIE.regen / 100);
      else if (danger(p, n) && (f.pv -= f.max * BRULURE) <= 0) {
        p.cases[n] = null; p.pris[f.i].push(f.type);
        if (f.type === 'roi') { p.fini = true; p.gagnant = 1 - f.i; }
      }
    });
    if (p.fini) return;
    majRois(p);
    if (!tousLesCoups(p).length) {
      p.tour = 1 - p.tour; // aucun coup possible : on passe
      if (!tousLesCoups(p).length) p.fini = true;
    }
  }

  // Joue un coup. Renvoie null s'il est interdit, { duel: false } ou { duel: true } si la case est occupée.
  function jouer(p, de, a) {
    if (!coups(p, de).includes(a)) return null;
    const t = roque(p, de, a);
    p.dernier = { de, a };
    if (p.cases[a]) return { duel: true };
    const bouger = m => { const f = p.cases[m.de]; f.bouge = true; p.cases[m.a] = f; p.cases[m.de] = null; };
    bouger({ de, a });
    if (t) { bouger(t); p.dernier.tour = t; }
    promouvoir(p, a); finTour(p);
    return { duel: false };
  }
  // Vie avec laquelle une pièce entre en duel. Un roi qui attaque se bat sans le bonus de ses alliés.
  function enDuel(f, attaque) {
    const m = f.type === 'roi' && attaque ? max('roi') : f.max;
    return { type: f.type, i: f.i, pv: f.pv / f.max * m, max: m };
  }
  // Les deux adversaires du duel en cours, dans l'ordre des camps
  const duellistes = p => [enDuel(p.cases[p.dernier.de], true), enDuel(p.cases[p.dernier.a], false)].sort((a, b) => a.i - b.i);

  // Applique le résultat du duel en cours (p.dernier) avec la vie restante de chaque camp
  function resoudre(p, pv) {
    const { de, a } = p.dernier, att = p.cases[de], def = p.cases[a];
    const d = duellistes(p); // les blessures se reportent en proportion
    for (const f of [att, def]) f.pv = pv[f.i] / d[f.i].max * f.max;
    const morts = [att, def].filter(f => f.pv <= 0);
    for (const f of morts) p.pris[f.i].push(f.type);
    att.bouge = true;
    p.cases[de] = null;
    p.cases[a] = def.pv > 0 ? def : att.pv > 0 ? att : null;
    promouvoir(p, a); majRois(p);
    const rois = morts.filter(f => f.type === 'roi');
    if (rois.length) { p.fini = true; p.gagnant = rois.length === 2 ? null : 1 - rois[0].i; }
    finTour(p);
  }

  // ---------- Ordinateur ----------
  const VALEUR = { pion: 1, cavalier: 3, fou: 3, tour: 5, reine: 9, roi: 60 };
  // Chances de victoire (%) de la ligne contre la colonne, en pleine forme, tirées de outils/equilibrage.js
  const TYPES = ['pion', 'cavalier', 'fou', 'tour', 'reine', 'roi'];
  const CHANCES = [[50, 13, 18, 1, 1, 1], [87, 50, 41, 17, 3, 8], [82, 59, 50, 41, 38, 5], [99, 83, 59, 50, 8, 22], [99, 97, 62, 92, 50, 60], [99, 92, 95, 78, 40, 50]];
  function chance(a, d) { // ajustée selon la vie restante de chacun
    const c = CHANCES[TYPES.indexOf(a.type)][TYPES.indexOf(d.type)] / 100, f = x => (x.pv / max(x.type)) ** 4; // exposant mesuré sur 5000 duels
    const r = c / (1 - c) * f(a) / f(d);
    return Math.max(0.01, Math.min(0.99, r / (1 + r)));
  }
  function gain(p, { de, a }) {
    const att = p.cases[de], def = p.cases[a];
    if (!def) return 0;
    const c = chance(enDuel(att, true), def);
    return c * VALEUR[def.type] - (1 - c) * VALEUR[att.type];
  }
  function choisir(p, hasard = Math.random) {
    let mieux = null, note = -Infinity;
    for (const m of tousLesCoups(p)) {
      const att = p.cases[m.de], def = p.cases[m.a], y = m.a >> 3, x = m.a & 7;
      let n = gain(p, m) + hasard() * 0.25;
      if (att.type === 'pion') n += (att.i ? y : 7 - y) * 0.05;
      if (att.type !== 'roi' && att.type !== 'pion') n += (3.5 - Math.abs(x - 3.5) + 3.5 - Math.abs(y - 3.5)) * 0.04;
      const t = roque(p, m.de, m.a);
      if (att.type === 'roi') n += t ? 0.35 : -0.3; // mettre le roi à l'abri vaut un petit bonus
      const apres = { n: p.n + 2 }; // quitter les cases dangereuses, surtout avec le roi
      n -= (danger(apres, m.a) - danger(apres, m.de)) * (att.type === 'roi' ? 4 : VALEUR[att.type] * 0.25);
      // Meilleure réponse adverse, en supposant l'issue la plus probable du duel
      const suite = { ...p, cases: p.cases.slice(), tour: 1 - p.tour };
      suite.cases[m.de] = null;
      if (!def || chance(enDuel(att, true), def) >= 0.5) suite.cases[m.a] = att;
      if (t) { suite.cases[t.a] = p.cases[t.de]; suite.cases[t.de] = null; }
      n -= 0.9 * Math.max(0, ...tousLesCoups(suite).map(r => gain(suite, r)));
      if (n > note) { note = n; mieux = m; }
    }
    return mieux;
  }

  return { creer, niveau, danger, coups, roque, tousLesCoups, jouer, duellistes, resoudre, choisir, chance, max };
})();
if (typeof module !== 'undefined') module.exports = Plateau;
