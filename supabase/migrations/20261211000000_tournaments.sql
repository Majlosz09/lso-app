-- =============================================================
-- Turnieje ministranckie (etap 1: baza) — 2026-12-11
-- Plan: docs/superpowers/plans/2026-12-11-turnieje-design.md
--
-- Stała kadra: kategorie (roczniki od–do) → drużyny → zawodnicy (ministrant z aplikacji
-- albo osoba spoza aplikacji). Stroje (komplety z numerem) wydawane zawodnikom, z historią.
-- Turnieje: wydarzenia, do których przypisuje się drużyny; skład wyjazdowy = lineup.
--
-- Dostęp: opiekun + pomocnik opiekuna (can_manage_services()) z własnej parafii,
-- i tylko gdy parafia ma włączoną flagę tournaments_enabled (funkcja schowana).
-- Ministranci i rodzice nie widzą nic.
-- =============================================================

BEGIN;

ALTER TABLE public.parishes ADD COLUMN IF NOT EXISTS tournaments_enabled boolean NOT NULL DEFAULT false;

-- Jedno sprawdzenie dostępu dla wszystkich tabel turniejowych
CREATE OR REPLACE FUNCTION public.tournaments_access(p_parish_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_parish_id IS NOT NULL
     AND p_parish_id = my_parish_id()
     AND can_manage_services()
     AND EXISTS (SELECT 1 FROM parishes WHERE id = p_parish_id AND tournaments_enabled)
$$;
REVOKE EXECUTE ON FUNCTION public.tournaments_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tournaments_access(uuid) TO authenticated;

-- ---------- Kadra ----------

CREATE TABLE IF NOT EXISTS public.tournament_categories (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parish_id     uuid NOT NULL REFERENCES public.parishes(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  rocznik_from  int  CHECK (rocznik_from BETWEEN 1950 AND 2100),
  rocznik_to    int  CHECK (rocznik_to   BETWEEN 1950 AND 2100),
  sort_order    int  NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (rocznik_from IS NULL OR rocznik_to IS NULL OR rocznik_from <= rocznik_to)
);
CREATE INDEX IF NOT EXISTS tournament_categories_parish_idx ON public.tournament_categories(parish_id);

CREATE TABLE IF NOT EXISTS public.tournament_teams (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parish_id    uuid NOT NULL REFERENCES public.parishes(id) ON DELETE CASCADE,
  category_id  uuid NOT NULL REFERENCES public.tournament_categories(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  sort_order   int  NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tournament_teams_category_idx ON public.tournament_teams(category_id);
CREATE INDEX IF NOT EXISTS tournament_teams_parish_idx ON public.tournament_teams(parish_id);

CREATE TABLE IF NOT EXISTS public.tournament_players (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parish_id   uuid NOT NULL REFERENCES public.parishes(id) ON DELETE CASCADE,
  team_id     uuid NOT NULL REFERENCES public.tournament_teams(id) ON DELETE CASCADE,
  -- ministrant z aplikacji (imię i rocznik czytane z profiles) …
  profile_id  uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- … albo osoba spoza aplikacji: tylko imię, nazwisko, rocznik (dane dzieci — minimum)
  first_name  text CHECK (first_name IS NULL OR length(btrim(first_name)) BETWEEN 1 AND 60),
  last_name   text CHECK (last_name  IS NULL OR length(btrim(last_name))  BETWEEN 1 AND 60),
  rocznik     int  CHECK (rocznik BETWEEN 1950 AND 2100),
  notes       text CHECK (notes IS NULL OR length(notes) <= 300),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (profile_id IS NOT NULL AND first_name IS NULL AND last_name IS NULL AND rocznik IS NULL)
    OR (profile_id IS NULL AND first_name IS NOT NULL AND last_name IS NOT NULL)
  )
);
-- Ministrant gra w jednej drużynie (w danym roku jedna kategoria)
CREATE UNIQUE INDEX IF NOT EXISTS tournament_players_profile_uniq
  ON public.tournament_players(profile_id) WHERE profile_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS tournament_players_team_idx ON public.tournament_players(team_id);
CREATE INDEX IF NOT EXISTS tournament_players_parish_idx ON public.tournament_players(parish_id);

-- ---------- Stroje ----------

CREATE TABLE IF NOT EXISTS public.tournament_kits (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parish_id   uuid NOT NULL REFERENCES public.parishes(id) ON DELETE CASCADE,
  set_name    text NOT NULL DEFAULT '' CHECK (length(set_name) <= 40),   -- komplet / kolor, puste = jedyny
  number      int  NOT NULL CHECK (number BETWEEN 0 AND 999),
  size        text CHECK (size IS NULL OR length(size) <= 20),
  notes       text CHECK (notes IS NULL OR length(notes) <= 300),
  active      boolean NOT NULL DEFAULT true,                              -- wycofany zamiast usuwania (historia)
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (parish_id, set_name, number)
);

CREATE TABLE IF NOT EXISTS public.tournament_kit_assignments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parish_id    uuid NOT NULL REFERENCES public.parishes(id) ON DELETE CASCADE,
  kit_id       uuid NOT NULL REFERENCES public.tournament_kits(id) ON DELETE CASCADE,
  -- zawodnik usunięty z kadry → wydanie zostaje (historia; strój może nadal być u dziecka)
  player_id    uuid REFERENCES public.tournament_players(id) ON DELETE SET NULL,
  player_name  text NOT NULL DEFAULT '',                                  -- uzupełnia trigger
  status       text NOT NULL DEFAULT 'out' CHECK (status IN ('out', 'returned', 'lost')),
  issued_at    date NOT NULL DEFAULT current_date,
  returned_at  date,                                                      -- data oddania / zgubienia
  created_by   uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'out') = (returned_at IS NULL)),
  CHECK (returned_at IS NULL OR returned_at >= issued_at)
);
-- komplet jest naraz u jednej osoby, a osoba ma naraz jeden komplet
CREATE UNIQUE INDEX IF NOT EXISTS tournament_kit_out_kit_uniq
  ON public.tournament_kit_assignments(kit_id) WHERE status = 'out';
