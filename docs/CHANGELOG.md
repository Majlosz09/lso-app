# Zmiany

Format: każda zmiana kodu = wpis w „Nieopublikowane”. Przy wydaniu sekcja przechodzi pod numer wersji (zob. skill `dokumentacja`). Historia sprzed 2026-10-20 jest w `git log` i `docs/plans`/`docs/redesign`.

## Nieopublikowane

## 2026-12-27 — odświeżanie widoku opiekuna-ministranta: web + OTA (wersja 1.2.0, ffab1e4, OTA ba2b8157, web entry-46597a6d)

### Dla użytkowników
- Opiekun, który też służy jako ministrant: odświeżenie strony na webie zostawia go w tym widoku, w którym był (panel opiekuna albo widok ministranta). Wcześniej odświeżenie panelu przenosiło do widoku ministranta.

### Techniczne
- `lib/navigation.ts`: `rememberArea` / `lastArea` (sessionStorage karty, tylko web) + `startViewTarget` (decyzja przy starcie, testy); `app/_layout.tsx` zapisuje bieżący widok, `app/(admin)/_layout.tsx` korzysta z `startViewTarget`. Nowa karta i telefon nadal startują w widoku ministranta. Sprawdzone odświeżenia wszystkich wspólnych adresów dla opiekuna, opiekuna-ministranta, ministranta i rodzica.

## 2026-12-27 — edycja punktów + wpisy zbiorcze: web + OTA (wersja 1.2.0, 5664238, OTA 287ddfa1, web entry-c2d9066f); SQL prod 2026-12-27 (właściciel, potwierdzone przez API)

### Dla użytkowników
- Opiekun poprawia każdy wpis punktów — za służbę, przyznany ręcznie i z importu: liczbę punktów, datę przyznania i powód, albo usuwa wpis. W profilu ministranta historia punktów jest teraz cała (wcześniej tylko 10 ostatnich), z datą i źródłem wpisu.
- Punkty → „Wpisy zbiorcze”: importy z Excela jako całość — zmiana daty całego wpisu, poprawka punktów jednej osoby, usunięcie całego wpisu. Od daty zależy, do którego sezonu liczą się punkty.

### Techniczne
- Migracja `20261228000000_points_edit.sql`: `points.point_date`, `points.batch_id` (+ przypisanie starym importom), `points_summary` i `close_points_season` liczą dzień punktu z `point_date`, RPC `edit_point`, `set_points_date`, `delete_points`. Na LSO-dev 2026-12-27; test `scripts/points-edit-smoke-dev.mjs` (12/12). Prod 2026-12-27 (dopisana do `scripts/release-prod-sql.sh`).
- `lib/pointEdits.ts` (+ testy), `components/points/PointEditSheet.tsx`, ekran `app/(admin)/point-batches.tsx`; import ustawia `batch_id`; `pointDay` uwzględnia `point_date`.

## 2026-12-27 — start opiekuna-ministranta: web + OTA (wersja 1.2.0, f343efd, OTA 849c25b2, web entry-2e88bac0)

### Dla użytkowników
- Opiekun, który też służy jako ministrant, po uruchomieniu aplikacji trafia na swój pulpit ministranta (wcześniej zawsze startował w panelu opiekuna).

### Techniczne
- Adres „/” na webie i na starcie aplikacji wybiera grupę `(admin)`. `startView` w `lib/navigation.ts` + `app/(admin)/_layout.tsx` przenosi opiekuna-ministranta raz, przy starcie, na `/(tabs)`; `app/(tabs)/_layout.tsx` zdejmuje flagę.

## 2026-12-27 — opiekun też ministrantem: web + OTA (wersja 1.2.0, 0024841, OTA 65f6debd, web entry-1a576dea); SQL prod 2026-12-27 (właściciel, potwierdzone przez API)

### Dla użytkowników
- Opiekun, który sam służy jako ministrant: w Profilu przełącznik „Jestem też ministrantem”. Taka osoba używa aplikacji jak zwykły ministrant (zapisy na dyżury, obecności, punkty, ranking), a do panelu opiekuna wchodzi z karty „Opiekun parafii” na stronie głównej lub z menu („Panel opiekuna” ↔ „Moja służba”). Opiekun może to też ustawić innemu opiekunowi w jego profilu („Służy też jako ministrant”).
- Członkowie → Opiekunowie: założyciel ma oznaczenie „Założyciel”, opiekunowie-ministranci podpis „Też ministrant”.

