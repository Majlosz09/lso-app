-- =============================================================
-- Sezony punktacji + drugi opiekun parafii (2026-12-26)
--
-- A. SEZONY PUNKTACJI
--    Ministrant zbiera punkty przez rok (np. do Wigilii), za nie dostaje kolędę, potem liczy się od nowa.
--    Do tej pory ranking był sumą wszystkich punktów od początku — bez resetu.
--    1. parishes.points_season_start — od kiedy liczy się bieżący sezon (NULL = od początku, jak dotąd).
--    2. points_summary.total_points liczy tylko punkty z bieżącego sezonu; nowa kolumna all_time_points = wszystkie.
--       „Dzień” punktu = data służby (gdy punkt jest za służbę), inaczej data wpisu w czasie polskim.
--    3. point_seasons + point_season_results — archiwum zamkniętych sezonów (końcowy ranking), widoczne dla całej parafii.
--    4. close_points_season(nazwa, ostatni dzień, początek nowego) — opiekun zamyka sezon: zapis rankingu do archiwum
--       i nowy start. Punkty niczego nie tracą (nic się nie usuwa), dni między sezonami nie liczą się nigdzie.
--    5. reopen_points_season(sezon) — cofnięcie ostatniego zamknięcia (pomyłka w datach).
--    Liczba służb (formacja, odznaki, frekwencja) zostaje na zawsze — sezon dotyczy tylko punktów.
--
-- B. DRUGI OPIEKUN
--    set_parish_admin(osoba, true/false) — opiekun nadaje / odbiera pełne uprawnienia opiekuna osobie z konta
--    w swojej parafii (np. ksiądz). Założyciela parafii nie można pozbawić uprawnień, nikt nie odbiera ich sobie.
-- =============================================================

BEGIN;

-- ── A1. Początek bieżącego sezonu ─────────────────────────────────────────────────
ALTER TABLE public.parishes ADD COLUMN IF NOT EXISTS points_season_start date;

-- ── A3. Archiwum sezonów ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.point_seasons (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parish_id   uuid NOT NULL REFERENCES public.parishes(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  date_from   date,                 -- NULL = od początku korzystania z aplikacji
  date_to     date NOT NULL,        -- ostatni dzień sezonu (włącznie)
  next_start  date NOT NULL,        -- od kiedy liczy się kolejny sezon
  closed_at   timestamptz NOT NULL DEFAULT now(),
  closed_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CHECK (date_from IS NULL OR date_from <= date_to),
  CHECK (next_start > date_to)
);
CREATE INDEX IF NOT EXISTS point_seasons_parish ON public.point_seasons (parish_id, date_to DESC);

CREATE TABLE IF NOT EXISTS public.point_season_results (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id   uuid NOT NULL REFERENCES public.point_seasons(id) ON DELETE CASCADE,
  profile_id  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name   text NOT NULL,        -- imię zapisane w chwili zamknięcia (zostaje po usunięciu konta)
  place       integer NOT NULL,
  points      integer NOT NULL,
  services    integer NOT NULL
);
CREATE INDEX IF NOT EXISTS point_season_results_season ON public.point_season_results (season_id, place);

ALTER TABLE public.point_seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.point_season_results ENABLE ROW LEVEL SECURITY;

-- Czyta cała parafia (ministranci, rodzice, opiekun). Zapis wyłącznie przez funkcje niżej.
DROP POLICY IF EXISTS point_seasons_select ON public.point_seasons;
CREATE POLICY point_seasons_select ON public.point_seasons
  FOR SELECT TO authenticated USING (parish_id = my_parish_id());

DROP POLICY IF EXISTS point_season_results_select ON public.point_season_results;
CREATE POLICY point_season_results_select ON public.point_season_results
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM point_seasons s WHERE s.id = season_id AND s.parish_id = my_parish_id())
  );

REVOKE INSERT, UPDATE, DELETE ON public.point_seasons, public.point_season_results FROM anon, authenticated;
GRANT SELECT ON public.point_seasons, public.point_season_results TO authenticated;

