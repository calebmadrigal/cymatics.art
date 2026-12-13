const fs = require('node:fs');
const html = fs.readFileSync('dist/index.html', 'utf8');
if (/<script[^>]+src\s*=/i.test(html) || /<link[^>]+(?:stylesheet|modulepreload)/i.test(html) || /@import\s*["']/i.test(html)) {
    throw new Error('Build must inline all scripts and styles.');
}
if (!html.includes('Cymatics.art') || !html.includes('savedConfig')) throw new Error('Incomplete build.');
console.log(`Verified self-contained HTML (${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB).`);

const manifest = JSON.parse(fs.readFileSync('dist/manifest.webmanifest', 'utf8'));
if (manifest.name !== 'Cymatics.art' || manifest.display !== 'standalone' || manifest.start_url !== './' || manifest.scope !== './') throw new Error('Invalid PWA manifest.');
for (const icon of manifest.icons) {
    const png = fs.readFileSync('dist/' + icon.src);
    if (`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}` !== icon.sizes) throw new Error('PWA icon dimensions do not match the manifest.');
}
if (fs.readFileSync('dist/service-worker.js', 'utf8').includes('__BUILD_REVISION__')) throw new Error('Missing PWA build revision.');
console.log('Verified PWA manifest, icons, and versioned offline worker.');
