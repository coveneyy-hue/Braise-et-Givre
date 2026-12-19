// Journal des duels, gardé sur la TV, et suggestions d'équilibrage tirées des résultats réels
const Journal = (() => {
  const J = typeof Jeu !== 'undefined' ? Jeu : require('./jeu.js'), P = typeof Plateau !== 'undefined' ? Plateau : require('./plateau.js');
  const MAX = 1500, MIN_DUELS = 8, SEUIL = 1.4; // écart minimal (en écarts types) avant de suggérer un changement
  const CLE = 'journal';

  const valeurs = t => J.CHAMPS[t].map(c => J.PIECES[t][c[0]]);
  const lire = () => { try { return JSON.parse(localStorage[CLE] || '[]'); } catch { return []; } };
  function ajouter(d) {
    const l = lire(); l.push(d);
    try { localStorage[CLE] = JSON.stringify(l.slice(-MAX)); } catch { }
  }

  // Suivi d'un duel : commencer, puis noter chaque événement, puis terminer
  let cours = null;
  function commencer(c, infos) {
    cours = { date: new Date().toISOString(), ...infos,
      j: c.j.map((f, i) => ({ type: f.type, joueur: infos.joueurs[i], pv0: Math.round(f.pv), max: Math.round(f.max), valeurs: valeurs(f.type), degats: 0, touches: 0, essais: 0, pouvoirs: 0, parades: 0 })) };
    delete cours.joueurs;
  }
  function noter(ev) {
    if (!cours) return;
    if (ev.n === 'touche') { const a = cours.j[1 - ev.i]; a.degats += ev.degats; a.touches++; }
    if (ev.n === 'coup' || ev.n === 'tir') cours.j[ev.i].essais++;
    if (ev.n === 'pouvoir') cours.j[ev.i].pouvoirs++;
    if (ev.n === 'parade' || ev.n === 'bloque') cours.j[ev.i].parades++;
  }
  function terminer(c) {
    if (!cours) return;
    cours.j.forEach((f, i) => { f.pv1 = Math.max(0, Math.round(c.j[i].pv)); });
    cours.duree = Math.round(c.t * 10) / 10; cours.gagnant = c.gagnant;
    ajouter(cours); cours = null;
  }

  const logit = p => Math.log(p / (1 - p)), expit = x => 1 / (1 + Math.exp(-x));
  function inverser(M) { // Gauss-Jordan
    const n = M.length, A = M.map((l, i) => [...l, ...l.map((_, j) => i === j ? 1 : 0)]);
    for (let i = 0; i < n; i++) {
      let k = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[k][i])) k = j;
      [A[i], A[k]] = [A[k], A[i]];
      const p = A[i][i]; for (let c = 0; c < 2 * n; c++) A[i][c] /= p;
      for (let j = 0; j < n; j++) if (j !== i) { const q = A[j][i]; for (let c = 0; c < 2 * n; c++) A[j][c] -= q * A[i][c]; }
    }
    return A.map(l => l.slice(n));
  }
  // Compare les victoires réelles aux victoires attendues, pour les valeurs de jeu actuelles seulement
  function analyser(duels) {
    // Un duel noté avant l'ajout d'un réglage compte comme joué avec la valeur d'origine
    const meme = f => J.CHAMPS[f.type] && valeurs(f.type).every((v, k) => v === (f.valeurs[k] ?? J.ORIGINE[f.type][J.CHAMPS[f.type][k][0]]));
    const utiles = duels.filter(d => d.j.every(meme) && d.j[0].type !== d.j[1].type);
    const lignes = utiles.map(d => {
      const [a, b] = d.j, humains = d.j.map(f => f.joueur === 'humain');
      return { d, p: P.chance({ type: a.type, pv: a.pv0 }, { type: b.type, pv: b.pv0 }),
        r: d.gagnant === 0 ? 1 : d.gagnant === 1 ? 0 : 0.5, cote: humains[0] === humains[1] ? 0 : humains[0] ? 1 : -1 };
    });
    // On estime ensemble la force de chaque pièce et l'écart d'adresse humain/ordinateur (modèle logistique,
    // méthode de Newton). Ainsi, une tour trop faible ne fait pas passer ses adversaires pour trop forts.
    const T = Object.keys(J.PIECES), K = T.length + 1, w = Array(K).fill(0);
    const traits = lignes.map(l => { const x = Array(K).fill(0); x[T.indexOf(l.d.j[0].type)] = 1; x[T.indexOf(l.d.j[1].type)] = -1; x[K - 1] = l.cote; return x; });
    const prudence = k => k === K - 1 ? 0.25 : 0.35; // sans données, on suppose qu'il n'y a pas d'écart
    let inverse = null;
    for (let tour = 0; tour < 12; tour++) {
      const G = w.map((v, k) => -prudence(k) * v), M = w.map((_, k) => w.map((_, n) => k === n ? prudence(k) : 0));
      lignes.forEach((l, q) => {
        const x = traits[q], p = expit(logit(l.p) + x.reduce((s, v, k) => s + v * w[k], 0));
        for (let k = 0; k < K; k++) if (x[k]) { G[k] += x[k] * (l.r - p); for (let n = 0; n < K; n++) M[k][n] += x[k] * x[n] * p * (1 - p); }
      });
      inverse = inverser(M);
      for (let k = 0; k < K; k++) w[k] += inverse[k].reduce((s, v, n) => s + v * G[n], 0);
    }
    const adresse = w[K - 1];
    const bilan = T.map((type, k) => {
      const b = { type, n: 0, gagnes: 0, attendu: 0, degats: 0, duree: 0, force: w[k], ecart: w[k] / Math.sqrt(inverse[k][k]) };
      for (const l of lignes) l.d.j.forEach((f, i) => {
        if (f.type !== type) return;
        const p = expit(logit(l.p) + l.cote * adresse);
        b.n++; b.gagnes += i ? 1 - l.r : l.r; b.attendu += i ? 1 - p : p;
        b.degats += f.degats; b.duree += l.d.duree;
      });
      return b;
    });
    const suggestions = bilan.filter(b => b.n >= MIN_DUELS && Math.abs(b.ecart) >= SEUIL && (b.gagnes - b.attendu) * b.force > 0)
      .sort((a, b) => Math.abs(b.ecart) - Math.abs(a.ecart)).slice(0, 2) // peu à la fois : chaque changement influence les autres
      .map(b => {
        const fort = b.ecart > 0, v = J.PIECES[b.type].degats, pas = Math.max(1, Math.round(v * 0.1));
        return { type: b.type, fort, cle: 'degats', de: v, a: Math.max(1, v + (fort ? -pas : pas)), b };
      });
    return { bilan, suggestions, utiles: utiles.length, total: duels.length, adresse };
  }

  // ---------- Panneau ----------
  function creer(appliquer) {
    const el = (nom, texte, parent) => { const e = document.createElement(nom); if (texte != null) e.textContent = texte; if (parent) parent.append(e); return e; };
    el('style', `.journal { max-width: 1200px; margin: auto; font-size: 18px; }
.journal h3 { margin: 20px 0 8px; } .journal p { margin: 6px 0; }
.journal table { width: 100%; border-collapse: collapse; } .journal th, .journal td { padding: 7px 8px; text-align: right; border-bottom: 1px solid #4b4060; font-variant-numeric: tabular-nums; }
.journal th:first-child, .journal td:first-child { text-align: left; }
.journal .conseil { display: flex; gap: 14px; align-items: center; background: #2b2338; border-radius: 8px; padding: 12px; margin: 8px 0; } .journal .conseil p { flex: 1; margin: 0; }`, document.head);
    const racine = el('div', '', document.body); racine.className = 'reglages'; racine.hidden = true;
    const tete = el('header', '', racine), corps = el('div', '', racine); corps.className = 'journal';
    el('h2', 'Journal des combats', tete);
    el('button', 'Exporter', tete).onclick = () => {
      const a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify(lire(), null, 1)], { type: 'application/json' }));
      a.href = u; a.download = `braise-et-givre-journal-${new Date().toISOString().slice(0, 10)}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(u), 5000);
    };
    const vider = el('button', 'Effacer', tete);
    let confirme = 0;
    vider.onclick = () => { // deux clics, car l'effacement est définitif
      if (Date.now() < confirme) { localStorage.removeItem(CLE); confirme = 0; vider.textContent = 'Effacer'; return maj(); }
      confirme = Date.now() + 4000; vider.textContent = 'Effacer tout ?';
      setTimeout(() => { if (Date.now() >= confirme) vider.textContent = 'Effacer'; }, 4100);
    };
    el('button', 'Fermer', tete).onclick = () => { racine.hidden = true; };

    const pc = (x, n) => n ? Math.round(x / n * 100) + ' %' : '–';
    function tableau(entetes, lignes) {
      const t = el('table', '', corps), h = el('tr', '', t);
      entetes.forEach(x => el('th', x, h));
      lignes.forEach(l => { const r = el('tr', '', t); l.forEach(x => el('td', x, r)); });
    }
    function maj() {
      const duels = lire(), a = analyser(duels);
      corps.replaceChildren();
      el('p', `${a.total} duels enregistrés, dont ${a.utiles} utilisables (pièces différentes, réglages actuels).`, corps);
      el('h3', 'Suggestions', corps);
      if (!a.suggestions.length) el('p', a.bilan.some(b => b.n >= MIN_DUELS) ? 'Rien à changer : les résultats sont proches de ce qui est attendu.' : `Pas encore assez de duels : il en faut au moins ${MIN_DUELS} par pièce.`, corps);
      for (const s of a.suggestions) {
        const c = el('div', '', corps); c.className = 'conseil';
        el('p', `${J.PIECES[s.type].nom} trop ${s.fort ? 'forte' : 'faible'} : ${pc(s.b.gagnes, s.b.n)} de victoires au lieu de ${pc(s.b.attendu, s.b.n)}, sur ${s.b.n} duels. Essayer Attaque ${s.de} → ${s.a}.`, c);
        el('button', 'Appliquer', c).onclick = () => { appliquer({ t: 'reglage', type: s.type, cle: s.cle, v: s.a }); maj(); };
      }
      el('h3', 'Bilan par pièce', corps);
      tableau(['Pièce', 'Duels', 'Victoires', 'Attendu', 'Dégâts par duel', 'Durée'], a.bilan.map(b => [J.PIECES[b.type].nom, b.n, pc(b.gagnes, b.n), pc(b.attendu, b.n),
        b.n ? Math.round(b.degats / b.n) : '–', b.n ? (b.duree / b.n).toFixed(1).replace('.', ',') + ' s' : '–']));
      el('h3', 'Derniers duels', corps);
      const nom = (f, i) => `${['Braise', 'Givre'][i]} ${J.PIECES[f.type].nom}${f.joueur === 'ordi' ? ' (ordi)' : ''}`;
      tableau(['Duel', 'Vie au départ', 'Vie à la fin', 'Dégâts', 'Gagnant', 'Durée'], duels.slice(-12).reverse().map(d => [d.j.map(nom).join(' c. '),
        d.j.map(f => f.pv0).join(' / '), d.j.map(f => f.pv1).join(' / '), d.j.map(f => f.degats).join(' / '),
        d.gagnant === null ? 'Égalité' : ['Braise', 'Givre'][d.gagnant], String(d.duree).replace('.', ',') + ' s']));
    }
    return { ouvrir: () => { maj(); racine.hidden = false; }, fermer: () => { racine.hidden = true; }, get ouvert() { return !racine.hidden; } };
  }
  return { commencer, noter, terminer, analyser, lire, creer, valeurs };
})();
if (typeof module !== 'undefined') module.exports = Journal;
