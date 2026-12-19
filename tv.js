// Écran TV : il héberge la partie, les cellulaires ne font qu'envoyer leurs commandes
const $ = s => document.querySelector(s);
const { COUL, CLAIR, ENCRE } = Dessin;
const CAMPS = ['Braise', 'Givre'], ADRESSE_ORDI = 0.4;

const joueur = () => ({ conn: null, jeton: null, vu: 0, clavier: false, ordi: null, piece: 'pion', pret: false, score: 0,
  x: 0, y: 0, a: false, an: 0, pn: 0, tA: 0, tP: 0 });
const J = [joueur(), joueur()];
// Phases : salon, plateau, annonce (duel imminent), compte, combat, fin (du duel), victoire (de la partie)
const VERSION = new URL(document.currentScript.src).search; // « ?v=… », inscrit par outils/version.js
let mode = 'partie', phase = 'salon', compte = 0, combat = null, partie = null, message = '', pause = false;
let sel = null, glisse = null, pense = 0;
let prochain = null; // camp qui commencera la prochaine partie (null : première partie entre ces joueurs)
const occupe = j => !!(j.jeton || j.clavier || j.ordi);
const perdu = j => !!j.jeton && !j.conn;

// ---------- Connexion des cellulaires ----------
const LETTRES = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const nouveauCode = () => Array.from({ length: 5 }, () => LETTRES[Math.random() * LETTRES.length | 0]).join('');
let code = sessionStorage.code || nouveauCode(), peer;

function envoyer(j, m) { if (j.conn && j.conn.open) j.conn.send(m); }
function etat() {
  J.forEach((j, i) => {
    const o = J[1 - i];
    envoyer(j, { t: 'etat', phase, mode, camp: i, piece: combat ? combat.j[i].type : j.piece, pret: j.pret, message, partie,
      reglages: Jeu.reglages(), volumes: Son.volumes,
      adversaire: o.ordi ? 'ordi' : occupe(o) && !(phase === 'salon' && perdu(o)) ? 'humain' : 'aucun', scores: J.map(x => x.score) });
  });
  afficherSalon();
  sauver();
}

function heberger() {
  if (typeof Peer === 'undefined') { $('#qr').textContent = 'Pas d\'accès Internet : clavier et souris seulement'; return; }
  peer = new Peer('braise-givre-' + code);
  peer.on('open', () => { sessionStorage.code = code; afficherQR(); });
  peer.on('connection', conn => {
    conn.on('data', m => recevoir(conn, m));
    conn.on('close', () => { const j = J.find(x => x.conn === conn); if (j) { j.conn = null; etat(); } });
  });
  const p = peer;
  peer.on('disconnected', () => setTimeout(() => { if (!p.destroyed) p.reconnect(); }, 2000));
  peer.on('error', e => {
    if (e.type === 'unavailable-id') { p.destroy(); code = nouveauCode(); heberger(); }
    else console.warn('PeerJS', e.type);
  });
}

async function afficherQR() {
  let base = new URL('.', location.href).href;
  if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    // Un cellulaire ne peut pas ouvrir « localhost » : on prend l'adresse réseau de l'ordinateur
    try { const [ip] = await (await fetch('adresse.json')).json(); if (ip) base = `http://${ip}:${location.port}/`; } catch { }
  }
  $('#adresse').textContent = base + 'manette.html#' + code;
  const url = `${base}manette.html${VERSION}#${code}`; // le code QR impose au cellulaire la même version que la TV
  if (typeof qrcode === 'undefined') { $('#qr').textContent = 'Ouvrez l\'adresse ci-dessous'; return; }
  const q = qrcode(0, 'M');
  q.addData(url); q.make();
  $('#qr').innerHTML = $('#reprise').innerHTML = q.createSvgTag({ scalable: true, margin: 2 });
}