### Techniczne
- Migracja `20261227000000_admin_ministrant.sql`: RPC `set_admin_serves(profil, bool)` (opiekun-ministrant = `role='member'` + `is_admin=true`), `set_parish_admin` zapamiętuje i przywraca poprzednią rolę (`role_before_admin`) i porządkuje kanały czatu, `generate_schedules_from_templates` szuka autora także wśród `is_admin`. Na LSO-dev 2026-12-27; test `scripts/admin-ministrant-smoke-dev.mjs` (14/14). Prod 2026-12-27 (dopisana do `scripts/release-prod-sql.sh`).
- `lib/navigation.ts`: `isAdminMinistrant`, `navItemsFor` (dodatkowa pozycja w menu bocznym); `components/layout/AdminServesCard.tsx` (`AdminServesCard`, `AdminPanelCard`); zakładka Opiekunowie nadaje/odbiera uprawnienia przez `set_parish_admin` zamiast bezpośredniego zapisu.
- `scripts/point-seasons-smoke-dev.mjs`: daty liczone lokalnie (test padał tuż po północy).

## 2026-12-26 — sezony punktacji + drugi opiekun: web + OTA (wersja 1.2.0, 28aca24, OTA 7ee87c00, web entry-fbcc438a); SQL prod 2026-12-26 (właściciel, potwierdzone przez API)

### Dla użytkowników
- Sezony punktacji: opiekun w zakładce Punkty zamyka sezon (np. przed kolędą — podpowiedź: do 24 grudnia, nowy od 1 stycznia). Końcowy ranking trafia do „Archiwum sezonów”, które widzą ministranci, rodzice i opiekun, a nowy sezon liczy się od zera. Żadne punkty nie są usuwane, pomyłkę można cofnąć w archiwum.
- Drugi opiekun parafii: w profilu członka przycisk „Nadaj uprawnienia opiekuna” (np. dla księdza) i „Odbierz uprawnienia opiekuna”.

### Techniczne
- Migracja `20261226000000_point_seasons_coadmin.sql`: `parishes.points_season_start`, tabele `point_seasons` + `point_season_results` (czyta parafia, zapis tylko przez RPC), `points_summary.total_points` = bieżący sezon + nowa kolumna `all_time_points`, RPC `close_points_season`, `reopen_points_season`, `set_parish_admin`. Na LSO-dev 2026-12-26; test `scripts/point-seasons-smoke-dev.mjs` (25/25). Prod — czeka na właściciela (dopisana do `scripts/release-prod-sql.sh`). Starsze wersje aplikacji od razu pokazują ranking sezonu (czytają `total_points`).
- `lib/pointSeasons.ts` (+ testy), `components/points/SeasonCard.tsx`, `components/points/SeasonArchive.tsx`, trasy `point-seasons` w trzech panelach (`lib/navigation.ts`); ekrany punktów ministranta i rodzica pokazują sezon, przerwę i oddzielają historię z poprzednich sezonów.
- `lib/badges.ts`: „Top 3” tylko spośród osób z punktami > 0.

## 2026-12-17 — punkty za funkcję: web + OTA (wersja 1.2.0, 1b1e583, OTA 78056f8b, web entry-5a34ab80); SQL prod 2026-12-17 (właściciel; potwierdzone przez API)

### Dla użytkowników
- Punkty za pełnioną funkcję: opiekun w „Funkcjach liturgicznych” ustawia dodatkowe punkty (np. Lektor +2). Po potwierdzeniu obecności — w trybie zakrystii i na telefonie — osoba z taką funkcją odpowiada na pytanie „Pełniłeś dziś funkcję?” i dostaje te punkty oprócz punktów za obecność. Na telefonie można to zrobić też później przyciskiem „Pełniłem funkcję” w szczegółach służby (do 3 h po rozpoczęciu). Opiekun widzi i poprawia zaznaczenia w szczegółach służby („Lektor · +2 pkt” / „Pełnił funkcję?”).

