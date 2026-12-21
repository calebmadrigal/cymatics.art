// Publish icon URLs as well as inline icons, for hosting and offline downloads.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
fs.mkdirSync(path.join(dist, 'images'), { recursive: true });
for (const directory of [dist, path.join(dist, 'images')]) fs.rmSync(path.join(directory, '.DS_Store'), { force: true });
for (const name of fs.readdirSync(path.join(root, 'images'))) {
    if (!/^(favicon(?:-\d+x\d+\.png|\.ico)|apple-touch-icon\.png|android-chrome-\d+x\d+\.png)$/.test(name)) continue;
    fs.copyFileSync(path.join(root, 'images', name), path.join(dist, 'images', name));
    fs.copyFileSync(path.join(root, 'images', name), path.join(dist, name));
}
// Keep the conventional PNG URL on the chosen artwork too; preserve both input files.
for (const target of [path.join(dist, 'favicon.png'), path.join(dist, 'images', 'favicon.png')]) {
    fs.copyFileSync(path.join(root, 'images', 'favicon_wb.png'), target);
}
fs.copyFileSync(path.join(dist, 'index.html'), path.join(dist, 'Cymatics.art.html'));
fs.copyFileSync(path.join(root, '_redirects'), path.join(dist, '_redirects'));
// Installable hosting companions; the app itself remains one inline HTML file.
fs.copyFileSync(path.join(root, 'src/manifest.webmanifest'), path.join(dist, 'manifest.webmanifest'));
fs.copyFileSync(path.join(root, '_headers'), path.join(dist, '_headers'));
const { createHash } = require('node:crypto');
const hash = createHash('sha256');
for (const name of ['index.html', 'manifest.webmanifest', 'android-chrome-192x192.png', 'android-chrome-512x512.png', 'apple-touch-icon.png']) hash.update(fs.readFileSync(path.join(dist, name)));
const worker = fs.readFileSync(path.join(root, 'src/service-worker.js'), 'utf8');
hash.update(worker);
fs.writeFileSync(path.join(dist, 'service-worker.js'), worker.replace('__BUILD_REVISION__', hash.digest('hex')));
require('./check-build.cjs');
