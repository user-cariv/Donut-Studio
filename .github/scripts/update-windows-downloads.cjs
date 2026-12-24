const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const read = file => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const version = read('Windows/Donut Boost/DonutBoost.csproj').match(/<Version>([0-9.]+)/)[1];
assert.match(version, /^\d+\.\d+\.\d+$/);
const copy = file => {
  const target = path.join('preserved', file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join('_site', file), target);
};
const boost = 'updates/' + version + '/Install Donut Boost.exe';
const convertVersion = read('Windows/Donut/Donut.csproj').match(/<Version>([0-9]+[.][0-9]+[.][0-9]+)<\/Version>/)[1];
const blockerVersion = JSON.parse(read('_site/ad-blocker/windows/update.json')).version;
assert.match(blockerVersion, /^\d+\.\d+\.\d+$/);
const blocker = 'ad-blocker/windows/' + blockerVersion + '/Install Donut Blocker.exe';
for (const [manifest, installer] of [
  ['boost-version.json', boost],
  ['ad-blocker/windows/update.json', blocker],
  ['convert-windows.json', null]
]) {
  const feed = JSON.parse(read('_site/' + manifest));
  assert.equal(feed.latestVersion || feed.version, installer === blocker ? blockerVersion : installer === null ? convertVersion : version);
  if (installer) {
    const digest = crypto.createHash('sha256').update(fs.readFileSync('_site/' + installer)).digest('hex');
    assert.equal(digest, (feed.installerSha256 || feed.sha256).toLowerCase());
    assert.ok(decodeURIComponent(feed.downloadUrl || feed.download).endsWith('/' + installer));
    copy(installer);
  }
  copy(manifest);
}
const extensionVersion = JSON.parse(read('AdBlocker/Extension/manifest.json')).version;
assert.match(extensionVersion, /^\d+\.\d+\.\d+$/);
const extension = 'ad-blocker/extension/donut-adblocker-' + extensionVersion + '.zip';
const extensionFeed = JSON.parse(read('_site/ad-blocker/extension/update.json'));
assert.equal(extensionFeed.version, extensionVersion);
assert.ok(extensionFeed.download.endsWith('/' + extension));
assert.equal(crypto.createHash('sha256').update(fs.readFileSync('_site/' + extension)).digest('hex'), extensionFeed.sha256.toLowerCase());
copy(extension);
copy('ad-blocker/extension/update.json');
for (const file of ['Install Donut Boost.exe','Install Donut Island.exe','Install Donut Island.zip']) copy(file);
for (const [page, prefix] of [['convert','windows-v'],['boost','updates/'],['ad-blocker','ad-blocker/windows/']]) {
  const pageVersion = page === 'ad-blocker' ? blockerVersion : page === 'convert' ? convertVersion : version;
  for (const file of [page+'.html',page+'/index.html']) {
    const target = 'preserved/' + file;
    const html = read(target);
    const pattern = new RegExp(prefix + '[0-9]+[.][0-9]+[.][0-9]+/Install[^"]+[.]exe', 'g');
    let revised = html.replace(pattern, link => link.replace(/[0-9]+[.][0-9]+[.][0-9]+/, pageVersion));
    if (page === 'ad-blocker') {
      revised = revised.replace(/ad-blocker\/extension\/donut-adblocker-[0-9.]+[.]zip/g, extension);
      assert.ok(revised.includes(extension), file);
    }
    if (file.endsWith('/index.html')) assert.ok(revised.includes(prefix + pageVersion + '/Install'), file);
    if (html !== revised) fs.writeFileSync(target, revised);
  }
}