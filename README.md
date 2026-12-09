<p align="center"><img src="build/icon.png" width="128" alt="WinSwift Studio"></p>

<h1 align="center">WinSwift Studio</h1>

<p align="center">🌐 <a href="https://winswift.tacticalops.fun/"><b>winswift.tacticalops.fun</b></a> · <a href="https://winswift.tacticalops.fun/en/">English</a></p>

<p align="center"><b>Twórz aplikacje na iPhone'a w Swift i SwiftUI na Windows 10/11 lub na Linuksie (Ubuntu 24.04 x86_64).</b><br>
Build iPhone apps in Swift &amp; SwiftUI on Windows or Linux with an iPhone simulator, live previews and a debugger.</p>

<p align="center">
  <a href="https://github.com/CpMiko2005pl/winswift-studio/releases/latest/download/WinSwift-Studio-Setup.exe"><img src="https://img.shields.io/badge/Pobierz-Windows%20(.exe)-0078D6?style=for-the-badge" alt="Pobierz na Windows (.exe)"></a>
  <a href="https://winswift.tacticalops.fun/linux/amd64/winswift-studio-linux_1.0.0_amd64.deb"><img src="https://img.shields.io/badge/Pobierz-Linux%20(.deb)-E95420?style=for-the-badge" alt="Pobierz na Linux (.deb)"></a>
  <img src="https://img.shields.io/badge/Swift-6-F05138?style=for-the-badge&logo=swift&logoColor=white" alt="Swift 6">
  <img src="https://img.shields.io/badge/license-MIT-green?style=for-the-badge" alt="MIT">
  <a href="https://winswift.tacticalops.fun/"><img src="https://img.shields.io/badge/strona-winswift.tacticalops.fun-8b5cf6?style=for-the-badge" alt="Strona projektu"></a>
</p>

<p align="center"><b>Sponsorzy</b></p>

<table align="center">
  <tr>
    <td align="center" width="340"><a href="https://prozlecenie.pl/?utm_source=winswift-studio&utm_medium=github"><img src="src/img/prozlecenie.png" width="48" alt="ProZlecenie"><br><b>ProZlecenie.pl</b></a><br>Zlecenia budowlane — fachowcy z Twojej okolicy sami zgłoszą się z ceną.</td>
    <td align="center" width="340"><a href="https://cyberscope.pl/?utm_source=winswift-studio&utm_medium=github"><img src="src/img/cyberscope.png" width="48" alt="CyberScope"><br><b>CyberScope.pl</b></a><br>Cyberbezpieczeństwo — aktualności, analizy i poradniki o zagrożeniach w sieci.</td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/canvas.png" width="860" alt="Edytor SwiftUI z podglądem Canvas"></p>

## Instalacja na Windows

