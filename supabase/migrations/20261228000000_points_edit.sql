-- Edycja przyznanych punktów: liczba, data i powód każdego wpisu (za służbę, ręczne, import),
-- oraz wpisy zbiorcze (import z Excela) jako całość.
--
-- • points.point_date — ręcznie ustawiony dzień punktu za służbę (NULL = data służby). Wpisy bez służby
--   zmieniają po prostu created_at (12:00 czasu polskiego), więc statystyki i raporty liczą je tak samo.
-- • points.batch_id — paczka z importu; stare importy (jedno wstawienie = ta sama chwila i ten sam opiekun)
--   dostają wspólny identyfikator.
-- • Dzień punktu = COALESCE(point_date, data służby, created_at w Europe/Warsaw) — w rankingu sezonu
--   (points_summary) i przy zamykaniu sezonu.
-- • RPC (opiekun parafii): edit_point, set_points_date, delete_points.

BEGIN;

ALTER TABLE public.points ADD COLUMN IF NOT EXISTS point_date date;
ALTER TABLE public.points ADD COLUMN IF NOT EXISTS batch_id uuid;
COMMENT ON COLUMN public.points.point_date IS 'Ręcznie ustawiony dzień punktu za służbę (NULL = data służby / data wpisu)';
COMMENT ON COLUMN public.points.batch_id IS 'Wspólny identyfikator wpisu zbiorczego (import punktów)';
CREATE INDEX IF NOT EXISTS points_batch ON public.points (batch_id) WHERE batch_id IS NOT NULL;

-- Stare importy: jedno wstawienie = identyczne created_at i awarded_by
WITH g AS (
  SELECT parish_id, created_at, awarded_by, gen_random_uuid() AS bid
    FROM public.points
   WHERE source = 'manual' AND schedule_id IS NULL AND batch_id IS NULL AND awarded_by IS NOT NULL
   GROUP BY parish_id, created_at, awarded_by
  HAVING count(*) > 1
)
UPDATE public.points x SET batch_id = g.bid
  FROM g
 WHERE x.parish_id = g.parish_id AND x.created_at = g.created_at AND x.awarded_by = g.awarded_by
   AND x.source = 'manual' AND x.schedule_id IS NULL AND x.batch_id IS NULL;

-- ── Ranking sezonu z ręczną datą ────────────────────────────────────────────────
CREATE OR REPLACE VIEW public.points_summary WITH (security_invoker = true) AS
SELECT p.id AS profile_id,
       p.full_name,
       p.parish_id,
       COALESCE(a.services_count, 0) AS services_count,
       COALESCE(pt.season_total, 0) AS total_points,
       COALESCE(pt.all_total, 0) AS all_time_points
  FROM profiles p
  LEFT JOIN parishes par ON par.id = p.parish_id
  LEFT JOIN (SELECT profile_id, count(*)::integer AS services_count FROM attendance GROUP BY profile_id) a
         ON a.profile_id = p.id
  LEFT JOIN LATERAL (
    SELECT COALESCE(sum(x.amount), 0)::integer AS all_total,
           COALESCE(sum(x.amount) FILTER (
             WHERE par.points_season_start IS NULL
                OR COALESCE(x.point_date, s.date, (x.created_at AT TIME ZONE 'Europe/Warsaw')::date) >= par.points_season_start
           ), 0)::integer AS season_total
      FROM points x
      LEFT JOIN schedules s ON s.id = x.schedule_id
     WHERE x.profile_id = p.id
  ) pt ON true
 WHERE p.is_active = true AND p.role = 'member' AND p.approved = true;

-- ── Zamknięcie sezonu z ręczną datą (podmiana jednego wyrażenia) ────────────────
DO $$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.close_points_season(text,date,date)'::regprocedure);
  IF position('x.point_date' IN d) = 0 THEN
    d := replace(d,
      'COALESCE(s.date, (x.created_at AT TIME ZONE ''Europe/Warsaw'')::date)',
      'COALESCE(x.point_date, s.date, (x.created_at AT TIME ZONE ''Europe/Warsaw'')::date)');
    IF position('x.point_date' IN d) = 0 THEN
      RAISE EXCEPTION 'close_points_season: nie znaleziono wyrażenia z dniem punktu';
    END IF;
    EXECUTE d;
  END IF;
END $$;

-- ── Wspólna zmiana dnia jednego wpisu (bez sprawdzania uprawnień — tylko z RPC niżej) ──
CREATE OR REPLACE FUNCTION public._set_point_day(p_point_id uuid, p_date date)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sched date;
  v_sid   uuid;
