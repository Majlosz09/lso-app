// Smoke: sezony punktacji + drugi opiekun (LSO-dev, parafia demo). Sprząta po sobie i przywraca stan parafii.
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
const env = JSON.parse(fs.readFileSync(new URL('../eas.json', import.meta.url))).build.redesign.env
if (!env.EXPO_PUBLIC_SUPABASE_URL.includes('phwoxylvcazcnaifcqab')) throw new Error('Tylko LSO-dev')
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1 }
const login = async (key) => {
  const sb = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
  const { data, error } = await sb.auth.signInWithPassword({ email: `${key}@lso-demo.test`, password: 'DemoLSO123!' }); if (error) throw error
  return { sb, uid: data.user.id }
}
// data lokalna (Polska), jak w bazie (Europe/Warsaw) — toISOString dawałby dzień UTC tuż po północy
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const shift = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return iso(d) }

const admin = await login('opiekun'), kuba = await login('kuba'), filip = await login('filip'), parent = await login('rodzic')
const parish = (await admin.sb.from('profiles').select('parish_id').eq('id', admin.uid).single()).data.parish_id
const startBefore = (await admin.sb.from('parishes').select('points_season_start').eq('id', parish).single()).data?.points_season_start ?? null
const kubaBefore = (await admin.sb.from('profiles').select('role, is_helper, parent_id').eq('id', kuba.uid).single()).data
const pointIds = []
const seasonIds = []
const kubaPts = async (sb = admin.sb) => (await sb.from('points_summary').select('total_points, all_time_points').eq('profile_id', kuba.uid).maybeSingle()).data

