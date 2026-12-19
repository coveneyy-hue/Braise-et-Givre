// Règles du combat, sans affichage : utilisées par la TV et par outils/equilibrage.js
const Jeu = (() => {
  const L = 1600, H = 900, MARGE = 70, PAS = 1 / 60;
  const PILIERS = [[520, 300], [1080, 300], [520, 640], [1080, 640]].map(([x, y]) => ({ x, y, r: 46 }));
  const MORT_SUBITE = 25; // secondes avant que l'arène se referme

  // Toutes les valeurs d'équilibrage sont ici. Une pièce avec « tir » attaque à distance.
  const PIECES = {
    pion: {
      nom: 'Pion', pouvoir: 'parade', pouvoirNom: 'Parade', desc: 'Fragile. Sa parade étourdit et renvoie les tirs.',
      pv: 85, vitesse: 345, rayon: 30,
      degats: 9, portee: 72, arc: 1.0, prep: 0.08, recharge: 0.42, recul: 320,
      pouvoirRecharge: 4.5, garde: 0.35, etourdit: 0.4,
    },
    cavalier: {
      nom: 'Cavalier', pouvoir: 'bond', pouvoirNom: 'Bond', desc: 'Bondit et frappe le sol.',
      pv: 140, vitesse: 365, rayon: 36,
      degats: 14, portee: 96, arc: 0.9, prep: 0.2, recharge: 0.65, recul: 480,
      pouvoirRecharge: 3.2, bond: 390, bondDuree: 0.5, choc: 20, chocRayon: 120,
    },
    fou: {
      nom: 'Fou', pouvoir: 'croix', pouvoirNom: 'Croix', desc: 'Tire de loin. Quatre tirs en diagonale qui rebondissent.',
      pv: 88, vitesse: 310, rayon: 32,
      degats: 7, tir: 640, tirRayon: 13, prep: 0.14, recharge: 0.75, recul: 220,
      pouvoirRecharge: 4, croixDegats: 9,
    },
    tour: {
      nom: 'Tour', pouvoir: 'rempart', pouvoirNom: 'Rempart', desc: 'Lente et lourde. Son rempart bloque tout.',
      pv: 175, vitesse: 285, rayon: 42,
      degats: 19, portee: 112, arc: 1.15, prep: 0.28, recharge: 0.95, recul: 620,
      pouvoirRecharge: 4.5, rempart: 1.1,
    },
    reine: {
      nom: 'Reine', pouvoir: 'eclipse', pouvoirNom: 'Éclipse', desc: 'Rapide, tire de loin. Se téléporte en laissant une bombe.',
      pv: 85, vitesse: 370, rayon: 34,
      degats: 9, tir: 720, tirRayon: 15, prep: 0.12, recharge: 0.54, recul: 260,
      pouvoirRecharge: 3.6, eclipse: 330, bombe: 17, bombeRayon: 140, bombeDelai: 0.4,
    },
    roi: {
      nom: 'Roi', pouvoir: 'onde', pouvoirNom: 'Onde', desc: 'Très résistant. Son onde de choc repousse tout.',
      pv: 140, parAllie: 4, vitesse: 320, // parAllie : vie en plus par allié encore sur l'échiquier
      rayon: 40,
      degats: 14, portee: 108, arc: 1.1, prep: 0.18, recharge: 0.7, recul: 520,
      pouvoirRecharge: 4.2, onde: 13, ondeRayon: 235, ondeDelai: 0.25, ondeRecul: 1000,
    },
  };

  // Réglages de la partie. regen : % de sa vie maximale qu'une pièce blessée récupère au début de chaque tour de son camp
  const PARTIE = { nom: 'Partie', regen: 4 };
  const VALEURS = { partie: PARTIE, ...PIECES };

  // Valeurs que les joueurs peuvent régler : [clé, nom, minimum, maximum, pas]
  const VIE = ['pv', 'Vie', 10, 400, 5], ATTAQUE = ['degats', 'Attaque', 1, 60, 1], CADENCE = ['recharge', 'Délai (s)', 0.3, 2, 0.05],
    VITESSE = ['vitesse', 'Déplacement', 150, 600, 10]; // à garder en dernier : le journal compare les valeurs dans l'ordre
  const CHAMPS = {
    partie: [['regen', 'Régénération par tour (%)', 0, 25, 1]],
    pion: [ATTAQUE, VIE, CADENCE, VITESSE],
    cavalier: [ATTAQUE, ['choc', 'Bond', 1, 60, 1], VIE, CADENCE, VITESSE],
    fou: [ATTAQUE, ['croixDegats', 'Croix', 1, 60, 1], VIE, CADENCE, VITESSE],
    tour: [ATTAQUE, VIE, CADENCE, VITESSE],
    reine: [ATTAQUE, ['bombe', 'Bombe', 1, 60, 1], VIE, CADENCE, VITESSE],
    roi: [ATTAQUE, ['onde', 'Onde', 1, 60, 1], VIE, ['parAllie', 'Vie par allié', 0, 20, 1], CADENCE, VITESSE],
  };
  const ORIGINE = JSON.parse(JSON.stringify(VALEURS));
  function regler(type, cle, v) {
    const c = Object.hasOwn(CHAMPS, type) && CHAMPS[type].find(x => x[0] === cle);
    if (!c || !Number.isFinite(v)) return false;
    VALEURS[type][cle] = Math.round(borne(v, c[2], c[3]) * 100) / 100;
    return true;
  }
  // Seulement ce qui diffère des valeurs d'origine : { reine: { degats: 12 } }
  function reglages() {
    const r = {};
    for (const t in CHAMPS) for (const [cle] of CHAMPS[t]) if (VALEURS[t][cle] !== ORIGINE[t][cle]) (r[t] = r[t] || {})[cle] = VALEURS[t][cle];
    return r;
  }
  function appliquer(r) {
    for (const t in CHAMPS) for (const [cle] of CHAMPS[t]) VALEURS[t][cle] = ORIGINE[t][cle];
    for (const t in r || {}) for (const cle in r[t]) regler(t, cle, r[t][cle]);
  }

  const borne = (v, a, b) => Math.max(a, Math.min(b, v));

  function combattant(type, x, dx, pv, max) {
    return { type, x, y: H / 2, dx, dy: 0, pv: pv || PIECES[type].pv, max: max || PIECES[type].pv, cdA: 0, cdP: 0, prep: 0,
      etourdi: 0, garde: 0, rempart: 0, charge: 0, saut: null, kx: 0, ky: 0, marche: 0 };
  }

  // pvA et pvB : points de vie de départ (les blessures restent d'un duel à l'autre)
  function creer(a, b, pvA, pvB, maxA, maxB) {
    return { t: 0, j: [combattant(a, 300, 1, pvA, maxA), combattant(b, L - 300, -1, pvB, maxB)],
      tirs: [], bombes: [], evts: [], fini: false, gagnant: null };
  }

  // Rayon de la zone sûre pendant la mort subite
  const zone = t => t < MORT_SUBITE ? Infinity : Math.max(0, 950 - (t - MORT_SUBITE) * 60);

  function blesser(c, i, degats, recul, ux, uy, source) {
    const f = c.j[i];
    if (f.saut) return;
    if (f.rempart > 0) { c.evts.push({ n: 'bloque', i, x: f.x, y: f.y }); return; }
    if (f.garde > 0) {
      const att = c.j[1 - i];
      if (source === 'coup') { att.etourdi = PIECES[f.type].etourdit; att.prep = 0; }
      f.garde = 0; f.cdA = 0;
      c.evts.push({ n: 'parade', i, x: f.x, y: f.y });
      return;
    }
    f.pv -= degats;
    f.kx = ux * recul; f.ky = uy * recul;
    c.evts.push({ n: 'touche', i, x: f.x, y: f.y, degats });
  }
  // Dégâts en cercle autour d'un point, contre l'adversaire de i
  function souffle(c, i, x, y, r, degats, recul) {
    const o = c.j[1 - i], dx = o.x - x, dy = o.y - y, d = Math.hypot(dx, dy) || 0.01;
    c.evts.push({ n: 'choc', i, x, y, r });
    if (d < r + PIECES[o.type].rayon) blesser(c, 1 - i, degats, recul, dx / d, dy / d, 'choc');
  }
  function tirer(c, i, dx, dy, degats, rebonds) {
    const f = c.j[i], p = PIECES[f.type];
    c.tirs.push({ i, x: f.x + dx * p.rayon, y: f.y + dy * p.rayon, vx: dx * p.tir, vy: dy * p.tir, r: p.tirRayon, degats, rebonds, recul: p.recul, vie: 2.2 });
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
    else if (f.prep > 0 || f.charge > 0) v *= 0.35;
    else if (f.rempart > 0) v *= 0.5;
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

  function activer(c, i, e) {
    const f = c.j[i], p = PIECES[f.type];
    const n = Math.hypot(e.x, e.y), ux = n > 0.15 ? e.x / n : f.dx, uy = n > 0.15 ? e.y / n : f.dy;
    f.cdP = p.pouvoirRecharge;
    c.evts.push({ n: 'pouvoir', i, type: f.type, x: f.x, y: f.y, d: p.pouvoirRecharge });
    if (p.pouvoir === 'parade') f.garde = p.garde;
    if (p.pouvoir === 'rempart') f.rempart = p.rempart;
    if (p.pouvoir === 'onde') f.charge = p.ondeDelai;
    if (p.pouvoir === 'croix') for (const a of [1, -1]) for (const b of [1, -1]) tirer(c, i, a * Math.SQRT1_2, b * Math.SQRT1_2, p.croixDegats, 1);
    if (p.pouvoir === 'bond') {
      f.saut = { t: 0, x0: f.x, y0: f.y,
        x1: borne(f.x + ux * p.bond, MARGE + p.rayon, L - MARGE - p.rayon),
        y1: borne(f.y + uy * p.bond, MARGE + p.rayon, H - MARGE - p.rayon) };
      f.kx = f.ky = 0;
    }
    if (p.pouvoir === 'eclipse') {
      c.bombes.push({ i, x: f.x, y: f.y, t: p.bombeDelai, r: p.bombeRayon, degats: p.bombe });
      const x0 = f.x, y0 = f.y;
      f.x += ux * p.eclipse; f.y += uy * p.eclipse; f.kx = f.ky = 0;
      separer(f, p.rayon);
      c.evts.push({ n: 'eclipse', i, x: x0, y: y0, x1: f.x, y1: f.y });
    }
  }

  function avancerTirs(c, dt) {
    c.tirs = c.tirs.filter(b => {
      b.x += b.vx * dt; b.y += b.vy * dt; b.vie -= dt;
      const o = c.j[1 - b.i], po = PIECES[o.type];
      if (!o.saut && Math.hypot(o.x - b.x, o.y - b.y) < b.r + po.rayon) {
        if (o.garde > 0) { // la parade renvoie le tir
          c.evts.push({ n: 'parade', i: 1 - b.i, x: o.x, y: o.y });
          b.i = 1 - b.i; b.vx *= -1.2; b.vy *= -1.2; b.vie = 2.2;
          return true;
        }
        const v = Math.hypot(b.vx, b.vy);
        blesser(c, 1 - b.i, b.degats, b.recul, b.vx / v, b.vy / v, 'tir');
        return false;
      }
      const mx = b.x < MARGE + b.r || b.x > L - MARGE - b.r, my = b.y < MARGE + b.r || b.y > H - MARGE - b.r;
      const q = PILIERS.find(k => Math.hypot(k.x - b.x, k.y - b.y) < k.r + b.r);
      if (mx || my || q) {
        if (b.rebonds-- <= 0) { c.evts.push({ n: 'eclat', i: b.i, x: b.x, y: b.y }); return false; }
        if (q) {
          const d = Math.hypot(b.x - q.x, b.y - q.y) || 1, nx = (b.x - q.x) / d, ny = (b.y - q.y) / d, s = 2 * (b.vx * nx + b.vy * ny);
          b.vx -= s * nx; b.vy -= s * ny;
          b.x = q.x + nx * (q.r + b.r); b.y = q.y + ny * (q.r + b.r);
        } else {
          if (mx) b.vx *= -1;
          if (my) b.vy *= -1;
          b.x = borne(b.x, MARGE + b.r, L - MARGE - b.r); b.y = borne(b.y, MARGE + b.r, H - MARGE - b.r);
        }
      }
      return b.vie > 0;
    });
  }

  // entrees : [{x, y, attaque, pouvoir}, ...] avec x et y entre -1 et 1
  function avancer(c, entrees, dt = PAS) {
    if (c.fini) return;
    c.t += dt;
    const coups = [], ondes = [];
    c.j.forEach((f, i) => {
      const p = PIECES[f.type], e = entrees[i], o = c.j[1 - i];
      for (const k of ['cdA', 'cdP', 'etourdi', 'garde', 'rempart']) f[k] = Math.max(0, f[k] - dt);
      const libre = !f.etourdi && !f.saut && !f.garde && !f.prep && !f.rempart && !f.charge;
      if (libre && e.pouvoir && !f.cdP) activer(c, i, e);
      else if (libre && e.attaque && !f.cdA) {
        f.cdA = p.recharge;
        f.prep = p.prep;
        // Aide à la visée : toujours de près, et de loin si on vise déjà à peu près l'adversaire
        const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1;
        if (d < 220 || (p.tir && (dx * f.dx + dy * f.dy) / d > 0.75)) { f.dx = dx / d; f.dy = dy / d; }
      }
      deplacer(f, p, e, dt); // avant la frappe : la visée reste figée jusqu'au coup
      if (f.prep > 0) {
        f.prep = Math.max(0, f.prep - dt);
        if (!f.prep) coups.push(i);
      }
      if (f.charge > 0) {
        f.charge = Math.max(0, f.charge - dt);
        if (!f.charge) ondes.push(i);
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
      if (p.tir) { tirer(c, i, f.dx, f.dy, p.degats, 0); c.evts.push({ n: 'tir', i, x: f.x, y: f.y }); continue; }
      c.evts.push({ n: 'coup', i, x: f.x, y: f.y, dx: f.dx, dy: f.dy, portee: p.portee, arc: p.arc });
      const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 0.01;
      const angle = Math.acos(borne((dx * f.dx + dy * f.dy) / d, -1, 1));
      if (d < p.portee + PIECES[o.type].rayon && angle < p.arc) blesser(c, 1 - i, p.degats, p.recul, dx / d, dy / d, 'coup');
    }
    for (const i of ondes) {
      const f = c.j[i], p = PIECES[f.type];
      c.tirs = c.tirs.filter(t => t.i === i || Math.hypot(t.x - f.x, t.y - f.y) > p.ondeRayon);
      souffle(c, i, f.x, f.y, p.ondeRayon, p.onde, p.ondeRecul);
    }
    c.j.forEach((f, i) => {
      if (!f.saut || f.saut.t < 1) return;
      const p = PIECES[f.type];
      f.saut = null;
      separer(f, p.rayon);
      souffle(c, i, f.x, f.y, p.chocRayon, p.choc, p.recul);
    });
    c.bombes = c.bombes.filter(q => {
      if ((q.t -= dt) > 0) return true;
      souffle(c, q.i, q.x, q.y, q.r, q.degats, 500);
      return false;
    });
    avancerTirs(c, dt);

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
    let vuPrep = false, vuSaut = false, defendre = -1, fuir = 0, fx = 0, fy = 0, cote = 1, change = 0;
    const vusTirs = new WeakSet();
    return (c, i) => {
      const f = c.j[i], o = c.j[1 - i], p = PIECES[f.type], q = PIECES[o.type];
      const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      const e = { x: ux, y: uy, attaque: false, pouvoir: false };
      const bloque = p.pouvoir === 'parade' || p.pouvoir === 'rempart';
      const eviter = (x, y, duree) => { const n = Math.hypot(x, y) || 1; fx = x / n; fy = y / n; fuir = duree; };
      if ((change -= PAS) < 0) { change = 0.6 + hasard(); cote = hasard() < 0.5 ? -1 : 1; }

      // Réagir aux menaces : coup préparé, bond, bombe ou tir
      if (o.prep > 0 && !vuPrep && !q.tir && d < q.portee + p.rayon + 25 && hasard() < adresse) {
        if (bloque && !f.cdP) defendre = Math.max(0, q.prep - 0.1) * hasard();
        else eviter(-dx, -dy, 0.25);
      }
      vuPrep = o.prep > 0;
      if (o.saut && !vuSaut && hasard() < adresse) eviter(f.x - o.saut.x1, f.y - o.saut.y1, 0.5);
      vuSaut = !!o.saut;
      for (const b of c.bombes) if (b.i !== i && !vusTirs.has(b)) {
        vusTirs.add(b);
        if (Math.hypot(f.x - b.x, f.y - b.y) < b.r + 60 && hasard() < adresse) eviter(f.x - b.x, f.y - b.y, 0.4);
      }
      for (const b of c.tirs) {
        if (b.i === i || vusTirs.has(b)) continue;
        const bx = f.x - b.x, by = f.y - b.y, v = Math.hypot(b.vx, b.vy), face = (bx * b.vx + by * b.vy) / v;
        const ecart = (bx * b.vy - by * b.vx) / v;
        if (face < 0 || face > (bloque && !f.cdP ? 130 : 300) || Math.abs(ecart) > p.rayon + b.r + 10) continue;
        vusTirs.add(b);
        if (hasard() > adresse * 0.8) continue;
        if (bloque && !f.cdP) defendre = 0;
        else { const s = ecart > 0 ? 1 : -1; eviter(b.vy * s, -b.vx * s, 0.18); }
      }

      if (defendre >= 0 && (defendre -= PAS) < 0) e.pouvoir = true;
      if (fuir > 0) { fuir -= PAS; e.x = fx; e.y = fy; return e; }

      const vue = !PILIERS.some(k => { // un pilier coupe-t-il la ligne de tir ?
        const s = (k.x - f.x) * ux + (k.y - f.y) * uy;
        return s > 0 && s < d && Math.abs((k.x - f.x) * uy - (k.y - f.y) * ux) < k.r + 14;
      });
      if (p.tir) {
        const ideal = q.tir ? 330 : 400, s = !vue ? 0.4 : d > ideal + 60 ? 0.9 : d < ideal - 60 ? -0.9 : 0;
        e.x = ux * s - uy * cote * 0.7; e.y = uy * s + ux * cote * 0.7;
        if (vue && !f.cdA && hasard() < 0.04 + adresse * 0.16) { e.x = ux; e.y = uy; e.attaque = true; return e; }
      } else {
        const portee = p.portee + q.rayon;
        if (d < portee * 0.9) {
          e.attaque = hasard() < 0.05 + adresse * 0.2;
          e.x = -uy * cote; e.y = ux * cote;
        } else if (f.cdA > 0.2 && !q.tir) { // on tourne autour en attendant de pouvoir frapper
          e.x = ux * 0.3 - uy * cote; e.y = uy * 0.3 + ux * cote;
        }
      }
      if (!f.cdP) {
        const chance = hasard();
        if (p.pouvoir === 'bond' && d > 230 && d < 460 && chance < 0.01 + adresse * 0.03) { e.x = ux; e.y = uy; e.pouvoir = true; return e; }
        if (p.pouvoir === 'croix' && (d < 170 || Math.abs(Math.abs(ux) - Math.abs(uy)) < 0.12) && chance < 0.02 + adresse * 0.1) e.pouvoir = true;
        if (p.pouvoir === 'onde' && d < p.ondeRayon * 0.85 && chance < 0.02 + adresse * 0.08) e.pouvoir = true;
        if (p.pouvoir === 'eclipse' && d < 165 && chance < 0.03 + adresse * 0.12) {
          // S'éclipser vers le centre plutôt que dans un mur
          const cx = L / 2 - f.x - ux * 300, cy = H / 2 - f.y - uy * 300, n = Math.hypot(cx, cy) || 1;
          e.x = cx / n; e.y = cy / n; e.pouvoir = true; return e;
        }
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

  return { L, H, MARGE, PAS, PILIERS, MORT_SUBITE, PIECES, PARTIE, VALEURS, CHAMPS, ORIGINE, regler, reglages, appliquer, creer, avancer, zone, creerOrdi, borne };
})();
if (typeof module !== 'undefined') module.exports = Jeu;