1. Pobierz instalator **[WinSwift-Studio-Setup.exe](https://github.com/CpMiko2005pl/winswift-studio/releases/latest/download/WinSwift-Studio-Setup.exe)**, uruchom go i kliknij **Dalej → Zainstaluj**. Bez uprawnień administratora; skróty pojawią się na pulpicie i w menu Start.
2. Przy pierwszym uruchomieniu kliknij **Install Swift…** — program sam zainstaluje kompilator Swift i Visual Studio Build Tools (przez winget; Windows raz zapyta o zgodę administratora). Gdy skończy, kliknij **Retry**.
3. *Create New Project… → iOS → App* i **Ctrl+R** — aplikacja uruchomi się w symulatorze iPhone'a (pierwsze uruchomienie buduje bibliotekę SwiftUI, ok. 1–2 min).

> Windows pokazuje „System Windows ochronił ten komputer”? Kliknij **Więcej informacji → Uruchom mimo to** — program nie ma płatnego podpisu cyfrowego.

**Aktywacja:** przy pierwszym uruchomieniu wklej klucz licencyjny (`WS1-…`) albo token **15-minutowej darmowej próby** — oba są w Twoim profilu w sklepie **[xdecode.cyberscope.pl](https://xdecode.cyberscope.pl/)**. Klucz działa na jednym komputerze naraz: w *Ustawieniach → Licencja* możesz go dezaktywować i aktywować na innym. Aktywowany program działa na zawsze, także bez internetu.
**Aktualizacje:** program sam sprawdza nowe wersje (przy starcie, co kilka godzin i gdy wróci internet) i proponuje **Pobierz i zainstaluj** — aktualizacja instaluje się sama i uruchamia program ponownie; projekty i ustawienia zostają.
**Odinstalowanie:** *Ustawienia → Aplikacje → Zainstalowane aplikacje → WinSwift Studio → Odinstaluj* (Twoje projekty nie są usuwane).
**Wersja przenośna:** w *Releases* jest też `WinSwift-Studio-…-Windows-x64.zip` — rozpakuj i uruchom `WinSwift Studio.exe` albo `Zainstaluj.bat` (instrukcja w `INSTRUKCJA.txt`, odinstalowanie przez `Odinstaluj.bat`).

## Co potrafi

| | |
|---|---|
| <img src="docs/screenshots/simulator.png" width="260" alt="Symulator iPhone'a"> | **Symulator iPhone'a** — 6 modeli (iPhone 16 Pro, 16 Pro Max, 16, 16 Plus, 16e, SE), jasny/ciemny wygląd, języki, lokalizacja GPS, uprawnienia, Shake, zrzuty ekranu.<br><br>**Własna implementacja SwiftUI dla Windows** — `NavigationStack`, `List`, `Form`, `TabView`, `@State`, `@Observable`, `@AppStorage`, alerty, arkusze, gesty, `Localizable` / String Catalog, Asset Catalog i wiele więcej. |
| **Debugger LLDB** — breakpointy na marginesie, *Continue / Step Over / Into / Out* (F6/F7/F8), zmienne, stos wywołań, konsola `(lldb)` z `po` i `p`, podgląd wartości po najechaniu. | <img src="docs/screenshots/debugger.png" width="480" alt="Debugger"> |
| <img src="docs/screenshots/library.png" width="480" alt="Library"> | **Jak w Xcode** — Canvas z `#Preview`, podpowiedzi i błędy na żywo (SourceKit-LSP), Quick Help, Rename, Code Actions, Open Quickly, Find &amp; Replace w projekcie, Library (Views, Modifiers, Snippets, SF Symbols, Colors, Images), Edit Scheme, nawigatory, motyw jasny i ciemny, własne skróty klawiszowe. |

### Nowości w 1.6.4 — biblioteki zewnętrzne (Swift Package Manager)

- **File ▸ Add Package Dependencies…** jak w Xcode: wpisz adres repozytorium (albo wybierz z sugerowanych), wybierz regułę wersji (*Up to Next Major*, *Exact*, *Branch*…) i produkty. WinSwift sam sprawdza dostępne wersje i produkty pakietu.
- Pakiety zapisują się w **`project.pbxproj` dokładnie tak jak w Xcode** — kolega z Makiem otwiera ten sam projekt z gita i Xcode pobiera te same biblioteki.
- Przy budowaniu WinSwift pobiera i kompiluje pakiety **prawdziwym Swift Package Managerem** (też z zależnościami i modułami w C, np. `swift-algorithms`). Pierwszy raz trwa to kilka minut, potem korzysta z gotowej biblioteki. Edytor podpowiada też kod z pakietów.
- **Kingfisher** (`KFImage`) działa w symulatorze: WinSwift podstawia zgodną wersję z tym samym API (`KFImage`, `.placeholder`, `.resizable()`, `ImageCache`, `ImagePrefetcher`…), bo oryginał wymaga UIKit. Xcode używa prawdziwego Kingfishera.
- Zakładki jak w Xcode: *Project ▸ Package Dependencies* (lista z + i −), *Target ▸ General ▸ Frameworks, Libraries, and Embedded Content*, *Build Phases ▸ Link Binary With Libraries*, oraz *File ▸ Packages ▸ Resolve / Update to Latest / Reset Package Caches*.
- Pakiety pobiera się przez Git — potrzebny jest Git for Windows.

### Poprawka w 1.6.3 — zdjęcia w ScrollView

- Obrazek z `.resizable()` (np. `AsyncImage` z `.scaledToFit()`) wewnątrz `ScrollView { VStack { … } }` miał w symulatorze wysokość 0 i był niewidoczny. Teraz, jak w iOS, bierze wysokość z szerokości i proporcji zdjęcia. `Spacer` w przewijanej treści ma swoją minimalną długość, a w ramce o stałej wysokości (`.frame(height:)`) dalej rozpycha zawartość.

### Poprawka w 1.6.2 — powrót z ekranu jak na iPhonie

- `navigationDestination(isPresented:)`: przycisk *Wstecz*, przesunięcie palcem i `dismiss()` ustawiają zmienną z powrotem na `false`, tak jak w iOS. Wcześniej zostawała `true`, więc ponowne `showDetail = true` (np. drugie „Losuj”) nie otwierało ekranu aż do restartu aplikacji. Działa też odwrotnie: ustawienie zmiennej na `false` w kodzie zamyka ekran. To samo dotyczy `navigationDestination(item:)` — po powrocie `item` staje się `nil`.

### Nowości w 1.6.1 — projekt jak z Xcode (praca w zespole przez git)

- Nowy projekt iOS ma prawdziwy **`Nazwa.xcodeproj`** (format Xcode 16, folder synchronizowany) — ten sam folder z gita otwiera się w Xcode na Macu i w WinSwift Studio na Windows. Do tego `.gitignore`, a pliki z kompilacji (`.build/`) nigdy nie trafiają do repozytorium.
- Projekt z Maca: WinSwift buduje tylko target aplikacji (foldery testów `…Tests` / `…UITests` są pomijane), a **nowy plik, zmiana nazwy i usunięcie** są zapisywane w `project.pbxproj` tak, jak zrobiłby to Xcode (małe, czytelne zmiany w git diff). Bundle ID, wersja, nazwa i opisy uprawnień są wspólne dla obu programów.
- **Stare projekty naprawiają się same:** przy otwarciu WinSwift raz pyta i może dodać brakujący `.xcodeproj`, dopisać do projektu Xcode pliki dodane starszą wersją i usunąć z gita wrzucone wcześniej pliki z kompilacji (zostają na dysku). Ręcznie: *File ▸ Create Xcode Project (.xcodeproj)…*

### Nowości w 1.6.0

- **Edytor.** Lista Issues, podkreślenia Monaco i czerwone banery uwzględniają wersję dokumentu. Edycja i wczytanie zmienionego pliku z dysku usuwają stare wyniki. Diagnostyki kompilatora i SourceKit są łączone.
- **Projekty.** Szablon *App with API* pobiera listę JSON przez `URLSession`. *SwiftData App* pokazuje dodawanie i usuwanie notatek, a *Document App* otwiera i zapisuje dokumenty tekstowe przez okna wyboru pliku.
- **Dane.** Proste klasy `@Model` z polami zgodnymi z `Codable` współpracują z `@Query`, `#Predicate` i sortowaniem. Kontener przechowuje pliki JSON w katalogu danych aplikacji symulatora. `insert` i `delete` zapisują kolekcję, a po zmianie właściwości obiektu wywołaj `try modelContext.save()`. Opcja `inMemory: true` tworzy kontener w pamięci. Relacje z cyklami i migracje schematów wykraczają poza tę implementację.
- **Symulator.** `Map` wyświetla znaczniki i adnotacje. Przycisk *Load OpenStreetMap* wczytuje podkład kartograficzny. `PhotosPicker` wybiera lokalne zdjęcie, `Canvas` rysuje ścieżki, a `GeometryReader` otrzymuje wymiary z układu widoku. `ShareLink` pozwala skopiować udostępniany tekst. Symulator obsługuje też fokus pól, inspektor, podpowiedzi wyszukiwania oraz podstawowe animacje. Numeryczne ścieżki `KeyframeAnimator` korzystają z interpolacji liniowej.
- **Source Control.** Nawigator Git (Ctrl+6) pokazuje zmienione pliki i ich diff. Pozwala przygotować pliki do zatwierdzenia, wykonać commit, sklonować repozytorium HTTPS oraz wykonać pull lub push. Find Navigator aktualizuje wyniki podczas pisania.

**Nowość w 1.5:** wykresy **Swift Charts** (`BarMark`, `LineMark`, `PointMark`, `AreaMark`, `RuleMark`, `SectorMark`), własne kształty (`Shape`, `Path`, `.trim` — pierścienie postępu), `AsyncImage` i `URLSession` (pobieranie danych z internetu), `@Bindable`, `NavigationSplitView` z zaznaczaniem w `List`, `ViewThatFits`, `TimelineView`, `.symbolEffect`.

Działają też **programy konsolowe** i **Swift Package** (`swift build`).

## Ograniczenia — uczciwie

- To nie jest prawdziwy iOS: kod Swift kompiluje prawdziwy kompilator Swift, a aplikacja działa na Windows z naszą implementacją SwiftUI (najczęściej używana część API). Pliku `.ipa` i publikacji w App Store nie zrobisz — do tego potrzebny jest Mac z Xcode.
- UIKit i Storyboard nie są obsługiwane (tylko SwiftUI).
- **Windows 7 i 8 nie są obsługiwane** — kompilator Swift dla Windows i Electron wymagają Windows 10 lub 11 (64-bit).

## Ze źródeł (dla programistów)

```bat
git clone https://github.com/CpMiko2005pl/winswift-studio.git
cd winswift-studio
npm install
npm start           & rem uruchomienie
npm run installer   & rem instalator dist\WinSwift-Studio-Setup-*.exe
npm run package     & rem wersja przenośna dist\WinSwift-Studio-*-Windows-x64.zip
```

Wymagania: Node.js 18+, Swift dla Windows, Visual Studio Build Tools z C++.
Budowa: Electron + Monaco Editor, SourceKit-LSP, lldb-dap, symulator i SwiftUI w `runtime/SwiftUI`.

## Licencja

Kod: MIT — zobacz [LICENSE](LICENSE). Biblioteki: Electron, Monaco Editor (MIT), Lucide (ISC), Inter (SIL OFL).
Logo i marki sponsorów (**ProZlecenie**, **CyberScope**) należą do ich właścicieli i nie są objęte licencją MIT.

## Znaki towarowe

Projekt nie jest powiązany z Apple Inc. ani przez nią wspierany. Xcode, Swift, SwiftUI, iPhone i iOS są znakami towarowymi Apple Inc., użytymi tu wyłącznie do opisu zgodności.

---

### English

**WinSwift Studio** lets you write iPhone apps in **Swift and SwiftUI on Windows 10/11**: an Xcode-style IDE with an **iPhone simulator**, **live SwiftUI previews (Canvas)**, an **LLDB debugger** and **SourceKit code completion**. Download `WinSwift-Studio-Setup.exe` from *Releases* and install it (no admin needed); on first launch click **Install Swift…** to get the Swift toolchain and Visual Studio Build Tools via winget, then *Create New Project → iOS → App* and press Ctrl+R. The app checks GitHub for updates; uninstall from *Settings → Apps*.
Apps run on Windows through an open reimplementation of the SwiftUI API; building `.ipa` files or publishing to the App Store still needs a Mac with Xcode. Not affiliated with Apple Inc.

<sub>Keywords: swift on windows, swiftui on windows, xcode for windows alternative, ios development on windows, iphone app development windows, ios simulator for windows, learn swift windows, programowanie iOS na Windows, aplikacje na iPhone'a na Windows, Swift na Windows</sub>