### Techniczne
- Migracja `20261216000000_function_bonus.sql`: `parish_functions.bonus_points` (0–50), `points.function_id` + źródło `function` (jeden wpis na służbę, osobę i funkcję — indeks `points_function_once`), RPC `set_function_bonuses`, triggery cofania punktów obejmują też `function`. Test `scripts/function-bonus-smoke-dev.mjs` (12/12). Na LSO-dev 2026-12-16; prod — czeka na właściciela. Dopisana do `scripts/release-prod-sql.sh` (sprawdzenie: `set_function_bonuses(uuid,uuid,uuid[])`).
- `components/services/FunctionBonusSheet.tsx` (wspólny arkusz: kiosk, `useServiceActions`, `schedule-detail`); `hooks/useFunctions.ts` czyta `bonus_points`, a bez migracji wraca do starego zapytania.

## 2026-12-12 — Turnieje (schowane): web + OTA (wersja 1.2.0, 83fbab9, OTA 228631a3, web entry-2f77a10d); SQL prod + flaga dla parafii właściciela: `release-prod-sql.sh migrate` + `enable-tournaments`

### Dla użytkowników
- Turnieje ministranckie (schowane, na razie tylko w parafii z włączoną flagą): opiekun i pomocnik układają stałą kadrę — kategorie wiekowe z rocznikami, drużyny, zawodnicy z aplikacji albo spoza niej, z ostrzeżeniem, gdy rocznik nie pasuje do kategorii. Wejście z Ustawień parafii lub karty pomocnika. Opis: `docs/funkcje/turnieje.md`.
- Turnieje — stroje: komplety z numerami (dodawane zakresem, np. 1-15, z kolorem i rozmiarem), wydanie zawodnikowi, „Oddany” / „Zgubiony” (zgubiony od razu wycofany, można przywrócić), historia wydań, filtr „Nie oddane”, numer stroju przy zawodniku w drużynie.
- Turnieje — wydarzenia: nazwa, data, miejsce, uwagi; zgłaszanie drużyn (cały skład zaznaczony) i odznaczanie, kto nie jedzie, z licznikiem „jedzie X z Y”, numerem stroju i ostrzeżeniem o roczniku. Lista najbliższych i minionych turniejów na ekranie Turnieje.
- Turnieje — lista zgłoszeniowa: z karty turnieju wydruk / PDF albo Excel dla wybranych drużyn (zaznaczeni zawodnicy z rocznikiem i numerem stroju, miejsce na opiekuna i podpis księdza). Wzór wstępny — podmienimy, gdy organizator przyśle swój.

### Techniczne
- Migracja `20261211000000_tournaments.sql`: flaga `parishes.tournaments_enabled`, tabele `tournament_*` + `tournaments`, RLS przez `tournaments_access()`, triggery spójności parafii i składu wyjazdowego. Test `scripts/tournaments-smoke-dev.mjs` (39/39). Na LSO-dev 2026-12-11, flaga włączona w parafii demo; prod — jeszcze nie.
- Ekrany `app/(admin)/tournaments.tsx`, `tournament-team.tsx`, `components/tournaments/RosterSheets.tsx`, `hooks/useTournamentRoster.ts`, `lib/tournaments.ts` (+ testy); ścieżki dopisane do `HELPER_PATHS`.
- Stroje: `app/(admin)/tournament-kits.tsx`, `components/tournaments/KitSheets.tsx`, `hooks/useTournamentKits.ts`, `lib/tournamentKits.ts` (+ testy). Bez zmian w bazie (tabele z migracji `20261211000000`).
- Turnieje: `app/(admin)/tournament-event.tsx` (`id=new` = nowy), `hooks/useTournaments.ts`, logika `splitTournaments` / `goingCount` w `lib/tournaments.ts` (+ testy). Skład uzupełniają triggery z etapu 1.
- `scripts/release-prod-sql.sh`: migracja turniejów na liście + tryb `enable-tournaments` (flaga tylko w parafii 91a952c1…).
- Lista zgłoszeniowa: `lib/tournamentEntryForm.ts` (dane → HTML / arkusze xlsx, + testy), `components/tournaments/EntryFormSheet.tsx` (expo-print + udostępnianie na telefonie, okno druku / pobranie na webie).

