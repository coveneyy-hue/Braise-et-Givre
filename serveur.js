// node serveur.js : sert le jeu sur le réseau de la maison, sans rien installer
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const PORT = Number(process.env.PORT) || 8123;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const FICHIERS = ['index.html', 'manette.html', 'jeu.js', 'plateau.js', 'dessin.js', 'audio.js', 'reglages.js', 'journal.js', 'tv.js', 'manette.js'];
const adresses = () => Object.values(os.networkInterfaces()).flat()
  .filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254'))
  .map(a => a.address).sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.'));

http.createServer((q, r) => {
  const nom = q.url.split('?')[0].slice(1) || 'index.html';
  r.setHeader('Cache-Control', 'no-store');
  if (nom === 'adresse.json') { r.setHeader('Content-Type', 'application/json'); return r.end(JSON.stringify(adresses())); }
  if (!FICHIERS.includes(nom)) { r.statusCode = 404; return r.end('Introuvable'); }
  r.setHeader('Content-Type', TYPES[path.extname(nom)] + '; charset=utf-8');
  fs.createReadStream(path.join(__dirname, nom)).pipe(r);
}).listen(PORT, () => {
  console.log(`Sur cet ordinateur : http://localhost:${PORT}`);
  adresses().forEach(a => console.log(`Sur le réseau :      http://${a}:${PORT}`));
});
