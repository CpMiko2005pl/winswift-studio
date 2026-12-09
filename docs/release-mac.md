**WinSwift Studio na Maca** — to samo IDE co na Windows i Linuksie: projekty `.xcodeproj`, edytor z błędami na żywo (SourceKit-LSP), symulator iPhone'a z podglądem `#Preview`, debugger LLDB.

### Pobierz
- **Apple silicon (M1–M4):** `WinSwift-Studio-mac-arm64.dmg`
- **Intel:** `WinSwift-Studio-mac-x64.dmg`

### Instalacja
1. Otwórz `.dmg` i przeciągnij **WinSwift Studio** do **Aplikacji**.
2. Pierwsze uruchomienie: aplikacja nie jest notaryzowana przez Apple, więc macOS ją zablokuje. Otwórz **Ustawienia systemowe → Prywatność i ochrona** i kliknij **Otwórz mimo to** (albo w Terminalu: `xattr -dr com.apple.quarantine "/Applications/WinSwift Studio.app"`).
3. Kompilator: kliknij **Install Swift…** w programie (uruchamia `xcode-select --install`, czyli Command Line Tools od Apple) albo zainstaluj Xcode.

Wymagania: macOS 14 Sonoma lub nowszy. Licencja jak w innych wersjach (klucz WS1 albo 15-minutowa próba, jedno urządzenie naraz).

---

**WinSwift Studio for Mac** — the same IDE as on Windows and Linux. Drag the app from the `.dmg` to Applications; on first launch allow it in *System Settings → Privacy & Security → Open Anyway* (the app is ad-hoc signed, not notarized). Swift comes from Xcode or the Command Line Tools (**Install Swift…** runs `xcode-select --install`). Requires macOS 14 or later.