## 2026-11-06 — przegląd logiki: SQL + web + OTA (wersja 1.2.0, 19f8999)

### Dla użytkowników
- Jedna frekwencja w całej aplikacji (lista Członków, profil, Statystyki, eksport, raport miesięczny, warunek awansu w ścieżce formacji): obecny ÷ (obecny + nieobecny + zapisany, którego po zamknięciu meldowania nikt nie odhaczył). Przyjęte usprawiedliwienia, czekające zgłoszenia i zamiany się nie liczą. Wcześniej trzy różne wzory — ta sama osoba miała różne %. Status w grafiku się nie zmienia.
- Usunięcie albo odwołanie służby zabiera też jej punkty za obecność (wcześniej obecność znikała, a punkty zostawały w rankingu).
- Po wypisie ze służby otwarta prośba o zamianę tej służby zamyka się sama.
- Ogłoszenie dla wybranego stopnia wysyła też powiadomienie na telefon (wcześniej tylko dzwonek w aplikacji).
- Zapis „co tydzień” dołącza wcześniejsze pojedyncze zapisy na ten sam termin, więc wypis z całego cyklu zdejmuje też je.
- Usunięcie stopnia, który ktoś ma: czytelny komunikat zamiast błędu bazy.
- „Dziś” w statystykach członka i profilu liczone wg czasu polskiego (po północy pokazywało wczoraj).
- Nowa, zmieniona albo odwołana służba pojawia się u innych od razu (wcześniej dopiero po odświeżeniu ekranu).

### Techniczne
- Migracja `20261106020000_attendance_rate.sql` (decyzja właściciela 2026-11-06): funkcja `rate_status(status, date, time, mode)`, wzór podmieniony w `_monthly_report` i `_formation_progress`. W aplikacji `rateStatus()` / `attendanceRate(rows)` w `lib/serviceRules.ts` — używane w `lib/statistics.ts`, `lib/export.ts`, members, profile, member-profile. Testy jednostkowe zaktualizowane (219/219). Na LSO-dev 2026-11-06.
- Migracja `20261106010000_logic_fixes.sql` (przegląd logiki): trigger `trg_schedules_drop_points` (BEFORE DELETE schedules → punkty checkin/penalty), `trg_assignments_close_swaps` (AFTER DELETE schedule_assignments → otwarte swap_offers cancelled), `trg_fn_notify_announcement` obsługuje stopień i pomija niezatwierdzonych/autora, `sign_up_for_slot` dopina istniejące zapisy (ON CONFLICT DO UPDATE w trybie lso.sys). Test: `scripts/logic-fixes-smoke-dev.mjs` (11/11). Na LSO-dev 2026-11-06.
- Migracja `20261105070000_schedules_realtime.sql` (audyt Etap 7, decyzja właściciela): `schedules` w publikacji `supabase_realtime` (aplikacja już słuchała tej tabeli). Na LSO-dev 2026-11-05.
- Sprawdzony i odrzucony podział pliku webu (`asyncRoutes` expo-router): start 1,27 MB zamiast 1,44 MB gzip (−12%), bo 4,3 MB to wspólne biblioteki; minusy — doładowanie przy każdym ekranie i błędy w otwartych kartach po wdrożeniu (stare części znikają). Bez zmian w `app.json`.

## 2026-11-06 — SQL + web (wersja 1.2.0, 1e82d38; OTA: właściciel)

### Dla użytkowników
- Wypis „Z całego cyklu” usuwa wszystkie przyszłe służby ze stałego zapisu „co tydzień” (wcześniej tylko klikniętą — reszta tygodni zostawała). Przycisk pokazuje, ile służb usunie.
- Rodzic może wypisać dziecko z całego cyklu „co tydzień” (wcześniej tylko z pojedynczej służby).
- Zapisy „co tydzień” ministrantów widać u opiekuna w „Stałych dyżurach” (z dopiskiem „zapisał się sam” / „zapisany przez rodzica”) i można je tam cofnąć; uwzględnia je też auto-grafik, także u pomocnika.
- Stały dyżur ustawiony przez opiekuna: ministrant wypisze się z pojedynczej służby, cały dyżur zmienia opiekun.

