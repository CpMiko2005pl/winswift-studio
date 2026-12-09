> ⚠ **UNSTABLE — wersja testowa / a test version.** Aktualizacja nie jest wymagana: w programie kliknij „Później”. This update is not required: click Later.

### Co nowego w 1.1.0
- **Automatyczna instalacja:** jeśli brakuje narzędzi Apple (Command Line Tools: Swift, SourceKit, LLDB, git, SDK macOS), studio przy pierwszym uruchomieniu samo otwiera instalator Apple i pokazuje postęp (szacowany procent, dopóki narzędzia się nie pojawią).
- **Procent kompilacji** obok przycisku Start (▶).
- **Ustawienia ▸ Diagnostyka:** skan środowiska Swift (kompilator, Command Line Tools, SDK macOS, SourceKit, LLDB, swift-format, Git, zależności projektu) z przyciskami Napraw / Doinstaluj / Napraw wszystko.
- **Konsola** z poleceniami jak w terminalu: help, swift build/run, issues, open, doctor, lang, history…
- **9 języków:** polski, angielski, niemiecki, ukraiński, rosyjski, hiszpański, francuski, włoski, portugalski.
- **Podpowiedzi kodu jak w Xcode** z polami `<#placeholder#>` przechodzonymi Tabem (Ctrl+Space) i **autonaprawa błędów (Fix-it)** z podglądem i cofaniem (Ctrl+Shift+A).

**New in 1.1.0:** automatic setup of Apple's Command Line Tools with progress, a build % next to Run, Settings ▸ Diagnostics, a terminal-style console, 9 languages, Xcode-like completion and Fix-it with undo.

---

**WinSwift Studio na Maca** — to samo IDE co na Windows i Linuksie: projekty `.xcodeproj`, edytor z błędami na żywo (SourceKit-LSP), symulator iPhone'a z podglądem `#Preview`, debugger LLDB.

### Pobierz
- **Apple silicon (M1–M4):** `WinSwift-Studio-mac-arm64.dmg`
- **Intel:** `WinSwift-Studio-mac-x64.dmg`

### Instalacja
1. Otwórz `.dmg` i przeciągnij **WinSwift Studio** do **Aplikacji**.
2. Pierwsze uruchomienie: aplikacja nie jest notaryzowana przez Apple, więc macOS ją zablokuje. Otwórz **Ustawienia systemowe → Prywatność i ochrona** i kliknij **Otwórz mimo to** (albo w Terminalu: `xattr -dr com.apple.quarantine "/Applications/WinSwift Studio.app"`).
3. Kompilator: studio samo proponuje instalację Command Line Tools od Apple (`xcode-select --install`) i pokazuje postęp. Możesz też zainstalować Xcode.

Wymagania: macOS 14 Sonoma lub nowszy. Licencja jak w innych wersjach (klucz WS1 albo 15-minutowa próba, jedno urządzenie naraz).

---

**WinSwift Studio for Mac** — the same IDE as on Windows and Linux. Drag the app from the `.dmg` to Applications; on first launch allow it in *System Settings → Privacy & Security → Open Anyway* (the app is ad-hoc signed, not notarized). Swift comes from Xcode or the Command Line Tools (**Install Swift…** runs `xcode-select --install`). Requires macOS 14 or later.
