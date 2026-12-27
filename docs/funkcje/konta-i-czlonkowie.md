# Konta, parafie, członkowie i rodzice

**Po co:** parafia zakłada się sama, ministranci i rodzice dołączają kodem, opiekun zatwierdza i zarządza członkami — także dziećmi, które nie mają własnego telefonu ani konta.

## Wejście do aplikacji

1. `app/(auth)/welcome.tsx` → rejestracja (`register.tsx`) albo logowanie (`login.tsx`). Reset hasła: `ForgotPasswordModal` + `reset-password.tsx` (e-mail z Supabase Auth).
2. Rejestracja tworzy konto w Supabase Auth; trigger `handle_new_user` zakłada profil.
3. Dołączenie do parafii **kodem zaproszenia** (`parishes.invite_code`, `get_parish_by_invite_code`) albo **kodem osobistym** z kartki od opiekuna (profil zarządzany — patrz niżej).
4. Konto czeka na zatwierdzenie (`pending.tsx`) — opiekun widzi oczekujących (`get_pending_members`, licznik w menu) i zatwierdza (`approve_member`).
5. Nowa parafia: osoba bez parafii może ją założyć (`parish-setup.tsx`, onboarding opiekuna `app/(admin)/onboarding.tsx` — m.in. pytanie o tryb niedzieli). Limit: 5 parafii na osobę.

## Członkowie (opiekun)

- Lista i szczegóły: `app/(admin)/(admin-tabs)/members.tsx` (na webie tabela + panel boczny), `member-detail.tsx` (dane, funkcje liturgiczne, stopień, punkty, obecności, pomocnik).
- Zmiana roli: `set_member_role`; pomocnik opiekuna: `profiles.is_helper` (może nadać tylko opiekun).
- Drugi opiekun (np. ksiądz): karta „Opiekun parafii” w `member-detail.tsx` → `set_parish_admin`. Osoba musi mieć konto i być zatwierdzona (dołącza kodem zaproszenia jako ministrant). Dostaje `role = 'admin'`, znika z rankingu; panel opiekuna widzi po ponownym uruchomieniu aplikacji. Odebranie → wraca jako ministrant. Założyciela parafii (`parishes.created_by`) nie można pozbawić uprawnień, nikt nie zmienia ich sam sobie. To samo robi zakładka Członkowie → Opiekunowie (też przez `set_parish_admin`).
- Opiekun, który sam służy (np. założyciel będący ministrantem): przełącznik „Jestem też ministrantem” w Profilu (`components/layout/AdminServesCard.tsx`) lub „Służy też jako ministrant” w karcie opiekuna w `member-detail.tsx` → `set_admin_serves`. Profil dostaje `role = 'member'` + `is_admin = true`: aplikacja otwiera się w widoku ministranta (punkty, ranking, dyżury), na stronie głównej jest karta „Opiekun parafii”, a w menu „Panel opiekuna” / „Moja służba” (`navItemsFor` w `lib/navigation.ts`). Wyłączenie wraca do `role = 'admin'` — punkty zostają w bazie, osoba tylko znika z rankingu.
- Usunięcie z parafii: `remove_member_from_parish` — osoba traci dostęp, ale jej imię zostaje w historii (opiekun widzi byłych członków przez `former_parish_id`).

## Ministranci bez konta (profile zarządzane)

- Opiekun importuje listę z Excela / Arkuszy Google lub CSV (`app/(admin)/import-members.tsx`, `lib/importMembers.ts` → `import_members`). Powstają profile `managed` z kodem osobistym (`claim_code`) — można wydrukować karteczki z kodami.
- Dziecko (albo rodzic) zakłada później konto i wpisuje kod → `claim_member_profile` przenosi całą historię na nowe konto. Kod można wygenerować ponownie (`regenerate_claim_code`).
- Do czasu przejęcia profil normalnie występuje w grafiku, obecności i punktach (opiekun lub tryb zakrystii melduje za niego).

## Rodzic

- Rodzic rejestruje się z rolą `parent` i łączy z dziećmi (`get_parish_children_by_code` + `link_parent_to_children`; dziecko ma `parent_id`).
- Widzi dyżury, punkty, miejsce w rankingu i frekwencję dzieci (`hooks/useChildren`, `app/(parent)/`), dostaje powiadomienia o ich służbach (`add_notification_with_parent`).
- Może za dziecko: zapisać na służbę (raz / co tydzień), wypisać, zgłosić nieobecność lub obecność po fakcie.
- Kanał „Ministranci” na czacie rodzic widzi tylko do odczytu i tylko wtedy, gdy parafia to włączy (`parishes.parents_see_general`, domyślnie wyłączone).

## Prywatność i RODO

- Eksport własnych danych: `export_my_data` (`ExportMyDataButton`).
- Usunięcie konta: `delete_my_account` (`DeleteAccountButton`) — usuwa konto i profil.
- Telefon i rocznik są widoczne tylko w obrębie parafii (RLS); od audytu 2026-09-27 dane innych parafii nie są dostępne.
- Kontakt w tekstach prawnych: lsoapp@parafia-borzapilski.pl; polityka prywatności: `docs/privacy-policy.html`.
