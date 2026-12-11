# Turnieje ministranckie (moduł schowany)

**Po co:** jedno miejsce dla księdza / opiekuna do organizacji turniejów: stała kadra (kategorie wiekowe → drużyny → zawodnicy), stroje i lista zgłoszeniowa. Plan i decyzje właściciela: `docs/superpowers/plans/2026-12-11-turnieje-design.md`.

**Stan:** etap 1 (baza) i etap 2 (kadra) zrobione, tylko na LSO-dev. Stroje, turnieje i lista zgłoszeniowa — kolejne etapy (tabele już są).

## Kto i jak wchodzi

- Opiekun i pomocnik opiekuna, tylko gdy parafia ma `parishes.tournaments_enabled` (domyślnie wyłączone; włączane ręcznie SQL-em).
- Wejście: opiekun — wiersz „Turnieje” w Ustawieniach parafii (`app/(admin)/parish-settings.tsx`), pomocnik — przycisk w karcie pomocnika (`components/layout/HelperCard.tsx`). Brak pozycji w menu.
- Ministranci i rodzice nic nie widzą (RLS: `tournaments_access(parish_id)`).

## Ekrany

- `app/(admin)/tournaments.tsx` — kategorie (nazwa, roczniki od–do) z drużynami; liczba zawodników i znaczek „X poza kategorią”.
- `app/(admin)/tournament-team.tsx` — zawodnicy drużyny posortowani po nazwisku, dodawanie z aplikacji (wyszukiwarka zatwierdzonych ministrantów) albo spoza aplikacji (imię, nazwisko, rocznik), karta zawodnika: uwagi, przeniesienie, usunięcie.
- Arkusze: `components/tournaments/RosterSheets.tsx`; dane: `hooks/useTournamentRoster.ts`; logika (nazwa, rocznik, ostrzeżenia): `lib/tournaments.ts` (testy `__tests__/lib/tournaments.test.ts`).

## Reguły

- Rocznik spoza zakresu kategorii → tylko ostrzeżenie, zapis przechodzi. Zakresy admin poprawia raz w roku.
- Ministrant z aplikacji jest w jednej drużynie naraz (unikalny indeks); dodanie go do innej drużyny = pytanie o przeniesienie. Imię i rocznik zawsze z profilu.
- Osoby spoza aplikacji: tylko imię, nazwisko, rocznik (dane dzieci — minimum).
- Usunięcie zawodnika / drużyny / kategorii kasuje kadrę w dół; wydane stroje zostają w historii z zapamiętanym imieniem.
- Odświeżenie przeglądarki na tych ekranach wraca na pulpit (jak inne podstrony panelu w SPA).
