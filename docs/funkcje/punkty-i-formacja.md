# Punkty, rangi, odznaki, wyzwania i ścieżka formacji

**Po co:** motywować ministrantów (ranking, odznaki, wyzwania) i prowadzić ich przez kolejne stopnie formacji według jasnych wymagań.

## Punkty

- Każda zmiana punktów to wiersz w `points` z `source`:
  - `checkin` — automatycznie za obecność (funkcja meldowania),
  - `manual` — przyznane ręcznie przez opiekuna (`app/(admin)/award-points.tsx`, szybkie +1/+2/+5/−2 w `(admin-tabs)/points.tsx`, zbiorczy import punktów z poprzednich okresów z Excela z wybraną datą wpisu: `app/(admin)/import-points.tsx`),
  - `penalty` — kara za odrzucone usprawiedliwienie,
  - `challenge` — premia za wyzwanie,
  - `function` — premia za pełnioną funkcję (np. lektor czytał): kwota z `parish_functions.bonus_points` (ustawia opiekun w `app/(admin)/functions.tsx`), zaznacza osoba po meldowaniu (kiosk, telefon) albo opiekun w szczegółach służby; RPC `set_function_bonuses`, arkusz `components/services/FunctionBonusSheet.tsx`.
- Ile za służbę: **kategorie punktowania parafii** (`point_categories`, np. „Roraty” 8 pkt; przypinane do pozycji rozkładu i służb), a gdy ich nie ma — starsze `point_rules` (Msza z przydziałem / dodatkowa / nabożeństwo / zbiórka). Ekran: `app/(admin)/point-rules.tsx`.
- Korekta punktów za konkretną obecność: `set_attendance_points` (opiekun, „+N pkt” w szczegółach służby i w profilu członka).
- Usunięcie obecności cofa jej punkty (trigger).
- Ekrany: ministrant `app/(tabs)/points.tsx` (ranking, historia), `badge-catalog.tsx`, `member-profile.tsx`; rodzic `(parent-tabs)/points.tsx`.

## Sezony punktacji

- Ranking liczy punkty **bieżącego sezonu** — od `parishes.points_season_start` (NULL = od początku, jak przed wprowadzeniem sezonów). Typowo: sezon do Wigilii (za punkty jest kolęda), nowy od 1 stycznia.
- Opiekun w zakładce Punkty (karta „Sezon punktacji”, `components/points/SeasonCard.tsx`) zamyka sezon: nazwa, ostatni dzień, początek nowego (podpowiedź 24.12 → 1.01, `lib/pointSeasons.ts` → `defaultSeasonClose`). RPC `close_points_season` zapisuje końcowy ranking w archiwum.
- **Nic się nie usuwa** — punkty zostają w historii i w `all_time_points`. Dni między końcem a startem (np. 25–31 grudnia) nie liczą się do żadnego sezonu; ministrant i rodzic widzą wtedy zamiast rankingu komunikat „Nowy sezon zaczyna się …”.
- Archiwum (`components/points/SeasonArchive.tsx`, trasy `(tabs)/point-seasons`, `(parent)/point-seasons`, `(admin)/point-seasons`) widzą wszyscy z parafii; opiekun może tam cofnąć ostatnie zamknięcie (`reopen_points_season`).
- Sezon dotyczy tylko punktów: liczba służb, frekwencja, formacja i odznaki liczą się dalej łącznie. Odznaka „Top 3” bierze tylko osoby z punktami > 0 (po resecie nikt jej nie dostaje przypadkiem).
- Punkty za obecność dopisane po zamknięciu za dzień z zamkniętego sezonu nie trafią już do jego archiwum.

## Rangi (stopnie)

- `ranks` — stopnie parafii; **systemowe** stopnie są opcjonalne (`parishes.system_ranks_enabled`, domyślnie wyłączone, `rank_available`).
- Nadawanie: opiekun (`app/(admin)/rank-assignment.tsx`), zarządzanie listą: `rank-management.tsx`. Data nadania zapisuje się w `profiles.rank_since`.

## Ścieżka formacji

- Wymagania do stopnia (`rank_requirements`): minimalna liczba służb, miesięcy w obecnym stopniu, frekwencja %, opcjonalnie przeczytane działy/hasła Wiedzy.
- `formation_progress(profil)` liczy postęp (karta `FormationProgressCard` u ministranta), `formation_ready()` — kto spełnił wymagania (lista „Do awansu” u opiekuna: `app/(admin)/promotions.tsx`, kafelek na pulpicie).
- Awans zatwierdza opiekun — system niczego nie zmienia sam.

## Odznaki

- `badge_definitions` (automatyczne i nadawane ręcznie) + `member_badges`. Kryteria automatyczne liczy `lib/badges.ts` (np. „Regularny” — ≥ 80% obecności w 30 dni).
- Zarządzanie: `app/(admin)/badge-management.tsx`.

## Wyzwania sezonowe

- `challenges`: okres (stałe daty albo z kalendarza liturgicznego — szablony w `lib/challenges.ts`), cel (liczba służb pasujących do filtra tytułu / kategorii), premia punktowa.
- Postęp liczy trigger na obecności (`trg_attendance_challenges` → `_challenges_recount`); po osiągnięciu celu powstaje `challenge_completions` i punkty `challenge`.
- Ekrany: opiekun `app/(admin)/challenges.tsx`, ministrant — karty `ChallengeCards` na pulpicie (`challenge_board`).