### Techniczne
- Migracja `20261106000000_recurring_unify.sql`: zapis „co tydzień” (`sign_up_for_slot` recurring) tworzy wiersz `recurring_assignments` (created_by = ministrant/rodzic) i ustawia `recurring_assignment_id` na każdym zapisie; nowe RPC `assignment_cycle` i `leave_recurring`; `cancel_recurring_assignments` nie kasuje służb, które już się zaczęły; stare `recurring_commitments` przeniesione (z powiązaniem przyszłych zapisów) i wyczyszczone — tabela zostaje dla starszych wersji apki. Test: `scripts/recurring-unify-smoke-dev.mjs` (23/23 + przeniesienie). LSO-dev + PROD 2026-11-06; web entry-e67616ab.

## 2026-11-05 — OTA + web (wersja 1.2.0, 9d77bc0; audyt Etap 6b, bez zmian w bazie)

OTA grupa 531b7c37 (runtime 1.2.0, iOS + Android), web app.lsoapp.com (wdrożenie a2944dbc).

### Dla użytkowników
- Grafik nie pobiera się od nowa przy każdym przejściu między Pulpitem, Grafikiem i Obecnością; zmiany od opiekuna (np. „Ułóż grafik”) odświeżają ekran raz, zamiast wielokrotnie.

### Techniczne
- `hooks/useServices.ts` (audyt Etap 6b): pobieranie przez React Query (klucz: osoba, parafia, zakres; `staleTime` 30 s), `refresh()` unieważnia grafik na wszystkich ekranach. Realtime: jedna subskrypcja na aplikację z licznikiem użytkowników (kanał przydziałów + kanał służb osobno), odświeżenie 1,5 s po ostatniej zmianie. Interfejs hooka bez zmian (`services`, `loading`, `offline`, `refresh`). Sprawdzone na lso-app-dev: 0 zapytań przy przełączaniu zakładek, 3 zmiany przydziału od opiekuna → 1 odświeżenie.
- Ustalenie: na LSO-dev `schedules` nie jest w publikacji Realtime — subskrypcja zmian służb nigdy nie działała (także przed zmianą); bez zmian w bazie, opis w `ARCHITEKTURA.md`.

## 2026-11-05 — SQL + OTA + web (wersja 1.2.0, bd5bacf; audyt Etap 6a)

OTA grupa eb5a29e9 (runtime 1.2.0, iOS + Android), web app.lsoapp.com (wdrożenie 4d4b9a9e).

### Dla użytkowników
- Zapis listy obecności na zbiórce jest natychmiastowy i „wszystko albo nic” — wcześniej przy słabym zasięgu mógł zapisać się w połowie.
- „Nowa wiadomość” od razu otwiera istniejącą rozmowę z tą osobą i nie zakłada drugiej; na liście są tylko osoby zatwierdzone w parafii.
- Meldunki zapisane bez zasięgu wysyłają się szybciej po powrocie sieci (próba co 15 s zamiast co minutę).
- Aplikacja ładuje się lżej: logo to mały plik zamiast 1,7 MB ikony sklepu; telefon sprząta stare kopie grafiku z pamięci.

### Techniczne
- Migracja `20261105050000_service_attendance_rpc.sql`: RPC `set_service_attendance(schedule, present[])` — pełna lista obecnych w jednej transakcji (dopisuje przez `check_in_and_award_points`, odznaczonym usuwa obecność i ustawia `absent`); `schedule-detail.tsx` zamiast pętli 2 zapytań na osobę.
- Migracja `20261105060000_open_dm_rpc.sql`: RPC `open_dm(target)` — znajdź lub załóż DM (blokada doradcza na parę, kanał + obaj członkowie w jednej transakcji; uprawnienia jak w politykach czatu). `app/chat/new-dm.tsx` zamiast N zapytań i dwóch kroków (zostawał pusty kanał, gdy dopisanie członków się nie udało — na LSO-dev 3 takie DM).
- `lib/servicesCache.ts` (+ test): klucze grafiku offline, sprzątanie raz na uruchomienie (minione zakresy, inne konta, stare formaty).
- `stores/checkinQueueStore.ts`: ponawianie kolejki offline co 15 s, gdy coś czeka (NetInfo wymaga paczki natywnej = nowy build).
- `assets/images/logo.png` (256 px, 115 KB) w 5 miejscach zamiast `icon.png` (1024 px, 1,7 MB); ikona aplikacji w `app.json` bez zmian.
- Test dymny `scripts/phone-rpc-smoke-dev.mjs` (12 OK). Sprawdzone na lso-app-dev (web): logo, nowa rozmowa (ta sama przy ponownym otwarciu), lista obecności na zbiórce (zapis i odznaczenie).

