const fs = require('node:fs');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
for (const [app, file] of [
  ['boost', 'Donut-Boost-macOS.dmg'],
  ['convert', 'Install-Donut-macOS.dmg'],
  ['island', 'Donut-Island-macOS.pkg']
]) {
  const feed = JSON.parse(fs.readFileSync('_site/' + app + '-macos.json', 'utf8'));
  assert.match(feed.version, /^\d+\.\d+\.\d+$/);
  assert.equal(createHash('sha256').update(fs.readFileSync('_site/' + file)).digest('hex'), feed.sha256);
  for (const path of ['_site/' + app + '.html', '_site/' + app + '/index.html']) {
    const page = fs.readFileSync(path, 'utf8');
    const href = 'href="' + file + '?v=' + feed.sha256 + '"';
    const result = page.replace(/href="[^"]*?(?:Donut-Boost-macOS\.dmg|Install-Donut-macOS\.dmg|Donut-Island-macOS\.pkg)(?:\?[^"]*)?"/, href);
    assert.ok(result.includes(href), path);
    fs.writeFileSync(path, result);
  }
}
