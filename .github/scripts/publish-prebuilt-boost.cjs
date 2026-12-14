const fs = require('node:fs');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const root = '_site/';
const read = file => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const write = (file, text) => fs.writeFileSync(root + file, text);
const checksum = file => createHash('sha256').update(fs.readFileSync(root + file)).digest('hex');

const manifest = JSON.parse(read('Website/boost-version.json'));
const version = manifest.latestVersion;
assert.match(version, /^\d+\.\d+\.\d+\.\d+$/);
assert.ok(fs.existsSync(root + 'Donut-Boost-macOS.dmg'));
const installer = 'Install Donut Boost.exe';
const extension = 'Donut Boost Chrome Extension.zip';
const update = 'updates/' + version;
fs.mkdirSync(root + 'launcher', { recursive: true });
fs.mkdirSync(root + update, { recursive: true });
for (const file of [installer, extension, 'donut-ai.js', 'boost.css', 'hub.css', 'launcher.css', 'launcher-logo.webp', 'launcher-thumbnail.webp']) {
  fs.copyFileSync('Website/' + file, root + file);
}
assert.equal(checksum(installer), manifest.installerSha256.toLowerCase());
fs.copyFileSync(root + installer, root + update + '/' + installer);
manifest.downloadUrl = 'https://user-cariv.github.io/Donut-Studio/' + update + '/' + encodeURIComponent(installer);
manifest.extensionVersion = JSON.parse(read('Windows/Donut Boost/browser-extension/chrome/manifest.json')).version;
manifest.extensionSha256 = checksum(extension);
write('boost-version.json', JSON.stringify(manifest, null, 2));
fs.rmSync(root + 'boost-pricing.js', { force: true });

for (const file of ['index.html', 'launcher.html', 'launcher/index.html', 'boost.html', 'boost/index.html']) {
  let page = read('Website/' + file);
  if (file.startsWith('boost')) {
    const mac = read(root + file).match(/<li>\s*<a class="product-download-row" href="Donut-Boost-macOS\.dmg[^"]*" download>[^]*?<\/li>/);
    assert.ok(mac, 'Existing macOS link is missing');
    page = page.replace(/<li [^>]*data-boost-macos-download>[^]*?<\/li>/, () => mac[0])
      .replace('href="Install%20Donut%20Boost.exe"', 'href="' + update + '/Install%20Donut%20Boost.exe"');
    assert.ok(page.includes(update + '/') && page.includes(mac[0]) && !page.includes('boost-pricing'));
    assert.ok(page.includes('Extension.zip?v=' + manifest.extensionVersion));
  }
  write(file, page);
}
for (const file of fs.readdirSync(root, { recursive: true }).filter(name => name.endsWith('.html'))) {
  const page = read(root + file);
  if (page.includes('donut-ai.js?v=')) write(file, page.replace(/donut-ai\.js\?v=\d+/g, 'donut-ai.js?v=10'));
}
assert.ok(read(root + 'index.html').includes('href="launcher/"'));
assert.equal(read(root + 'launcher/index.html').match(/<span class="product-download-status">Coming soon<\/span>/g).length, 2);
