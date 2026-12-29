// Elenco dei primi segmenti di indirizzo che esistono nel sito, letto dalle cartelle al momento
// della build (next.config.js) e usato dal middleware. Non va aggiornato a mano: una sezione
// nuova compare da sola e, se non è tra quelle pubbliche, richiede il login.
const fs = require('fs');
const path = require('path');

// File speciali in app/ che hanno un proprio indirizzo.
const METADATA = {
  robots: 'robots.txt', sitemap: 'sitemap.xml', manifest: 'manifest.webmanifest',
  icon: 'icon', 'apple-icon': 'apple-icon', 'opengraph-image': 'opengraph-image', 'twitter-image': 'twitter-image',
};

function fromApp(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const { name } = entry;
    if (!entry.isDirectory()) {
      const { name: base, ext } = path.parse(name);
      const route = METADATA[base];
      if (!route) return [];
      // icone e immagini statiche mantengono l'estensione
      return ['.ts', '.tsx', '.js', '.jsx'].includes(ext) ? [route] : [name];
    }
    if (name.startsWith('_')) return []; // cartelle private
    if (name.startsWith('(') || name.startsWith('@')) return fromApp(path.join(dir, name));
    return [name];
  });
}

function appSections(root) {
  return [...new Set([...fromApp(path.join(root, 'app')), ...fs.readdirSync(path.join(root, 'public'))])].sort();
}

module.exports = { appSections };
