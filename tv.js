// Écran TV : il héberge la partie, les cellulaires ne font qu'envoyer leurs commandes
const $ = s => document.querySelector(s);
const COUL = ['#ff8a4c', '#7cc9f2'], CLAIR = ['#ffd9a0', '#e4f7ff'], SOMBRE = ['#8c2f1b', '#27568c'], CAMPS = ['Braise', 'Givre'];
const ENCRE = '#17111f', POLICE = '"Trebuchet MS", "Segoe UI", sans-serif';

const joueur = () => ({ conn: null, jeton: null, vu: 0, clavier: false, ordi: null, piece: 'pion', pret: false, score: 0,
  x: 0, y: 0, a: false, an: 0, pn: 0, tA: 0, tP: 0 });
const J = [joueur(), joueur()];
let phase = 'salon', compte = 0, combat = null, message = '', pause = false;
const occupe = j => !!(j.jeton || j.clavier || j.ordi);

// ---------- Connexion des cellulaires ----------
const LETTRES = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const nouveauCode = () => Array.from({ length: 5 }, () => LETTRES[Math.random() * LETTRES.length | 0]).join('');
let code = sessionStorage.code || nouveauCode(), peer;

function envoyer(j, m) { if (j.conn && j.conn.open) j.conn.send(m); }
function etat() {
  J.forEach((j, i) => envoyer(j, { t: 'etat', phase, camp: i, piece: j.piece, pret: j.pret, message,
    adversaire: J[1 - i].ordi ? 'ordi' : occupe(J[1 - i]) ? 'humain' : 'aucun', scores: J.map(x => x.score) }));
  afficherSalon();
}

function heberger() {
  if (typeof Peer === 'undefined') { $('#qr').textContent = 'Pas d\'accès Internet : clavier seulement'; return; }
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
  const url = base + 'manette.html#' + code;
  $('#adresse').textContent = url;
  if (typeof qrcode === 'undefined') { $('#qr').textContent = 'Ouvrez l\'adresse ci-dessous'; return; }
  const q = qrcode(0, 'M');
  q.addData(url); q.make();
  $('#qr').innerHTML = q.createSvgTag({ scalable: true, margin: 2 });
}

const nombre = v => Number.isFinite(v) ? Jeu.borne(v, -1, 1) : 0;
function recevoir(conn, m) {
  if (!m || typeof m !== 'object') return;
  let j = J.find(x => x.conn === conn);
  if (m.t === 'salut' && typeof m.jeton === 'string') {
    j = J.find(x => x.jeton === m.jeton) || J.find(x => !occupe(x))
      || J.find(x => x.jeton && !x.conn) // code rebalayé : on reprend la place du cellulaire perdu
      || (phase === 'salon' && J.find(x => x.ordi));
    if (!j) return conn.send({ t: 'plein' });
    if (j.ordi) Object.assign(j, joueur());
    Object.assign(j, { jeton: m.jeton, conn, vu: performance.now(), x: 0, y: 0, a: false });
    return etat();
  }
  if (!j) return;
  j.vu = performance.now();
  if (m.t === 'i') {
    let x = nombre(m.x), y = nombre(m.y);
    const n = Math.max(1, Math.hypot(x, y));
    j.x = x / n; j.y = y / n; j.a = !!m.a;
    // Des compteurs plutôt que des états : un appui très bref n'est jamais perdu
    if (m.an !== j.an) { j.an = m.an; j.tA = 0.15; }
    if (m.pn !== j.pn) { j.pn = m.pn; j.tP = 0.15; }
  } else if (phase === 'salon') {
    if (m.t === 'choix' && Object.keys(Jeu.PIECES).includes(m.piece) && !j.pret) j.piece = m.piece;
    if (m.t === 'pret') j.pret = !j.pret;
    if (m.t === 'solo') ajouterOrdi(J[1 - J.indexOf(j)]);
    etat(); verifierDepart();
  }
}

const pieceAuHasard = () => Math.random() < 0.5 ? 'pion' : 'cavalier';
function ajouterOrdi(j) {
  if (occupe(j)) return;
  Object.assign(j, joueur(), { ordi: Jeu.creerOrdi(0.4), pret: true, piece: pieceAuHasard() });
}