const nombre = v => Number.isFinite(v) ? Jeu.borne(v, -1, 1) : 0;
const caseValide = n => Number.isInteger(n) && n >= 0 && n < 64;
function recevoir(conn, m) {
  if (!m || typeof m !== 'object') return;
  let j = J.find(x => x.conn === conn);
  if (m.t === 'salut' && typeof m.jeton === 'string') {
    j = J.find(x => x.jeton === m.jeton) || J.find(x => !occupe(x))
      || J.find(perdu) // code rebalayé : on reprend la place du cellulaire perdu
      || (phase === 'salon' && J.find(x => x.ordi));
    if (!j) return conn.send({ t: 'plein' });
    if (j.ordi) Object.assign(j, joueur());
    if (!j.jeton) prochain = null; // nouveau joueur : on repart d'une première partie
    Object.assign(j, { jeton: m.jeton, conn, vu: performance.now(), x: 0, y: 0, a: false });
    return etat();
  }
  if (!j) return;
  j.vu = performance.now();
  const i = J.indexOf(j);
  if (m.t === 'i') {
    const x = nombre(m.x), y = nombre(m.y), n = Math.max(1, Math.hypot(x, y));
    j.x = x / n; j.y = y / n; j.a = !!m.a;
    // Des compteurs plutôt que des états : un appui très bref n'est jamais perdu
    if (m.an !== j.an) { j.an = m.an; j.tA = 0.15; }
    if (m.pn !== j.pn) { j.pn = m.pn; j.tP = 0.15; }
  } else if (m.t === 'volume') { regler(m); etat();
  } else if (phase === 'salon') {
    regler(m);
    if (m.t === 'choix' && Object.keys(Jeu.PIECES).includes(m.piece) && !j.pret) j.piece = m.piece;
    if (m.t === 'mode') changerMode(m.mode);
    if (m.t === 'pret') j.pret = !j.pret;
    if (m.t === 'solo') ajouterOrdi(J[1 - i]);
    etat(); verifierDepart();
  } else if (m.t === 'abandon' && partie && !partie.fini) {
    partie.fini = true; partie.gagnant = 1 - i; combat = null; finPartie();
  } else if (phase === 'plateau' && partie.tour === i && !pause) {
    if (m.t === 'sel') { sel = caseValide(m.de) && Plateau.coups(partie, m.de).length ? m.de : null; if (sel !== null) Son.effet('choisir'); }
    if (m.t === 'coup' && caseValide(m.de) && caseValide(m.a)) jouerCoup(m.de, m.a);
  }
}

const pieceAuHasard = () => Object.keys(Jeu.PIECES)[Math.random() * 6 | 0];
function ajouterOrdi(j) {
  if (occupe(j) && !perdu(j)) return;
  Object.assign(j, joueur(), { ordi: Jeu.creerOrdi(ADRESSE_ORDI), pret: true, piece: pieceAuHasard() });
  prochain = null;
}
// Réglages venus du panneau de la TV ou d'un cellulaire, gardés d'une fois à l'autre sur cette TV
function regler(m) {
  if (m.t === 'reglage') Jeu.regler(m.type, m.cle, m.v);
  else if (m.t === 'reglageRAZ') Jeu.appliquer({});
  else if (m.t === 'volume' && ['musique', 'effets'].includes(m.cle)) Son.regler({ [m.cle]: m.v });
  else return;
  localStorage.reglages = JSON.stringify({ pieces: Jeu.reglages(), volumes: Son.volumes });
}
try {
  const r = JSON.parse(localStorage.reglages || '{}');
  Jeu.appliquer(r.pieces); Son.regler(r.volumes);
} catch { localStorage.removeItem('reglages'); }
function changerMode(m) {
  if (!['partie', 'duel'].includes(m) || m === mode) return;
  mode = m; message = ''; prochain = null;
  J.forEach(j => { j.score = 0; j.pret = !!j.ordi; });
}

// La partie survit à un rechargement de la page. Un duel interrompu se rejoue depuis l'échiquier.
function sauver() {
  if (phase === 'plateau') sessionStorage.partie = JSON.stringify({ partie, j: J.map(j => ({ jeton: j.jeton, clavier: j.clavier, ordi: !!j.ordi, score: j.score })) });
  if (phase === 'salon' || phase === 'victoire') sessionStorage.removeItem('partie');
}
function restaurer() {
  try {
    const s = JSON.parse(sessionStorage.partie || 'null');
    if (!s || !s.partie.cases.some(f => f && f.max)) return;
    partie = s.partie; phase = 'plateau';
    J.forEach((j, i) => Object.assign(j, s.j[i], { pret: true, ordi: s.j[i].ordi ? Jeu.creerOrdi(ADRESSE_ORDI) : null }));
  } catch { sessionStorage.removeItem('partie'); }
}