## 2026-11-05 — SQL na produkcji (audyt Etap 5, migracja 20261105040000_rls_initplan; bez zmian w aplikacji)

### Techniczne
- Migracja `20261105040000_rls_initplan.sql` (audyt Etap 5): w politykach RLS funkcje bez argumentów (`auth.uid()`, `my_parish_id()`, `is_parish_admin()`, `can_manage_services()` …) opakowane w `( SELECT … )` — liczone raz na zapytanie, nie dla każdego wiersza (13 wywołań: `notifications_*`, `content_reads_*`, `swap_offers_select`, `schedule_role_slots_select`, `chat_messages/polls/poll_votes_insert`, `attendance_reports_select/delete`). Znaczenie polityk bez zmian; bez zmian w aplikacji. Na LSO-dev i produkcji 2026-11-05.
- `scripts/attendance-reports-smoke-dev.mjs`: sprzątanie przez `dev-sql.sh` (ministrant usuwa tylko oczekujące zgłoszenia, więc przyjęte / odrzucone blokowały kolejny przebieg testu).

## 2026-11-05 — SQL + OTA + web (wersja 1.2.0, d037e05; audyt Etap 4 + aplikacyjna część Etapu 3)

OTA grupa 16be78b4 (runtime 1.2.0, iOS + Android), web app.lsoapp.com (wdrożenie 1a5a3f95).

### Dla użytkowników
- Koniec zdublowanych Mszy w grafiku (pojawiały się, gdy dwie osoby jednocześnie otwierały tę samą służbę albo meldowały się na nią). Logowanie trochę szybsze — telefon nie układa już grafiku na rok do przodu.

### Techniczne
- Migracja `20261105030000_schedules_unique.sql` (audyt Etap 4): unikalny indeks `schedules_one_per_slot` (parafia, dzień, godzina, rodzaj, kościół; bez służb ręcznych i cykli), `_slot_schedule` / `generate_schedules_from_templates` / `create_recurring_assignments` z `ON CONFLICT DO NOTHING`, funkcja `extend_schedule_coverage()` + pg_cron `lso-extend-schedules` (codziennie 02:20 UTC). Migracja przerywa się, jeśli w grafiku są już duplikaty. Na LSO-dev i produkcji 2026-11-05; przed wgraniem na produkcji jedna zdublowana Msza z przeszłości (8.09, 18:00, jedna parafia) oznaczona jako ręczna (`manual = true`) — bez przenoszenia obecności i punktów.
- `scripts/release-prod-sql.sh`: migracje Etapu 3 i 4 w kolejności dat.
- `stores/authStore.ts`: usunięte `ensureSchedulesCoverage` (przedłużanie grafiku przy logowaniu każdego członka) — robi to cron. Stara wersja aplikacji dalej je woła, bez szkody (bez duplikatów dzięki indeksowi).
- Test dymny `scripts/schedules-unique-smoke-dev.mjs` (9 OK: 8 równoległych `materialize_slot` → jedna służba).
- `lib/checkin.ts`: usunięty martwy kod bezpośredniego zapisu obecności (`recordAttendance`, `checkInButton`, `checkInGps`, `checkInQr`).

## 2026-11-05 — SQL na produkcji (audyt Etap 3, migracja 20261105020000_checkin_window; bez zmian w działaniu aplikacji)

### Dla użytkowników
- Meldowanie „Obecny” działa od 30 minut przed do 90 minut po rozpoczęciu służby — teraz pilnuje tego też serwer (tak działał przycisk w aplikacji). Opiekun zaznacza obecność bez ograniczeń czasu, meldunki zapisane bez zasięgu nadal przechodzą po powrocie sieci.

