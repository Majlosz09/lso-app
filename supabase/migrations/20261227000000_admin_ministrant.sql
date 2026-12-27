-- =============================================================
-- Opiekun, który jest też ministrantem (2026-12-27)
--
-- W małych parafiach opiekun (często założyciel parafii w aplikacji) sam służy: zbiera punkty, bierze dyżury.
-- Baza już rozumie kombinację role = 'member' + is_admin = true („ministrant z uprawnieniami opiekuna”):
-- is_parish_admin() ją honoruje, a ranking i listy ministrantów biorą role = 'member'. Brakowało sposobu
-- przełączenia się w ten tryb (trigger nie pozwala ustawić sobie is_admin).
--
-- 1. set_admin_serves(osoba, true/false) — opiekun przełącza siebie albo innego opiekuna z parafii:
--      true  → role 'member' + is_admin  (w rankingu, w grafiku, widok ministranta + panel opiekuna)
--      false → role 'admin'              (sam opiekun, poza rankingiem)
-- 2. set_parish_admin — zapamiętuje rolę sprzed nadania (role_before_admin, jak stary ekran „Opiekunowie”)
--    i po odebraniu przywraca ją; obsługuje też opiekuna-ministranta (zdjęcie is_admin).
-- 3. generate_schedules_from_templates — jako autora służb bierze też opiekuna-ministranta.
-- =============================================================

BEGIN;

-- ── 1. Przełącznik „Jestem też ministrantem” ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_admin_serves(p_profile_id uuid, p_serves boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parish uuid := my_parish_id();
  v_target profiles%ROWTYPE;
BEGIN
  IF v_parish IS NULL OR NOT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND approved AND parish_id = v_parish AND (role = 'admin' OR is_admin)
  ) THEN
    RAISE EXCEPTION 'Tryb opiekuna-ministranta ustawia opiekun parafii';
  END IF;

  SELECT * INTO v_target FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF v_target.id IS NULL OR v_target.parish_id IS DISTINCT FROM v_parish THEN
    RAISE EXCEPTION 'Ta osoba nie należy do Twojej parafii';
  END IF;
  IF NOT (v_target.role = 'admin' OR coalesce(v_target.is_admin, false)) THEN
    RAISE EXCEPTION 'Ta osoba nie jest opiekunem parafii';
  END IF;

  -- trigger ochrony pól nie pozwala ustawić sobie is_admin — tu zmiana jest sprawdzona powyżej
  PERFORM set_config('lso.sys', 'on', true);
  IF p_serves THEN
    UPDATE profiles SET role = 'member', is_admin = true, is_helper = false WHERE id = p_profile_id;
  ELSE
    UPDATE profiles SET role = 'admin', is_admin = false, is_helper = false WHERE id = p_profile_id;
  END IF;
  PERFORM set_config('lso.sys', 'off', true);
  -- kanały czatu bez zmian: opiekun już należy do „ministranci” i „rodzice” z prawem pisania
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_admin_serves(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_admin_serves(uuid, boolean) TO authenticated;

-- ── 2. Nadanie / odebranie uprawnień opiekuna (wersja z role_before_admin) ───────
CREATE OR REPLACE FUNCTION public.set_parish_admin(p_profile_id uuid, p_admin boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_parish uuid := my_parish_id();
  v_target profiles%ROWTYPE;
  v_was    boolean;
  v_role   text;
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
    UPDATE profiles
       SET role = 'admin', is_admin = false, is_helper = false, parent_id = NULL, role_before_admin = v_target.role
     WHERE id = p_profile_id;
    PERFORM add_notification(p_profile_id, 'role_admin', 'Masz uprawnienia opiekuna',
      'Uruchom aplikację ponownie, aby zobaczyć panel opiekuna parafii.', '{}'::jsonb);
  ELSE
    IF NOT v_was THEN RETURN; END IF;
    IF EXISTS (SELECT 1 FROM parishes WHERE id = v_parish AND created_by = p_profile_id) THEN
      RAISE EXCEPTION 'Założyciel parafii zawsze pozostaje opiekunem';
    END IF;
    -- opiekun-ministrant zostaje ministrantem; zwykły opiekun wraca do roli sprzed nadania (domyślnie ministrant)
    v_role := CASE
      WHEN v_target.role = 'admin' THEN CASE WHEN v_target.role_before_admin IN ('member', 'parent') THEN v_target.role_before_admin ELSE 'member' END
      ELSE v_target.role
    END;
    UPDATE profiles SET role = v_role, is_admin = false, role_before_admin = NULL WHERE id = p_profile_id;
    IF v_role = 'member' THEN
      DELETE FROM chat_members cm USING chat_channels cc
       WHERE cc.id = cm.channel_id AND cc.parish_id = v_parish AND cc.slug = 'rodzice' AND cm.user_id = p_profile_id;
    ELSE
      DELETE FROM chat_members cm USING chat_channels cc
       WHERE cc.id = cm.channel_id AND cc.parish_id = v_parish AND cc.slug = 'ministranci' AND cm.user_id = p_profile_id;
    END IF;
    PERFORM add_notification(p_profile_id, 'role_member', 'Zmiana uprawnień',
      'Nie masz już uprawnień opiekuna parafii.', '{}'::jsonb);
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_parish_admin(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_parish_admin(uuid, boolean) TO authenticated;

-- ── 3. Autor służb z rozkładu: także opiekun-ministrant ──────────────────────────
DO $do$
DECLARE
  v_def text := pg_get_functiondef('public.generate_schedules_from_templates(uuid,date,date)'::regprocedure);
  v_new text;
BEGIN
  v_new := replace(v_def,
    $x$WHERE parish_id = p_parish_id AND role = 'admin' LIMIT 1$x$,
    $x$WHERE parish_id = p_parish_id AND (role = 'admin' OR is_admin) ORDER BY (role = 'admin') DESC LIMIT 1$x$);
  IF v_new = v_def THEN
    RAISE NOTICE 'generate_schedules_from_templates: wzorzec nie znaleziony (już poprawiona?) — bez zmian';
  ELSE
    EXECUTE v_new;
  END IF;
END
$do$;

COMMIT;
