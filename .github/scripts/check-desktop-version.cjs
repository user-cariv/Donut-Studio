const fs = require("node:fs");
const assert = require("node:assert/strict");

function check(file, pattern) {
  const matches = [...fs.readFileSync(file, "utf8").matchAll(pattern)];
  assert.ok(matches.length, "No version found in " + file);
  for (const match of matches) assert.equal(match[1], version, file);
}

let version = fs.readFileSync("windows-version.txt", "utf8").trim();
assert.match(version, /^\d+\.\d+\.\d+$/);
check("Windows/Donut Island/WinIsland.csproj", /<Version>([^<]+)<\/Version>/g);
check("Windows/Donut Island/installer.iss", /#define (?:My)?AppVersion "([^"]+)"/g);
const windowsVersion = version;
version = fs.readFileSync("Windows/Donut Boost/DonutBoost.csproj", "utf8").match(/<Version>([0-9]+[.][0-9]+[.][0-9]+)<\/Version>/)[1];
check("Windows/Donut Boost/installer.iss", /#define MyAppVersion "([^"]+)"/g);
console.log("Boost Windows " + version);
const convertVersion = fs.readFileSync("Windows/Donut/Donut.csproj", "utf8").match(/<Version>([0-9]+[.][0-9]+[.][0-9]+)<\/Version>/)[1];
version = convertVersion;
check("Windows/Donut/installer.iss", /#define MyAppVersion "([^"]+)"/g);
console.log("Convert Windows " + convertVersion);
version = fs.readFileSync("AdBlocker/Windows/DonutBlocker/DonutBlocker.csproj", "utf8").match(/<Version>([0-9]+[.][0-9]+[.][0-9]+)<\/Version>/)[1];
check("AdBlocker/Windows/installer.iss", /#define AppVersion "([^"]+)"/g);
console.log("Blocker Windows " + version);
version = fs.readFileSync("desktop-version.txt", "utf8").trim();
assert.match(version, /^\d+\.\d+\.\d+$/);
for (const file of ["Mac OS/Donut/Info.plist", "Mac OS/Donut Boost/Info.plist", "Donut Island/build.sh"])
  check(file, /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/g);
check("AdBlocker/MacOS/build.sh", /^version=([\d.]+)$/gm);
check("Mac OS/Donut/Donut.xcodeproj/project.pbxproj", /MARKETING_VERSION = ([\d.]+);/g);
const tag = process.argv[2] || (process.env.GITHUB_REF_TYPE === "tag" && process.env.GITHUB_REF_NAME);
if (tag) assert.equal(tag.replace(/^(?:windows-|island-)?v/, ""), tag.startsWith("windows-") ? convertVersion : tag.startsWith("island-") ? windowsVersion : version, "Release tag");
console.log("Windows " + windowsVersion + ", macOS " + version);