CREATE UNIQUE INDEX IF NOT EXISTS tournament_kit_out_player_uniq
  ON public.tournament_kit_assignments(player_id) WHERE status = 'out' AND player_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS tournament_kit_assignments_parish_idx ON public.tournament_kit_assignments(parish_id);

-- ---------- Turnieje ----------

CREATE TABLE IF NOT EXISTS public.tournaments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parish_id   uuid NOT NULL REFERENCES public.parishes(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  date        date,
  place       text CHECK (place IS NULL OR length(place) <= 200),
  notes       text CHECK (notes IS NULL OR length(notes) <= 1000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tournaments_parish_date_idx ON public.tournaments(parish_id, date);

-- drużyny zgłoszone na turniej
CREATE TABLE IF NOT EXISTS public.tournament_entries (
  tournament_id  uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_id        uuid NOT NULL REFERENCES public.tournament_teams(id) ON DELETE CASCADE,
  parish_id      uuid NOT NULL REFERENCES public.parishes(id) ON DELETE CASCADE,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, team_id)
);
CREATE INDEX IF NOT EXISTS tournament_entries_team_idx ON public.tournament_entries(team_id);

-- skład wyjazdowy: kto jedzie (przy zgłoszeniu drużyny wpisywani są wszyscy jej zawodnicy)
CREATE TABLE IF NOT EXISTS public.tournament_lineup (
  tournament_id  uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  player_id      uuid NOT NULL REFERENCES public.tournament_players(id) ON DELETE CASCADE,
  parish_id      uuid NOT NULL REFERENCES public.parishes(id) ON DELETE CASCADE,
  PRIMARY KEY (tournament_id, player_id)
);
CREATE INDEX IF NOT EXISTS tournament_lineup_player_idx ON public.tournament_lineup(player_id);

-- ---------- Spójność: parish_id zawsze z rodzica ----------
-- Klient nie może podpiąć drużyny pod kategorię cudzej parafii itp.: parish_id jest
-- nadpisywany z rekordu nadrzędnego, a RLS (WITH CHECK) odrzuca, jeśli to nie jego parafia.

CREATE OR REPLACE FUNCTION public.trg_tournament_parish_from_parent()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parish uuid;
  v_other  uuid;
BEGIN
  IF TG_TABLE_NAME = 'tournament_teams' THEN
    SELECT parish_id INTO v_parish FROM tournament_categories WHERE id = NEW.category_id;
  ELSIF TG_TABLE_NAME = 'tournament_players' THEN
    SELECT parish_id INTO v_parish FROM tournament_teams WHERE id = NEW.team_id;
    IF NEW.profile_id IS NOT NULL THEN
      SELECT parish_id INTO v_other FROM profiles WHERE id = NEW.profile_id AND role <> 'parent';
      IF v_other IS DISTINCT FROM v_parish THEN
        RAISE EXCEPTION 'Ten ministrant nie należy do parafii';
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'tournament_kit_assignments' THEN
    SELECT parish_id INTO v_parish FROM tournament_kits WHERE id = NEW.kit_id;
    IF NEW.player_id IS NOT NULL THEN
      SELECT parish_id INTO v_other FROM tournament_players WHERE id = NEW.player_id;
      IF v_other IS DISTINCT FROM v_parish THEN
        RAISE EXCEPTION 'Zawodnik i strój muszą być z tej samej parafii';
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME IN ('tournament_entries', 'tournament_lineup') THEN
    SELECT parish_id INTO v_parish FROM tournaments WHERE id = NEW.tournament_id;
    IF TG_TABLE_NAME = 'tournament_entries' THEN
      SELECT parish_id INTO v_other FROM tournament_teams WHERE id = NEW.team_id;
    ELSE
      SELECT parish_id INTO v_other FROM tournament_players WHERE id = NEW.player_id;
    END IF;
    IF v_other IS DISTINCT FROM v_parish THEN
      RAISE EXCEPTION 'Turniej i drużyna muszą być z tej samej parafii';
    END IF;
  END IF;
  IF v_parish IS NULL THEN
    RAISE EXCEPTION 'Nie znaleziono rekordu nadrzędnego';
  END IF;
  NEW.parish_id := v_parish;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_parish_from_parent ON public.tournament_teams;
CREATE TRIGGER trg_parish_from_parent BEFORE INSERT OR UPDATE OF category_id, parish_id ON public.tournament_teams
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_parish_from_parent();
DROP TRIGGER IF EXISTS trg_parish_from_parent ON public.tournament_players;
CREATE TRIGGER trg_parish_from_parent BEFORE INSERT OR UPDATE OF team_id, profile_id, parish_id ON public.tournament_players
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_parish_from_parent();
DROP TRIGGER IF EXISTS trg_parish_from_parent ON public.tournament_kit_assignments;
CREATE TRIGGER trg_parish_from_parent BEFORE INSERT OR UPDATE OF kit_id, player_id, parish_id ON public.tournament_kit_assignments
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_parish_from_parent();
DROP TRIGGER IF EXISTS trg_parish_from_parent ON public.tournament_entries;
CREATE TRIGGER trg_parish_from_parent BEFORE INSERT OR UPDATE ON public.tournament_entries
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_parish_from_parent();
DROP TRIGGER IF EXISTS trg_parish_from_parent ON public.tournament_lineup;
CREATE TRIGGER trg_parish_from_parent BEFORE INSERT OR UPDATE ON public.tournament_lineup
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_parish_from_parent();

-- Kategoria, strój i turniej nie zmieniają parafii (parish_id ustalany przy wstawieniu)
CREATE OR REPLACE FUNCTION public.trg_tournament_parish_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.parish_id IS DISTINCT FROM OLD.parish_id THEN
    RAISE EXCEPTION 'Nie można przenieść do innej parafii';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_parish_immutable ON public.tournament_categories;
CREATE TRIGGER trg_parish_immutable BEFORE UPDATE OF parish_id ON public.tournament_categories
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_parish_immutable();
DROP TRIGGER IF EXISTS trg_parish_immutable ON public.tournament_kits;
CREATE TRIGGER trg_parish_immutable BEFORE UPDATE OF parish_id ON public.tournament_kits
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_parish_immutable();
DROP TRIGGER IF EXISTS trg_parish_immutable ON public.tournaments;
CREATE TRIGGER trg_parish_immutable BEFORE UPDATE OF parish_id ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_parish_immutable();

-- ---------- Wydanie stroju: imię zawodnika zapamiętane w historii ----------

CREATE OR REPLACE FUNCTION public.trg_tournament_kit_assignment_name()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.player_id IS NULL THEN
    RAISE EXCEPTION 'Strój wydaje się zawodnikowi z kadry';
  END IF;
  IF NEW.player_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.player_id IS DISTINCT FROM OLD.player_id) THEN
    SELECT coalesce(pr.full_name, btrim(tp.first_name || ' ' || tp.last_name))
      INTO NEW.player_name
      FROM tournament_players tp LEFT JOIN profiles pr ON pr.id = tp.profile_id
     WHERE tp.id = NEW.player_id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_kit_assignment_name ON public.tournament_kit_assignments;
