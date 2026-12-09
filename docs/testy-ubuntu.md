# WinSwift Studio for Linux 1.0.0 — raport testów

Port powstał w osobnym repozytorium z commitu `2afd0fd` WinSwift Studio 1.6.4. Celem wydania jest Ubuntu 24.04 amd64. Zachowano model projektu `.xcodeproj/project.pbxproj` oraz protokół runtime’u z prefiksami `0x1e UI` i `0x1e EV` dla ramek widoku i zdarzeń.

## Środowisko

Dwa niezależne importy oficjalnego obrazu `ubuntu-24.04.4-wsl-amd64.wsl` dały system budujący `WinSwift-Noble` oraz początkowo czysty system instalacyjny `WinSwift-QA`. Testy GUI korzystały z WSLg i konta zwykłego użytkownika. Nie wykonano testu na fizycznym komputerze z sesją GNOME.

| Narzędzie | Wersja w teście |
|---|---|
| System | Ubuntu 24.04.4 LTS x86_64, WSL2, jądro 6.18.58.1-microsoft-standard-WSL2 |
| Swift, swiftc | 6.2.3 RELEASE, target x86_64-unknown-linux-gnu |
| SourceKit-LSP | z oficjalnego toolchainu Swift 6.2.3. Ten plik wykonywalny odrzuca opcję `--version` |
| LLDB, lldb-dap | z tego samego toolchainu. LLDB zgłasza 17.0.0, rewizja 9784760565e8cae0bc0b97bad69aaf498408dc3d |
| Node.js, npm | 22.16.0, 10.9.2 |
| Clang, Git, dpkg-deb | 17.0.0, 2.43.0, 1.22.6 |
| Electron, Monaco Editor | 33.2.1, 0.52.2 |

## Wyniki

| Próba | Zaobserwowany wynik |
|---|---|
| Projekt Xcode i Monaco | Test GUI otworzył wygenerowany pakiet Xcode i jego plik Swift. Zmiana tekstu w rzeczywistym modelu Monaco wywołała diagnostykę SourceKit dla przypisania napisu do Int. Po poprawce test odebrał wynik bez tego błędu. |
| Kompilacja, podgląd, interakcja, Stop | IDE wywołało swiftc i uruchomiło podgląd z deklaracji #Preview. Test kliknął element Increment w DOM osobnego okna symulatora, odczytał Value=1 i wykonał drugie kliknięcie. Swift potwierdził stan 2 na stdout. Po kliknięciu Stop test sprawdził zakończenie procesu podglądu po jego PID. |
| SourceKit-LSP poza GUI | Niezależny test protokołu otrzymał diagnostic dla błędu typu i wynik bez błędów po didChange. Projekt zawierał także model SwiftData oraz znaki spoza ASCII w ścieżce. |
| Debugger | LLDB przez DAP zatrzymał proces użytkownika na breakpointcie main.swift:2. Test następnie wykonał Stop. Linuxowy program debug-launch zachowuje PID i potoki debugowanego programu. Polityka Yama w środowisku testowym miała wartość 1. |
| Testy Node | 15/15 w zestawie diagnostics, issues, xcodeproj, rewrite, source-control, packages i update-linux. Obejmują projekty klasyczne i grupy Xcode 16, zachowanie CRLF, parę Case.swift/case.swift, odrzucenie manifestu Windows i pobranego pliku o błędnej sumie SHA-256. |
| Instalacja | Na świeżym obrazie dpkg początkowo zgłosił brak winswift-studio-linux. APT zainstalował pakiet i zależności. Aplikacja uruchomiona z pustym profilem rozpoznała tryb wydania, pokazała stan nowej licencji i odmówiła kompilacji przed aktywacją. Sprawdzono katalogi XDG. |
| Licencja | Test integracyjny użył kopii istniejącego serwera, testowego sklepu i klucza podpisującego wygenerowanego w katalogu tymczasowym. Przeszły aktywacja, wczytanie podpisanej licencji po ponownej inicjalizacji klienta, check i dezaktywacja. Produkcyjny /api/pubkey zwrócił Ed25519 SPKI zgodny z wbudowanym kluczem publicznym. |
| Rozszerzony runtime | Wszystkie dziewięć programów testowych się skompilowało. Przeszły scenariusze Posts, Document, Tabs, Gallery i Notes, w tym ponowne wczytanie zapisanej notatki. Zestaw zakończył się błędem podczas uruchamiania Filtered. |

Pakiet wydania to `winswift-studio-linux_1.0.0_amd64.deb`. Jego SHA-256 wynosi `eb8e140b6dc2ca610c38bdb4f94c0d614e3ae6ee2e31bec36005c7e938bcf62d`. Instrukcje odtworzenia kompilacji i testów są w [README](../README.md).

