# Turnieje ministranckie (moduł schowany)

**Po co:** jedno miejsce dla księdza / opiekuna do organizacji turniejów: stała kadra (kategorie wiekowe → drużyny → zawodnicy), stroje i lista zgłoszeniowa. Plan i decyzje właściciela: `docs/superpowers/plans/2026-12-11-turnieje-design.md`.

**Stan:** etapy 1–5 zrobione; 2026-12-12 kod wydany (web + OTA 1.2.0). Na prod tabele i flagę dla parafii właściciela zakłada `bash scripts/release-prod-sql.sh migrate`, potem `enable-tournaments` (uruchamia właściciel). Inne parafie: flaga wyłączona — moduł niewidoczny.

## Kto i jak wchodzi

- Opiekun i pomocnik opiekuna, tylko gdy parafia ma `parishes.tournaments_enabled` (domyślnie wyłączone; włączane ręcznie SQL-em).
- Wejście: opiekun — wiersz „Turnieje” w Ustawieniach parafii (`app/(admin)/parish-settings.tsx`), pomocnik — przycisk w karcie pomocnika (`components/layout/HelperCard.tsx`). Brak pozycji w menu.
- Ministranci i rodzice nic nie widzą (RLS: `tournaments_access(parish_id)`).

## Ekrany

- `app/(admin)/tournaments.tsx` — najbliższe turnieje (i rozwijane minione), wiersz „Stroje”, kategorie (nazwa, roczniki od–do) z drużynami; liczba zawodników i znaczek „X poza kategorią”.
- `app/(admin)/tournament-team.tsx` — zawodnicy drużyny posortowani po nazwisku, dodawanie z aplikacji (wyszukiwarka zatwierdzonych ministrantów) albo spoza aplikacji (imię, nazwisko, rocznik), karta zawodnika: uwagi, przeniesienie, usunięcie.
- `app/(admin)/tournament-kits.tsx` — stroje (wejście z ekranu Turnieje): licznik wydanych/wolnych, filtr Wszystkie / Nie oddane / Wolne, grupy po komplecie (kolorze). Karta kompletu: wydaj zawodnikowi, oddany, zgubiony, przywróć, wycofaj / usuń, rozmiar, uwagi, historia.
- `app/(admin)/tournament-event.tsx` — turniej: formularz (nazwa, data z kalendarza, miejsce, uwagi; `id=new` = nowy), zgłoszone drużyny z listą zawodników do odhaczania „jedzie”, licznik „jedzie X z Y”, wycofanie drużyny, usunięcie turnieju. Dane: `hooks/useTournaments.ts`.
- Lista zgłoszeniowa (przycisk w karcie turnieju, gdy są zgłoszone drużyny): `components/tournaments/EntryFormSheet.tsx` — wybór drużyn, „Drukuj / PDF” (web: okno podglądu z drukiem, telefon: PDF do udostępnienia) i „Excel” (.xlsx, arkusz na drużynę). Wzór listy w jednym pliku `lib/tournamentEntryForm.ts` (testy `__tests__/lib/tournamentEntryForm.test.ts`) — do podmiany, gdy organizator da swój formularz.
- W karcie zawodnika ramka „Strój” (wydaj z wolnych / oddany / zgubiony), a na liście drużyny znaczek z numerem.
- Arkusze: `components/tournaments/RosterSheets.tsx`, `components/tournaments/KitSheets.tsx`; stroje: `hooks/useTournamentKits.ts`, `lib/tournamentKits.ts`; dane: `hooks/useTournamentRoster.ts`; logika (nazwa, rocznik, ostrzeżenia): `lib/tournaments.ts` (testy `__tests__/lib/tournaments.test.ts`).

## Reguły

- Rocznik spoza zakresu kategorii → tylko ostrzeżenie, zapis przechodzi. Zakresy admin poprawia raz w roku.
- Ministrant z aplikacji jest w jednej drużynie naraz (unikalny indeks); dodanie go do innej drużyny = pytanie o przeniesienie. Imię i rocznik zawsze z profilu.
- Osoby spoza aplikacji: tylko imię, nazwisko, rocznik (dane dzieci — minimum).
- Usunięcie zawodnika / drużyny / kategorii kasuje kadrę w dół; wydane stroje zostają w historii z zapamiętanym imieniem.
- Strój = cały komplet z numerem (unikalny w komplecie/kolorze). Naraz u jednej osoby, a osoba ma naraz jeden komplet. Daty wydania i oddania — dzień lokalny telefonu.
- „Zgubiony” zamyka wydanie i wycofuje komplet (nie da się go wydać, dopóki ktoś go nie przywróci). Komplet, który był kiedyś wydany, można tylko wycofać (historia zostaje); nigdy niewydany — usunąć.
- Zgłoszenie drużyny zaznacza wszystkich jej zawodników; nowy albo przeniesiony zawodnik trafia sam do składu nadchodzących turniejów swojej drużyny (minione zostają jako historia). Wycofanie drużyny czyści jej skład. Usunięcie turnieju nie rusza kadry ani strojów.
- Lista zgłoszeniowa (wzór wstępny, własny): każda drużyna na osobnej stronie A4 — nazwa turnieju, data z rokiem, miejsce, parafia, kategoria z rocznikami, drużyna; tabela Lp. / imię i nazwisko / rocznik / nr stroju tylko dla zaznaczonych „jedzie”, po nazwisku, plus puste wiersze do dopisania ręcznie; na dole opiekun drużyny, telefon i miejsce na pieczęć i podpis księdza. Nr stroju = komplet aktualnie wydany (nie oddany).
- Turniej „nadchodzący” = bez daty albo z datą od dziś; minione chowane pod przyciskiem.
- Odświeżenie przeglądarki na tych ekranach wraca na pulpit (jak inne podstrony panelu w SPA).
