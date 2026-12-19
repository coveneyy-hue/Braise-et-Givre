// Sons et musique, entièrement fabriqués par le navigateur (aucun fichier audio).
// Le thème est une composition originale : calme sur l'échiquier, rapide et martelé pendant les duels.
const Son = {
  ctx: null, volumes: { musique: 5, effets: 7 }, morceau: null, pas: 0, prochain: 0, presse: false,

  // Les navigateurs exigent un clic ou une touche avant de laisser jouer du son
  ouvrir() {
    try {
      if (!this.ctx) {
        const c = this.ctx = new AudioContext();
        this.busM = c.createGain(); this.busE = c.createGain();
        const limite = c.createDynamicsCompressor();
        this.busM.connect(limite); this.busE.connect(limite); limite.connect(c.destination);
        const b = this.souffle = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
        for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
        this.regler(this.volumes);
        setInterval(() => this.planifier(), 60);
      }
      this.ctx.resume();
    } catch { }
  },
  actif() { return !!this.ctx && this.ctx.state === 'running'; },
  regler(v) {
    for (const k of ['musique', 'effets']) if (Number.isFinite(v && v[k])) this.volumes[k] = Math.max(0, Math.min(10, Math.round(v[k])));
    if (!this.ctx) return;
    this.busM.gain.value = (this.volumes.musique / 10) ** 2 * 0.9;
    this.busE.gain.value = (this.volumes.effets / 10) ** 2 * 1.6;
  },

  note(bus, t, f0, f1, duree, type, vol, attaque = 0.004) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + duree);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attaque); g.gain.exponentialRampToValueAtTime(0.0008, t + duree);
    o.connect(g).connect(bus); o.start(t); o.stop(t + duree + 0.02);
  },
  bruit(bus, t, f0, f1, duree, vol, type = 'bandpass') {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.souffle; f.type = type;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + duree);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + duree);
    s.connect(f).connect(g).connect(bus); s.start(t, Math.random() * 0.4); s.stop(t + duree + 0.02);
  },

  // ---------- Effets ----------
  effet(nom, force = 1) {
    if (!this.actif()) return;
    const b = this.busE, t = this.ctx.currentTime;
    const n = (d, f0, f1, duree, type, vol) => this.note(b, t + d, f0, f1, duree, type, vol * force);
    const s = (d, f0, f1, duree, vol, type) => this.bruit(b, t + d, f0, f1, duree, vol * force, type);
    ({
      choisir: () => n(0, 520, 620, 0.07, 'triangle', 0.14),
      poser: () => { n(0, 210, 120, 0.12, 'triangle', 0.3); s(0, 1200, 400, 0.06, 0.15); },
      duel: () => { n(0, 110, 108, 1.4, 'sawtooth', 0.12); n(0, 165, 163, 1.4, 'sawtooth', 0.1); n(0, 440, 435, 1.2, 'sine', 0.14); s(0, 5000, 2500, 0.8, 0.12, 'highpass'); },
      decompte: () => n(0, 440, 440, 0.14, 'square', 0.09),
      partez: () => n(0, 880, 880, 0.35, 'square', 0.11),
      frappe_pion: () => s(0, 2600, 900, 0.09, 0.28),
      frappe_cavalier: () => s(0, 1900, 500, 0.14, 0.38),
      frappe_tour: () => { s(0, 900, 180, 0.24, 0.5); n(0, 120, 50, 0.22, 'sine', 0.35); },
      frappe_roi: () => { s(0, 1500, 350, 0.18, 0.42); n(0, 300, 150, 0.16, 'sawtooth', 0.08); },
      tir_fou: () => { n(0, 980, 320, 0.16, 'triangle', 0.2); s(0, 3000, 1200, 0.07, 0.12); },
      tir_reine: () => { n(0, 1400, 520, 0.12, 'square', 0.07); n(0, 700, 350, 0.14, 'triangle', 0.16); },
      touche: () => { s(0, 700, 160, 0.16, 0.6, 'lowpass'); n(0, 190, 55, 0.18, 'square', 0.13); },
      parade: () => { n(0, 1760, 1740, 0.35, 'triangle', 0.18); n(0, 2637, 2620, 0.28, 'sine', 0.12); s(0, 6000, 4000, 0.06, 0.25, 'highpass'); },
      bloque: () => { n(0, 330, 300, 0.25, 'square', 0.08); s(0, 2200, 1500, 0.1, 0.3); },
      eclat: () => s(0, 3500, 1500, 0.06, 0.14),
      pouvoir_pion: () => n(0, 500, 900, 0.12, 'sine', 0.16),
      pouvoir_cavalier: () => n(0, 180, 620, 0.35, 'triangle', 0.22),
      pouvoir_fou: () => [0, 0.03, 0.06, 0.09].forEach((d, k) => n(d, 900 + k * 180, 400, 0.16, 'triangle', 0.12)),
      pouvoir_tour: () => { n(0, 130, 196, 0.5, 'sawtooth', 0.1); n(0, 196, 262, 0.5, 'triangle', 0.14); },
      pouvoir_reine: () => { n(0, 300, 1900, 0.2, 'sine', 0.18); n(0.12, 1900, 600, 0.22, 'sine', 0.12); },
      pouvoir_roi: () => n(0, 70, 240, 0.26, 'sawtooth', 0.16),
      choc: () => { n(0, 130, 32, 0.5, 'sine', 0.6); s(0, 500, 70, 0.4, 0.6, 'lowpass'); },
      mort: () => { n(0, 440, 55, 0.8, 'sawtooth', 0.12); s(0, 1800, 100, 0.7, 0.4); },
      crepuscule: () => [0, 0.9, 1.8].forEach(d => { n(d, 196, 195, 1.6, 'sine', 0.3); n(d, 470, 468, 0.9, 'sine', 0.1); }),
      zone: () => { n(0, 660, 440, 0.4, 'sawtooth', 0.08); n(0.4, 660, 440, 0.4, 'sawtooth', 0.08); },
      promotion: () => [587, 740, 880, 1175].forEach((f, k) => n(k * 0.09, f, f, 0.35, 'triangle', 0.15)),
      duelGagne: () => [440, 587, 880].forEach((f, k) => n(k * 0.11, f, f, 0.4, 'triangle', 0.18)),
      victoire: () => [[0, 294], [0.18, 370], [0.36, 440], [0.54, 587], [0.9, 440], [1.08, 587], [1.26, 740], [1.5, 880]]
        .forEach(([d, f], k) => { n(d, f, f, k === 7 ? 1.8 : 0.4, 'triangle', 0.2); n(d, f / 2, f / 2, k === 7 ? 1.8 : 0.4, 'sawtooth', 0.06); }),
    }[nom] || (() => { }))();
  },

  // ---------- Musique ----------
  // Huit mesures de huit croches, en ré mineur. 0 : silence
  MELODIE: [
    [62, 0, 69, 0, 67, 65, 0, 64], [65, 0, 0, 62, 0, 0, 57, 0], [65, 0, 70, 0, 69, 67, 0, 65], [67, 0, 0, 64, 0, 0, 60, 0],
    [70, 0, 69, 67, 0, 62, 0, 67], [69, 0, 65, 0, 62, 0, 64, 65], [64, 0, 61, 0, 64, 0, 67, 0], [69, 0, 0, 0, 73, 0, 69, 0],
  ],
  ACCORDS: [[50, 57, 65], [50, 57, 62], [46, 58, 65], [48, 55, 64], [43, 58, 62], [50, 57, 65], [45, 57, 64], [45, 55, 61]],

  // nom : 'plateau', 'combat' ou null (silence)
  musique(nom) {
    if (nom === this.morceau) return;
    this.morceau = nom; this.pas = 0; this.prochain = 0;
  },
  planifier() {
    if (!this.morceau || !this.actif()) return;
    const c = this.ctx, combat = this.morceau === 'combat';
    const croche = 60 / (combat ? (this.presse ? 176 : 152) : 88) / 2;
    if (this.prochain < c.currentTime) this.prochain = c.currentTime + 0.05;
    while (this.prochain < c.currentTime + 0.2) {
      (combat ? this.crocheCombat : this.crochePlateau).call(this, this.prochain, croche, this.pas++);
      this.prochain += croche;
    }
  },
  hz: n => 440 * 2 ** ((n - 69) / 12),
  crochePlateau(t, d, pas) {
    const m = (pas >> 3) % 8, k = pas % 8, tour = (pas >> 6) % 3, a = this.ACCORDS[m], b = this.busM, hz = this.hz;
    if (k === 0) a.forEach(n => this.note(b, t, hz(n), hz(n), d * 8.5, 'triangle', 0.07, 0.35)); // nappe
    if (k === 0 || k === 5) this.note(b, t, hz(a[0] - 12), hz(a[0] - 12), d * 3, 'sine', 0.2);
    const arpege = a[[0, 1, 2, 1, 2, 1, 2, 1][k]] + 12;
    if (tour !== 0) this.note(b, t, hz(arpege), hz(arpege), d * 1.6, 'triangle', 0.04);
    const n = this.MELODIE[m][k];
    if (n && tour !== 1) { // la mélodie se tait un passage sur trois, pour ne pas lasser
      this.note(b, t, hz(n), hz(n), d * 2.6, 'triangle', 0.14);
      this.note(b, t + d * 1.5, hz(n), hz(n), d * 2, 'sine', 0.035); // écho
    }
  },
  crocheCombat(t, d, pas) {
    const m = (pas >> 3) % 8, k = pas % 8, tour = (pas >> 6) % 2, a = this.ACCORDS[m], b = this.busM, hz = this.hz;
    const basse = a[0] - 12 + (k === 3 || k === 6 ? 12 : 0);
    this.note(b, t, hz(basse), hz(basse), d * 0.9, 'sawtooth', 0.1);
    if (k % 4 === 0) this.note(b, t, 150, 42, 0.18, 'sine', 0.42);              // grosse caisse
    if (k % 4 === 2) this.bruit(b, t, 1800, 900, 0.13, 0.22);                   // caisse claire
    this.bruit(b, t, 8000, 7000, 0.04, k % 2 ? 0.09 : 0.05, 'highpass');        // cymbale
    if (m === 7 && k > 4) this.note(b, t, 220 - k * 14, 80, 0.14, 'sine', 0.3); // roulement de fin
    const n = this.MELODIE[m][k];
    if (n) this.note(b, t, hz(n + 12 * tour), hz(n + 12 * tour), d * 1.7, 'square', tour ? 0.045 : 0.06);
    if (tour && k % 2) this.note(b, t, hz(a[1 + (k >> 2)] + 12), hz(a[1 + (k >> 2)] + 12), d * 0.6, 'square', 0.025);
  },
};