// ---------- Déroulement ----------
function verifierDepart() {
  if (phase !== 'salon' || !J.every(j => occupe(j) && j.pret)) return;
  combat = Jeu.creer(J[0].piece, J[1].piece);
  effets.length = 0; phase = 'compte'; compte = 3; message = '';
  etat();
}
function retourSalon() {
  phase = 'salon'; combat = null;
  J.forEach(j => {
    j.pret = !!j.ordi;
    if (j.ordi) { j.ordi = Jeu.creerOrdi(0.4); j.piece = pieceAuHasard(); }
  });
  etat();
}
function afficherSalon() {
  $('#salon').hidden = phase !== 'salon';
  J.forEach((j, i) => {
    const s = $('#c' + i), p = Jeu.PIECES[j.piece], la = occupe(j);
    s.querySelector('.piece').textContent = la ? p.nom : '';
    s.querySelector('.desc').textContent = la ? p.desc : 'Balayez le code avec votre cellulaire';
    s.querySelector('.statut').textContent = (!la ? 'En attente' : j.jeton && !j.conn ? 'Déconnecté' : j.ordi ? 'Ordinateur' : j.pret ? 'Prêt !' : 'Choisit sa pièce…')
      + (j.score ? ` · ${j.score} victoire${j.score > 1 ? 's' : ''}` : '');
  });
  $('#info').textContent = message || 'Au clavier : C pour jouer, O pour ajouter l\'ordinateur, P pour le plein écran';
}

// ---------- Clavier (pour essayer sans cellulaire) ----------
const TOUCHES = [['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyF', 'KeyG'], ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyK', 'KeyL']];
const bas = new Set();
addEventListener('keydown', e => {
  if (e.repeat) return;
  son.ouvrir(); bas.add(e.code);
  if (e.code === 'KeyP') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  if (e.code === 'Escape' && phase !== 'salon') return retourSalon();
  if (phase === 'salon' && (e.code === 'KeyC' || e.code === 'KeyO')) {
    const j = J.find(x => !occupe(x));
    if (j && e.code === 'KeyC') j.clavier = true;
    else if (j) ajouterOrdi(j);
    etat(); return verifierDepart();
  }
  J.forEach((j, i) => {
    const k = j.clavier ? TOUCHES[i].indexOf(e.code) : -1;
    if (k < 0) return;
    if (phase === 'salon') {
      if (k < 2 && !j.pret) j.piece = j.piece === 'pion' ? 'cavalier' : 'pion';
      if (k === 4) j.pret = !j.pret;
      etat(); verifierDepart();
    } else if (k === 4) j.tA = 0.15;
    else if (k === 5) j.tP = 0.15;
  });
});
addEventListener('keyup', e => bas.delete(e.code));
addEventListener('blur', () => bas.clear());
addEventListener('pointerdown', () => son.ouvrir());

function entree(j, i) {
  if (j.ordi) return j.ordi(combat, i);
  if (j.clavier) {
    const [g, d, h, b, a] = TOUCHES[i].map(k => bas.has(k));
    const x = d - g, y = b - h, n = Math.hypot(x, y) || 1;
    return { x: x / n, y: y / n, attaque: a || j.tA > 0, pouvoir: j.tP > 0 };
  }
  return { x: j.x, y: j.y, attaque: j.a || j.tA > 0, pouvoir: j.tP > 0 };
}

// ---------- Sons, fabriqués sur place ----------
const son = {
  ctx: null,
  ouvrir() { try { this.ctx = this.ctx || new AudioContext(); this.ctx.resume(); } catch { } },
  jouer(f0, f1, duree, type = 'triangle', vol = 0.2) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const o = c.createOscillator(), v = c.createGain(), t = c.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + duree);
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.001, t + duree);
    o.connect(v).connect(c.destination); o.start(); o.stop(t + duree);
  },
};

// ---------- Effets visuels ----------
const effets = [];
let secousse = 0, gel = 0;
function eclats(x, y, coul, n, force) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * 6.28, v = force * (0.3 + Math.random());
    effets.push({ n: 'eclat', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 4 + Math.random() * 7, coul, t: 0, d: 0.3 + Math.random() * 0.4 });
  }
}
function traiter(ev) {
  const coul = COUL[ev.i];
  if (ev.n === 'coup') { effets.push({ ...ev, coul, t: 0, d: 0.16 }); son.jouer(500, 180, 0.09, 'sawtooth', 0.06); }
  if (ev.n === 'touche') {
    eclats(ev.x, ev.y, coul, 16, 420);
    effets.push({ n: 'texte', x: ev.x, y: ev.y - 100, txt: '-' + ev.degats, coul: '#fff', t: 0, d: 0.8 });
    secousse = Math.max(secousse, ev.degats * 0.7); gel = 0.05;
    son.jouer(190, 50, 0.18, 'square', 0.16);
    envoyer(J[ev.i], { t: 'vibre', d: 80 });
  }
  if (ev.n === 'parade') {
    eclats(ev.x, ev.y, '#fff', 12, 350);
    effets.push({ n: 'texte', x: ev.x, y: ev.y - 110, txt: 'Paré !', coul: '#fff', t: 0, d: 0.9 });
    gel = 0.08; son.jouer(1200, 1800, 0.2);
    envoyer(J[ev.i], { t: 'vibre', d: 30 });
  }
  if (ev.n === 'pouvoir') {
    son.jouer(260, ev.type === 'pion' ? 400 : 700, 0.2, 'sine');
    envoyer(J[ev.i], { t: 'recharge', d: ev.d });
  }
  if (ev.n === 'choc') {
    effets.push({ ...ev, coul, t: 0, d: 0.35 }); eclats(ev.x, ev.y, coul, 14, 380);
    secousse = Math.max(secousse, 10); son.jouer(120, 35, 0.35, 'sine', 0.4);
  }
  if (ev.n === 'fin') {
    const v = ev.gagnant;
    if (v !== null) { J[v].score++; const p = combat.j[1 - v]; eclats(p.x, p.y, COUL[1 - v], 60, 700); }
    message = v === null ? 'Égalité !' : CAMPS[v] + ' l\'emporte !';
    secousse = 18; son.jouer(300, 900, 0.6, 'triangle', 0.25);
    phase = 'fin'; compte = 3.5; etat();
  }
}