// ---------- Déroulement ----------
function verifierDepart() {
  if (phase !== 'salon' || !J.every(j => occupe(j) && !perdu(j) && j.pret)) return;
  effets.length = 0; message = '';
  if (mode === 'partie') {
    if (prochain === null) { // première partie : l'autre camp que la dernière fois
      prochain = localStorage.premier === '0' ? 1 : 0;
      localStorage.premier = prochain;
    }
    partie = Plateau.creer(prochain); phase = 'plateau'; preparerTour();
  }
  else lancerDuel(J[0].piece, J[1].piece);
  etat();
}
function lancerDuel(a, b, pvA, pvB, maxA, maxB) {
  combat = Jeu.creer(a, b, pvA, pvB, maxA, maxB);
  const d = partie && partie.dernier;
  Journal.commencer(combat, { mode, attaquant: d ? partie.cases[d.de].i : null, tour: partie ? partie.n : null, joueurs: J.map(j => j.ordi ? 'ordi' : 'humain') });
  effets.length = 0; phase = 'compte'; compte = 3; Son.presse = false; Son.effet('decompte');
}
const reines = () => partie.cases.filter(f => f && f.type === 'reine').length;
function preparerTour() { sel = null; pense = 1.1 + Math.random() * 0.6; }
function jouerCoup(de, a) {
  const nuit = Plateau.niveau(partie.n), dames = reines();
  const r = Plateau.jouer(partie, de, a);
  if (!r) return;
  preparerTour();
  if (r.duel) { phase = 'annonce'; compte = 1.8; Son.effet('duel'); etat(); return; }
  glisse = { ...partie.dernier, q: 0 };
  Son.effet(reines() > dames ? 'promotion' : 'poser');
  if (Plateau.niveau(partie.n) > nuit) Son.effet('crepuscule');
  partie.fini ? finPartie() : etat();
}
function finDuel() {
  if (mode === 'duel') return retourSalon();
  const nuit = Plateau.niveau(partie.n);
  Plateau.resoudre(partie, combat.j.map(f => f.pv));
  if (Plateau.niveau(partie.n) > nuit) Son.effet('crepuscule');
  combat = null; effets.length = 0; phase = 'plateau'; message = ''; glisse = null;
  preparerTour();
  partie.fini ? finPartie() : etat();
}
function finPartie() {
  const v = partie.gagnant;
  prochain = v === null ? 1 - partie.premier : 1 - v; // le perdant commencera la prochaine
  if (v !== null) J[v].score++;
  message = v === null ? 'Égalité !' : CAMPS[v] + ' gagne la partie !';
  phase = 'victoire'; compte = 7; sel = null;
  Son.effet('victoire');
  etat();
}
function retourSalon() {
  phase = 'salon'; combat = partie = sel = glisse = null;
  J.forEach(j => {
    j.pret = !!j.ordi;
    if (j.ordi) { j.ordi = Jeu.creerOrdi(ADRESSE_ORDI); j.piece = pieceAuHasard(); }
  });
  etat();
}
function afficherSalon() {
  $('#salon').hidden = phase !== 'salon';
  $('#mode').textContent = mode === 'partie' ? 'Partie complète' : 'Duel rapide';
  J.forEach((j, i) => {
    const s = $('#c' + i), p = Jeu.PIECES[j.piece], la = occupe(j), duel = mode === 'duel';
    s.querySelector('.piece').textContent = !la ? '' : duel ? p.nom : 'Armée de 16 pièces';
    s.querySelector('.desc').textContent = !la ? 'Balayez le code avec votre cellulaire' : duel ? p.desc : 'Chaque capture se règle en duel.';
    s.querySelector('.statut').textContent = (!la ? 'En attente' : perdu(j) ? 'Déconnecté' : j.ordi ? 'Ordinateur' : j.pret ? 'Prêt !' : duel ? 'Choisit sa pièce…' : 'Se prépare…')
      + (j.score ? ` · ${j.score} victoire${j.score > 1 ? 's' : ''}` : '');
  });
  $('#info').textContent = [message, mode === 'partie' && prochain !== null ? `${CAMPS[prochain]} commencera la prochaine partie.` : ''].filter(Boolean).join(' ')
    || 'Au clavier : C pour jouer, O pour ajouter l\'ordinateur, M pour changer de mode, P pour le plein écran';
  panneau.maj(Son.volumes);
}