CREATE TRIGGER trg_kit_assignment_name BEFORE INSERT OR UPDATE OF player_id ON public.tournament_kit_assignments
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_kit_assignment_name();

-- Nie wydaje się stroju wycofanego z użytku
CREATE OR REPLACE FUNCTION public.trg_tournament_kit_active()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM tournament_kits WHERE id = NEW.kit_id AND active) THEN
    RAISE EXCEPTION 'Ten strój jest wycofany z użytku';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_kit_active ON public.tournament_kit_assignments;
CREATE TRIGGER trg_kit_active BEFORE INSERT ON public.tournament_kit_assignments
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_kit_active();

-- ---------- Skład wyjazdowy: automatyczne uzupełnianie ----------
-- 1) Zgłoszenie drużyny na turniej → wszyscy jej zawodnicy w składzie.
-- 2) Wycofanie drużyny → jej zawodnicy znikają ze składu tego turnieju.
-- 3) Nowy zawodnik w drużynie / przeniesienie do innej drużyny → skład przyszłych
--    turniejów (data dziś lub później albo bez daty) poprawia się sam; przeszłe zostają jako historia.

CREATE OR REPLACE FUNCTION public.trg_tournament_entry_lineup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO tournament_lineup (tournament_id, player_id, parish_id)
    SELECT NEW.tournament_id, tp.id, NEW.parish_id
      FROM tournament_players tp WHERE tp.team_id = NEW.team_id
    ON CONFLICT DO NOTHING;
    RETURN NEW;
  ELSE
    DELETE FROM tournament_lineup l
     USING tournament_players tp
     WHERE l.tournament_id = OLD.tournament_id AND l.player_id = tp.id AND tp.team_id = OLD.team_id;
    RETURN OLD;
  END IF;