-- ── A2. Ranking: tylko bieżący sezon ─────────────────────────────────────────────
-- Kolejność dotychczasowych kolumn bez zmian (CREATE OR REPLACE VIEW), all_time_points dopisana na końcu.
-- Starsze wersje aplikacji czytają total_points — od razu dostają punkty sezonu.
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
                OR COALESCE(s.date, (x.created_at AT TIME ZONE 'Europe/Warsaw')::date) >= par.points_season_start
           ), 0)::integer AS season_total
      FROM points x
      LEFT JOIN schedules s ON s.id = x.schedule_id
     WHERE x.profile_id = p.id
  ) pt ON true
 WHERE p.is_active = true AND p.role = 'member' AND p.approved = true;

-- ── A4. Zamknięcie sezonu ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.close_points_season(p_name text, p_date_to date, p_next_start date)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parish uuid := my_parish_id();
  v_from   date;
  v_today  date := (now() AT TIME ZONE 'Europe/Warsaw')::date;
  v_name   text := btrim(coalesce(p_name, ''));
  v_id     uuid;
BEGIN
  IF v_parish IS NULL OR NOT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND approved AND parish_id = v_parish AND (role = 'admin' OR is_admin)
  ) THEN
    RAISE EXCEPTION 'Sezon punktacji zamyka opiekun parafii';
  END IF;
  IF v_name = '' OR char_length(v_name) > 60 THEN
    RAISE EXCEPTION 'Podaj nazwę sezonu (do 60 znaków)';
  END IF;
  IF p_date_to IS NULL OR p_next_start IS NULL THEN
    RAISE EXCEPTION 'Podaj ostatni dzień sezonu i początek nowego';
  END IF;
  IF p_date_to > v_today THEN
    RAISE EXCEPTION 'Sezon można zamknąć najwcześniej w jego ostatnim dniu';
  END IF;
  IF p_next_start <= p_date_to THEN
    RAISE EXCEPTION 'Nowy sezon musi zaczynać się po ostatnim dniu poprzedniego';
  END IF;
  IF p_next_start > p_date_to + 92 THEN
    RAISE EXCEPTION 'Przerwa między sezonami może trwać najwyżej 3 miesiące';
  END IF;

  SELECT points_season_start INTO v_from FROM parishes WHERE id = v_parish FOR UPDATE;
  IF v_from IS NOT NULL AND p_date_to < v_from THEN
    RAISE EXCEPTION 'Ostatni dzień sezonu nie może być przed jego początkiem (%)', to_char(v_from, 'DD.MM.YYYY');
  END IF;

  INSERT INTO point_seasons (parish_id, name, date_from, date_to, next_start, closed_by)
  VALUES (v_parish, v_name, v_from, p_date_to, p_next_start, auth.uid())
  RETURNING id INTO v_id;

  -- Końcowy ranking: ci sami ludzie co w rankingu (aktywni, zatwierdzeni ministranci), z punktami lub służbami w sezonie
  INSERT INTO point_season_results (season_id, profile_id, full_name, place, points, services)
  SELECT v_id, t.id, t.full_name,
         rank() OVER (ORDER BY t.pts DESC)::integer,
         t.pts, t.svc
    FROM (
      SELECT p.id, p.full_name,
             COALESCE((
               SELECT sum(x.amount)
                 FROM points x
                 LEFT JOIN schedules s ON s.id = x.schedule_id
                WHERE x.profile_id = p.id
                  AND COALESCE(s.date, (x.created_at AT TIME ZONE 'Europe/Warsaw')::date)
                      BETWEEN COALESCE(v_from, '-infinity'::date) AND p_date_to
             ), 0)::integer AS pts,
             (SELECT count(*)
                FROM attendance at
                JOIN schedules s ON s.id = at.schedule_id
               WHERE at.profile_id = p.id
                 AND s.date BETWEEN COALESCE(v_from, '-infinity'::date) AND p_date_to)::integer AS svc
        FROM profiles p
       WHERE p.parish_id = v_parish AND p.is_active AND p.approved AND p.role = 'member'
    ) t
   WHERE t.pts <> 0 OR t.svc > 0;

  UPDATE parishes SET points_season_start = p_next_start WHERE id = v_parish;
  RETURN v_id;
END;
$$;