try {
  // ── Sezony ──────────────────────────────────────────────────────────────
  const before = await kubaPts()
  ok(before && before.total_points === before.all_time_points || startBefore, 'bez sezonu ranking = wszystkie punkty')

  // punkt „stary” (10 dni temu) i „nowy” (dziś)
  const old = new Date(); old.setDate(old.getDate() - 10); old.setHours(12)
  let r = await admin.sb.from('points').insert([
    { profile_id: kuba.uid, amount: 7, reason: 'TEST sezon stary', parish_id: parish, awarded_by: admin.uid, source: 'manual', created_at: old.toISOString() },
  ]).select('id')
  pointIds.push(...(r.data ?? []).map(x => x.id))
  ok(!r.error, 'dopisany punkt sprzed 10 dni ' + (r.error?.message ?? ''))

  r = await kuba.sb.rpc('close_points_season', { p_name: 'TEST', p_date_to: shift(-3), p_next_start: shift(-2) })
  ok(!!r.error, 'ministrant nie zamknie sezonu')
  r = await parent.sb.rpc('close_points_season', { p_name: 'TEST', p_date_to: shift(-3), p_next_start: shift(-2) })
  ok(!!r.error, 'rodzic nie zamknie sezonu')
  r = await admin.sb.rpc('close_points_season', { p_name: 'TEST', p_date_to: shift(1), p_next_start: shift(2) })
  ok(!!r.error, 'nie można zamknąć sezonu z datą w przyszłości')
  r = await admin.sb.rpc('close_points_season', { p_name: 'TEST', p_date_to: shift(-3), p_next_start: shift(-3) })
  ok(!!r.error, 'nowy sezon musi zaczynać się po końcu starego')

  const mid = await kubaPts()
  r = await admin.sb.rpc('close_points_season', { p_name: 'TEST sezon', p_date_to: shift(-3), p_next_start: shift(-2) })
  if (r.data) seasonIds.push(r.data)
  ok(!r.error && !!r.data, 'opiekun zamyka sezon ' + (r.error?.message ?? ''))

  const after = await kubaPts()
  ok(after.all_time_points === mid.all_time_points, 'wszystkie punkty bez zmian (nic nie usunięto)')
  ok(after.total_points < mid.total_points || mid.total_points === 0, `ranking liczy od nowa (${mid.total_points} → ${after.total_points})`)

  r = await admin.sb.from('points').insert({ profile_id: kuba.uid, amount: 3, reason: 'TEST sezon nowy', parish_id: parish, awarded_by: admin.uid, source: 'manual' }).select('id')
  pointIds.push(...(r.data ?? []).map(x => x.id))
  const fresh = await kubaPts()
  ok(fresh.total_points === after.total_points + 3, 'nowy punkt wchodzi do nowego sezonu')

  // archiwum: widzi ministrant i rodzic, nikt nie zapisze ręcznie
  const res = await kuba.sb.from('point_season_results').select('profile_id, points, place').eq('season_id', seasonIds[0])
  const mine = (res.data ?? []).find(x => x.profile_id === kuba.uid)
  ok(!!mine && mine.points >= 7, 'ministrant widzi swój wynik w archiwum (z punktem sprzed 10 dni)')
  const pres = await parent.sb.from('point_seasons').select('id').eq('id', seasonIds[0])
  ok((pres.data ?? []).length === 1, 'rodzic widzi archiwum sezonów')
  r = await admin.sb.from('point_seasons').insert({ parish_id: parish, name: 'X', date_to: shift(-1), next_start: shift(0) })
  ok(!!r.error, 'archiwum nie da się dopisać z pominięciem funkcji')
  r = await admin.sb.from('point_season_results').update({ points: 999 }).eq('season_id', seasonIds[0]).select('id')
  ok(!!r.error || !(r.data ?? []).length, 'wyników archiwum nie da się poprawić ręcznie')

  // cofnięcie
  r = await kuba.sb.rpc('reopen_points_season', { p_season_id: seasonIds[0] })
  ok(!!r.error, 'ministrant nie cofnie zamknięcia')
  r = await admin.sb.rpc('reopen_points_season', { p_season_id: seasonIds[0] })
  ok(!r.error, 'opiekun cofa zamknięcie sezonu ' + (r.error?.message ?? ''))
  if (!r.error) seasonIds.length = 0
  const back = (await admin.sb.from('parishes').select('points_season_start').eq('id', parish).single()).data?.points_season_start ?? null
  ok(back === startBefore, 'po cofnięciu sezon zaczyna się jak wcześniej')

  // ── Drugi opiekun ───────────────────────────────────────────────────────
  r = await filip.sb.rpc('set_parish_admin', { p_profile_id: kuba.uid, p_admin: true })
  ok(!!r.error, 'ministrant nie nada uprawnień opiekuna')
  r = await admin.sb.rpc('set_parish_admin', { p_profile_id: admin.uid, p_admin: false })
  ok(!!r.error, 'opiekun nie odbierze uprawnień sam sobie')
  r = await admin.sb.rpc('set_parish_admin', { p_profile_id: kuba.uid, p_admin: true })
  ok(!r.error, 'opiekun nadaje Kubie uprawnienia opiekuna ' + (r.error?.message ?? ''))
  r = await kuba.sb.rpc('close_points_season', { p_name: 'TEST', p_date_to: shift(1), p_next_start: shift(2) })
  ok(!!r.error && /przyszło|ostatnim dniu/i.test(r.error.message), 'drugi opiekun przechodzi sprawdzenie uprawnień (dalej odrzuca go tylko data)')
  const inRanking = await kubaPts()
  ok(!inRanking, 'opiekun znika z rankingu ministrantów')
  r = await kuba.sb.rpc('set_parish_admin', { p_profile_id: admin.uid, p_admin: false })
  ok(!!r.error, 'założyciela parafii nie można pozbawić uprawnień')
  r = await admin.sb.rpc('set_parish_admin', { p_profile_id: kuba.uid, p_admin: false })
  ok(!r.error, 'opiekun odbiera uprawnienia ' + (r.error?.message ?? ''))
  const role = (await admin.sb.from('profiles').select('role').eq('id', kuba.uid).single()).data?.role
  ok(role === 'member', 'po odebraniu wraca jako ministrant')
} finally {
  for (const id of seasonIds) await admin.sb.rpc('reopen_points_season', { p_season_id: id })
  await admin.sb.from('parishes').update({ points_season_start: startBefore }).eq('id', parish)
  if (pointIds.length) await admin.sb.from('points').delete().in('id', pointIds)
  const now = (await admin.sb.from('profiles').select('role').eq('id', kuba.uid).single()).data
  if (now?.role !== kubaBefore?.role) {
    if (now?.role === 'admin') await admin.sb.rpc('set_parish_admin', { p_profile_id: kuba.uid, p_admin: false })
    if (kubaBefore?.role === 'admin') await admin.sb.rpc('set_parish_admin', { p_profile_id: kuba.uid, p_admin: true })
  }
  await admin.sb.from('profiles').update({ is_helper: !!kubaBefore?.is_helper, parent_id: kubaBefore?.parent_id ?? null }).eq('id', kuba.uid)
}
