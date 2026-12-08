#!/usr/bin/env bash
# Run as a desktop user after installing the .deb on a clean Ubuntu 24.04 amd64 image.
set -euo pipefail
test "$(dpkg --print-architecture)" = amd64
test "$(dpkg-query -W -f='${Status}' winswift-studio-linux)" = 'install ok installed'
profile=$(mktemp -d)
trap 'rm -rf -- "$profile"' EXIT
export XDG_CONFIG_HOME="$profile/config" XDG_DATA_HOME="$profile/data" XDG_CACHE_HOME="$profile/cache"
export SWIFTCODE_DEBUG=1
export SWIFTCODE_SCRIPT="$(cat <<'JS'
(async () => {
  try {
    const license = await api.licenseState();
    if (license.dev || license.status !== 'new') throw Error('Expected fresh packaged activation');
    if (await api.build({action:'build'})) throw Error('Activation gate did not block build');
    console.log('PASS PACKAGED ' + await api.version());
  } catch (e) { console.error(e.stack); }
  finally { await api.testQuit(); }
})()
JS
)"
timeout 120s winswift-studio-linux --disable-gpu 2>&1 | tee "$profile/run.log"
grep -q 'PASS PACKAGED' "$profile/run.log"
test -d "$XDG_DATA_HOME/winswift-studio-linux/license"
test -d "$XDG_CONFIG_HOME/winswift-studio-linux"
test -d "$XDG_CACHE_HOME/winswift-studio-linux"