// ---------- Dessin ----------
const toile = $('#toile'), g = toile.getContext('2d');
let ech = 1;
function dimension() {
  const d = Math.min(devicePixelRatio || 1, Math.max(1, 1920 / innerWidth)); // inutile de dépasser le 1080p
  toile.width = innerWidth * d; toile.height = innerHeight * d;
  ech = Math.min(toile.width / Jeu.L, toile.height / Jeu.H);
}
addEventListener('resize', dimension);
dimension();
const ellipse = (x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 6.2832); };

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

// Chaque camp a sa couronne : flammes pour Braise, cristaux pour Givre
function couronne(i, x, y, e, t) {
  g.fillStyle = CLAIR[i];
  for (let k = -1; k <= 1; k++) {
    const h = (k ? 18 : 30) * e * (i ? 1 : 1 + 0.2 * Math.sin(t * 13 + k * 2)), bx = x + k * 11 * e;
    g.beginPath(); g.moveTo(bx - 7 * e, y);
    if (i) g.lineTo(bx + k * 4 * e, y - h);
    else g.quadraticCurveTo(bx - 8 * e, y - h * 0.6, bx + Math.sin(t * 9 + k) * 4, y - h);
    g.lineTo(bx + 7 * e, y); g.fill();
  }
}
function contour() { g.stroke(); g.fill(); }
function dessinerPiece(f, i, t) {
  const p = Jeu.PIECES[f.type];
  const haut = f.saut ? Math.sin(f.saut.t * Math.PI) * 150 : Math.abs(Math.sin(f.marche * 11)) * 8;
  g.fillStyle = `rgba(0,0,0,${0.4 - haut * 0.0015})`; ellipse(f.x, f.y + 6, p.rayon * 1.15, p.rayon * 0.55); g.fill();
  if (f.saut) { // cible au sol : l'adversaire peut s'écarter
    g.strokeStyle = COUL[i]; g.lineWidth = 4; g.setLineDash([14, 10]);
    ellipse(f.saut.x1, f.saut.y1, p.chocRayon, p.chocRayon); g.stroke(); g.setLineDash([]);
  }
  g.fillStyle = COUL[i]; g.save(); g.translate(f.x, f.y); g.rotate(Math.atan2(f.dy, f.dx));
  g.beginPath(); g.moveTo(p.rayon + 24, 0); g.lineTo(p.rayon + 9, -9); g.lineTo(p.rayon + 9, 9); g.fill(); g.restore();

  g.save(); g.translate(f.x, f.y - haut);
  if (f.prep > 0) g.translate(-f.dx * 14, -f.dy * 10); // recul avant de frapper
  g.scale(f.dx < 0 ? -1 : 1, 1);
  g.rotate(f.etourdi ? Math.sin(t * 25) * 0.15 : f.prep > 0 ? -0.2 : 0);
  g.lineWidth = 5; g.strokeStyle = ENCRE; g.lineJoin = 'round';
  const corps = f.prep > 0 ? CLAIR[i] : COUL[i];
  g.fillStyle = SOMBRE[i]; ellipse(0, -4, p.rayon, p.rayon * 0.45); contour();
  g.fillStyle = corps;
  if (f.type === 'pion') {
    g.beginPath(); g.moveTo(-23, -8); g.quadraticCurveTo(-8, -30, -11, -50); g.lineTo(11, -50);
    g.quadraticCurveTo(8, -30, 23, -8); g.closePath(); contour();
    couronne(i, 0, -84, 0.8, t);
    g.fillStyle = corps; ellipse(0, -68, 21, 21); contour();
    g.fillStyle = ENCRE; ellipse(5, -70, 3, 5); g.fill(); ellipse(14, -70, 3, 5); g.fill();
  } else {
    couronne(i, -8, -98, 1, t);
    g.fillStyle = corps;
    g.beginPath(); g.moveTo(-29, -8); g.quadraticCurveTo(-34, -60, -16, -92); g.lineTo(-8, -112); g.lineTo(2, -98);
    g.quadraticCurveTo(26, -92, 46, -66); g.lineTo(38, -50); g.lineTo(12, -56); g.quadraticCurveTo(12, -32, 29, -8); g.closePath(); contour();
    g.fillStyle = ENCRE; ellipse(14, -80, 4, 6); g.fill();
  }
  g.restore();
  if (f.garde > 0) { g.strokeStyle = '#fff'; g.lineWidth = 6; g.fillStyle = 'rgba(255,255,255,.2)'; ellipse(f.x, f.y - 42, 58, 62); contour(); }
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
function texte(s, x, y, taille, coul = '#fff', cote = 'center') {
  g.font = `bold ${taille}px ${POLICE}`; g.textAlign = cote;
  g.lineWidth = taille / 7; g.strokeStyle = ENCRE; g.lineJoin = 'round';
  g.strokeText(s, x, y); g.fillStyle = coul; g.fillText(s, x, y);
}
function dessinerBarres() {
  combat.j.forEach((f, i) => {
    const p = Jeu.PIECES[f.type], l = 600, x = i ? Jeu.L - 70 - l : 70, v = l * Math.max(0, f.pv) / p.pv;
    g.fillStyle = '#3d3350'; g.fillRect(x - 4, 10, l + 8, 36);
    g.fillStyle = COUL[i]; g.fillRect(i ? x + l - v : x, 14, v, 28);
    texte(`${CAMPS[i]} · ${p.nom}`, i ? x + l - 10 : x + 10, 37, 26, '#fff', i ? 'right' : 'left');
  });
  const reste = Math.ceil(Jeu.MORT_SUBITE - combat.t);
  texte(reste > 0 ? reste : '!', Jeu.L / 2, 46, 50, reste > 0 ? '#fff' : '#ff9be6');
}

// ---------- Boucle ----------
let avant = performance.now(), cumul = 0;
function simuler(dt) {
  if (phase === 'compte') {
    if ((compte -= dt) > 0) return;
    phase = 'combat'; cumul = 0; J.forEach(j => { j.tA = j.tP = 0; });
    etat(); son.jouer(600, 900, 0.3);
  } else if (phase === 'fin') {
    if ((compte -= dt) <= 0) retourSalon();
  } else if (gel > 0) gel -= dt; // bref arrêt sur image à l'impact
  else {
    cumul += dt;
    while (cumul >= Jeu.PAS && phase === 'combat') {
      cumul -= Jeu.PAS;
      Jeu.avancer(combat, J.map(entree));
      J.forEach(j => { j.tA -= Jeu.PAS; j.tP -= Jeu.PAS; });
      combat.evts.splice(0).forEach(traiter);
    }
  }
}
function image(ms) {
  requestAnimationFrame(image);
  const dt = Jeu.borne((ms - avant) / 1000, 0, 0.1);
  avant = ms;
  for (const j of J) if (j.conn && performance.now() - j.vu > 3000) { const c = j.conn; j.conn = null; c.close(); etat(); }
  const absent = J.findIndex(j => j.jeton && !j.conn);
  pause = phase !== 'salon' && absent >= 0;
  if (!pause && phase !== 'salon') simuler(dt);

  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#14101c'; g.fillRect(0, 0, toile.width, toile.height);
  secousse *= Math.exp(-9 * dt);
  const sx = (Math.random() - 0.5) * secousse * 2, sy = (Math.random() - 0.5) * secousse * 2;
  g.setTransform(ech, 0, 0, ech, (toile.width - Jeu.L * ech) / 2 + sx * ech, (toile.height - Jeu.H * ech) / 2 + sy * ech);
  dessinerSol(combat ? combat.t : 0);
  if (!combat) return Jeu.PILIERS.forEach(dessinerPilier);
  const objets = Jeu.PILIERS.map(p => [p.y, () => dessinerPilier(p)]);
  combat.j.forEach((f, i) => { if (f.pv > 0) objets.push([f.y, () => dessinerPiece(f, i, ms / 1000)]); });
  objets.sort((a, b) => a[0] - b[0]).forEach(o => o[1]());
  dessinerEffets(pause ? 0 : dt);
  dessinerBarres();
  if (pause) {
    texte('Pause', 800, 420, 120);
    texte(`${CAMPS[absent]} est déconnecté. Rouvrez le cellulaire (Échap : abandonner)`, 800, 500, 38);
  } else if (phase === 'compte') texte(Math.ceil(compte), 800, 500, 200);
  else if (phase === 'fin') texte(message, 800, 480, 120, combat.gagnant === null ? '#fff' : COUL[combat.gagnant]);
}

afficherSalon();
heberger();
requestAnimationFrame(image);
