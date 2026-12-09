// Builds the WinSwift Studio website into website/dist.
// Run with:  node_modules\electron\dist\electron.exe website\build.js
// (Electron is used for image work: PNG → WebP screenshots and the 1200×630 share images.)
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(__dirname, 'src');
const OUT = path.join(__dirname, 'dist');
const BASE = 'https://winswift.tacticalops.fun/';
const REPO = 'https://github.com/CpMiko2005pl/winswift-studio';
const SETUP = `${REPO}/releases/latest/download/WinSwift-Studio-Setup.exe`;
const ZIP = `${REPO}/releases/latest/download/WinSwift-Studio-Windows-x64.zip`;
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const TODAY = new Date().toISOString().slice(0, 10);
const setupFile = path.join(ROOT, 'dist', `WinSwift-Studio-Setup-${VERSION}.exe`);
const SIZE = fs.existsSync(setupFile) && fs.statSync(setupFile).size > 1048576 ? `${Math.round(fs.statSync(setupFile).size / 1048576)} MB` : '80 MB';
// IndexNow key (Bing, Yandex, Seznam, Naver…): kept stable between builds
const keyFile = path.join(__dirname, 'indexnow-key.txt');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, crypto.randomBytes(16).toString('hex'));
const INDEXNOW = fs.readFileSync(keyFile, 'utf8').trim();

const SHOTS = ['canvas', 'debugger', 'library', 'canvas-light', 'welcome'];

const FAQ = {
  pl: [
    ['Który instalator wybrać?', 'Na Windows 10 lub 11 x64 pobierz plik .exe. Na Ubuntu 24.04 LTS x86_64 pobierz pakiet .deb. Każda platforma ma osobną numerację wydań.'],
    ['Jak zainstalować kompilator?', 'Na Windows wybierz Install Swift… w IDE, aby zainstalować Swift i Visual Studio Build Tools. Na Ubuntu zainstaluj osobno toolchain Swift dla Linux. Wydanie Ubuntu sprawdzono ze Swift 6.2.3.'],
    ['Jak działa licencja?', 'Kod źródłowy jest dostępny na licencji MIT. Gotowe wydanie aktywujesz kluczem licencji albo tokenem 15-minutowej próby z <a href="https://xdecode.cyberscope.pl/">profilu w sklepie</a>.'],
    ['Co mogę przetestować w symulatorze?', 'Możesz uruchomić widok SwiftUI, kliknąć przycisk i obserwować zmiany stanu. Symulator obsługuje część API SwiftUI. Projekty oparte na Storyboard wymagają Xcode. Na Ubuntu znanym ograniczeniem są filtrowane zapytania SwiftData z #Predicate.'],
    ['Kiedy potrzebuję Maca?', 'Widoki obsługiwane przez WinSwift możesz edytować i testować lokalnie. Instalacja aplikacji na fizycznym iPhonie, przygotowanie pliku .ipa i publikacja w App Store wymagają Maca z Xcode.'],
    ['Jak zaktualizować lub odinstalować IDE?', 'Na Windows wybierz Help → Check for Updates…, a do odinstalowania użyj ustawień aplikacji Windows. Na Ubuntu IDE pobiera pakiet z kanału linux-amd64 i weryfikuje sumę SHA-256. Zainstaluj pobrany plik przez APT. Do odinstalowania użyj sudo apt remove winswift-studio-linux.'],
    ['Gdzie zgłosić problem?', 'Otwórz zgłoszenie w zakładce Issues repozytorium na GitHubie. Podaj system, wersję IDE i Swift oraz kroki potrzebne do odtworzenia problemu.'],
  ],
  en: [
    ['Which installer should I use?', 'Download the .exe for Windows 10 or 11 x64, or the .deb package for Ubuntu 24.04 LTS x86_64. Each platform has its own release numbers.'],
    ['How do I install the compiler?', 'On Windows, choose Install Swift… in the IDE to install Swift and Visual Studio Build Tools. On Ubuntu, install the Swift toolchain for Linux separately. The Ubuntu release was tested with Swift 6.2.3.'],
    ['How does licensing work?', 'The source code is available under the MIT license. Activate a packaged release with a license key or a 15-minute trial token from your <a href="https://xdecode.cyberscope.pl/">shop profile</a>.'],
    ['What can I test in the simulator?', 'Run a SwiftUI view, click a button and watch the state change. The simulator supports a subset of SwiftUI. Storyboard projects require Xcode. Filtered SwiftData queries using #Predicate are a known issue on Ubuntu.'],
    ['When do I need a Mac?', 'You can edit and test supported views locally. Installing your app on a physical iPhone, building an .ipa file and submitting to the App Store require a Mac with Xcode.'],
    ['How do I update or uninstall the IDE?', 'On Windows, choose Help → Check for Updates… or uninstall from Windows app settings. On Ubuntu, the IDE downloads the package from the linux-amd64 channel and verifies its SHA-256 checksum. Install the downloaded file with APT. To uninstall, run sudo apt remove winswift-studio-linux.'],
    ['Where can I report a problem?', 'Open an issue in the GitHub repository. Include your operating system, IDE and Swift versions, and the steps to reproduce the problem.'],
  ],
};