### Techniczne
- Migracja `20261105020000_checkin_window.sql` (audyt Etap 3): `check_in_and_award_points` — okno −30/+90 min (+5 min zapasu na zegar telefonu, Europe/Warsaw) dla osoby bez uprawnień opiekuna; `check_in_offline` — własne sprawdzenia (samodzielne meldowanie w parafii, tryb służby `none`) i wprost `check_in_and_award_points_impl`; polityka `attendance_insert` bez gałęzi własnej obecności (meldowanie tylko przez RPC). Na LSO-dev i produkcji 2026-11-05.
- Test dymny `scripts/checkin-window-smoke-dev.mjs` (9 OK); `security`, `admin-tools`, `points-approval` tworzą służby o bieżącej godzinie (`scripts/_warsaw-time.mjs`) zamiast stałej.

## 2026-11-05 — SQL + OTA + web (wersja 1.2.0, a77bdb2; audyt Etap 2)

### Dla użytkowników
- Rodzic zakładający konto wskazuje swoje dzieci, ale połączenie z nimi pojawia się dopiero po zatwierdzeniu konta przez opiekuna. Opiekun widzi wskazane dzieci w karcie oczekującej osoby („dzieci (połączy po zatwierdzeniu)”).
- Naprawione „Odłącz dziecko” w profilu rodzica — wcześniej pokazywało „Odłączono”, ale dziecko zostawało połączone.

### Techniczne
- Migracja `20261105010000_parent_link_requests.sql` (audyt Etap 2): tabela `parent_link_requests` (RLS: rodzic swoje, opiekun swojej parafii; zapis tylko przez RPC), `link_parent_to_children` (opiekun — od razu; rodzic oczekujący — prośby; zatwierdzony rodzic — błąd „poproś opiekuna”), `approve_member` łączy rodzica z dziećmi z próśb, `get_pending_members` pokazuje dzieci z próśb, trigger `trg_profiles_clear_link_requests` (zmiana parafii rodzica czyści prośby), RPC `unlink_my_child`. Zgodna wstecz: stara wersja aplikacji przy rejestracji też tylko tworzy prośby. Na LSO-dev i produkcji 2026-11-05; OTA grupa 9680c025 (runtime 1.2.0, iOS + Android), web app.lsoapp.com (wdrożenie 3e31a7f3).
- `app/(tabs)/profile.tsx`: odłączanie dziecka przez `unlink_my_child` (bezpośredni update cudzego profilu blokował RLS bez błędu). Teksty w `register.tsx`, `pending.tsx`, `members.tsx`.
- Test dymny `scripts/parent-link-smoke-dev.mjs` (13 OK); `security-smoke-dev` dostosowany do nowego przepływu (33 OK).

## 2026-11-05 — SQL na produkcji (audyt Etap 1, migracja 20261105000000_audit_hardening; bez zmian w aplikacji)

### Dla użytkowników
- Po Mszy nie da się już wypisać ze służby ani zgłosić nieobecności wstecz — nieobecność zgłaszasz najpóźniej 30 minut przed służbą, później pisz do opiekuna (tak działały przyciski w aplikacji; teraz pilnuje tego też serwer).
- Rolę w parafii (ministrant ↔ rodzic) zmienia opiekun.
- Wyciszenie na czacie i usunięcie wiadomości przez opiekuna są trwałe.

