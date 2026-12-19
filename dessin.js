// Dessin des pièces et de l'échiquier, partagé par la TV et les cellulaires
const Dessin = (() => {
  const COUL = ['#ff8a4c', '#7cc9f2'], CLAIR = ['#ffd9a0', '#e4f7ff'], SOMBRE = ['#8c2f1b', '#27568c'];
  const ENCRE = '#17111f', POLICE = '"Trebuchet MS", "Segoe UI", sans-serif';

  function ellipse(g, x, y, rx, ry) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 6.2832); }
  function contour(g) { g.stroke(); g.fill(); }
  function trace(g, points) { // [x, y] : droite, [cx, cy, x, y] : courbe
    g.beginPath();
    points.forEach((p, k) => k === 0 ? g.moveTo(...p) : p.length === 2 ? g.lineTo(...p) : g.quadraticCurveTo(...p));
    g.closePath(); contour(g);
  }
  function texte(g, s, x, y, taille, coul = '#fff', cote = 'center') {
    g.font = `bold ${taille}px ${POLICE}`; g.textAlign = cote;
    g.lineWidth = taille / 7; g.strokeStyle = ENCRE; g.lineJoin = 'round';
    g.strokeText(s, x, y); g.fillStyle = coul; g.fillText(s, x, y);
  }

  // Chaque camp a sa couronne : flammes pour Braise, cristaux pour Givre. n : nombre de pointes
  function couronne(g, i, x, y, e, t, n = 3) {
    g.fillStyle = CLAIR[i];
    for (let k = 0; k < n; k++) {
      const q = k - (n - 1) / 2, h = (30 - Math.abs(q) * 9) * e * (i ? 1 : 1 + 0.2 * Math.sin(t * 13 + k * 2)), bx = x + q * 11 * e;
      g.beginPath(); g.moveTo(bx - 7 * e, y);
      if (i) g.lineTo(bx + q * 4 * e, y - h);
      else g.quadraticCurveTo(bx - 8 * e, y - h * 0.6, bx + Math.sin(t * 9 + k) * 4, y - h);
      g.lineTo(bx + 7 * e, y); g.fill();
    }
  }

  // Figure debout, les pieds au point (0, 0), environ 130 de haut
  function figure(g, type, i, t = 0, clair = false) {
    const corps = clair ? CLAIR[i] : COUL[i], r = { pion: 30, cavalier: 36, fou: 32, tour: 42, reine: 34, roi: 40 }[type];
    const yeux = (x, y) => { g.fillStyle = ENCRE; ellipse(g, x, y, 3, 5); g.fill(); ellipse(g, x + 9, y, 3, 5); g.fill(); };
    g.lineWidth = 5; g.strokeStyle = ENCRE; g.lineJoin = 'round';
    g.fillStyle = SOMBRE[i]; ellipse(g, 0, -4, r, r * 0.45); contour(g);
    g.fillStyle = corps;
    if (type === 'pion') {
      trace(g, [[-23, -8], [-8, -30, -11, -50], [11, -50], [8, -30, 23, -8]]);
      couronne(g, i, 0, -84, 0.8, t);
      g.fillStyle = corps; ellipse(g, 0, -68, 21, 21); contour(g);
      yeux(5, -70);
    } else if (type === 'cavalier') {
      couronne(g, i, -8, -98, 1, t);
      g.fillStyle = corps;
      trace(g, [[-29, -8], [-34, -60, -16, -92], [-8, -112], [2, -98], [26, -92, 46, -66], [38, -50], [12, -56], [12, -32, 29, -8]]);
      g.fillStyle = ENCRE; ellipse(g, 14, -80, 4, 6); g.fill();
    } else if (type === 'fou') { // capuchon pointu penché, bâton lumineux
      trace(g, [[-26, -8], [-12, -34, -15, -58], [15, -58], [12, -34, 26, -8]]);
      trace(g, [[-23, -58], [-24, -92, -10, -122], [20, -96, 23, -58], [0, -48, -23, -58]]);
      g.fillStyle = ENCRE; ellipse(g, 4, -74, 15, 17); g.fill(); // visage dans l'ombre du capuchon
      g.fillStyle = CLAIR[i]; ellipse(g, 1, -76, 3, 5); g.fill(); ellipse(g, 11, -76, 3, 5); g.fill();
      g.beginPath(); g.moveTo(32, -6); g.lineTo(32, -78); g.stroke();
      couronne(g, i, 32, -76, 0.8, t, 1);
    } else if (type === 'tour') { // bloc trapu à créneaux, porte éclairée
      trace(g, [[-36, -8], [-29, -78], [29, -78], [36, -8]]);
      trace(g, [[-38, -74], [-38, -108], [-21, -108], [-21, -94], [-9, -94], [-9, -108], [9, -108], [9, -94], [21, -94], [21, -108], [38, -108], [38, -74]]);
      g.fillStyle = CLAIR[i]; g.beginPath(); g.moveTo(-9, -12); g.lineTo(-9, -32); g.quadraticCurveTo(0, -46, 9, -32); g.lineTo(9, -12); g.fill();
      yeux(5, -62);
    } else if (type === 'reine') { // robe évasée, haute couronne
      trace(g, [[-32, -8], [-22, -20, -9, -62], [-16, -80], [16, -80], [9, -62], [22, -20, 32, -8]]);
      couronne(g, i, 0, -114, 1, t, 5);
      g.fillStyle = corps; ellipse(g, 0, -98, 19, 20); contour(g);
      yeux(4, -99);
      g.fillStyle = CLAIR[i]; ellipse(g, 0, -62, 7, 7); g.fill();
    } else { // roi : large manteau, barbe et couronne massive
      trace(g, [[-39, -8], [-42, -66, -20, -84], [20, -84], [42, -66, 39, -8]]);
      g.fillStyle = SOMBRE[i]; g.beginPath(); g.moveTo(-8, -80); g.lineTo(8, -80); g.lineTo(14, -10); g.lineTo(-14, -10); g.fill();
      couronne(g, i, 0, -120, 1.25, t, 5);
      g.fillStyle = corps; ellipse(g, 0, -100, 25, 23); contour(g);
      yeux(5, -104);
      g.fillStyle = CLAIR[i]; g.beginPath(); g.moveTo(-14, -92); g.quadraticCurveTo(4, -84, 22, -92); g.quadraticCurveTo(16, -62, 4, -56); g.quadraticCurveTo(-10, -66, -14, -92); g.fill();
    }
  }

  // o : { tourne, sel, coups, glisse: { de, a, q }, duel: { de, a }, t }
  function plateau(g, x0, y0, s, p, o = {}) {
    const t = o.t || 0, pos = n => { const m = o.tourne ? 63 - n : n; return [x0 + (m & 7) * s, y0 + (m >> 3) * s]; };
    const bord = s * 0.12;
    g.fillStyle = '#3d3350'; g.fillRect(x0 - bord, y0 - bord, 8 * s + 2 * bord, 8 * s + 2 * bord);
    for (let n = 0; n < 64; n++) {
      const [x, y] = pos(n), sombre = ((n >> 3) + (n & 7)) % 2;
      g.fillStyle = sombre ? '#5d5273' : '#a397b5'; g.fillRect(x, y, s + 0.5, s + 0.5);
      if (p.dernier && (p.dernier.de === n || p.dernier.a === n)) { g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, y, s, s); }
      if (Plateau.danger(p, n)) { g.fillStyle = `rgba(200,50,160,${0.4 + 0.1 * Math.sin(t * 3 + n)})`; g.fillRect(x, y, s, s); }
      if (o.sel === n) { g.fillStyle = 'rgba(255,230,120,.65)'; g.fillRect(x, y, s, s); }
      if (o.duel && (o.duel.de === n || o.duel.a === n)) { g.fillStyle = `rgba(255,70,70,${0.45 + 0.25 * Math.sin(t * 12)})`; g.fillRect(x, y, s, s); }
    }
    for (const n of o.coups || []) {
      const [x, y] = pos(n);
      g.strokeStyle = '#ffe678'; g.fillStyle = '#ffe678';
      if (p.cases[n]) { g.lineWidth = s * 0.08; g.strokeRect(x + s * 0.05, y + s * 0.05, s * 0.9, s * 0.9); }
      else { ellipse(g, x + s / 2, y + s / 2, s * 0.14, s * 0.14); g.fill(); }
    }
    const pieces = p.cases.map((f, n) => {
      if (!f) return null;
      let [x, y] = pos(n);
      if (o.glisse && o.glisse.a === n) { const [a, b] = pos(o.glisse.de), q = o.glisse.q; x = a + (x - a) * q; y = b + (y - b) * q; }
      return { f, x, y };
    }).filter(Boolean).sort((a, b) => a.y - b.y);
    for (const { f, x, y } of pieces) {
      g.save(); g.translate(x + s / 2, y + s * 0.9); g.scale(s / 165, s / 165);
      figure(g, f.type, f.i, t); g.restore();
      const part = f.pv / Plateau.max(f.type);
      if (part < 0.995) {
        g.fillStyle = ENCRE; g.fillRect(x + s * 0.12, y + s * 0.9, s * 0.76, s * 0.09);
        g.fillStyle = part > 0.5 ? '#8fe388' : part > 0.25 ? '#ffd24c' : '#ff5c5c';
        g.fillRect(x + s * 0.14, y + s * 0.915, s * 0.72 * part, s * 0.06);
      }
    }
  }

  return { COUL, CLAIR, SOMBRE, ENCRE, ellipse, contour, texte, couronne, figure, plateau };
})();
