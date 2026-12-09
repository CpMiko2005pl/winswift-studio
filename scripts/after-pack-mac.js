// electron-builder afterPack (macOS): sign the app ad hoc.
// There is no Apple Developer ID, so the app can't be notarized. Apple silicon still refuses to start code
// without any signature, and electron-builder's changes (Info.plist, icon, renamed binary) break Electron's own
// one, so the whole bundle is re-signed with the ad-hoc identity "-".
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
};
