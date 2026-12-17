-- =============================================================
-- Punkty za pełnioną funkcję (2026-12-16)
-- Prośba parafii: lektor przy meldowaniu (telefon albo tablet w zakrystii) zaznacza, że czytał, i dostaje więcej
-- punktów niż za samą obecność — bez ręcznego dopisywania przez opiekuna.
--
-- 1. parish_functions.bonus_points — ile punktów dodaje funkcja na służbie (0 = funkcja bez bonusu).
-- 2. points.function_id + źródło 'function' — osobny wpis w księdze punktów, najwyżej jeden na
--    (służba, osoba, funkcja).
-- 3. set_function_bonuses(schedule, profile, function_ids[]) — ustawia pełną listę pełnionych funkcji:
--    dopisuje brakujące, usuwa odznaczone. Ministrant sam dla siebie (tylko gdy jest obecny, do 3 h po
--    rozpoczęciu), opiekun / pomocnik / tablet w zakrystii dla każdego w dowolnym czasie.
-- 4. Odznaczenie obecności i usunięcie służby zabierają też punkty za funkcję.
-- =============================================================

BEGIN;

ALTER TABLE public.parish_functions ADD COLUMN IF NOT EXISTS bonus_points smallint NOT NULL DEFAULT 0;
ALTER TABLE public.parish_functions DROP CONSTRAINT IF EXISTS parish_functions_bonus_points_check;
ALTER TABLE public.parish_functions ADD CONSTRAINT parish_functions_bonus_points_check CHECK (bonus_points BETWEEN 0 AND 50);

ALTER TABLE public.points ADD COLUMN IF NOT EXISTS function_id uuid REFERENCES public.parish_functions(id) ON DELETE SET NULL;

ALTER TABLE public.points DROP CONSTRAINT IF EXISTS points_source_check;
ALTER TABLE public.points ADD CONSTRAINT points_source_check
  CHECK (source IN ('manual', 'checkin', 'penalty', 'challenge', 'function'));

CREATE UNIQUE INDEX IF NOT EXISTS points_function_once
  ON public.points (schedule_id, profile_id, function_id)
  WHERE source = 'function' AND function_id IS NOT NULL;

-- ── Odznaczenie obecności cofa punkty za tę służbę (także za funkcję) ──────────────
CREATE OR REPLACE FUNCTION public.trg_attendance_revoke_points()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM points
   WHERE source IN ('checkin', 'function') AND profile_id = OLD.profile_id AND schedule_id = OLD.schedule_id;
  RETURN OLD;
END;
$$;

-- ── Punkty usuwanej służby ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_schedules_drop_points()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM points WHERE schedule_id = OLD.id AND source IN ('checkin', 'penalty', 'function');
  RETURN OLD;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_schedules_drop_points() FROM PUBLIC, anon, authenticated;

-- ── Ustawienie pełnionych funkcji na służbie ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_function_bonuses(p_schedule_id uuid, p_profile_id uuid, p_function_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_parish   uuid;
  v_start    timestamptz;
  v_is_admin boolean;
  v_ids      uuid[] := ARRAY(SELECT DISTINCT x FROM unnest(coalesce(p_function_ids, '{}')) x WHERE x IS NOT NULL);
  f          record;
  v_added    int := 0;
  v_removed  int := 0;
  v_points   int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Zaloguj się'; END IF;
  SELECT parish_id, (date + "time") AT TIME ZONE 'Europe/Warsaw' INTO v_parish, v_start
    FROM schedules WHERE id = p_schedule_id;
  IF v_parish IS NULL OR v_parish IS DISTINCT FROM my_parish_id() THEN
    RAISE EXCEPTION 'Nie znaleziono służby';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = p_profile_id AND parish_id = v_parish) THEN
    RAISE EXCEPTION 'Ministrant nie należy do tej parafii';
  END IF;

  v_is_admin := can_manage_services();
  IF NOT v_is_admin THEN
    IF p_profile_id <> v_uid THEN
      RAISE EXCEPTION 'Funkcję zaznaczasz tylko dla siebie';
    END IF;
    IF now() > v_start + interval '3 hours' THEN
      RAISE EXCEPTION 'Na zaznaczenie funkcji jest czas do 3 godzin po służbie — poproś opiekuna';
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM attendance WHERE schedule_id = p_schedule_id AND profile_id = p_profile_id) THEN
    RAISE EXCEPTION 'Najpierw potwierdź obecność na tej służbie';
  END IF;

  -- tylko funkcje tej osoby z bonusem
  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) x
     WHERE NOT EXISTS (
       SELECT 1 FROM member_functions mf JOIN parish_functions pf ON pf.id = mf.function_id
        WHERE mf.profile_id = p_profile_id AND mf.function_id = x AND pf.parish_id = v_parish AND pf.bonus_points > 0)
  ) THEN
    RAISE EXCEPTION 'Tej funkcji nie masz w profilu albo nie daje punktów';
  END IF;

  DELETE FROM points
   WHERE source = 'function' AND schedule_id = p_schedule_id AND profile_id = p_profile_id
     AND (function_id IS NULL OR NOT (function_id = ANY (v_ids)));
  GET DIAGNOSTICS v_removed = ROW_COUNT;

  FOR f IN
    SELECT pf.id, pf.name, pf.bonus_points FROM parish_functions pf
     WHERE pf.id = ANY (v_ids)
       AND NOT EXISTS (SELECT 1 FROM points p WHERE p.source = 'function' AND p.schedule_id = p_schedule_id
                         AND p.profile_id = p_profile_id AND p.function_id = pf.id)
  LOOP
    INSERT INTO points (profile_id, amount, reason, schedule_id, parish_id, awarded_by, source, function_id)
    VALUES (p_profile_id, f.bonus_points, 'Funkcja: ' || f.name, p_schedule_id, v_parish, v_uid, 'function', f.id);
    v_added := v_added + 1;
    v_points := v_points + f.bonus_points;
  END LOOP;

  RETURN jsonb_build_object('added', v_added, 'removed', v_removed, 'points_added', v_points);
END;
$$;
REVOKE ALL ON FUNCTION public.set_function_bonuses(uuid, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_function_bonuses(uuid, uuid, uuid[]) TO authenticated;

COMMIT;
