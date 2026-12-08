# WinSwift Studio for Linux

Port wersji Windows 1.6.4 dla Ubuntu 24.04 LTS na x86_64. IDE otwiera foldery i projekty Xcode, edytuje kod w Monaco i korzysta z lokalnych narzędzi Swift. Podgląd uruchamia program ELF z dołączoną implementacją części API SwiftUI. Symulator rysuje widok opisany przez runtime i odsyła zdarzenia na jego standardowe wejście.

## Instalacja pakietu

W katalogu z wydaniem wykonaj:

```bash
sudo apt install ./winswift-studio-linux_1.0.0_amd64.deb
winswift-studio-linux /ścieżka/do/Demo.xcodeproj
```

Zainstaluj również oficjalny toolchain Swift dla Ubuntu 24.04. W sprawdzonej konfiguracji użyto archiwum Swift 6.2.3. Rozpakuj je do `/opt/swift` z pominięciem pierwszego katalogu archiwum. Możesz także udostępnić narzędzia przez PATH sesji graficznej lub zainstalować je przez Swiftly. Sprawdź `swiftc --version` i obecność `sourcekit-lsp` oraz `lldb-dap` w katalogu bin toolchainu. [Swift dla Linux](https://www.swift.org/install/linux/)

## Budowanie

Wykonaj polecenia w systemie plików Linux jako zwykły użytkownik z Node.js 22 i npm. Katalog roboczy powinien rozróżniać wielkość liter.

```bash
sudo apt update
sudo apt install build-essential clang git dpkg-dev libcurl4-openssl-dev libxml2-dev libncurses-dev libsqlite3-dev libz3-dev pkg-config libpython3.12
npm ci
npm run package
sudo apt install ./dist/winswift-studio-linux_1.0.0_amd64.deb
```

Polecenie pakowania składa aplikację z przypiętej w pliku lock wersji Electron dla Linux. Zapisuje pakiet i odpowiadający mu manifest w `dist/`. Instalacja systemowa konfiguruje pomocniczy program piaskownicy Chromium. Do uruchamiania z checkoutu na Ubuntu z ograniczeniami user namespaces można wskazać systemową kopię tego programu:

```bash
export CHROME_DEVEL_SANDBOX=/opt/winswift-studio-linux/chrome-sandbox
npm start
```

## Weryfikacja

```bash
node --test tests/{diagnostics,issues,xcodeproj,rewrite,source-control,packages}.test.js
node --test tests/update-linux.test.js
node tests/license-linux.js
node tests/sourcekit.test.js
cc -O2 runtime/debug-launch.c -o build/debug-launch
node tests/debug-linux.js
node tests/runtime.test.js
bash tests/ubuntu-ui.sh
```

Po instalacji pakietu wykonaj także `bash tests/ubuntu-package.sh` w sesji zwykłego użytkownika. Sprawdza start z pustym profilem XDG i blokadę kompilacji przed aktywacją.

Test `ubuntu-ui.sh` wymaga sesji graficznej. Otwiera tymczasowy projekt Xcode, wprowadza błąd w Monaco, czeka na diagnostykę, poprawia kod i uruchamia podgląd. Sprawdza przycisk w DOM symulatora, wyrenderowaną wartość i polecenie Stop. Test działa w trybie deweloperskim. W pakiecie obowiązuje aktywacja jak w wydaniu Windows. Wyniki konkretnych przebiegów zawiera [raport](docs/testy-ubuntu.md).

## Dane i aktualizacje

Ustawienia używają `$XDG_CONFIG_HOME/winswift-studio-linux`, pliki licencji i trwałe dane symulatora `$XDG_DATA_HOME/winswift-studio-linux`, a skompilowany runtime, cache sesji i pobrane pakiety `$XDG_CACHE_HOME/winswift-studio-linux`. Domyślne katalogi bazowe to odpowiednio `~/.config`, `~/.local/share` i `~/.cache`. Pliki powiązane z kompilacją konkretnego projektu trafiają do jego `.build/`.

Identyfikator pakietu to `winswift-studio-linux`, a identyfikator wpisu pulpitu to `local.winswift.studio.linux`. Kanał `linux-amd64` używa ścieżki `/linux/amd64/update.json` na domenie winswift.tacticalops.fun. Przy publikacji umieść najpierw pakiet, potem manifest z tej samej kompilacji. IDE weryfikuje sumę SHA-256 pobranego pliku i pokazuje go w menedżerze plików. Instalację wykonuje menedżer pakietów Ubuntu.

Punktem odniesienia dla zmian jest [audyt wersji Windows](docs/port-linux.md).