const panneau = Reglages.creer(m => { if (phase === 'salon' || m.t === 'volume') { regler(m); etat(); } });
const journal = Journal.creer(m => { if (phase === 'salon') { regler(m); etat(); } });
$('#btJournal').onclick = () => { Son.ouvrir(); journal.ouvrir(); };
$('#btReglages').onclick = () => { Son.ouvrir(); panneau.ouvrir(); };

// ---------- Clavier et souris (pour essayer sans cellulaire) ----------
const TOUCHES = [['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyF', 'KeyG'], ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyK', 'KeyL']];
const bas = new Set();
addEventListener('keydown', e => {
  if (e.repeat) return;
  Son.ouvrir(); bas.add(e.code);
  if (panneau.ouvert) { if (e.code === 'Escape' || e.code === 'KeyR') panneau.fermer(); return; }
  if (journal.ouvert) { if (e.code === 'Escape' || e.code === 'KeyJ') journal.fermer(); return; }
  if (e.code === 'KeyJ' && phase === 'salon') return journal.ouvrir();
  if (e.code === 'KeyR' && phase === 'salon') return panneau.ouvrir();
  if (e.code === 'KeyP') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  if (e.code === 'Escape' && phase !== 'salon' && !document.fullscreenElement) { message = ''; return retourSalon(); }
  if (phase === 'salon' && ['KeyC', 'KeyO', 'KeyM'].includes(e.code)) {
    const j = J.find(x => !occupe(x));
    if (e.code === 'KeyM') changerMode(mode === 'partie' ? 'duel' : 'partie');
    else if (j && e.code === 'KeyC') j.clavier = true;
    else if (j) ajouterOrdi(j);
    etat(); return verifierDepart();
  }
  J.forEach((j, i) => {
    const k = j.clavier ? TOUCHES[i].indexOf(e.code) : -1;
    if (k < 0) return;
    if (phase === 'salon') {
      const t = Object.keys(Jeu.PIECES);
      if (k < 2 && !j.pret) j.piece = t[(t.indexOf(j.piece) + (k ? 1 : 5)) % 6];
      if (k === 4) j.pret = !j.pret;
      etat(); verifierDepart();
    } else if (k === 4) j.tA = 0.15;
    else if (k === 5) j.tP = 0.15;
  });
});
addEventListener('keyup', e => bas.delete(e.code));
addEventListener('blur', () => bas.clear());
addEventListener('pointerdown', e => {
  Son.ouvrir();
  if (panneau.ouvert || journal.ouvert || phase !== 'plateau' || pause || !J[partie.tour].clavier) return;
  const d = toile.width / innerWidth;
  const x = (e.clientX * d - (toile.width - Jeu.L * ech) / 2) / ech, y = (e.clientY * d - (toile.height - Jeu.H * ech) / 2) / ech;
  const c = Math.floor((x - PX) / CASE), r = Math.floor((y - PY) / CASE), n = r * 8 + c;
  if (c < 0 || c > 7 || r < 0 || r > 7) return;
  if (sel !== null && Plateau.coups(partie, sel).includes(n)) jouerCoup(sel, n);
  else { sel = Plateau.coups(partie, n).length ? n : null; if (sel !== null) Son.effet('choisir'); }
});

function entree(j, i) {
  if (j.ordi) return j.ordi(combat, i);
  if (j.clavier) {
    const [g, d, h, b, a] = TOUCHES[i].map(k => bas.has(k));
    const x = d - g, y = b - h, n = Math.hypot(x, y) || 1;
    return { x: x / n, y: y / n, attaque: a || j.tA > 0, pouvoir: j.tP > 0 };
  }
  return { x: j.x, y: j.y, attaque: j.a || j.tA > 0, pouvoir: j.tP > 0 };
}

// ---------- Effets visuels ----------
const effets = [];
let secousse = 0, gel = 0;
function eclats(x, y, coul, n, force) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * 6.28, v = force * (0.3 + Math.random());
    effets.push({ n: 'eclat', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 4 + Math.random() * 7, coul, t: 0, d: 0.3 + Math.random() * 0.4 });
  }
}
const mot = (x, y, txt) => effets.push({ n: 'texte', x, y: y - 120, txt, coul: '#fff', t: 0, d: 0.9 });
function traiter(ev) {
  Journal.noter(ev);
  const coul = COUL[ev.i];
  if (ev.n === 'coup') { effets.push({ ...ev, coul, t: 0, d: 0.16 }); Son.effet('frappe_' + combat.j[ev.i].type); }
  if (ev.n === 'tir') Son.effet('tir_' + combat.j[ev.i].type);
  if (ev.n === 'eclat') { eclats(ev.x, ev.y + 40, coul, 5, 180); Son.effet('eclat'); }
  if (ev.n === 'touche') {
    eclats(ev.x, ev.y, coul, 16, 420); mot(ev.x, ev.y, '-' + ev.degats);
    secousse = Math.max(secousse, ev.degats * 0.7); gel = 0.05;
    Son.effet('touche', Math.min(1.3, 0.6 + ev.degats / 30));
    envoyer(J[ev.i], { t: 'vibre', d: 80 });
  }
  if (ev.n === 'parade' || ev.n === 'bloque') {
    eclats(ev.x, ev.y, '#fff', 12, 350); mot(ev.x, ev.y, ev.n === 'parade' ? 'Paré !' : 'Bloqué !');
    gel = 0.06; Son.effet(ev.n);
    envoyer(J[ev.i], { t: 'vibre', d: 30 });
  }
  if (ev.n === 'pouvoir') { Son.effet('pouvoir_' + ev.type); envoyer(J[ev.i], { t: 'recharge', d: ev.d }); }
  if (ev.n === 'eclipse') { eclats(ev.x, ev.y, coul, 18, 300); eclats(ev.x1, ev.y1, CLAIR[ev.i], 18, 300); }
  if (ev.n === 'choc') {
    effets.push({ ...ev, coul, t: 0, d: 0.35 }); eclats(ev.x, ev.y, coul, 14, 380);
    secousse = Math.max(secousse, 10); Son.effet('choc');
  }
  if (ev.n === 'fin') {
    const v = ev.gagnant;
    Journal.terminer(combat);
    combat.j.forEach((f, i) => { if (f.pv <= 0) eclats(f.x, f.y, COUL[i], 60, 700); });
    if (v !== null && mode === 'duel') J[v].score++;
    message = v === null ? 'Égalité !' : CAMPS[v] + ' l\'emporte !';
    secousse = 18; Son.effet('mort'); if (v !== null) Son.effet('duelGagne');
    phase = 'fin'; compte = mode === 'duel' ? 3.5 : 2.2; etat();
  }
}

