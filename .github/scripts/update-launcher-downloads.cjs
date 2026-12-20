const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const read = file => fs.readFileSync(path.join('_site', file), 'utf8').replace(/^\uFEFF/, '');
const copy = file => {
  const target = path.join('preserved', file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join('_site',file), target);
};
const windows = JSON.parse(read('launcher-version.json'));
const mac = JSON.parse(read('launcher-macos.json'));
assert.match(windows.latestVersion, /^\d+\.\d+\.\d+$/);
const installer = 'Install Donut Launcher.exe';
for (const file of [installer, 'updates/launcher/' + windows.latestVersion + '/' + installer]) {
  const sum = crypto.createHash('sha256').update(fs.readFileSync(path.join('_site',file))).digest('hex');
  assert.equal(sum,windows.installerSha256.toLowerCase());
  copy(file);
}
copy('launcher-version.json');
if (mac.latestVersion) {
  assert.match(mac.dmgSha256, /^[a-f0-9]{64}$/i);
  assert.equal(mac.signatureUrl,mac.downloadUrl+'.sig');
  assert.ok(mac.downloadUrl.startsWith('https://github.com/user-cariv/Donut-Studio/releases/download/launcher-v'+mac.latestVersion+'/'));
  assert.ok(read('launcher/index.html').includes(mac.downloadUrl));
  for (const file of ['launcher-macos.json','launcher.html','launcher/index.html']) copy(file);
}