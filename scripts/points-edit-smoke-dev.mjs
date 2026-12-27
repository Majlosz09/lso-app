// Smoke: edycja punktów — edit_point, set_points_date, delete_points (LSO-dev, parafia demo). Sprząta po sobie.
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
import { randomUUID } from 'crypto'
const env = JSON.parse(fs.readFileSync(new URL('../eas.json', import.meta.url))).build.redesign.env
if (!env.EXPO_PUBLIC_SUPABASE_URL.includes('phwoxylvcazcnaifcqab')) throw new Error('Tylko LSO-dev')
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1 }
const login = async (key) => {
  const sb = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
  const { data, error } = await sb.auth.signInWithPassword({ email: `${key}@lso-demo.test`, password: 'DemoLSO123!' }); if (error) throw error
  return { sb, uid: data.user.id }
}
// dzień w czasie polskim
const warsawDay = (ts) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date(ts))
const today = warsawDay(Date.now())
const tomorrow = warsawDay(Date.now() + 36 * 3600e3)

const admin = await login('opiekun'), kuba = await login('kuba')
const parish = (await admin.sb.from('profiles').select('parish_id').eq('id', admin.uid).single()).data.parish_id
const ids = []
const get = async (id) => (await admin.sb.from('points').select('id, amount, reason, created_at, point_date').eq('id', id).maybeSingle()).data
const insert = async (rows) => {
  const r = await admin.sb.from('points').insert(rows.map(x => ({ profile_id: kuba.uid, parish_id: parish, awarded_by: admin.uid, source: 'manual', ...x }))).select('id')
  if (r.error) throw r.error
  ids.push(...r.data.map(x => x.id))
  return r.data.map(x => x.id)
}

try {
  const [p1] = await insert([{ amount: 3, reason: 'TEST edycja' }])

  let r = await kuba.sb.rpc('edit_point', { p_point_id: p1, p_amount: 50, p_date: today, p_reason: 'hack' })
  ok(!!r.error && (await get(p1)).amount === 3, 'ministrant nie poprawi punktów')
  r = await admin.sb.rpc('edit_point', { p_point_id: p1, p_amount: 5, p_date: tomorrow, p_reason: '' })
  ok(!!r.error && /przyszłości/.test(r.error.message), 'data w przyszłości odrzucona')
  r = await admin.sb.rpc('edit_point', { p_point_id: p1, p_amount: 0, p_date: today, p_reason: '' })
  ok(!!r.error, 'zero punktów odrzucone (od tego jest usuwanie)')

  r = await admin.sb.rpc('edit_point', { p_point_id: p1, p_amount: 7, p_date: '2026-01-15', p_reason: 'TEST poprawiony' })
  let p = await get(p1)
  ok(!r.error && p.amount === 7 && p.reason === 'TEST poprawiony' && warsawDay(p.created_at) === '2026-01-15' && p.point_date === null,
    'wpis ręczny: liczba, powód i data (created_at 15.01) ' + (r.error?.message ?? ''))
  r = await admin.sb.rpc('edit_point', { p_point_id: p1, p_amount: 8, p_date: '2026-01-15', p_reason: '   ' })
  p = await get(p1)
  ok(!r.error && p.amount === 8 && p.reason === 'TEST poprawiony', 'pusty powód zostawia poprzedni')

  // punkt za służbę: dzień służby zostaje, ręczna data w point_date
  const { data: sched } = await admin.sb.from('schedules').select('id, date').eq('parish_id', parish).lt('date', today)
    .order('date', { ascending: false }).limit(1).maybeSingle()
  if (sched) {
    const [p2] = await insert([{ amount: 2, reason: 'TEST za służbę', schedule_id: sched.id }])
    const other = sched.date === '2026-01-10' ? '2026-01-11' : '2026-01-10'
    r = await admin.sb.rpc('edit_point', { p_point_id: p2, p_amount: 2, p_date: other, p_reason: '' })
    ok(!r.error && (await get(p2)).point_date === other, 'punkt za służbę: ręczna data zapisana ' + (r.error?.message ?? ''))
    r = await admin.sb.rpc('edit_point', { p_point_id: p2, p_amount: 2, p_date: sched.date, p_reason: '' })
    ok(!r.error && (await get(p2)).point_date === null, 'powrót do dnia służby czyści ręczną datę')
  } else ok(true, '(brak przeszłej służby w parafii demo — pomijam punkt za służbę)')

  // wpis zbiorczy
  const batch = randomUUID()
  const b = await insert([{ amount: 10, reason: 'TEST import', batch_id: batch }, { amount: 20, reason: 'TEST import', batch_id: batch }])
  r = await kuba.sb.rpc('set_points_date', { p_ids: b, p_date: '2026-02-01' })
  ok(!!r.error, 'ministrant nie zmieni daty paczki')
  r = await admin.sb.rpc('set_points_date', { p_ids: [...b, randomUUID()], p_date: '2026-02-01' })
  ok(!!r.error && /parafii/.test(r.error.message), 'obcy / nieistniejący wpis blokuje całą zmianę')
  r = await admin.sb.rpc('set_points_date', { p_ids: b, p_date: '2026-02-01' })
  const days = await Promise.all(b.map(async id => warsawDay((await get(id)).created_at)))
  ok(!r.error && r.data === 2 && days.every(d => d === '2026-02-01'), 'cała paczka dostaje nową datę ' + (r.error?.message ?? ''))

  r = await kuba.sb.rpc('delete_points', { p_ids: b })
  ok(!!r.error && !!(await get(b[0])), 'ministrant nie usunie wpisów')
  r = await admin.sb.rpc('delete_points', { p_ids: b })
  ok(!r.error && r.data === 2 && !(await get(b[0])) && !(await get(b[1])), 'opiekun usuwa całą paczkę ' + (r.error?.message ?? ''))
} finally {
  if (ids.length) await admin.sb.from('points').delete().in('id', ids)
}
