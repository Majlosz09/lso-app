# Turnieje ministranckie — plan (2026-12-11)

Status: **plan uzgodniony w całości, nic jeszcze nie zbudowane.**

## Cel

Opiekun (i pomocnik opiekuna) ma w jednym, schowanym miejscu:
- kategorie wiekowe z zakresem roczników,
- stałe drużyny w każdej kategorii i ich zawodników (z aplikacji albo spoza niej) z rocznikami,
- stroje: kto ma jaki komplet z jakim numerem i czy go oddał,
- turnieje z przypisanymi drużynami i składem wyjazdowym,
- listę zgłoszeniową do turnieju.

## Decyzje (uzgodnione z właścicielem)

| # | Temat | Decyzja |
|---|---|---|
| 1 | Struktura | Kategorie → drużyny → zawodnicy są **stałe** (niezależne od turnieju), edytowalne w dowolnym momencie. Turnieje to osobne wydarzenia, do których przypisuje się drużyny. |
| 2 | Skład na turniej | Przy turnieju zaznacza się, kto jedzie (**domyślnie cała drużyna**, można odznaczyć). |
| 3 | Roczniki | Kategoria ma zakres `rocznik_od–rocznik_do`. Admin poprawia zakresy raz w roku; aplikacja **ostrzega** (nie blokuje), gdy zawodnik nie pasuje do kategorii. |
| 4 | Jedna drużyna na osobę | Zawodnik może być **tylko w jednej drużynie** (w danym roku gra w jednej kategorii) — wymuszone w bazie. |
| 5 | Stroje | Strój = **cały komplet** (bez rozbijania na elementy), z numerem. Przypisywany co jakiś czas, nie na stałe. Po oddaniu znika przy zawodniku; wydania zostają w historii. |
| 6 | Dostęp | Opiekun **i pomocnik opiekuna** (`can_manage_services()`). Ministranci i rodzice na razie nic nie widzą. |
| 7 | Widoczność | Funkcja schowana: flaga `parishes.tournaments_enabled` (domyślnie `false`), włączona tylko dla parafii właściciela (91a952c1). Wejście z Ustawień parafii, bez pozycji w menu. |
| 8 | Historia | Turnieje zostają po zakończeniu (kto pojechał), wydania strojów zostają w historii. |
| 9 | Platformy | Web + iOS + Android (jak każda zmiana lso-app). |

## Model danych (szkic)

```
parishes.tournaments_enabled  boolean not null default false

tournament_categories   id, parish_id, name, rocznik_from, rocznik_to, sort_order, created_at
tournament_teams        id, parish_id, category_id → categories (cascade), name, sort_order
tournament_players      id, parish_id, team_id → teams (cascade),
                        profile_id → profiles (null = osoba spoza aplikacji),
                        first_name, last_name, rocznik      -- tylko gdy profile_id is null
                        notes, created_at
                        UNIQUE (profile_id) where profile_id is not null   -- decyzja 4
                        CHECK: profile_id albo (first_name, last_name) wypełnione
kits                    id, parish_id, number, size (opcjonalnie), label/kolor (opcjonalnie), active
                        UNIQUE (parish_id, label, number)
kit_assignments         id, parish_id, kit_id, player_id → players,
                        issued_at, returned_at (null = u zawodnika), status ('out'|'returned'|'lost')
                        UNIQUE (kit_id) where returned_at is null   -- jeden komplet = jedna osoba naraz
tournaments             id, parish_id, name, date, place, notes, status
tournament_entries      tournament_id, team_id                  -- drużyny na turnieju
tournament_lineup       tournament_id, player_id                -- kto jedzie (domyślnie wszyscy z drużyny)
```

Zawodnik z aplikacji: imię, nazwisko i rocznik czytane z `profiles` (nie kopiujemy). Zawodnik spoza aplikacji: tylko imię, nazwisko i rocznik — **bez telefonu ani innych danych** (to dane dzieci, RODO).

RLS: wszystkie tabele `parish_id = get_my_parish_id() AND can_manage_services()` dla odczytu i zapisu, a dodatkowo `tournaments_enabled` parafii.

Usuwanie: zawodnik usunięty z drużyny po prostu znika (można go potem dopisać do innej kategorii). Usunięcie profilu ministranta → `ON DELETE CASCADE`, zawodnik znika z drużyny. Otwarte wydania strojów: przed usunięciem zawodnika aplikacja ostrzega „ma strój nr X — oznacz jako oddany/zgubiony”; historia wydań zostaje (`player_id` → `SET NULL` + zapisane w wydaniu imię i nazwisko). To narzędzie organizacyjne dla opiekuna, nie rejestr.

## Ekrany

`app/(admin)/tournaments/…` (dodać do `HELPER_PATHS` i `lib/navigation.ts`):

1. **Turnieje — start**: najbliższe turnieje + skróty: Kategorie i drużyny, Stroje.
2. **Kategorie i drużyny**: lista kategorii (nazwa, roczniki) → drużyny → zawodnicy. Dodawanie zawodnika: wyszukiwarka ministrantów z parafii (DropdownSelect, pokazuje rocznik) albo „Dodaj spoza aplikacji”. Czerwony znacznik przy roczniku spoza zakresu kategorii. Przy zawodniku: aktualny strój (numer), jeśli ma.
3. **Stroje**: lista kompletów z numerami i statusem (wolny / u kogo / zgubiony); filtr „nie oddane”. Wydaj → wybór zawodnika; Oddany / Zgubiony jednym przyciskiem. Historia wydań kompletu.
4. **Turniej**: nazwa, data, miejsce; przypisanie drużyn; przy każdej drużynie lista z zaznaczeniem „jedzie”; ostrzeżenia o rocznikach; przycisk listy zgłoszeniowej.

## Lista zgłoszeniowa

Brak wzoru organizatora → **własny, wstępny wzór w kodzie**, do podmiany, gdy pojawi się prawdziwy formularz. Generator w jednym pliku (`lib/tournamentEntryForm.ts`), żeby podmiana dotyczyła tylko jego.

Wstępny wzór (osobno dla każdej drużyny na turnieju), wydruk/PDF + xlsx:
- nagłówek: nazwa turnieju, data, miejsce; parafia; kategoria (z zakresem roczników); nazwa drużyny,
- tabela: Lp., imię i nazwisko, rocznik, nr stroju — tylko zawodnicy zaznaczeni jako „jedzie”,
- stopka: opiekun drużyny (imię, telefon — do wpisania ręcznie), miejsce na podpis i pieczęć księdza proboszcza/opiekuna.

## Etapy

1. **Baza** (LSO-dev): migracja tabel + RLS + flaga; test dymny RLS (opiekun / pomocnik / ministrant / inna parafia).
2. **Kategorie, drużyny, zawodnicy** + ostrzeżenia o rocznikach + wejście z Ustawień parafii.
3. **Stroje**: komplety, wydanie/oddanie/zgubienie, historia, znacznik przy zawodniku.
4. **Turnieje**: wydarzenia, przypisanie drużyn, skład wyjazdowy.
5. **Lista zgłoszeniowa** (wg formularza organizatora).
6. Prod: SQL → push → web → OTA (skill `wydanie-aplikacji`), flaga włączona tylko dla 91a952c1; dokumentacja (`docs/funkcje/`, `BAZA-DANYCH.md`, CHANGELOG).

## Później (poza zakresem)

Widok ministranta/rodzica („masz strój nr 7, oddaj”), zgody rodziców, zamiana osoby spoza aplikacji na konto, wyniki/miejsca w turnieju.
