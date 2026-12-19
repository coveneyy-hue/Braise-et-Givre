// Règles du combat, sans affichage : utilisées par la TV et par outils/equilibrage.js
const Jeu = (() => {
  const L = 1600, H = 900, MARGE = 70, PAS = 1 / 60;
  const PILIERS = [[520, 300], [1080, 300], [520, 640], [1080, 640]].map(([x, y]) => ({ x, y, r: 46 }));
  const MORT_SUBITE = 25; // secondes avant que l'arène se referme

  // Toutes les valeurs d'équilibrage sont ici.
  const PIECES = {
    pion: {
      nom: 'Pion', pouvoirNom: 'Parade', desc: 'Fragile. Sa parade étourdit l\'attaquant.',
      pv: 75, vitesse: 345, rayon: 30,
      degats: 8, portee: 72, arc: 1.0, prep: 0.08, recharge: 0.42, recul: 320,
      pouvoirRecharge: 3.5, garde: 0.35, etourdit: 0.6,
    },
    cavalier: {
      nom: 'Cavalier', pouvoirNom: 'Bond', desc: 'Robuste. Bondit et frappe le sol.',
      pv: 120, vitesse: 365, rayon: 36,
      degats: 14, portee: 96, arc: 0.9, prep: 0.2, recharge: 0.65, recul: 480,
      pouvoirRecharge: 3.2, bond: 390, bondDuree: 0.5, choc: 20, chocRayon: 120,
    },
  };

  const borne = (v, a, b) => Math.max(a, Math.min(b, v));

  function combattant(type, x, dx) {
    return { type, x, y: H / 2, dx, dy: 0, pv: PIECES[type].pv, cdA: 0, cdP: 0, prep: 0,
      etourdi: 0, garde: 0, saut: null, kx: 0, ky: 0, marche: 0 };
  }

  function creer(a, b) {
    return { t: 0, j: [combattant(a, 300, 1), combattant(b, L - 300, -1)], evts: [], fini: false, gagnant: null };
  }

  // Rayon de la zone sûre pendant la mort subite
  const zone = t => t < MORT_SUBITE ? Infinity : Math.max(0, 950 - (t - MORT_SUBITE) * 60);

  function blesser(c, i, degats, recul, ux, uy, source) {
    const f = c.j[i];
    if (f.saut) return;
    if (f.garde > 0) {
      const att = c.j[1 - i];
      if (source === 'coup') { att.etourdi = PIECES[f.type].etourdit; att.prep = 0; }
      f.garde = 0;
      f.cdA = 0;
      c.evts.push({ n: 'parade', i, x: f.x, y: f.y });
      return;
    }
    f.pv -= degats;
    f.kx = ux * recul; f.ky = uy * recul;
    c.evts.push({ n: 'touche', i, x: f.x, y: f.y, degats });
  }

  function deplacer(f, p, e, dt) {
    if (f.saut) {
      const s = f.saut;
      s.t = Math.min(1, s.t + dt / p.bondDuree);
      f.x = s.x0 + (s.x1 - s.x0) * s.t;
      f.y = s.y0 + (s.y1 - s.y0) * s.t;
      return;
    }
    let v = p.vitesse;
    if (f.etourdi > 0 || f.garde > 0) v = 0;
    else if (f.prep > 0) v *= 0.35;
    f.x += (e.x * v + f.kx) * dt;
    f.y += (e.y * v + f.ky) * dt;
    const fr = Math.exp(-7 * dt);
    f.kx *= fr; f.ky *= fr;
    const n = Math.hypot(e.x, e.y);
    if (v && n > 0.15) {
      f.marche += n * dt;
      if (!f.prep) { f.dx = e.x / n; f.dy = e.y / n; }
    }
  }

  function separer(f, r) {
    for (const q of PILIERS) {
      const dx = f.x - q.x, dy = f.y - q.y, d = Math.hypot(dx, dy) || 0.01, m = q.r + r;
      if (d < m) { f.x = q.x + dx / d * m; f.y = q.y + dy / d * m; }
    }
    f.x = borne(f.x, MARGE + r, L - MARGE - r);
    f.y = borne(f.y, MARGE + r, H - MARGE - r);
  }

  // entrees : [{x, y, attaque, pouvoir}, ...] avec x et y entre -1 et 1
  function avancer(c, entrees, dt = PAS) {
    if (c.fini) return;
    c.t += dt;
    const coups = [];
    c.j.forEach((f, i) => {
      const p = PIECES[f.type], e = entrees[i], o = c.j[1 - i];
      for (const k of ['cdA', 'cdP', 'etourdi', 'garde']) f[k] = Math.max(0, f[k] - dt);
      const libre = !f.etourdi && !f.saut && !f.garde && !f.prep;
      if (libre && e.pouvoir && !f.cdP) {
        f.cdP = p.pouvoirRecharge;
        if (f.type === 'pion') f.garde = p.garde;
        else {
          const n = Math.hypot(e.x, e.y);
          const ux = n > 0.15 ? e.x / n : f.dx, uy = n > 0.15 ? e.y / n : f.dy;
          f.saut = { t: 0, x0: f.x, y0: f.y,
            x1: borne(f.x + ux * p.bond, MARGE + p.rayon, L - MARGE - p.rayon),
            y1: borne(f.y + uy * p.bond, MARGE + p.rayon, H - MARGE - p.rayon) };
          f.kx = f.ky = 0;
        }
        c.evts.push({ n: 'pouvoir', i, type: f.type, x: f.x, y: f.y, d: p.pouvoirRecharge });
      } else if (libre && e.attaque && !f.cdA) {
        f.cdA = p.recharge;
        f.prep = p.prep;
        // Aide à la visée : à courte distance, on se tourne vers l'adversaire
        const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy);
        if (d > 1 && d < 220) { f.dx = dx / d; f.dy = dy / d; }
      }
      deplacer(f, p, e, dt); // avant la frappe : la visée reste figée jusqu'au coup
      if (f.prep > 0) {
        f.prep = Math.max(0, f.prep - dt);
        if (!f.prep) coups.push(i);
      }
    });

    // Les pièces ne se traversent qu'en plein bond
    const [a, b] = c.j;
    if (!a.saut && !b.saut) {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
      const m = PIECES[a.type].rayon + PIECES[b.type].rayon;
      if (d < m) {
        const q = (m - d) / 2 / d;
        a.x -= dx * q; a.y -= dy * q; b.x += dx * q; b.y += dy * q;
      }
    }
    c.j.forEach(f => { if (!f.saut) separer(f, PIECES[f.type].rayon); });

    for (const i of coups) {
      const f = c.j[i], o = c.j[1 - i], p = PIECES[f.type];
      c.evts.push({ n: 'coup', i, x: f.x, y: f.y, dx: f.dx, dy: f.dy, portee: p.portee, arc: p.arc });
      const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 0.01;
      const angle = Math.acos(borne((dx * f.dx + dy * f.dy) / d, -1, 1));
      if (d < p.portee + PIECES[o.type].rayon && angle < p.arc) blesser(c, 1 - i, p.degats, p.recul, dx / d, dy / d, 'coup');
    }
    c.j.forEach((f, i) => {
      if (!f.saut || f.saut.t < 1) return;
      const p = PIECES[f.type], o = c.j[1 - i];
      f.saut = null;
      separer(f, p.rayon);
      c.evts.push({ n: 'choc', i, x: f.x, y: f.y, r: p.chocRayon });
      const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 0.01;
      if (d < p.chocRayon + PIECES[o.type].rayon) blesser(c, 1 - i, p.choc, p.recul, dx / d, dy / d, 'choc');
    });

    const z = zone(c.t);
    c.j.forEach(f => { if (Math.hypot(f.x - L / 2, f.y - H / 2) > z) f.pv -= 12 * dt; });

    if (a.pv <= 0 || b.pv <= 0) {
      c.fini = true;
      c.gagnant = a.pv > 0 ? 0 : b.pv > 0 ? 1 : null;
      c.evts.push({ n: 'fin', gagnant: c.gagnant });
    }
  }

  // Adversaire contrôlé par l'ordinateur. adresse : 0 (débutant) à 1 (redoutable)
  function creerOrdi(adresse = 0.5, hasard = Math.random) {
    let vuPrep = false, vuSaut = false, parer = -1, fuir = 0, cote = 1, change = 0;
    return (c, i) => {
      const f = c.j[i], o = c.j[1 - i], p = PIECES[f.type], q = PIECES[o.type];
      const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      const e = { x: ux, y: uy, attaque: false, pouvoir: false };
      if ((change -= PAS) < 0) { change = 0.6 + hasard(); cote = hasard() < 0.5 ? -1 : 1; }

      const proche = d < q.portee + p.rayon + 25;
      if (o.prep > 0 && !vuPrep && proche && hasard() < adresse) {
        if (f.type === 'pion' && !f.cdP) parer = Math.max(0, q.prep - 0.1) * hasard();
        else fuir = 0.25;
      }
      vuPrep = o.prep > 0;
      if (o.saut && !vuSaut && hasard() < adresse) fuir = 0.5;
      vuSaut = !!o.saut;

      if (parer >= 0 && (parer -= PAS) < 0) e.pouvoir = true;
      if (fuir > 0) {
        fuir -= PAS;
        const s = o.saut, fx = s ? f.x - s.x1 : -dx, fy = s ? f.y - s.y1 : -dy, n = Math.hypot(fx, fy) || 1;
        e.x = fx / n; e.y = fy / n;
        return e;
      }
      const portee = p.portee + q.rayon;
      if (d < portee * 0.9) {
        e.attaque = hasard() < 0.05 + adresse * 0.2;
        e.x = -uy * cote; e.y = ux * cote;
      } else if (f.cdA > 0.2) { // on tourne autour en attendant de pouvoir frapper
        e.x = ux * 0.3 - uy * cote; e.y = uy * 0.3 + ux * cote;
      }
      if (f.type === 'cavalier' && d > 230 && d < 460 && hasard() < 0.01 + adresse * 0.03) {
        e.x = ux; e.y = uy; e.pouvoir = true;
        return e;
      }
      // Contourner les piliers
      for (const k of PILIERS) {
        const kx = k.x - f.x, ky = k.y - f.y, kd = Math.hypot(kx, ky);
        if (kd < k.r + p.rayon + 30 && kx * e.x + ky * e.y > 0) {
          const s = kx * e.y - ky * e.x > 0 ? 1 : -1;
          e.x = -ky / kd * s; e.y = kx / kd * s;
        }
      }
      // Rester dans la zone sûre
      const zx = L / 2 - f.x, zy = H / 2 - f.y, zd = Math.hypot(zx, zy);
      if (zd > zone(c.t) - 60) { e.x = zx / zd; e.y = zy / zd; }
      const n = Math.hypot(e.x, e.y);
      if (n > 1) { e.x /= n; e.y /= n; }
      return e;
    };
  }

  return { L, H, MARGE, PAS, PILIERS, MORT_SUBITE, PIECES, creer, avancer, zone, creerOrdi, borne };
})();
if (typeof module !== 'undefined') module.exports = Jeu;
