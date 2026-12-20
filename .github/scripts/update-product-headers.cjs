const fs = require('node:fs');
const assert = require('node:assert/strict');
// Keep both Windows download links and the updater on the same release.
const feed = JSON.parse(fs.readFileSync('Website/convert-windows.json', 'utf8'));
assert.match(feed.version, /^\d+\.\d+\.\d+$/);
assert.match(feed.sha256, /^[a-f0-9]{64}$/i);
const windowsURL = 'https://github.com/user-cariv/Donut-Studio/releases/download/windows-v' +
  feed.version + '/Install-Donut-Convert.exe';
assert.ok(fs.readFileSync('Website/convert.html', 'utf8').includes(windowsURL));
for (const file of ['_site/convert.html', '_site/convert/index.html']) {
  const html = fs.readFileSync(file, 'utf8').replace(
    /https:\/\/github\.com\/user-cariv\/Donut-Studio\/releases\/download\/windows-v[\d.]+\/Install-Donut-Convert\.exe/,
    windowsURL);
  assert.ok(html.includes(windowsURL), file);
  fs.writeFileSync(file, html);
}
fs.copyFileSync('Website/convert-windows.json', '_site/convert-windows.json');
// Attendance ships as a web app. Keep both entry points and the offline shell in sync.
for (const file of ['attendance.html', 'attendance/index.html', 'attendance.js', 'attendance.css', 'attendance-desktop.css', 'attendance-sw.js']) {
  fs.copyFileSync('Website/' + file, '_site/' + file);
}
const headerLogo = /(<header\b[^]*?<img src=")([^"]+)"/;
for (const product of ['launcher', 'boost', 'ad-blocker', 'convert', 'island', 'attendance']) {
  const source = fs.readFileSync('Website/' + product + '.html', 'utf8');
  const icon = source.match(headerLogo)[2];
  assert.ok(icon.includes(product) && fs.existsSync('_site/' + icon.split('?')[0]), icon);
  // Preserve the release-specific download links in the deployed HTML.
  for (const path of [product + '.html', product + '/index.html']) {
    const file = '_site/' + path;
    const html = fs.readFileSync(file, 'utf8');
    const old = html.match(headerLogo)[2];
    if (old === icon) continue;
    assert.equal(old, 'donut-home-logo.svg?v=1');
    fs.writeFileSync(file, html.replace(headerLogo, (_, prefix) => prefix + icon + '"'));
  }
}

// The macOS launcher refreshes game profiles independently of installer releases.
const profiles = JSON.parse(fs.readFileSync('Website/launcher-profiles.json', 'utf8'));
assert.ok(Array.isArray(profiles) && profiles.length);
for (const entry of profiles) {
  assert.ok(entry.id || entry.titleContains);
  assert.ok(['automatic', 'wine', 'dxmt', 'd3dmetal', 'voileLinux'].includes(entry.backend));
  assert.ok(['none', 'linuxSupported', 'windowsKernelBlocked'].includes(entry.antiCheat));
  assert.ok(['msync', 'esync', 'off'].includes(entry.sync));
  assert.ok(Object.keys(entry.environment).every(key => key === 'DMN_RESIDENCY_SET' && entry.environment[key] === '0'));
}
fs.copyFileSync('Website/launcher-profiles.json', '_site/launcher-profiles.json');
