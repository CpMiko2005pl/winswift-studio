# Audyt wyj?ciowy ? Windows 1.6.4, commit 2afd0fd

| Obszar | Zale?no?? w kopii ?r?d?owej | Cel dla Ubuntu |
|---|---|---|
| Proces g??wny | PowerShell odczytuje rejestr, PATH rozdziela ?rednikiem, szuka swiftc.exe, MinGit, MSVC i Windows Kits. Zadania ko?czy przez taskkill /T. | PATH procesu, narz?dzia ELF, grupy proces?w POSIX. |
| Edytor, projekty, LSP | Klucze ?cie?ek zamieniane na ma?e litery, separatory odwrotne, r?czna konwersja URI dysk?w Windows. | Bezwzgl?dne ?cie?ki POSIX z zachowaniem pisowni, kodowane URI file. Zachowa? parser project.pbxproj. |
| Swift i runtime | Kompilator buduje SwiftUI.lib, konsola u?ywa CRT, Sleep i inicjalizatora MSVC. Pakiety zak?adaj? katalog docelowy Windows. | libSwiftUI.a, Glibc, natywny linker i katalog SwiftPM dla Linux. Zachowa? ramki UI/EV na potokach. |
| Debugger | lldb-dap.exe, lld-link, flagi CodeView/DWARF dla PE, filtr ramek wymagaj?cy litery dysku. | lldb-dap, ELF z DWARF, ?cie?ki POSIX. Sprawdzi? ograniczenia ptrace. |
| Instalator | NSIS, pliki BAT, winget, akcje po pakowaniu dla Windows. | Pakiet Debian amd64 i osobny identyfikator aplikacji. |
| Aktualizator | Wsp?lny manifest Windows z odno?nikiem do EXE i instalacj? /S. | Osobny manifest linux-amd64, instalacja przez systemowy mened?er pakiet?w. |
| Dane i licencja | APPDATA/LOCALAPPDATA, MachineGuid z rejestru i safeStorage przez DPAPI. | XDG, identyfikator oparty na /etc/machine-id, zachowany protok?? brokera i podpis Ed25519. |