### Techniczne
- Migracja `20261105000000_audit_hardening.sql` (audyt 2026-11-05, Etap 1): triggery `trg_chat_members_protect` (członek zmienia u siebie tylko `last_read_at`) i `trg_chat_messages_protect` (bez przywracania / edycji usuniętej wiadomości i zmiany kanału, nadawcy, typu, ankiety, odpowiedzi, daty); `trg_profiles_protect_sensitive_fields` blokuje samodzielną zmianę `role` po dołączeniu do parafii oraz `rank_since`, `managed`, `claim_code`, `former_parish_id`; polityka `schedule_assignments_delete` — własny przydział tylko `assigned`, w trybie `signup`, przed godziną służby; `trg_assignments_protect` — `assigned → excused` najpóźniej 30 min przed służbą; unikalny indeks `points_one_checkin_per_service` + `check_in_and_award_points_impl` przyznaje punkty tylko gdy obecność faktycznie została wstawiona (koniec podwójnych punktów przy równoległym meldowaniu); 7 indeksów kluczy obcych. Migracja przerywa się, jeśli w bazie są już zdublowane punkty za meldowanie. Na LSO-dev i produkcji 2026-11-05; przed wgraniem na produkcji usunięto 1 zdublowany wiersz punktów za meldowanie (19.10, ta sama osoba i Msza).
- Test dymny `scripts/audit-hardening-smoke-dev.mjs`. Testy `import-claim` i `monthly-report`: `dev-sql.sh` z `--yes` (CLI w trybie agenta wymaga potwierdzenia, przez co sprzątanie nie działało); `import-claim` uwzględnia wyłączone rangi systemowe.
- Plan napraw po audycie: `docs/superpowers/plans/2026-11-05-audyt-naprawy.md`.
- `scripts/release-prod-sql.sh`: kontrole idą jako `--read-only`, wgranie migracji jako `--yes`. Nowsze Supabase CLI pyta o zgodę przy każdym zapytaniu, przez co `check` pokazywał wszystkie migracje jako „BRAKUJE”; `migrate` zatrzymywał się na bezpieczniku. `check` przy pierwszej „brakującej” migracji pokazuje surową odpowiedź CLI (błąd zapytania wyglądał jak brak migracji). Właściwa przyczyna: w terminalu Windows CLI zwraca tabelę zamiast JSON — kontrole wymuszają `-o json` i akceptują też format tabeli.

## 2026-11-03 — OTA + web (wersja 1.2.0, bdf066f)

### Dla użytkowników
- Import punktów z poprzednich okresów (Punkty → „Import”): opiekun wkleja z Excela imię i nazwisko + punkty (opcjonalnie powód), aplikacja dopasowuje osoby (bez polskich znaków, też „Nazwisko Imię”), nierozpoznane można wskazać ręcznie, a wpisy dostają wybraną datę (np. ostatni dzień przed startem aplikacji).
- Rejestracja: kod parafii jest sprawdzany przed założeniem konta — zły kod można poprawić i wysłać ponownie (wcześniej powstawało konto bez parafii, a druga próba kończyła się „email już zarejestrowany”).
- Usunięcie Mszy z grafiku (np. wyjątkowo się nie odbywa) odwołuje ją w tym dniu: nie wraca już jako „wolne miejsce z rozkładu”, zapisani dostają powiadomienie. Opiekun widzi ją w grafiku jako „odwołana” i może ją przywrócić.

### Techniczne
- `lib/importPoints.ts` (+ testy) i ekran `app/(admin)/import-points.tsx`: zwykły insert do `points` (`source = manual`, `created_at` = wybrana data, 12:00), bez zmian w bazie.
- Skrypt `scripts/seed-promotor-demo.mjs`: wypełnia świeżą parafię testową przykładowymi danymi (10 ministrantów bez konta, grafik −3/+2 tyg. z obsadą, obecności z punktami, ogłoszenia). Działa jako opiekun (klucz anon, RLS), odmawia przy innych kontach w parafii, można go uruchamiać wielokrotnie. Gdy parafia nie widzi żadnych stopni, włącza `system_ranks_enabled` (jak przełącznik w „Stopniach”). Użyty 2026-10-29 dla parafii demo promotora (prod) i na LSO-dev.
- Migracja `20261026000000_mass_cancellations.sql`: tabela `mass_cancellations`, `mass_slots()` pomija odwołane pozycje, RPC `cancel_service` / `cancel_mass_slot` / `restore_mass_slot`, trigger `trg_a_schedules_uncancel` (ręczne dodanie służby w odwołanym terminie przywraca pozycję rozkładu).
- Włączono automatyczne pilnowanie dokumentacji (hook Auto-docs).
- Dokumentacja startowa: `docs/README.md`, `ARCHITEKTURA.md`, `BAZA-DANYCH.md` (inwentarz 44 tabel, polityk RLS, ~140 funkcji, triggerów i crona złożony ze schematu produkcji 2026-09-27 + migracji), `funkcje/` (6 modułów), `decyzje/` (ADR 0001–0004).
