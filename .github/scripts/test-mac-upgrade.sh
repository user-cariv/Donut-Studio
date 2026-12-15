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
app="/Applications/$name.app"
test ! -e "$app"
plist="$app/Contents/Info.plist"
install_copy() {
  local package="$PWD/$3.${file##*.}"
  if [[ "$3" == old && -n "${BASELINE:-}" ]]; then
    cp "$BASELINE" "$package"
  else
    curl -fsSL --retry 3 "$1" -o "$package"
    echo "$2  $package" | shasum -a 256 -c -
  fi
  if [[ $file == *.pkg ]]; then
    sudo /usr/sbin/installer -pkg "$package" -target /
  else
    hdiutil verify "$package"
    mkdir "$3"
    hdiutil attach "$package" -nobrowse -readonly -mountpoint "$PWD/$3"
    test -d "$3/$name.app/Contents"
    if [[ -d "$app" ]]; then sudo mv "$app" "$PWD/previous.app"; fi
    sudo ditto "$3/$name.app" "$app"
    hdiutil detach "$PWD/$3"
  fi
  test -d "$app/Contents/MacOS"
}
install_copy "$old/$file" "${prior:-}" old
id=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$plist")
before=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$plist")
defaults write "$id" DonutUpgradeTest -string preserved
install_copy "$url" "$hash" current
codesign --verify --deep --strict "$app"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$plist")" = "$id"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$plist")" = "$version"
python3 -c 'import sys; assert tuple(map(int,sys.argv[1].split("."))) < tuple(map(int,sys.argv[2].split(".")))' "$before" "$version"
exe=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$plist")
binary="$app/Contents/MacOS/$exe"
first=""
for launch in 1 2; do
  open -n "$app"
  sleep 8
  pid=$(pgrep -fx "$binary" || pgrep -f "^$binary " || true)
  [[ "$pid" =~ ^[0-9]+$ && "$pid" != "$first" ]] || { echo "::error::Launch $launch failed for $name"; exit 1; }
  test "$(defaults read "$id" DonutUpgradeTest)" = preserved
  kill -TERM "$pid"
  for i in {1..15}; do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  if kill -0 "$pid" 2>/dev/null; then exit 1; fi
  first="$pid"
done
echo "INSTALLED_APP=$app" >> "$GITHUB_ENV"
echo "PACKAGE=$PWD/current.${file##*.}" >> "$GITHUB_ENV"
echo "::notice::$name $before to $version - installed and reopened, preferences preserved"
