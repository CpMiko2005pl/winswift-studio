#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(dpkg --print-architecture) == amd64 && $(uname -m) == x86_64 ]]
name=winswift-studio-linux
version=$(node -p "require('./package.json').version")
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
base=$root/opt/$name
app=$base/resources/app
mkdir -p "$app"/{build,node_modules} "$root"/{DEBIAN,usr/bin,usr/share/applications,usr/share/pixmaps} dist
cp -a node_modules/electron/dist/. "$base/"
rm -f "$base/resources/default_app.asar"
mv "$base/electron" "$base/$name"
chmod 4755 "$base/chrome-sandbox"
cp *.js package.json LICENSE "$app/"
cp -r src runtime "$app/"
cp build/icon.png "$app/build/"
"${CC:-cc}" -O2 -Wall -Wextra runtime/debug-launch.c -o "$app/build/debug-launch"
for spec in 'monaco-editor min' 'lucide-static icons' '@fontsource/inter files'; do
  read -r dep assets <<< "$spec"
  dest="$app/node_modules/$dep"
  mkdir -p "$dest"
  cp -r "node_modules/$dep/$assets" "$dest/"
  cp "node_modules/$dep/"{LICENSE,package.json} "$dest/"
done
cp node_modules/@fontsource/inter/*.css "$app/node_modules/@fontsource/inter/"
ln -s "/opt/$name/$name" "$root/usr/bin/$name"
cp build/icon.png "$root/usr/share/pixmaps/$name.png"
cat > "$root/usr/share/applications/local.winswift.studio.linux.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=WinSwift Studio for Linux
Exec=$name %f
Icon=$name
Categories=Development;IDE;
Terminal=false
EOF
cat > "$root/DEBIAN/control" <<EOF
Package: $name
Version: $version
Architecture: amd64
Maintainer: WinSwift Studio <maintainer@localhost>
Section: devel
Priority: optional
Depends: libgtk-3-0t64, libnss3, libasound2t64, libgbm1, libxtst6, libxss1, libdrm2, libxkbcommon0, libx11-xcb1, libatk-bridge2.0-0t64, libsecret-1-0, ca-certificates
Recommends: git, gnome-keyring, pkexec, binutils, gnupg2, libc6-dev, libcurl4-openssl-dev, libedit2, libgcc-13-dev, libncurses-dev, libpython3-dev, libsqlite3-0, libstdc++-13-dev, libxml2-dev, libz3-dev, pkg-config, tzdata, unzip, zlib1g-dev
Description: Swift and SwiftUI development studio for Ubuntu
 The recommended packages are what the official Swift toolchain needs; on first start
 the studio downloads Swift from swift.org into the user's data folder, with progress.
EOF
deb="dist/${name}_${version}_amd64.deb"
dpkg-deb --root-owner-group -Zzstd -z3 --build "$root" "$deb"
# WINSWIFT_NOTES / WINSWIFT_NOTES_EN: files with the changelog shown in the update sheet; WINSWIFT_LABEL=unstable marks a test version
node - "$deb" "$version" <<'JS'
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [file, version] = process.argv.slice(2);
const url = 'https://winswift.tacticalops.fun/linux/amd64/' + path.basename(file);
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const text = v => (v && fs.existsSync(v) ? fs.readFileSync(v, 'utf8').trim() : undefined);
const label = /^[a-z]{1,16}$/.test(process.env.WINSWIFT_LABEL || '') ? process.env.WINSWIFT_LABEL : undefined;
fs.writeFileSync('dist/update.json', JSON.stringify({ channel: 'linux-amd64', version, url, sha256, label,
  notes: text(process.env.WINSWIFT_NOTES), notes_en: text(process.env.WINSWIFT_NOTES_EN) }, null, 2) + '\n');
JS