// ---------- Dessin de l'arène ----------
const toile = $('#toile'), g = toile.getContext('2d');
const CASE = 98, PX = (Jeu.L - 8 * CASE) / 2, PY = 34;
let ech = 1;
function dimension() {
  const d = Math.min(devicePixelRatio || 1, Math.max(1, 1920 / innerWidth)); // inutile de dépasser le 1080p
  toile.width = innerWidth * d; toile.height = innerHeight * d;
  ech = Math.min(toile.width / Jeu.L, toile.height / Jeu.H);
}
addEventListener('resize', dimension);
dimension();
const ellipse = (...a) => Dessin.ellipse(g, ...a), texte = (...a) => Dessin.texte(g, ...a);

function dessinerSol(t) {
  const { L, H, MARGE: M } = Jeu, nx = (L - 2 * M) / 20, ny = (H - 2 * M) / 10;
  g.fillStyle = '#3d3350'; g.fillRect(M - 14, M - 14, L - 2 * M + 28, H - 2 * M + 28);
  for (let a = 0; a < 20; a++) for (let b = 0; b < 10; b++) {
    g.fillStyle = a < 10 ? ((a + b) % 2 ? '#5a3a3c' : '#492f36') : ((a + b) % 2 ? '#36496a' : '#2c3c59');
    g.fillRect(M + a * nx, M + b * ny, nx + 0.5, ny + 0.5);
  }
  const z = Jeu.zone(t);
  if (z < 950) {
    g.save();
    g.beginPath(); g.rect(M, M, L - 2 * M, H - 2 * M); g.clip();
    g.beginPath(); g.rect(M, M, L - 2 * M, H - 2 * M); g.arc(L / 2, H / 2, z, 0, 6.2832);
    g.fillStyle = 'rgba(190,60,160,.45)'; g.fill('evenodd');
    ellipse(L / 2, H / 2, z, z); g.strokeStyle = '#ff9be6'; g.lineWidth = 6; g.stroke();
    g.restore();
  }
}
function dessinerPilier(p) {
  g.fillStyle = 'rgba(0,0,0,.35)'; ellipse(p.x, p.y + 8, p.r + 10, p.r * 0.75); g.fill();
  g.fillStyle = '#6f6580'; ellipse(p.x, p.y, p.r, p.r * 0.7); g.fill(); g.fillRect(p.x - p.r, p.y - 80, p.r * 2, 80);
  g.fillStyle = '#857a98'; g.fillRect(p.x - p.r, p.y - 80, p.r * 0.7, 80);
  g.fillStyle = '#a89dbb'; ellipse(p.x, p.y - 80, p.r, p.r * 0.7); g.fill();
}
function cercle(x, y, r, i) { // zone d'impact annoncée : l'adversaire peut s'écarter
  g.strokeStyle = COUL[i]; g.lineWidth = 4; g.setLineDash([14, 10]); ellipse(x, y, r, r); g.stroke(); g.setLineDash([]);
}
function dessinerPiece(f, i, t) {
  const p = Jeu.PIECES[f.type];
  const haut = f.saut ? Math.sin(f.saut.t * Math.PI) * 150 : Math.abs(Math.sin(f.marche * 11)) * 8;
  g.fillStyle = `rgba(0,0,0,${0.4 - haut * 0.0015})`; ellipse(f.x, f.y + 6, p.rayon * 1.15, p.rayon * 0.55); g.fill();
  if (f.saut) cercle(f.saut.x1, f.saut.y1, p.chocRayon, i);
  if (f.charge > 0) cercle(f.x, f.y, p.ondeRayon, i);
  g.fillStyle = COUL[i]; g.save(); g.translate(f.x, f.y); g.rotate(Math.atan2(f.dy, f.dx));
  g.beginPath(); g.moveTo(p.rayon + 24, 0); g.lineTo(p.rayon + 9, -9); g.lineTo(p.rayon + 9, 9); g.fill(); g.restore();

  g.save(); g.translate(f.x, f.y - haut);
  if (f.prep > 0) g.translate(-f.dx * 14, -f.dy * 10); // recul avant de frapper
  g.scale(f.dx < 0 ? -1 : 1, 1);
  g.rotate(f.etourdi ? Math.sin(t * 25) * 0.15 : f.prep > 0 ? -0.2 : 0);
  Dessin.figure(g, f.type, i, t, f.prep > 0 || f.charge > 0);
  g.restore();
  if (f.garde > 0 || f.rempart > 0) {
    const r = f.rempart > 0 ? 80 : 60;
    g.strokeStyle = f.rempart > 0 ? CLAIR[i] : '#fff'; g.lineWidth = f.rempart > 0 ? 10 : 6; g.fillStyle = 'rgba(255,255,255,.2)';
    ellipse(f.x, f.y - 46, r, r); Dessin.contour(g);
  }
}
function dessinerTir(b) {
  const v = Math.hypot(b.vx, b.vy);
  g.strokeStyle = COUL[b.i]; g.lineWidth = b.r * 1.2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(b.x - b.vx / v * 34, b.y - 28 - b.vy / v * 34); g.lineTo(b.x, b.y - 28); g.stroke(); g.lineCap = 'butt';
  g.fillStyle = CLAIR[b.i]; ellipse(b.x, b.y - 28, b.r, b.r); g.fill();
}
function dessinerEffets(dt) {
  for (let k = effets.length - 1; k >= 0; k--) {
    const e = effets[k];
    e.t += dt;
    if (e.t >= e.d) { effets.splice(k, 1); continue; }
    const q = e.t / e.d;
    g.globalAlpha = 1 - q; g.fillStyle = g.strokeStyle = e.coul;
    if (e.n === 'eclat') { e.x += e.vx * dt; e.y += e.vy * dt; e.vy += 500 * dt; g.fillRect(e.x - e.r / 2, e.y - 40 - e.r / 2, e.r, e.r); }
    if (e.n === 'texte') texte(e.txt, e.x, e.y - q * 50, 44);
    if (e.n === 'coup') {
      const a = Math.atan2(e.dy, e.dx) - e.arc;
      g.lineWidth = 24 * (1 - q) + 4;
      g.beginPath(); g.arc(e.x, e.y - 25, e.portee, a, a + 2 * e.arc * Math.min(1, q * 2 + 0.3)); g.stroke();
    }
    if (e.n === 'choc') { const r = e.r * (0.3 + 0.7 * q); g.lineWidth = 18 * (1 - q) + 2; ellipse(e.x, e.y, r, r); g.stroke(); }
    g.globalAlpha = 1;
  }
}
function dessinerBarres() {
  combat.j.forEach((f, i) => {
    const p = Jeu.PIECES[f.type], l = 600, x = i ? Jeu.L - 70 - l : 70, v = l * Math.max(0, f.pv) / f.max;
    g.fillStyle = '#3d3350'; g.fillRect(x - 4, 10, l + 8, 36);
    g.fillStyle = COUL[i]; g.fillRect(i ? x + l - v : x, 14, v, 28);
    texte(`${CAMPS[i]} · ${p.nom}`, i ? x + l - 10 : x + 10, 37, 26, '#fff', i ? 'right' : 'left');
  });
  const reste = Math.ceil(Jeu.MORT_SUBITE - combat.t);
  texte(reste > 0 ? reste : '!', Jeu.L / 2, 46, 50, reste > 0 ? '#fff' : '#ff9be6');
}
function dessinerArene(dt, t) {
  dessinerSol(combat.t);
  for (const q of combat.bombes) {
    cercle(q.x, q.y, q.r, q.i);
    g.fillStyle = CLAIR[q.i]; ellipse(q.x, q.y, 16 + 8 * Math.sin(t * 30), 16 + 8 * Math.sin(t * 30)); g.fill();
  }
  const objets = Jeu.PILIERS.map(p => [p.y, () => dessinerPilier(p)]);
  combat.j.forEach((f, i) => { if (f.pv > 0) objets.push([f.y, () => dessinerPiece(f, i, t)]); });
  combat.tirs.forEach(b => objets.push([b.y, () => dessinerTir(b)]));
  objets.sort((a, b) => a[0] - b[0]).forEach(o => o[1]());
  dessinerEffets(pause ? 0 : dt);
  dessinerBarres();
}