END;
$$;
DROP TRIGGER IF EXISTS trg_entry_lineup_ins ON public.tournament_entries;
CREATE TRIGGER trg_entry_lineup_ins AFTER INSERT ON public.tournament_entries
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_entry_lineup();
DROP TRIGGER IF EXISTS trg_entry_lineup_del ON public.tournament_entries;
CREATE TRIGGER trg_entry_lineup_del BEFORE DELETE ON public.tournament_entries
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_entry_lineup();

CREATE OR REPLACE FUNCTION public.trg_tournament_player_lineup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.team_id IS NOT DISTINCT FROM OLD.team_id THEN RETURN NEW; END IF;
    DELETE FROM tournament_lineup l
     USING tournaments t
     WHERE l.player_id = NEW.id AND t.id = l.tournament_id
       AND (t.date IS NULL OR t.date >= current_date);
  END IF;
  INSERT INTO tournament_lineup (tournament_id, player_id, parish_id)
  SELECT e.tournament_id, NEW.id, NEW.parish_id
    FROM tournament_entries e JOIN tournaments t ON t.id = e.tournament_id
   WHERE e.team_id = NEW.team_id AND (t.date IS NULL OR t.date >= current_date)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_player_lineup ON public.tournament_players;
CREATE TRIGGER trg_player_lineup AFTER INSERT OR UPDATE OF team_id ON public.tournament_players
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_player_lineup();

-- Do składu można dopisać tylko zawodnika drużyny zgłoszonej na ten turniej
CREATE OR REPLACE FUNCTION public.trg_tournament_lineup_check()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM tournament_entries e JOIN tournament_players tp ON tp.team_id = e.team_id
     WHERE e.tournament_id = NEW.tournament_id AND tp.id = NEW.player_id
  ) THEN
    RAISE EXCEPTION 'Drużyna tego zawodnika nie jest zgłoszona na turniej';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_lineup_check ON public.tournament_lineup;
CREATE TRIGGER trg_lineup_check BEFORE INSERT ON public.tournament_lineup
  FOR EACH ROW EXECUTE FUNCTION public.trg_tournament_lineup_check();

-- Funkcje triggerów nie są do wołania z API
REVOKE ALL ON FUNCTION public.trg_tournament_parish_from_parent() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_tournament_parish_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_tournament_kit_assignment_name() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_tournament_kit_active() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_tournament_entry_lineup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_tournament_player_lineup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_tournament_lineup_check() FROM PUBLIC, anon, authenticated;

-- ---------- RLS ----------

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'tournament_categories', 'tournament_teams', 'tournament_players',
    'tournament_kits', 'tournament_kit_assignments',
    'tournaments', 'tournament_entries', 'tournament_lineup'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS tournaments_staff ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY tournaments_staff ON public.%I FOR ALL TO authenticated
         USING (public.tournaments_access(parish_id))
         WITH CHECK (public.tournaments_access(parish_id))', t);
  END LOOP;
END $$;

COMMIT;