## Ograniczenia wydania

- **SwiftData.** W teście Filtered wyrażenie `@Query(filter: #Predicate<Row> { $0.visible })` powoduje zakończenie procesu sygnałem SIGILL. Stos wskazuje walidację key path w FoundationEssentials. Dalsze asercje Identity, NavBack i Network w tym przebiegu nie zostały wykonane.
- **Licencje i dystrybucja.** Pełny test edycji i kompilacji wykonano w trybie deweloperskim. Test zainstalowanego wydania obejmował start i blokadę licencyjną. Zakup, produkcyjny trial i aktywacja płatnego klucza klienta pozostają do sprawdzenia. Identyfikator urządzenia Linux bazuje na /etc/machine-id. Przeniesienie licencji przypisanej do komputera Windows podlega dotychczasowym regułom dezaktywacji brokera.
- **Aktualizacje.** [Manifest kanału linux-amd64](https://winswift.tacticalops.fun/linux/amd64/update.json) oraz [pakiet 1.0.0](https://winswift.tacticalops.fun/linux/amd64/winswift-studio-linux_1.0.0_amd64.deb) są opublikowane. 9 grudnia 2026 pobrano cały pakiet z publicznego adresu (110 468 986 bajtów) i potwierdzono sumę SHA-256 z manifestu. Odrzucenie uszkodzonej treści sprawdzono na danych testowych. Przejście między dwoma opublikowanymi wydaniami wymaga publikacji kolejnej wersji IDE dla Ubuntu.
- **Zakres platformy.** Podgląd korzysta z implementacji SwiftUI projektu. Testy obejmują Ubuntu amd64 i wskazany toolchain. Podpisywanie aplikacji iOS, archiwizacja na urządzenie Apple, inne dystrybucje i arm64 leżą poza tym wydaniem.

## Wydanie 1.1.0 (UNSTABLE)

Wersja 1.1.0 przenosi do Ubuntu zmiany z Windows 1.8.1: automatyczną instalację z procentami, procent kompilacji obok przycisku Start, Ustawienia ▸ Diagnostyka, konsolę, 9 języków, podpowiedzi jak w Xcode i Fix-it. Manifest ma pole `label: "unstable"`, więc arkusz aktualizacji pokazuje oznaczenie wersji testowej. Aktualizacja nie jest wymagana.

Sprawdzono 9 grudnia 2026:

- **Testy Node w Ubuntu 24.04 (WinSwift-Noble):** 30/30. Ścieżki POSIX w Fix-it i podpowiedziach są poprawione (wcześniej `insideProject` zakładał separator `\`).
- **Diagnostyka:** moduły `Swift` i `Dispatch` są szukane także w `lib/swift/linux/<arch>`. Brakujące pakiety apt są wykrywane przez `dpkg-query`.
- **Instalacja Swift:** pobieranie ze swift.org z procentami (0–80%) i rozpakowanie strumieniowe przez `tar` z procentami (80–100%) do `~/.local/share/winswift-studio-linux/swift`. Pełną ścieżkę z podmianą katalogu sprawdzono na archiwum testowym. Pełna prawdziwa instalacja też przeszła: pobranie 1074 MB i rozpakowanie zakończyły się na 100%, a arkusz pokazał „Everything is installed”. Zainstalowany Swift 6.4.3 (3,5 GB) zbudował i uruchomił program z Foundation. Nie zostały pliki tymczasowe (`swift.new`, archiwum). Wcześniejsza próba przerwała się na 99%, bo zapełnił się dysk komputera. Brak miejsca jest teraz wykrywany przed pobieraniem (potrzeba około 6 GB) i zgłaszany jasnym komunikatem.
- **Pakiety systemowe:** `pkexec apt-get` z procentami z `APT::Status-Fd`. Brak pkexec i odmowa hasła dają czytelne komunikaty. Pakiet .deb ma te zależności w polu Recommends, więc `apt install ./…deb` instaluje je od razu. Sprawdzono to aktualizacją 1.0.0 → 1.1.0 w czystym WinSwift-QA: doinstalowały się pkexec, libc6-dev, zlib1g-dev i pozostałe.
- **Zainstalowany pakiet (WinSwift-QA):** wersja 1.1.0 startuje, diagnostyka zgłasza tylko brak kompilatora, a arkusz „Getting WinSwift Studio ready” pobiera Swift z procentami. Przycisk Anuluj przerywa pobieranie.
- **Publikacja:** pakiet i manifest leżą w `https://winswift.tacticalops.fun/linux/amd64/`. Suma SHA-256 była sprawdzona na serwerze przed podmianą manifestu. Poprzedni manifest zachowano jako `update-1.0.0.json`.