// ---------- Dessin de l'échiquier ----------
function dessinerEchiquier(t) {
  Dessin.plateau(g, PX, PY, CASE, partie, { t, sel, coups: sel === null ? [] : Plateau.coups(partie, sel), glisse,
    duel: phase === 'annonce' ? partie.dernier : null });
  [0, 1].forEach(i => {
    const x = i ? Jeu.L - 190 : 190, actif = phase === 'plateau' && partie.tour === i;
    texte(CAMPS[i], x, 100, 60, COUL[i]);
    if (actif) texte(J[i].ordi ? 'Réfléchit…' : 'À vous de jouer', x, 152, 34);
    if (actif) { g.fillStyle = COUL[i]; g.fillRect(x - 130, 172, 260, 6); }
    partie.pris[i].forEach((type, k) => { // pièces perdues par ce camp
      g.save(); g.globalAlpha = 0.75; g.translate(x - 120 + (k % 4) * 80, 290 + (k >> 2) * 90); g.scale(0.55, 0.55);
      Dessin.figure(g, type, i, 0); g.restore();
    });
    if (partie.pris[i].length) texte('Pertes', x, 215, 26, '#cfc4de');
  });
  const s = sel !== null && partie.cases[sel], nuit = Plateau.niveau(partie.n);
  const info = s ? `${Jeu.PIECES[s.type].nom} : ${Math.ceil(s.pv)} / ${Math.round(s.max)} points de vie`
    : nuit ? 'Crépuscule : les cases roses blessent, plus rien ne guérit'
      : partie.n >= 70 ? `Crépuscule dans ${80 - partie.n} tours` : partie.n ? `Tour ${partie.n + 1}` : `${CAMPS[partie.tour]} commence`;
  texte(info, Jeu.L / 2, 878, 28, nuit && !s ? '#ff9be6' : '#fff');
  if (phase === 'annonce') {
    const { de, a } = partie.dernier;
    texte('Duel !', Jeu.L / 2, 420, 170);
    texte(`${Jeu.PIECES[partie.cases[de].type].nom} attaque ${Jeu.PIECES[partie.cases[a].type].nom}`, Jeu.L / 2, 500, 54);
  }
  if (phase === 'victoire') texte(message, Jeu.L / 2, 460, 110, partie.gagnant === null ? '#fff' : COUL[partie.gagnant]);
}