const strip = s => s.replace(/<[^>]+>/g, '');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function faqHtml(lang) {
  return FAQ[lang].map(([q, a], i) => `      <details${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${a}</p></details>`).join('\n');
}

function jsonLd(lang, linuxUrl, linuxVersion) {
  const pl = lang === 'pl';
  const url = pl ? BASE : `${BASE}en/`;
  const title = pl ? 'WinSwift Studio – Swift i SwiftUI na Windows i Ubuntu' : 'WinSwift Studio – Swift and SwiftUI on Windows and Ubuntu';
  const description = pl
    ? 'Edytuj projekty Swift w Monaco, testuj widoki SwiftUI w symulatorze i debuguj z LLDB.'
    : 'Edit Swift projects in Monaco, test SwiftUI views in the simulator and debug with LLDB.';
  const features = ['Monaco', 'SourceKit-LSP', 'swiftc', 'SwiftUI #Preview', 'LLDB', '.xcodeproj'];
  const editions = [
    { id: 'app', name: 'WinSwift Studio', operatingSystem: ['Windows 10 x64', 'Windows 11 x64'], softwareVersion: VERSION, fileSize: SIZE, downloadUrl: SETUP, softwareRequirements: 'Swift, Visual Studio Build Tools' },
    { id: 'linux', name: 'WinSwift Studio for Linux', operatingSystem: 'Ubuntu 24.04 LTS x86_64', softwareVersion: linuxVersion, downloadUrl: linuxUrl, softwareRequirements: 'Swift for Linux' },
  ];
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${BASE}#website`, url: BASE, name: 'WinSwift Studio', inLanguage: ['pl', 'en'], publisher: { '@id': `${BASE}#org` } },
      { '@type': 'Organization', '@id': `${BASE}#org`, name: 'WinSwift Studio', url: BASE, logo: `${BASE}img/icon-512.png`, sameAs: [REPO] },
      {
        '@type': 'WebPage', '@id': `${url}#webpage`, url, name: title, description, inLanguage: lang,
        isPartOf: { '@id': `${BASE}#website` }, about: editions.map(({ id }) => ({ '@id': `${BASE}#${id}` })),
        primaryImageOfPage: { '@type': 'ImageObject', url: `${BASE}img/${pl ? 'og-image.png' : 'og-image-en.png'}`, width: 1200, height: 630 },
        datePublished: '2026-10-21', dateModified: TODAY,
      },
      ...editions.map(({ id, ...edition }) => ({
        '@type': 'SoftwareApplication', '@id': BASE + '#' + id, ...edition,
        description, url, applicationCategory: 'DeveloperApplication',
        image: BASE + 'img/icon-512.png', featureList: features, author: { '@id': BASE + '#org' },
      })),
      {
        '@type': 'SoftwareSourceCode', '@id': `${BASE}#source`, name: 'WinSwift Studio', codeRepository: REPO,
        programmingLanguage: ['Swift', 'JavaScript'], license: 'https://opensource.org/licenses/MIT', targetProduct: { '@id': `${BASE}#app` },
      },
      {
        '@type': 'FAQPage', '@id': `${url}#faq`, inLanguage: lang,
        mainEntity: FAQ[lang].map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })),
      },
    ],
  };
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}

