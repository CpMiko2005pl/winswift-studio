#!/usr/bin/env bash
# macOS end-to-end test of the real IDE (Electron): open an Xcode project, SourceKit-LSP diagnostics in Monaco,
# build and run a SwiftUI preview in the simulator window, tap a button, Stop. Screenshots go to $SHOTS.
# Run from a source checkout after `npm ci` and building build/debug-launch.
set -euo pipefail
cd "$(dirname "$0")/.."
# real path: /var/folders is a symlink to /private/var/folders and SourceKit reports real paths
project=$(cd "$(mktemp -d)" && pwd -P)
scratch=$(mktemp -d)
export WINSWIFT_TEST_DIR="${WINSWIFT_TEST_DIR:-$scratch}"
export SHOTS="${SHOTS:-$WINSWIFT_TEST_DIR/shots}"
mkdir -p "$SHOTS" "$WINSWIFT_TEST_DIR"
export SWIFTCODE_DEBUG=1 SWIFTCODE_NO_EXTERNAL=1 SWIFTCODE_SHOTDIR="$SHOTS"
mkdir "$project/Demo"
cat > "$project/Demo/Licznik.swift" <<'SWIFT'
import SwiftUI
struct Licznik: View {
    @State private var count = 0
    var body: some View {
        VStack(spacing: 16) {
            Text("Value=\(count)").font(.largeTitle)
            Button("Increment") { count += 1; print("Count changed to \(count)") }
                .buttonStyle(.borderedProminent)
        }
    }
}
@main struct Demo: App { var body: some Scene { WindowGroup { Licznik() } } }
#Preview { Licznik() }
SWIFT
node -e "require('./xcodeproj').createProject(process.argv[1], 'Demo', {})" "$project"
export SWIFTCODE_SCRIPT="$(cat <<'JS'
(async () => {
  const wait = async (label, condition, limit = 600000) => {
    const start = Date.now();
    while (!condition()) {
      if (Date.now() - start > limit) throw Error(label);
      await new Promise(resolve => setTimeout(resolve, 150));
    }
  };
  const dir = SHOTS_DIR;
  try {
    await openFile(S.root + '/Demo/Licznik.swift');
    const doc = activeDoc();
    if (!doc?.path.endsWith('/Demo/Licznik.swift')) throw Error('Wrong project or document: ' + S.root);
    await new Promise(r => setTimeout(r, 1500));
    await api.testShot(dir + '/1-ide.png');
    const model = doc.model;
    const valid = model.getValue(), errors = () => LSP.diags.get(norm(doc.path)) || [];
    try { await wait('SourceKit startup', () => LSP.active, 240000); }
    catch (e) { console.log('LSP retry ' + JSON.stringify(await api.lspStart(S.root))); throw e; }
    model.setValue(valid + '\nlet broken: Int = "bad"\n');
    await wait('SourceKit diagnostic in Monaco', () => errors().some(d => /convert|cannot assign/i.test(d.message)) && monaco.editor.getModelMarkers({resource:model.uri}).length);
    await new Promise(r => setTimeout(r, 800));
    await api.testShot(dir + '/2-diagnostic.png');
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
    await new Promise(r => setTimeout(r, 1000));
    await api.testShot(dir + '/3-ide-running.png');
    await api.testShot(dir + '/4-simulator.png', 'sim');
    document.querySelector('#btn-stop').click();
    await wait('Stop', () => !S.running && !S.building);
    if (!pid) throw Error('Missing preview PID');
    console.log('PASS IDE-STOP pid=' + pid);
  } catch (e) {
    console.error('FAIL UI ' + e.stack);
    try {
      const d = activeDoc();
      console.log('DIAG doc=' + d?.path + ' norm=' + norm(d?.path || '') + ' lsp=' + LSP.active + ' pull=' + LSP.pullDiagnostics);
      console.log('DIAG keys=' + JSON.stringify([...LSP.diags.keys()]) + ' diags=' + JSON.stringify([...LSP.diags.values()].flat().map(x => x.message)).slice(0, 800));
      console.log('DIAG markers=' + monaco.editor.getModelMarkers({}).length);
    } catch (e2) { console.log('DIAG failed ' + e2); }
  }
  finally { await api.testQuit(); }
})()
JS
)"
SWIFTCODE_SCRIPT="${SWIFTCODE_SCRIPT//SHOTS_DIR/\"$SHOTS\"}"
export SWIFTCODE_SCRIPT
export SWIFTCODE_SIMSCRIPT="$(cat <<'JS'
(async () => {
  const until = async f => {
    for (let i=0; i<3000; ++i) { if (f()) return; await new Promise(r=>setTimeout(r,100)); }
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
# macOS has no `timeout`; perl's alarm kills the IDE after 15 minutes
perl -e 'alarm shift; exec @ARGV' 900 node_modules/.bin/electron . "$project/$(basename "$project").xcodeproj" 2>&1 | tee "$log" || true
grep -q 'PASS MONACO-LSP' "$log"
grep -q 'PASS SIM-STATE' "$log"
pid=$(sed -n 's/.*PASS IDE-STOP pid=\([0-9][0-9]*\).*/\1/p' "$log")
test -n "$pid"
if kill -0 "$pid" 2>/dev/null; then echo 'Preview is still running' >&2; exit 1; fi
echo "macOS UI test passed"
