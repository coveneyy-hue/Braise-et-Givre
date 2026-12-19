// Manette : n'envoie que des commandes, toute la partie se déroule sur la TV
const $ = s => document.querySelector(s);
const code = location.hash.slice(1).toUpperCase();
// Le jeton permet de reprendre sa place après une coupure ou un rechargement
const jeton = sessionStorage.jeton || (sessionStorage.jeton = Math.random().toString(36).slice(2) + Date.now().toString(36));
let peer, conn, etat = null, essai = 0, minuterie, veille;
const e = { x: 0, y: 0, a: false, an: 0, pn: 0 };

const ecran = id => document.querySelectorAll('.ecran').forEach(x => x.classList.toggle('actif', x.id === id));
function attente(t, bouton = false) { ecran('attente'); $('#texte').textContent = t; $('#reessayer').hidden = !bouton; }
const envoyer = m => { if (conn && conn.open) conn.send(m); };

function connecter() {
  clearTimeout(minuterie);
  if (!code) return attente('Balayez le code affiché sur la TV.');
  if (typeof Peer === 'undefined') return attente('Pas d\'accès Internet. Vérifiez le réseau, puis réessayez.', true);
  attente('Connexion à la TV…');
  const n = ++essai; // les réponses d'un ancien essai sont ignorées
  if (peer) peer.destroy();
  peer = new Peer();
  const abandon = t => { clearTimeout(minuterie); essai++; attente(t, true); };
  const rate = () => { if (n === essai) { clearTimeout(minuterie); minuterie = setTimeout(connecter, 1500); } };
  minuterie = setTimeout(() => { if (n === essai) abandon('La TV ne répond pas. Le cellulaire et la TV sont-ils sur le même Wi-Fi ?'); }, 12000);
  peer.on('open', () => {
    if (n !== essai) return;
    conn = peer.connect('braise-givre-' + code);
    conn.on('open', () => { if (n === essai) { clearTimeout(minuterie); envoyer({ t: 'salut', jeton }); } });
    conn.on('data', m => {
      if (n !== essai) return;
      if (m.t === 'plein') abandon('Il y a déjà deux joueurs.');
      else recevoir(m);
    });
    conn.on('close', rate);
  });
  peer.on('error', err => {
    if (n !== essai) return;
    if (err.type === 'peer-unavailable') abandon('Partie introuvable. Rebalayez le code sur la TV.');
    else if (!conn || !conn.open) rate();
  });
}

function recevoir(m) {
  if (m.t === 'vibre' && navigator.vibrate) navigator.vibrate(m.d);
  if (m.t === 'recharge') recharge(m.d);
  if (m.t !== 'etat') return;
  const avant = etat && etat.phase;
  etat = m;
  document.body.dataset.camp = m.camp;
  if (m.phase === 'salon') {
    relacher(); ecran('choix');
    $('#camp').textContent = 'Camp ' + ['Braise', 'Givre'][m.camp];
    $('#resultat').textContent = m.message ? `${m.message} (${m.scores[0]} à ${m.scores[1]})`
      : m.adversaire === 'aucun' ? 'En attente d\'un adversaire' : 'Choisissez votre pièce';
    document.querySelectorAll('#pieces button').forEach(b => b.classList.toggle('choisi', b.dataset.piece === m.piece));
    $('#pret').textContent = m.pret ? 'Prêt ! (annuler)' : 'Je suis prêt';
    $('#pret').classList.toggle('oui', m.pret);
    $('#solo').hidden = m.adversaire !== 'aucun';
  } else {
    ecran('manette');
    $('#nomPouvoir').textContent = Jeu.PIECES[m.piece].pouvoirNom;
    if (avant === 'salon') recharge(0);
  }
}
function recharge(d) {
  const v = $('#voile');
  v.style.transition = 'none'; v.style.transform = `scaleY(${d ? 1 : 0})`;
  if (!d) return;
  v.getBoundingClientRect(); // force le point de départ de l'animation
  v.style.transition = `transform ${d}s linear`; v.style.transform = 'scaleY(0)';
}

for (const [id, p] of Object.entries(Jeu.PIECES)) {
  const b = document.createElement('button'), s = document.createElement('small');
  b.dataset.piece = id; b.textContent = p.nom; s.textContent = p.desc; b.append(s);
  b.onclick = () => envoyer({ t: 'choix', piece: id });
  $('#pieces').append(b);
}
$('#pret').onclick = () => { envoyer({ t: 'pret' }); confort(); };
$('#solo').onclick = () => envoyer({ t: 'solo' });
$('#reessayer').onclick = () => typeof Peer === 'undefined' ? location.reload() : connecter();

// Plein écran (Android) et écran qui reste allumé (seulement en https)
async function confort() {
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); } catch { }
  try { if (!veille || veille.released) veille = await navigator.wakeLock.request('screen'); } catch { }
}

// ---------- Commandes tactiles ----------
const commandes = () => envoyer({ t: 'i', ...e });
const gauche = $('#gauche'), socle = $('#socle'), pouce = $('#pouce');
let doigt = null, ox = 0, oy = 0;
function bouger(ev) {
  let x = (ev.clientX - ox) / 55, y = (ev.clientY - oy) / 55;
  const n = Math.hypot(x, y);
  if (n > 1) { x /= n; y /= n; }
  pouce.style.transform = `translate(${x * 55}px, ${y * 55}px)`;
  e.x = n < 0.15 ? 0 : x; e.y = n < 0.15 ? 0 : y;
}
function lacherManche() { doigt = null; e.x = e.y = 0; pouce.style.transform = ''; socle.classList.remove('actif'); }
gauche.addEventListener('pointerdown', ev => {
  if (doigt !== null) return;
  doigt = ev.pointerId;
  try { gauche.setPointerCapture(doigt); } catch { }
  const r = gauche.getBoundingClientRect();
  ox = ev.clientX; oy = ev.clientY; // le manche apparaît sous le pouce
  socle.style.left = ox - r.left + 'px'; socle.style.top = oy - r.top + 'px'; socle.classList.add('actif');
  bouger(ev); commandes();
});
gauche.addEventListener('pointermove', ev => { if (ev.pointerId === doigt) bouger(ev); });
for (const t of ['pointerup', 'pointercancel']) gauche.addEventListener(t, ev => { if (ev.pointerId === doigt) { lacherManche(); commandes(); } });

function bouton(el, debut, fin) {
  el.addEventListener('pointerdown', ev => {
    try { el.setPointerCapture(ev.pointerId); } catch { }
    el.classList.add('appui'); debut(); commandes();
  });
  for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, () => { el.classList.remove('appui'); fin(); commandes(); });
}
bouton($('#attaque'), () => { e.a = true; e.an++; }, () => { e.a = false; });
bouton($('#pouvoir'), () => { e.pn++; }, () => { });
function relacher() { lacherManche(); e.a = false; document.querySelectorAll('.appui').forEach(x => x.classList.remove('appui')); }

// Envoi régulier : rapide en combat, lent au salon (sert aussi de signe de vie)
let tic = 0;
setInterval(() => { if (!document.hidden && ((etat && etat.phase !== 'salon') || ++tic % 20 === 0)) commandes(); }, 33);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return relacher();
  if (veille) confort();
  connecter(); // au réveil, l'ancienne connexion est souvent morte sans le dire
});
document.addEventListener('contextmenu', ev => ev.preventDefault());
addEventListener('hashchange', () => location.reload());
connecter();
