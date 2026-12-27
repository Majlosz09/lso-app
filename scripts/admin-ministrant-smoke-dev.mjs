// Smoke: opiekun, który jest też ministrantem (LSO-dev, parafia demo). Przywraca stan.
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
const admin = await login('opiekun'), kuba = await login('kuba')
const parish = (await admin.sb.from('profiles').select('parish_id').eq('id', admin.uid).single()).data.parish_id
const row = async (id) => (await admin.sb.from('profiles').select('role, is_admin, role_before_admin, parent_id, is_helper').eq('id', id).single()).data
const adminBefore = await row(admin.uid), kubaBefore = await row(kuba.uid)
const inRanking = async (id) => !!(await admin.sb.from('points_summary').select('profile_id').eq('profile_id', id).maybeSingle()).data
const pointIds = []

try {
  let r = await kuba.sb.rpc('set_admin_serves', { p_profile_id: kuba.uid, p_serves: true })
  ok(!!r.error && (await row(kuba.uid)).is_admin !== true, 'ministrant nie zrobi się sam opiekunem przez przełącznik')
  r = await kuba.sb.rpc('set_admin_serves', { p_profile_id: admin.uid, p_serves: false })
  ok(!!r.error, 'ministrant nie przełączy opiekuna')
  r = await admin.sb.rpc('set_admin_serves', { p_profile_id: kuba.uid, p_serves: true })
  ok(!!r.error, 'przełącznik działa tylko dla opiekunów')

  // opiekun włącza „Jestem też ministrantem”
  r = await admin.sb.rpc('set_admin_serves', { p_profile_id: admin.uid, p_serves: true })
  ok(!r.error, 'opiekun włącza tryb ministranta ' + (r.error?.message ?? ''))
  let me = await row(admin.uid)
  ok(me.role === 'member' && me.is_admin === true, 'profil: ministrant + is_admin')
  ok(await inRanking(admin.uid), 'opiekun-ministrant jest w rankingu')
  r = await admin.sb.from('points').insert({ profile_id: kuba.uid, amount: 1, reason: 'TEST opiekun-ministrant', parish_id: parish, awarded_by: admin.uid, source: 'manual' }).select('id')
  pointIds.push(...(r.data ?? []).map(x => x.id))
  ok(!r.error, 'nadal przyznaje punkty (uprawnienia opiekuna) ' + (r.error?.message ?? ''))
  r = await admin.sb.rpc('get_pending_members')
  ok(!r.error, 'nadal widzi oczekujących ' + (r.error?.message ?? ''))
  r = await admin.sb.rpc('close_points_season', { p_name: 'X', p_date_to: '2999-01-01', p_next_start: '2999-01-02' })
  ok(!!r.error && /ostatnim dniu/.test(r.error.message), 'nadal może zamykać sezony (odrzuca tylko data)')

  // wyłącza
  r = await admin.sb.rpc('set_admin_serves', { p_profile_id: admin.uid, p_serves: false })
  me = await row(admin.uid)
  ok(!r.error && me.role === 'admin' && !me.is_admin, 'wyłączenie: znów sam opiekun ' + (r.error?.message ?? ''))
  ok(!(await inRanking(admin.uid)), 'sam opiekun nie jest w rankingu')

  // nadanie / odebranie z zapamiętaną rolą
  r = await admin.sb.rpc('set_parish_admin', { p_profile_id: kuba.uid, p_admin: true })
  const k1 = await row(kuba.uid)
  ok(!r.error && k1.role === 'admin' && k1.role_before_admin === 'member', 'nadanie zapamiętuje poprzednią rolę')
  r = await admin.sb.rpc('set_admin_serves', { p_profile_id: kuba.uid, p_serves: true })
  ok(!r.error && (await row(kuba.uid)).is_admin === true, 'opiekun przełącza drugiego opiekuna w tryb ministranta')
  r = await admin.sb.rpc('set_parish_admin', { p_profile_id: kuba.uid, p_admin: false })
  const k2 = await row(kuba.uid)
  ok(!r.error && k2.role === 'member' && !k2.is_admin && !k2.role_before_admin, 'odebranie opiekunowi-ministrantowi → zwykły ministrant')
} finally {
  if (pointIds.length) await admin.sb.from('points').delete().in('id', pointIds)
  const a = await row(admin.uid)
  if (a.role !== adminBefore.role || !!a.is_admin !== !!adminBefore.is_admin) {
    await admin.sb.rpc('set_admin_serves', { p_profile_id: admin.uid, p_serves: adminBefore.role === 'member' })
  }
  const k = await row(kuba.uid)
  if (k.role !== kubaBefore.role || !!k.is_admin !== !!kubaBefore.is_admin) await admin.sb.rpc('set_parish_admin', { p_profile_id: kuba.uid, p_admin: false })
  await admin.sb.from('profiles').update({ is_helper: !!kubaBefore.is_helper, parent_id: kubaBefore.parent_id ?? null }).eq('id', kuba.uid)
}
