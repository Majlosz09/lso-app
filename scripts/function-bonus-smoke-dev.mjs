// Smoke: punkty za pełnioną funkcję (migracja 20261216000000_function_bonus.sql).
// Lektor z bonusem zaznacza po meldowaniu, że czytał → osobny wpis 'function'; bez duplikatów; tylko własne funkcje
// i tylko dla siebie; opiekun zmienia; odznaczenie obecności zabiera też bonus. LSO-dev, parafia demo. Sprząta po sobie.
import { createClient } from '@supabase/supabase-js'
import { execSync } from 'child_process'
import fs from 'fs'
const env = JSON.parse(fs.readFileSync(new URL('../eas.json', import.meta.url))).build.redesign.env
if (!env.EXPO_PUBLIC_SUPABASE_URL.includes('phwoxylvcazcnaifcqab')) throw new Error('Tylko LSO-dev')
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1 }
const client = () => createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
const login = async (key) => {
  const sb = client()
  const { data, error } = await sb.auth.signInWithPassword({ email: `${key}@lso-demo.test`, password: 'DemoLSO123!' }); if (error) throw error
  return { sb, uid: data.user.id }
}
const sql = (q) => execSync(`bash scripts/dev-sql.sh "${q.replace(/"/g, '\\"')}" --yes`, { cwd: new URL('..', import.meta.url), stdio: 'pipe' }).toString()

const warsaw = (offsetMin) => {
  const d = new Date(Date.now() + offsetMin * 60_000)
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:00` }
}

const admin = await login('opiekun'), kuba = await login('kuba')
const parish = (await admin.sb.from('parishes').select('id').limit(1).single()).data
const fns = (await admin.sb.from('parish_functions').select('id, name, bonus_points').eq('parish_id', parish.id)).data ?? []
const lektor = fns.find(f => f.name.toLowerCase() === 'lektor')
const other = fns.find(f => f.name.toLowerCase() === 'turyferariusz')
if (!lektor || !other) throw new Error('Brak funkcji Lektor / Turyferariusz w parafii demo')
const oldBonus = { [lektor.id]: lektor.bonus_points, [other.id]: other.bonus_points }
const hadLektor = !!(await admin.sb.from('member_functions').select('function_id').eq('profile_id', kuba.uid).eq('function_id', lektor.id).maybeSingle()).data
const hadOther = !!(await admin.sb.from('member_functions').select('function_id').eq('profile_id', kuba.uid).eq('function_id', other.id).maybeSingle()).data

const made = []
const fnPoints = async (sid) => ((await admin.sb.from('points').select('amount, function_id').eq('schedule_id', sid).eq('profile_id', kuba.uid).eq('source', 'function')).data ?? [])
const setFns = (who, sid, ids, profileId = kuba.uid) => who.sb.rpc('set_function_bonuses', { p_schedule_id: sid, p_profile_id: profileId, p_function_ids: ids })

try {
  let r = await admin.sb.from('parish_functions').update({ bonus_points: 3 }).eq('id', lektor.id)
  ok(!r.error, 'opiekun ustawia Lektor +3 ' + (r.error?.message ?? ''))
  r = await admin.sb.from('parish_functions').update({ bonus_points: 99 }).eq('id', lektor.id)
  ok(!!r.error, 'bonus > 50 odrzucony')
  await admin.sb.from('parish_functions').update({ bonus_points: 2 }).eq('id', other.id)
  if (!hadLektor) await admin.sb.from('member_functions').insert({ profile_id: kuba.uid, function_id: lektor.id, parish_id: parish.id })
  if (hadOther) await admin.sb.from('member_functions').delete().eq('profile_id', kuba.uid).eq('function_id', other.id)

  const w = warsaw(10)
  const { data: sch, error } = await admin.sb.from('schedules').insert({
    title: 'TEST funkcja', date: w.date, time: w.time, category: 'msza', location: '', gps_radius: 100,
    created_by: admin.uid, parish_id: parish.id,
  }).select('id').single()
  if (error) throw error
  made.push(sch.id)

  r = await setFns(kuba, sch.id, [lektor.id])
  ok(!!r.error && /obecność/.test(r.error.message), 'bez obecności nie ma bonusu ' + (r.error?.message ?? ''))

  r = await kuba.sb.rpc('check_in_and_award_points', { p_schedule_id: sch.id, p_profile_id: kuba.uid, p_parish_id: parish.id, p_method: 'manual' })
  ok(!r.error, 'ministrant melduje się ' + (r.error?.message ?? ''))

  r = await setFns(kuba, sch.id, [lektor.id])
  ok(!r.error && r.data?.points_added === 3, `lektor zaznacza, że czytał (+${r.data?.points_added}) ${r.error?.message ?? ''}`)
  r = await setFns(kuba, sch.id, [lektor.id])
  ok(!r.error && (await fnPoints(sch.id)).length === 1, 'ponowne zaznaczenie nie dubluje punktów')

  r = await setFns(kuba, sch.id, [lektor.id, other.id])
  ok(!!r.error, 'funkcji spoza profilu nie da się zaznaczyć')
  ok((await fnPoints(sch.id)).length === 1, '…i nic się nie zmieniło')

  r = await setFns(kuba, sch.id, [lektor.id], admin.uid)
  ok(!!r.error, 'ministrant nie zaznacza funkcji za kogoś innego')

  r = await setFns(admin, sch.id, [])
  ok(!r.error && r.data?.removed === 1 && (await fnPoints(sch.id)).length === 0, 'opiekun odznacza funkcję → punkty znikają')
  r = await setFns(admin, sch.id, [lektor.id])
  ok(!r.error && (await fnPoints(sch.id))[0]?.amount === 3, 'opiekun zaznacza funkcję za ministranta')

  r = await admin.sb.rpc('set_service_attendance', { p_schedule_id: sch.id, p_present: [] })
  ok(!r.error && (await fnPoints(sch.id)).length === 0, 'odznaczenie obecności zabiera też bonus za funkcję')
} finally {
  if (made.length) {
    const ids = made.map(i => `'${i}'`).join(',')
    sql(`delete from points where schedule_id in (${ids}); delete from attendance where schedule_id in (${ids}); delete from schedule_assignments where schedule_id in (${ids}); delete from schedules where id in (${ids})`)
  }
  await admin.sb.from('parish_functions').update({ bonus_points: oldBonus[lektor.id] ?? 0 }).eq('id', lektor.id)
  await admin.sb.from('parish_functions').update({ bonus_points: oldBonus[other.id] ?? 0 }).eq('id', other.id)
  if (!hadLektor) await admin.sb.from('member_functions').delete().eq('profile_id', kuba.uid).eq('function_id', lektor.id)
  if (hadOther) await admin.sb.from('member_functions').insert({ profile_id: kuba.uid, function_id: other.id, parish_id: parish.id })
  console.log('sprzątanie zakończone')
}
