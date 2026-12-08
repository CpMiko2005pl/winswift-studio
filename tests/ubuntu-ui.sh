#!/usr/bin/env bash
# Run as a desktop user from a Linux source checkout with npm ci completed.
set -euo pipefail
cd "$(dirname "$0")/.."
project=$(mktemp -d)
scratch=$(mktemp -d)
export WINSWIFT_TEST_DIR="${WINSWIFT_TEST_DIR:-$scratch}"
export XDG_CACHE_HOME="$WINSWIFT_TEST_DIR/cache" XDG_CONFIG_HOME="$WINSWIFT_TEST_DIR/config" XDG_DATA_HOME="$WINSWIFT_TEST_DIR/share"
trap 'rm -rf -- "$project" "$scratch"' EXIT
export SWIFTCODE_DEBUG=1
mkdir "$project/Demo"
cat > "$project/Demo/Licznik.swift" <<'SWIFT'
import SwiftUI
struct Licznik: View {
    @State private var count = 0
    var body: some View {
        VStack {
            Text("Value=\(count)")
            Button("Increment") { count += 1; print("Count changed to \(count)") }
        }
    }
}
@main struct Demo: App { var body: some Scene { WindowGroup { Licznik() } } }
#Preview { Licznik() }
SWIFT
node -e "require('./xcodeproj').createProject(process.argv[1], 'Demo', {})" "$project"
export SWIFTCODE_SCRIPT="$(cat <<'JS'
(async () => {
  const wait = async (label, condition) => {
    const start = Date.now();
    while (!condition()) {
      if (Date.now() - start > 360000) throw Error(label);
      await new Promise(resolve => setTimeout(resolve, 150));
    }
  };
  try {
    await openFile(S.root + '/Demo/Licznik.swift');
    const doc = activeDoc();
    if (!doc?.path.endsWith('/Demo/Licznik.swift')) throw Error('Wrong project or document: ' + S.root);
    const model = doc.model;
    const valid = model.getValue(), errors = () => LSP.diags.get(norm(doc.path)) || [];
    await wait('SourceKit startup', () => LSP.active);
    model.setValue(valid + '\nlet broken: Int = "bad"\n');
    await wait('SourceKit diagnostic in Monaco', () => errors().some(d => /convert|cannot assign/i.test(d.message)) && monaco.editor.getModelMarkers({resource:model.uri}).length);
    console.log('PASS MONACO-LSP');
    model.setValue(valid + '\n// Edited in Monaco\n');
    await wait('diagnostics after correction', () => LSP.diags.has(norm(doc.path)) && errors().every(d => d.severity !== 'error'));
    let clicked = false, pid;
    api.on('build:event', ev => {
      if (ev.type === 'running') pid = ev.pid;
      if ((ev.text || '').includes('Count changed to 2')) clicked = true;
    });
    await runAction('run', { preview: { file: doc.path, index: 0 }, noDebug: true });
    await wait('simulator click', () => clicked);
    document.querySelector('#btn-stop').click();
    await wait('Stop', () => !S.running && !S.building);
    if (!pid) throw Error('Missing preview PID');
    console.log('PASS IDE-STOP pid=' + pid);
  } catch (e) { console.error('FAIL UI ' + e.stack); }
  finally { await api.testQuit(); }
})()
JS
)"
export SWIFTCODE_SIMSCRIPT="$(cat <<'JS'
(async () => {
  const until = async f => {
    for (let i=0; i<500; ++i) { if (f()) return; await new Promise(r=>setTimeout(r,100)); }
    throw Error('Simulator view timed out');
  };
  const button = () => [...document.querySelectorAll('.button')].find(el => el.textContent.includes('Increment'));
  await until(() => document.body.textContent.includes('Value=0') && button());
  button().click();
  await until(() => document.body.textContent.includes('Value=1'));
  console.log('PASS SIM-STATE');
  button().click();
})()
JS
)"
log="$WINSWIFT_TEST_DIR/ui.log"
timeout 900s node_modules/electron/dist/electron --disable-gpu . "$project/$(basename "$project").xcodeproj" 2>&1 | tee "$log"
grep -q 'PASS SIM-STATE' "$log"
pid=$(sed -n 's/.*PASS IDE-STOP pid=\([0-9][0-9]*\).*/\1/p' "$log")
test -n "$pid"
if kill -0 "$pid" 2>/dev/null; then echo 'Preview is still running' >&2; exit 1; fi
