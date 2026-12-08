# Audyt zależności systemowych

Punktem odniesienia jest commit `2afd0fd` WinSwift Studio 1.6.4.

| Obszar | Zależność od Windows w źródłach | Odpowiednik dla Ubuntu |
|---|---|---|
| Proces główny | PowerShell odczytuje rejestr. Wyszukiwanie używa PATH ze średnikami, MinGit, MSVC i Windows Kits. Zakończenie zadania wywołuje taskkill /T. | PATH procesu, systemowy Git, grupy procesów POSIX. |
| Edytor, projekty, LSP | Klucze ścieżek są zamieniane na małe litery. Klient składa URI z litery dysku i odwrotnych ukośników. | Ścieżki POSIX z zachowaniem pisowni i kodowaniem znaków w URI. Parser project.pbxproj pozostaje wspólny. |
| Swift i runtime | Kompilator buduje SwiftUI.lib. Konsola używa CRT, Sleep i inicjalizatora MSVC. SwiftPM szuka katalogu z nazwą Windows. | libSwiftUI.a, Glibc, ELF i natywny katalog produktów SwiftPM. Ramki UI/EV przechodzą przez istniejące potoki. |
| Debugger | lldb-dap.exe, lld-link i flagi DWARF dla PE. Filtr ramek wymaga litery dysku. | lldb-dap, ELF z DWARF, ścieżki POSIX. Dołączenie do procesu podlega polityce ptrace. |
| Instalator | NSIS, pliki BAT, winget i akcje po pakowaniu dla Windows. | Pakiet Debian amd64 i osobny wpis pulpitu. |
| Aktualizator | Manifest Windows wskazuje EXE. Aktualizator uruchamia instalację z /S. | Osobny manifest linux-amd64 wskazuje pakiet dla systemowego menedżera. |
| Dane i licencja | APPDATA/LOCALAPPDATA, MachineGuid z rejestru i safeStorage przez DPAPI. | XDG, skrót oparty na /etc/machine-id, protokół brokera i podpis Ed25519. |
