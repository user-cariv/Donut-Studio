#!/bin/bash
set -euo pipefail
trap 'echo "::error::Mac $1 failed at line $LINENO"' ERR
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
site=https://user-cariv.github.io/Donut-Studio
old=https://github.com/user-cariv/Donut-Studio/releases/download/v1.0.16
cd "$(mktemp -d "$RUNNER_TEMP/donut.XXXXXXXX")"
case "$1" in
  convert) name=Donut; file=Install-Donut-macOS.dmg; prior=66C61C686096EDEFAE4DD66D107CD98EFD9F7BA32A5EA046A23E9D2C942DC7C6 ;;
  island) name="Donut Island"; file=Donut-Island-macOS.pkg; prior=CA603C38E3E9DF74AB017D8B4964FA5D08FBC55FDF332D42344F9DE067D033B5 ;;
  boost) name="Donut Boost"; file=Donut-Boost-macOS.dmg ;;
  blocker) name="Donut AdBlocker"; file=blocker.pkg ;;
  *) exit 1 ;;
esac
url="$site/$file"
feed="$site/$1-macos.json"
if [[ "$1" == blocker ]]; then feed="$site/ad-blocker/macos/update.json"; fi
curl -fsSL --retry 3 "$feed" -o feed.json
if [[ "$1" == blocker ]]; then url=$(jq -er .download feed.json); fi
version=$(jq -er .version feed.json)
hash=$(jq -er .sha256 feed.json)
if [[ -n "${CANDIDATE:-}" ]]; then
  version="$CANDIDATE_VERSION"
  hash=$(shasum -a 256 "$CANDIDATE" | awk '{print $1}')
fi
app="$PWD/Applications/$name.app"
mkdir Applications
install_copy() {
  if [[ "$3" == current && -n "${CANDIDATE:-}" ]]; then
    cp "$CANDIDATE" "$3.dmg"
  else
    curl -fsSL --retry 3 "$1" -o "$3.${file##*.}"
  fi
  echo "$2  $3.${file##*.}" | shasum -a 256 -c -
  if [[ $file == *.pkg ]]; then
    pkgutil --expand-full "$3.pkg" "$3"
    source=$(find "$3" -name "$name.app" -type d -print -quit)
  else
    hdiutil verify "$3.dmg"
    mkdir "$3"
    hdiutil attach "$3.dmg" -nobrowse -readonly -mountpoint "$PWD/$3"
    source="$3/$name.app"
  fi
  test -d "$source/Contents"
  if [[ -d "$app" ]]; then mv "$app" "$PWD/previous.app"; fi
  ditto "$source" "$app"
  if [[ $file == *.dmg ]]; then hdiutil detach "$PWD/$3"; fi
}
plist="$app/Contents/Info.plist"
if [[ -n "${prior:-}" ]]; then
  install_copy "$old/$file" "$prior" old
else
  install_copy "$url" "$hash" old
fi
id=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$plist")
defaults write "$id" DonutUpgradeTest -string preserved
install_copy "$url" "$hash" current
codesign --verify --deep --strict "$app"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$plist")" = "$id"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$plist")" = "$version"
if ! spctl --assess --type execute "$app"; then echo "::warning::$name lacks Gatekeeper approval"; fi
exe=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$plist")
"$app/Contents/MacOS/$exe" >app.log 2>&1 &
pid=$!
sleep 8
kill -0 "$pid" || { head -5 app.log; echo "::error::$name exited during launch"; exit 1; }
test "$(defaults read "$id" DonutUpgradeTest)" = preserved
kill "$pid"
echo "::notice::$name $version launch and preference probe passed"
