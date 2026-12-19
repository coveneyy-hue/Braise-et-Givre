// Panneau de réglages, partagé par la TV et les cellulaires.
// envoyer reçoit { t: 'reglage', type, cle, v }, { t: 'reglageRAZ' } ou { t: 'volume', cle, v }
const Reglages = (() => {
  const CSS = `
.reglages { position: fixed; inset: 0; z-index: 5; overflow-y: auto; background: #1b1526; color: #f4eee4; padding: max(16px, env(safe-area-inset-top)) 16px 24px; -webkit-overflow-scrolling: touch; }
.reglages[hidden] { display: none; }
.reglages header { display: flex; gap: 10px; align-items: center; max-width: 1200px; margin: 0 auto 14px; flex-wrap: wrap; }
.reglages h2 { flex: 1; font-size: 24px; min-width: 130px; text-align: left; }
.reglages button { font: inherit; font-weight: bold; color: inherit; background: #3b3050; border: 2px solid #6a5c86; border-radius: 8px; min-height: 44px; min-width: 44px; padding: 4px 12px; cursor: pointer; }
.reglages .grille { display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 12px; max-width: 1200px; margin: auto; }
.reglages section { background: #2b2338; padding: 12px; border-radius: 8px; }
.reglages h3 { font-size: 19px; margin-bottom: 8px; text-align: left; }
.reglages .ligne { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: 16px; }
.reglages .ligne span { flex: 1; text-align: left; }
.reglages .ligne b { width: 3em; text-align: center; font-variant-numeric: tabular-nums; }
.reglages .ligne.change b { color: #ffd24c; }`;
  const elem = (nom, texte, parent) => { const e = document.createElement(nom); if (texte) e.textContent = texte; if (parent) parent.append(e); return e; };

  function creer(envoyer) {
    elem('style', CSS, document.head);
    const racine = elem('div', '', document.body); racine.className = 'reglages'; racine.hidden = true;
    const tete = elem('header', '', racine);
    elem('h2', 'Réglages', tete);
    elem('button', 'Valeurs conseillées', tete).onclick = () => envoyer({ t: 'reglageRAZ' });
    elem('button', 'Fermer', tete).onclick = () => { racine.hidden = true; };
    const grille = elem('div', '', racine); grille.className = 'grille';
    const lignes = [];
    let volumes = { musique: 5, effets: 7 };

    function ligne(bloc, nom, min, max, pas, lire, origine, changer) {
      const l = elem('div', '', bloc); l.className = 'ligne';
      elem('span', nom, l);
      const bouton = (signe, sens) => {
        const b = elem('button', signe, l);
        b.setAttribute('aria-label', `${nom} ${sens < 0 ? 'moins' : 'plus'}`);
        b.onclick = () => changer(Math.max(min, Math.min(max, Math.round((lire() + sens * pas) * 100) / 100)));
      };
      bouton('−', -1);
      const v = elem('b', '', l);
      bouton('+', 1);
      lignes.push(() => { v.textContent = String(lire()).replace('.', ','); l.classList.toggle('change', lire() !== origine); });
    }
    const sons = elem('section', '', grille);
    elem('h3', 'Volume', sons);
    ligne(sons, 'Musique', 0, 10, 1, () => volumes.musique, 5, v => envoyer({ t: 'volume', cle: 'musique', v }));
    ligne(sons, 'Effets', 0, 10, 1, () => volumes.effets, 7, v => envoyer({ t: 'volume', cle: 'effets', v }));
    for (const [type, champs] of Object.entries(Jeu.CHAMPS)) {
      const s = elem('section', '', grille);
      elem('h3', Jeu.VALEURS[type].nom, s);
      for (const [cle, nom, min, max, pas] of champs) ligne(s, nom, min, max, pas, () => Jeu.VALEURS[type][cle], Jeu.ORIGINE[type][cle], v => envoyer({ t: 'reglage', type, cle, v }));
    }
    const maj = v => { if (v) volumes = v; lignes.forEach(f => f()); };
    maj();
    return { maj, ouvrir: () => { maj(); racine.hidden = false; }, fermer: () => { racine.hidden = true; }, get ouvert() { return !racine.hidden; } };
  }
  return { creer };
})();
