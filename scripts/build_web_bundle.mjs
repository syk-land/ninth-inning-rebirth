import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const items = [
  'index.html',
  'guide.html',
  'manifest.webmanifest',
  'favicon.ico',
  'apple-touch-icon.png',
  'sw.js',
  'syk-pulse.js',
  'src',
  'styles',
  'assets',
  'icons',
];

for (const name of items) {
  const srcPath = path.join(root, name);
  if (!fs.existsSync(srcPath)) continue;
  fs.cpSync(srcPath, path.join(out, name), {
    recursive: true,
    filter: (p) => !p.endsWith('promo.gif'),
  });
}
console.log('Built www/ bundle cleanly.');