-- ── A5. Cofnięcie ostatniego zamknięcia ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.reopen_points_season(p_season_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parish uuid := my_parish_id();
  v_season point_seasons%ROWTYPE;
BEGIN
  IF v_parish IS NULL OR NOT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND approved AND parish_id = v_parish AND (role = 'admin' OR is_admin)
  ) THEN
    RAISE EXCEPTION 'Sezony punktacji zmienia opiekun parafii';
  END IF;
  PERFORM 1 FROM parishes WHERE id = v_parish FOR UPDATE;
  SELECT * INTO v_season FROM point_seasons WHERE id = p_season_id AND parish_id = v_parish;
  IF v_season.id IS NULL THEN
    RAISE EXCEPTION 'Nie ma takiego sezonu w Twojej parafii';
  END IF;
  IF EXISTS (SELECT 1 FROM point_seasons WHERE parish_id = v_parish AND date_to > v_season.date_to) THEN
    RAISE EXCEPTION 'Cofnąć można tylko ostatnio zamknięty sezon';
  END IF;
  UPDATE parishes SET points_season_start = v_season.date_from WHERE id = v_parish;
  DELETE FROM point_seasons WHERE id = v_season.id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.close_points_season(text, date, date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reopen_points_season(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_points_season(text, date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reopen_points_season(uuid) TO authenticated;

-- ── B. Nadanie / odebranie uprawnień opiekuna ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_parish_admin(p_profile_id uuid, p_admin boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_parish uuid := my_parish_id();
  v_target profiles%ROWTYPE;
  v_was    boolean;
BEGIN
  IF v_parish IS NULL OR NOT EXISTS (
    SELECT 1 FROM profiles WHERE id = v_uid AND approved AND parish_id = v_parish AND (role = 'admin' OR is_admin)
  ) THEN
    RAISE EXCEPTION 'Uprawnienia opiekuna nadaje opiekun parafii';
  END IF;
  IF p_profile_id = v_uid THEN
    RAISE EXCEPTION 'Nie możesz zmienić własnych uprawnień — poproś drugiego opiekuna';
  END IF;

  SELECT * INTO v_target FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF v_target.id IS NULL OR v_target.parish_id IS DISTINCT FROM v_parish THEN
    RAISE EXCEPTION 'Ta osoba nie należy do Twojej parafii';
  END IF;
  v_was := v_target.role = 'admin' OR coalesce(v_target.is_admin, false);

  IF p_admin THEN
    IF v_was THEN RETURN; END IF;
    IF NOT v_target.approved THEN
      RAISE EXCEPTION 'Najpierw zatwierdź tę osobę w parafii';
    END IF;
    IF v_target.managed THEN
      RAISE EXCEPTION 'Ta osoba nie ma jeszcze własnego konta — opiekunem może zostać tylko ktoś, kto loguje się do aplikacji';
    END IF;
    UPDATE profiles SET role = 'admin', is_admin = false, is_helper = false, parent_id = NULL WHERE id = p_profile_id;
    PERFORM add_notification(p_profile_id, 'role_admin', 'Masz uprawnienia opiekuna',
      'Uruchom aplikację ponownie, aby zobaczyć panel opiekuna parafii.', '{}'::jsonb);
  ELSE
    IF NOT v_was THEN RETURN; END IF;
    IF EXISTS (SELECT 1 FROM parishes WHERE id = v_parish AND created_by = p_profile_id) THEN
      RAISE EXCEPTION 'Założyciel parafii zawsze pozostaje opiekunem';
    END IF;
    UPDATE profiles SET role = 'member', is_admin = false WHERE id = p_profile_id;
    -- opiekun pisał w kanale rodziców; jako ministrant już do niego nie należy
    DELETE FROM chat_members cm USING chat_channels cc
     WHERE cc.id = cm.channel_id AND cc.parish_id = v_parish AND cc.slug = 'rodzice' AND cm.user_id = p_profile_id;
    PERFORM add_notification(p_profile_id, 'role_member', 'Zmiana uprawnień',
      'Nie masz już uprawnień opiekuna parafii.', '{}'::jsonb);
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_parish_admin(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_parish_admin(uuid, boolean) TO authenticated;

COMMIT;