function hashName(file, name, ext) {
  const data = fs.readFileSync(file);
  const h = crypto.createHash('sha1').update(data).digest('hex').slice(0, 10);
  const out = `${name}.${h}.${ext}`;
  fs.writeFileSync(path.join(OUT, 'assets', out), data);
  return out;
}

async function main() {
  const linuxDist = process.env.WINSWIFT_LINUX_DIST || path.resolve(ROOT, '..', 'WinSwift-Studio-Linux', 'dist');
  const manifest = JSON.parse(fs.readFileSync(path.join(linuxDist, 'update.json'), 'utf8'));
  if (manifest.channel !== 'linux-amd64' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) throw Error('Invalid Ubuntu release manifest');
  const deb = `winswift-studio-linux_${manifest.version}_amd64.deb`;
  const LINUX_DEB = '/linux/amd64/' + deb;
  const source = path.join(linuxDist, deb);
  if (crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex') !== manifest.sha256) throw Error('Ubuntu package checksum mismatch');
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const d of ['assets', 'img', 'fonts', 'en']) fs.mkdirSync(path.join(OUT, d), { recursive: true });

  const linuxOut = path.join(OUT, 'linux', 'amd64');
  fs.mkdirSync(linuxOut, { recursive: true });
  fs.copyFileSync(source, path.join(linuxOut, deb));
  fs.copyFileSync(path.join(linuxDist, 'update.json'), path.join(linuxOut, 'update.json'));

  const CSS = hashName(path.join(SRC, 'assets', 'site.css'), 'site', 'css');
  const JS = hashName(path.join(SRC, 'assets', 'site.js'), 'site', 'js');
  const LICZNIK = hashName(path.join(SRC, 'assets', 'licznik.js'), 'licznik', 'js');

  // fonts (Latin + Latin Extended for Polish)
  const fdir = path.join(ROOT, 'node_modules', '@fontsource', 'inter', 'files');
  for (const w of [400, 600, 800]) for (const sub of ['latin', 'latin-ext']) {
    fs.copyFileSync(path.join(fdir, `inter-${sub}-${w}-normal.woff2`), path.join(OUT, 'fonts', `inter-${sub}-${w}.woff2`));
  }

  // icons
  for (const s of [32, 64, 180, 192, 512]) fs.copyFileSync(path.join(ROOT, 'build', 'web', `icon-${s}.png`), path.join(OUT, 'img', `icon-${s}.png`));
  fs.copyFileSync(path.join(ROOT, 'build', 'web', 'icon-180.png'), path.join(OUT, 'apple-touch-icon.png'));
  fs.copyFileSync(path.join(ROOT, 'build', 'web', 'favicon.ico'), path.join(OUT, 'favicon.ico'));
  fs.copyFileSync(path.join(ROOT, 'build', 'icon-source.svg'), path.join(OUT, 'icon.svg'));
  fs.copyFileSync(path.join(ROOT, 'src', 'img', 'prozlecenie.png'), path.join(OUT, 'img', 'prozlecenie.png'));
  fs.copyFileSync(path.join(ROOT, 'build', 'sponsors', 'cyberscope-192.png'), path.join(OUT, 'img', 'cyberscope.png'));

  // image work in an offscreen Chromium page (canvas): WebP screenshots and share images
  const win = new BrowserWindow({ show: false, width: 400, height: 300, webPreferences: { offscreen: true, webSecurity: false } });
  await win.loadURL('data:text/html,<html><body></body></html>');
  const dataUrl = f => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
  const js = code => win.webContents.executeJavaScript(code);
  const saveDataUrl = (url, file) => fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  await js(`window.load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }); true`);
  for (const s of SHOTS) {
    const src = dataUrl(path.join(ROOT, 'docs', 'screenshots', `${s}.png`));
    for (const w of [1366, 820]) {
      const url = await js(`load(${JSON.stringify(src)}).then(i => { const c = document.createElement('canvas'); c.width = ${w}; c.height = Math.round(i.height * ${w} / i.width);
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/webp', 0.86); })`);
      saveDataUrl(url, path.join(OUT, 'img', `${s}-${w}.webp`));
    }
  }
  // the iPhone alone (docs/screenshots/simulator-device.png), corners cut to the bezel's radius → transparent WebP
  const deviceSrc = dataUrl(path.join(ROOT, 'docs', 'screenshots', 'simulator-device.png'));
  for (const w of [640, 320]) {
    const url = await js(`load(${JSON.stringify(deviceSrc)}).then(i => { const c = document.createElement('canvas'); c.width = ${w}; c.height = Math.round(i.height * ${w} / i.width);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, c.width * 0.159); g.clip();
      g.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/webp', 0.9); })`);
    saveDataUrl(url, path.join(OUT, 'img', `iphone-${w}.webp`));
  }

  // share images 1200×630 (Open Graph / Twitter / Discord / Messenger)
  const fontUrl = w => `data:font/woff2;base64,${fs.readFileSync(path.join(fdir, `inter-latin-ext-${w}-normal.woff2`)).toString('base64')}`;
  const fontUrlL = w => `data:font/woff2;base64,${fs.readFileSync(path.join(fdir, `inter-latin-${w}-normal.woff2`)).toString('base64')}`;
  await js(`(async () => {
    for (const [w, a, b] of [[800, ${JSON.stringify(fontUrlL(800))}, ${JSON.stringify(fontUrl(800))}], [600, ${JSON.stringify(fontUrlL(600))}, ${JSON.stringify(fontUrl(600))}]]) {
      document.fonts.add(await new FontFace('OGInter', 'url(' + a + ')', { weight: String(w), unicodeRange: 'U+0000-00FF' }).load());
      document.fonts.add(await new FontFace('OGInter', 'url(' + b + ')', { weight: String(w), unicodeRange: 'U+0100-02FF' }).load());
    }
    return true; })()`);
  const og = async (lines, sub, file) => {
    const url = await js(`(async () => {
      const W = 1200, H = 630, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
      const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#120c34'); bg.addColorStop(.6, '#2a1470'); bg.addColorStop(1, '#0a0720');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      const blob = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H); };
      blob(1060, 600, 520, 'rgba(255,61,139,.55)'); blob(1180, 640, 300, 'rgba(255,138,61,.6)'); blob(80, 0, 480, 'rgba(79,209,255,.22)');
      g.strokeStyle = 'rgba(255,255,255,.04)'; g.lineWidth = 1;
      for (let x = 0; x < W; x += 48) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, H); g.stroke(); }
      for (let y = 0; y < H; y += 48) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(W, y + .5); g.stroke(); }
      // screenshot card on the right
      const shot = await load(${JSON.stringify(dataUrl(path.join(ROOT, 'docs', 'screenshots', 'canvas.png')))});
      g.save(); g.translate(640, 150); g.rotate(-0.05);
      g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 50; g.shadowOffsetY = 20;
      const sw = 680, sh = Math.round(shot.height * sw / shot.width);
      g.beginPath(); g.roundRect(0, 0, sw, sh, 18); g.fillStyle = '#1f1f24'; g.fill(); g.shadowColor = 'transparent';
      g.clip(); g.drawImage(shot, 0, 0, sw, sh); g.restore();
      const phone = await load(${JSON.stringify(deviceSrc)});
      const pw = 190, ph = Math.round(phone.height * pw / phone.width);
      g.save(); g.translate(990, 255); g.rotate(0.06); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
      g.beginPath(); g.roundRect(0, 0, pw, ph, pw * 0.159); g.fillStyle = '#111'; g.fill(); g.shadowColor = 'transparent'; g.clip();
      g.drawImage(phone, 0, 0, pw, ph); g.restore();
      // icon + text
      const icon = await load(${JSON.stringify(dataUrl(path.join(ROOT, 'build', 'web', 'icon-512.png')))});
      g.shadowColor = 'rgba(139,92,246,.6)'; g.shadowBlur = 40; g.drawImage(icon, 64, 70, 128, 128); g.shadowColor = 'transparent';
      g.fillStyle = '#ffffff'; g.font = '800 40px OGInter'; g.fillText('WinSwift Studio', 212, 150);
      g.font = '600 20px OGInter'; g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText('winswift.tacticalops.fun', 214, 182);
      const lines = ${JSON.stringify(lines)};
      let y = 300;
      lines.forEach((t, i) => {
        g.font = '800 62px OGInter';
        if (i === lines.length - 1) { const tw = g.measureText(t).width; const gr = g.createLinearGradient(64, 0, 64 + tw, 0); gr.addColorStop(0, '#ffb04a'); gr.addColorStop(.45, '#ff3d8b'); gr.addColorStop(1, '#b07bff'); g.fillStyle = gr; }
        else g.fillStyle = '#ffffff';
        g.fillText(t, 64, y); y += 74;
      });
      g.font = '600 24px OGInter'; g.fillStyle = 'rgba(238,235,255,.82)';
      ${JSON.stringify(sub)}.forEach((t, i) => g.fillText(t, 66, y + 10 + i * 34));
      return c.toDataURL('image/png');
    })()`);
    saveDataUrl(url, path.join(OUT, 'img', file));
  };
  await og(['Swift i SwiftUI', 'Windows i Ubuntu'], ['Monaco · SourceKit-LSP · LLDB', 'Symulator i podgląd SwiftUI'], 'og-image.png');
  await og(['Swift and SwiftUI', 'Windows & Ubuntu'], ['Monaco · SourceKit-LSP · LLDB', 'Simulator and SwiftUI previews'], 'og-image-en.png');
  // 4:3 card thumbnail for tacticalops.fun/files (not part of this site)
  {
    const url = await js(`(async () => {
      const W = 800, H = 600, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
      const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#120c34'); bg.addColorStop(.6, '#2a1470'); bg.addColorStop(1, '#0a0720');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      const blob = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H); };
      blob(700, 560, 420, 'rgba(255,61,139,.55)'); blob(780, 600, 240, 'rgba(255,138,61,.6)'); blob(60, 0, 380, 'rgba(79,209,255,.22)');
      const phone = await load(${JSON.stringify(deviceSrc)});
      const pw = 250, ph = Math.round(phone.height * pw / phone.width);
      g.save(); g.translate(500, 70); g.rotate(0.07); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
      g.beginPath(); g.roundRect(0, 0, pw, ph, pw * 0.159); g.fillStyle = '#111'; g.fill(); g.shadowColor = 'transparent'; g.clip(); g.drawImage(phone, 0, 0, pw, ph); g.restore();
      const icon = await load(${JSON.stringify(dataUrl(path.join(ROOT, 'build', 'web', 'icon-512.png')))});
      g.shadowColor = 'rgba(139,92,246,.6)'; g.shadowBlur = 40; g.drawImage(icon, 56, 70, 150, 150); g.shadowColor = 'transparent';
      g.fillStyle = '#fff'; g.font = '800 50px OGInter'; g.fillText('WinSwift', 56, 300); g.fillText('Studio', 56, 356);
      const t = 'Windows i Ubuntu'; g.font = '800 34px OGInter';
      g.fillStyle = 'rgba(238,235,255,.85)'; g.fillText('Aplikacje na iPhone\\'a', 56, 430);
      const gr = g.createLinearGradient(56, 0, 56 + g.measureText(t).width, 0); gr.addColorStop(0, '#ffb04a'); gr.addColorStop(.5, '#ff3d8b'); gr.addColorStop(1, '#b07bff');
      g.fillStyle = gr; g.fillText(t, 56, 474);
      g.font = '600 20px OGInter'; g.fillStyle = 'rgba(238,235,255,.7)'; g.fillText('Swift · SwiftUI · symulator', 58, 530);
      return c.toDataURL('image/jpeg', 0.88);
    })()`);
    saveDataUrl(url, path.join(__dirname, 'files-thumb.jpg'));
  }
  win.destroy();

  // pages
  const page = (file, lang) => {
    let html = fs.readFileSync(path.join(SRC, file), 'utf8');
    const rep = { LINUX_DEB, LINUX_FILE: deb, LINUX_VERSION: manifest.version, CSS, JS, LICZNIK, VERSION, SIZE, YEAR: String(new Date().getFullYear()), FAQ_HTML: faqHtml(lang), JSONLD: jsonLd(lang, new URL(LINUX_DEB, BASE).href, manifest.version) };
    html = html.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in rep ? rep[k] : m));
    fs.writeFileSync(path.join(OUT, file), html);
  };
  page('index.html', 'pl');
  page(path.join('en', 'index.html'), 'en');
  let nf = fs.readFileSync(path.join(SRC, '404.html'), 'utf8').replace(/\{\{CSS\}\}/g, CSS);
  fs.writeFileSync(path.join(OUT, '404.html'), nf);

  // crawler files
  fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${BASE}sitemap.xml\n`);
  const alt = `<xhtml:link rel="alternate" hreflang="pl" href="${BASE}"/><xhtml:link rel="alternate" hreflang="en" href="${BASE}en/"/><xhtml:link rel="alternate" hreflang="x-default" href="${BASE}en/"/>`;
  const imgs = SHOTS.map(s => `<image:image><image:loc>${BASE}img/${s}-1366.webp</image:loc></image:image>`).join('') + `<image:image><image:loc>${BASE}img/iphone-640.webp</image:loc></image:image>`;
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url><loc>${BASE}</loc><lastmod>${TODAY}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority>${alt}${imgs}</url>
  <url><loc>${BASE}en/</loc><lastmod>${TODAY}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority>${alt}${imgs}</url>
</urlset>
`);
  fs.writeFileSync(path.join(OUT, 'site.webmanifest'), JSON.stringify({
    name: 'WinSwift Studio', short_name: 'WinSwift', description: 'Projekty Swift i podgląd SwiftUI na Windows i Ubuntu',
    start_url: '/', scope: '/', display: 'browser', background_color: '#0a0720', theme_color: '#120c34', lang: 'pl',
    icons: [{ src: '/img/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/img/icon-512.png', sizes: '512x512', type: 'image/png' }],
  }, null, 2));
  fs.writeFileSync(path.join(OUT, `${INDEXNOW}.txt`), INDEXNOW);
  fs.writeFileSync(path.join(OUT, 'llms.txt'), `# WinSwift Studio

> WinSwift Studio is an IDE for editing Swift projects in Monaco, building with swiftc, testing supported SwiftUI views in a built-in iPhone simulator and debugging with LLDB. It opens Xcode projects and uses SourceKit-LSP for editor diagnostics.

- Windows 10/11 x64, version ${VERSION}: ${SETUP}
- Windows portable ZIP: ${ZIP}
- Ubuntu 24.04 LTS x86_64, version ${manifest.version}: ${new URL(LINUX_DEB, BASE).href}
- Windows compiler setup: Install Swift… installs Swift and Visual Studio Build Tools.
- Ubuntu compiler setup: install the Swift toolchain separately. Tested with Swift 6.2.3.
- Packaged releases: license key or 15-minute trial token from https://xdecode.cyberscope.pl/
- Source license: MIT. Windows repository: ${REPO}
- Website: ${BASE} (Polish), ${BASE}en/ (English)
- The simulator implements a subset of SwiftUI. Deploying to a physical iPhone or the App Store requires a Mac with Xcode.
`);
  console.log(`site built: ${OUT} (v${VERSION}, ${SIZE}, css ${CSS}, js ${JS}, IndexNow key ${INDEXNOW})`);
}

app.disableHardwareAcceleration();
app.whenReady().then(() => main().then(() => app.quit(), e => { console.error(e); app.exit(1); }));