BEGIN
  SELECT x.schedule_id, s.date INTO v_sid, v_sched
    FROM points x LEFT JOIN schedules s ON s.id = x.schedule_id
   WHERE x.id = p_point_id;
  IF v_sid IS NOT NULL AND v_sched IS NOT NULL THEN
    -- punkt za służbę: dzień służby zostaje w grafiku, ręczna data tylko w punktach
    UPDATE points SET point_date = NULLIF(p_date, v_sched) WHERE id = p_point_id;
  ELSE
    UPDATE points
       SET created_at = CASE
             WHEN (created_at AT TIME ZONE 'Europe/Warsaw')::date = p_date THEN created_at
             ELSE (p_date + time '12:00') AT TIME ZONE 'Europe/Warsaw'
           END,
           point_date = NULL
     WHERE id = p_point_id;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public._set_point_day(uuid, date) FROM PUBLIC, anon, authenticated;

-- ── Edycja jednego wpisu ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.edit_point(p_point_id uuid, p_amount integer, p_date date, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parish uuid := my_parish_id();
  v_today  date := (now() AT TIME ZONE 'Europe/Warsaw')::date;
  v_reason text := btrim(coalesce(p_reason, ''));
  r        points%ROWTYPE;
BEGIN
  IF v_parish IS NULL OR NOT is_parish_admin() THEN
    RAISE EXCEPTION 'Punkty poprawia opiekun parafii';
  END IF;
  SELECT * INTO r FROM points WHERE id = p_point_id AND parish_id = v_parish FOR UPDATE;
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'Nie znaleziono tego wpisu punktów';
  END IF;
  IF p_amount IS NULL OR p_amount = 0 OR p_amount NOT BETWEEN -10000 AND 10000 THEN
    RAISE EXCEPTION 'Liczba punktów: od -10000 do 10000, bez zera (wpis możesz usunąć)';
  END IF;
  IF p_date IS NULL OR p_date > v_today THEN
    RAISE EXCEPTION 'Data nie może być w przyszłości';
  END IF;
  IF char_length(v_reason) > 120 THEN
    RAISE EXCEPTION 'Powód może mieć najwyżej 120 znaków';
  END IF;

  UPDATE points
     SET amount = p_amount,
         reason = COALESCE(NULLIF(v_reason, ''), reason)
   WHERE id = r.id;
  PERFORM _set_point_day(r.id, p_date);
END;
$$;

-- ── Nowa data dla wielu wpisów (np. cały import) ────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_points_date(p_ids uuid[], p_date date)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parish uuid := my_parish_id();
  v_today  date := (now() AT TIME ZONE 'Europe/Warsaw')::date;
  v_id     uuid;
  v_n      integer := 0;
BEGIN
  IF v_parish IS NULL OR NOT is_parish_admin() THEN
    RAISE EXCEPTION 'Punkty poprawia opiekun parafii';
  END IF;
  IF p_date IS NULL OR p_date > v_today THEN
    RAISE EXCEPTION 'Data nie może być w przyszłości';
  END IF;
  IF coalesce(array_length(p_ids, 1), 0) = 0 OR array_length(p_ids, 1) > 1000 THEN
    RAISE EXCEPTION 'Wybierz od 1 do 1000 wpisów';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_ids) i LEFT JOIN points x ON x.id = i
              WHERE x.id IS NULL OR x.parish_id <> v_parish) THEN
    RAISE EXCEPTION 'Część wpisów nie należy do Twojej parafii';
  END IF;
  FOR v_id IN SELECT DISTINCT unnest(p_ids) LOOP
    PERFORM _set_point_day(v_id, p_date);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

-- ── Usunięcie wpisów (obecność zostaje — znika tylko punkt) ─────────────────────
CREATE OR REPLACE FUNCTION public.delete_points(p_ids uuid[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parish uuid := my_parish_id();
  v_n      integer;
BEGIN
  IF v_parish IS NULL OR NOT is_parish_admin() THEN
    RAISE EXCEPTION 'Punkty usuwa opiekun parafii';
  END IF;
  IF coalesce(array_length(p_ids, 1), 0) = 0 OR array_length(p_ids, 1) > 1000 THEN
    RAISE EXCEPTION 'Wybierz od 1 do 1000 wpisów';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_ids) i LEFT JOIN points x ON x.id = i
              WHERE x.id IS NULL OR x.parish_id <> v_parish) THEN
    RAISE EXCEPTION 'Część wpisów nie należy do Twojej parafii';
  END IF;
  DELETE FROM points WHERE id = ANY (p_ids) AND parish_id = v_parish;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.edit_point(uuid, integer, date, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_points_date(uuid[], date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.delete_points(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_point(uuid, integer, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_points_date(uuid[], date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_points(uuid[]) TO authenticated;

COMMIT;