// ---------- Boucle ----------
let avant = performance.now(), cumul = 0;
function simuler(dt) {
  if (glisse && (glisse.q = Math.min(1, glisse.q + dt / 0.3)) === 1) glisse = null;
  if (phase === 'plateau') {
    if (!J[partie.tour].ordi || (pense -= dt) > 0) return;
    const m = Plateau.choisir(partie);
    if (m) jouerCoup(m.de, m.a);
  } else if (phase === 'annonce') {
    if ((compte -= dt) > 0) return;
    const f = Plateau.duellistes(partie);
    lancerDuel(f[0].type, f[1].type, f[0].pv, f[1].pv, f[0].max, f[1].max); etat();
  } else if (phase === 'compte') {
    const s = Math.ceil(compte);
    if ((compte -= dt) > 0) { if (Math.ceil(compte) < s) Son.effet('decompte'); return; }
    phase = 'combat'; cumul = 0; J.forEach(j => { j.tA = j.tP = 0; });
    etat(); Son.effet('partez');
  } else if (phase === 'fin') {
    if ((compte -= dt) <= 0) finDuel();
  } else if (phase === 'victoire') {
    if ((compte -= dt) <= 0) retourSalon();
  } else if (gel > 0) gel -= dt; // bref arrêt sur image à l'impact
  else {
    cumul += dt;
    while (cumul >= Jeu.PAS && phase === 'combat') {
      cumul -= Jeu.PAS;
      Jeu.avancer(combat, J.map(entree));
      J.forEach(j => { j.tA -= Jeu.PAS; j.tP -= Jeu.PAS; });
      if (combat.t > Jeu.MORT_SUBITE && !Son.presse) { Son.presse = true; Son.effet('zone'); }
      combat.evts.splice(0).forEach(traiter);
    }
  }
}
function image(ms) {
  requestAnimationFrame(image);
  const dt = Jeu.borne((ms - avant) / 1000, 0, 0.1);
  avant = ms;
  for (const j of J) if (j.conn && performance.now() - j.vu > 3000) { const c = j.conn; j.conn = null; c.close(); etat(); }
  const absent = J.findIndex(perdu);
  pause = phase !== 'salon' && phase !== 'victoire' && absent >= 0;
  if ($('#reprise').hidden === pause) $('#reprise').hidden = !pause;
  if (!pause && phase !== 'salon') simuler(dt);
  Son.musique(pause || phase === 'victoire' ? null : ['compte', 'combat', 'fin'].includes(phase) ? 'combat' : 'plateau');
  if ($('#son').hidden !== Son.actif()) $('#son').hidden = Son.actif();

  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#14101c'; g.fillRect(0, 0, toile.width, toile.height);
  secousse *= Math.exp(-9 * dt);
  const sx = (Math.random() - 0.5) * secousse * 2, sy = (Math.random() - 0.5) * secousse * 2;
  g.setTransform(ech, 0, 0, ech, (toile.width - Jeu.L * ech) / 2 + sx * ech, (toile.height - Jeu.H * ech) / 2 + sy * ech);
  if (combat) dessinerArene(dt, ms / 1000);
  else if (partie) dessinerEchiquier(ms / 1000);
  else { dessinerSol(0); Jeu.PILIERS.forEach(dessinerPilier); }
  if (pause) {
    texte('Pause', 800, 180, 110);
    texte(`${CAMPS[absent]} est déconnecté. Rouvrez le cellulaire ou balayez le code (Échap : abandonner)`, 800, 245, 34);
  } else if (phase === 'compte') texte(Math.ceil(compte), 800, 500, 200);
  else if (phase === 'fin') texte(message, 800, 480, 120, combat.gagnant === null ? '#fff' : COUL[combat.gagnant]);
}

restaurer();
afficherSalon();
heberger();
requestAnimationFrame(image);
