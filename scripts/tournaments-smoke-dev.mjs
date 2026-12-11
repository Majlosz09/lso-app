// Test dymny: turnieje (etap 1 — baza). Tylko LSO-dev (NIGDY produkcja).
// Uruchom: node scripts/tournaments-smoke-dev.mjs
// Zakłada świeże konta *@lso-dev.test i dwie parafie, potem sprawdza:
//  - flaga parafii, dostęp opiekuna i pomocnika, brak dostępu ministranta / rodzica / cudzej parafii
//  - kadra (jedna drużyna na ministranta, osoby spoza aplikacji), stroje (wydanie/oddanie, historia),
//    turnieje (zgłoszenie drużyny → skład, automatyczne dopisywanie, wycofanie drużyny)
import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'

const env = Object.fromEntries(
  fs.readFileSync(new URL('../.env.development.local', import.meta.url), 'utf8')
    .split(/\r?\n/).filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
)
const URL_ = env.EXPO_PUBLIC_SUPABASE_URL
const KEY = env.EXPO_PUBLIC_SUPABASE_ANON_KEY
if (!URL_ || !URL_.includes('phwoxylvcazcnaifcqab')) {
  console.error('STOP: to nie jest projekt LSO-dev'); process.exit(1)
}

const run = Date.now().toString(36)
const PASSWORD = 'TestLSO123!'
let passed = 0, failed = 0
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log('  ✅', name) }
  else { failed++; console.log('  ❌', name, extra) }
}
const client = () => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } })

async function signUp(label) {
  const c = client()
  const email = `${label}.${run}@lso-dev.test`
  const { data, error } = await c.auth.signUp({ email, password: PASSWORD, options: { data: { full_name: label } } })
  if (error) throw new Error(`signUp ${label}: ${error.message}`)
  if (!data.session) throw new Error(`signUp ${label}: brak sesji — wyłącz "Confirm email" w Auth na LSO-dev`)
  return { c, id: data.user.id }
}
async function registerAdmin(label, parishName) {
  const u = await signUp(label)
  const { data: parish, error: pe } = await u.c.from('parishes')
    .insert({ name: parishName, city: 'Test', created_by: u.id }).select('id').single()
  if (pe) throw new Error(`parish ${label}: ${pe.message}`)
  const { error } = await u.c.from('profiles').upsert({
    id: u.id, full_name: label, role: 'admin', phone: '600000000', is_active: true, parish_id: parish.id,
  })
  if (error) throw new Error(`profile ${label}: ${error.message}`)
  const { data: p } = await u.c.from('parishes').select('invite_code').eq('id', parish.id).single()
  return { ...u, parishId: parish.id, invite: p.invite_code }
}
async function registerMember(label, role, admin, rocznik = 2013) {
  const u = await signUp(label)
  const { data: pid } = await u.c.rpc('get_parish_by_invite_code', { code: admin.invite })
  const { error } = await u.c.from('profiles').upsert({
    id: u.id, full_name: label, role, phone: '600000001', rocznik: role === 'member' ? rocznik : null,
    is_active: true, parish_id: pid,
  })
  if (error) throw new Error(`profile ${label}: ${error.message}`)
  await admin.c.rpc('approve_member', { p_profile_id: u.id })
  return u
}
const isoDay = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10) }

console.log(`\nLSO-dev turnieje smoke — run ${run}\n`)

console.log('1. Konta i flaga')
const adminA = await registerAdmin('opiekunA', `Parafia T-A ${run}`)
const adminB = await registerAdmin('opiekunB', `Parafia T-B ${run}`)
const helper = await registerMember('pomocnik', 'member', adminA, 2008)
const kuba = await registerMember('kuba', 'member', adminA, 2014)
const ola = await registerMember('ola', 'member', adminA, 2016)
const parent = await registerMember('rodzic', 'parent', adminA)
await adminA.c.from('profiles').update({ is_helper: true }).eq('id', helper.id)

let r = await adminA.c.from('tournament_categories').insert({ parish_id: adminA.parishId, name: 'Młodziki' }).select('id')
ok('flaga wyłączona → opiekun nic nie doda', !!r.error || !r.data?.length)
r = await adminA.c.from('parishes').update({ tournaments_enabled: true }).eq('id', adminA.parishId).select('id')
ok('opiekun włącza flagę parafii', !r.error && r.data?.length === 1, r.error?.message)
await adminB.c.from('parishes').update({ tournaments_enabled: true }).eq('id', adminB.parishId)

console.log('\n2. Kadra')
r = await adminA.c.from('tournament_categories')
  .insert({ parish_id: adminA.parishId, name: 'Młodziki', rocznik_from: 2013, rocznik_to: 2015 }).select('id').single()
const catA = r.data?.id
ok('opiekun dodaje kategorię z rocznikami', !!catA, r.error?.message)
r = await adminA.c.from('tournament_categories').insert({ parish_id: adminA.parishId, name: 'Zła', rocznik_from: 2015, rocznik_to: 2013 })
ok('roczniki od > do odrzucone', !!r.error)
// parish_id podane błędnie (cudza parafia) jest nadpisywane z kategorii
r = await adminA.c.from('tournament_teams').insert({ parish_id: adminB.parishId, category_id: catA, name: 'Drużyna I' }).select('id, parish_id').single()
const teamA = r.data?.id
ok('drużyna dostaje parish_id z kategorii', !!teamA && r.data.parish_id === adminA.parishId, r.error?.message)
r = await helper.c.from('tournament_teams').insert({ parish_id: adminA.parishId, category_id: catA, name: 'Drużyna II' }).select('id').single()
const teamA2 = r.data?.id
ok('pomocnik dodaje drużynę', !!teamA2, r.error?.message)

r = await adminA.c.from('tournament_players').insert({ parish_id: adminA.parishId, team_id: teamA, profile_id: kuba.id }).select('id').single()
const pKuba = r.data?.id
ok('ministrant z aplikacji w drużynie', !!pKuba, r.error?.message)
r = await adminA.c.from('tournament_players').insert({ parish_id: adminA.parishId, team_id: teamA2, profile_id: kuba.id })
ok('ten sam ministrant w drugiej drużynie → odrzucony', !!r.error)
r = await helper.c.from('tournament_players')
  .insert({ parish_id: adminA.parishId, team_id: teamA, first_name: 'Jan', last_name: 'Spoza', rocznik: 2014 }).select('id').single()
const pJan = r.data?.id
ok('pomocnik dodaje osobę spoza aplikacji', !!pJan, r.error?.message)
r = await adminA.c.from('tournament_players').insert({ parish_id: adminA.parishId, team_id: teamA, first_name: 'Bez' })
ok('osoba spoza aplikacji bez nazwiska → odrzucona', !!r.error)
r = await adminA.c.from('tournament_players').insert({ parish_id: adminA.parishId, team_id: teamA, profile_id: parent.id })
ok('rodzic nie jest zawodnikiem', !!r.error)
r = await adminA.c.from('tournament_players')
  .select('id, rocznik, first_name, profile:profiles(full_name, rocznik)').eq('team_id', teamA)
ok('kadra czytana z imieniem i rocznikiem z profilu',
  r.data?.some(p => p.profile?.full_name === 'kuba' && p.profile?.rocznik === 2014), r.error?.message)

console.log('\n3. Kto nie ma dostępu')
r = await kuba.c.from('tournament_players').select('id')
ok('ministrant nic nie widzi', !r.error && r.data.length === 0)
r = await kuba.c.from('tournament_categories').insert({ parish_id: adminA.parishId, name: 'X' })
ok('ministrant nic nie doda', !!r.error)
r = await parent.c.from('tournament_teams').select('id')
ok('rodzic nic nie widzi', !r.error && r.data.length === 0)
r = await adminB.c.from('tournament_players').select('id')
ok('opiekun innej parafii nie widzi kadry A', !r.error && r.data.length === 0)
r = await adminB.c.from('tournament_teams').insert({ parish_id: adminB.parishId, category_id: catA, name: 'Wrogie' })
ok('opiekun B nie podepnie drużyny pod kategorię A', !!r.error)
const catB = (await adminB.c.from('tournament_categories').insert({ parish_id: adminB.parishId, name: 'B' }).select('id').single()).data?.id
const teamB = (await adminB.c.from('tournament_teams').insert({ parish_id: adminB.parishId, category_id: catB, name: 'B I' }).select('id').single()).data?.id
r = await adminB.c.from('tournament_players').insert({ parish_id: adminB.parishId, team_id: teamB, profile_id: ola.id })
ok('opiekun B nie dopisze ministranta z parafii A', !!r.error)
r = await adminB.c.from('tournament_players').update({ team_id: teamB }).eq('id', pKuba).select('id')
ok('opiekun B nie przeniesie zawodnika A', !!r.error || !r.data?.length)

console.log('\n4. Stroje')
r = await adminA.c.from('tournament_kits').insert({ parish_id: adminA.parishId, number: 7, size: 'M' }).select('id').single()
const kit7 = r.data?.id
ok('opiekun dodaje komplet nr 7', !!kit7, r.error?.message)
r = await adminA.c.from('tournament_kits').insert({ parish_id: adminA.parishId, number: 7 })
ok('drugi komplet nr 7 w tym samym zestawie → odrzucony', !!r.error)
r = await helper.c.from('tournament_kit_assignments').insert({ parish_id: adminA.parishId, kit_id: kit7, player_id: pKuba }).select('id, player_name').single()
const asg1 = r.data?.id
ok('pomocnik wydaje strój Kubie (imię zapamiętane)', !!asg1 && r.data.player_name === 'kuba', r.error?.message)
r = await adminA.c.from('tournament_kit_assignments').insert({ parish_id: adminA.parishId, kit_id: kit7, player_id: pJan })
ok('ten sam komplet drugi raz, zanim wrócił → odrzucony', !!r.error)
r = await adminA.c.from('tournament_kit_assignments').update({ status: 'returned' }).eq('id', asg1)
ok('oddanie bez daty → odrzucone', !!r.error)
r = await adminA.c.from('tournament_kit_assignments').update({ status: 'returned', returned_at: isoDay(0) }).eq('id', asg1).select('id')
ok('oddanie stroju', !r.error && r.data?.length === 1, r.error?.message)
r = await adminA.c.from('tournament_kit_assignments').insert({ parish_id: adminA.parishId, kit_id: kit7, player_id: pJan }).select('id').single()
const asg2 = r.data?.id
ok('oddany komplet można wydać ponownie', !!asg2, r.error?.message)
r = await kuba.c.from('tournament_kit_assignments').select('id')
ok('ministrant nie widzi strojów', !r.error && r.data.length === 0)

console.log('\n5. Turnieje i skład')
r = await adminA.c.from('tournaments').insert({ parish_id: adminA.parishId, name: 'Turniej testowy', date: isoDay(10), place: 'Hala' }).select('id').single()
const tour = r.data?.id
ok('opiekun dodaje turniej', !!tour, r.error?.message)
r = await adminA.c.from('tournament_entries').insert({ parish_id: adminA.parishId, tournament_id: tour, team_id: teamA })
ok('zgłoszenie drużyny', !r.error, r.error?.message)
let lineup = (await adminA.c.from('tournament_lineup').select('player_id').eq('tournament_id', tour)).data ?? []
ok('cała drużyna w składzie (2 osoby)', lineup.length === 2)
r = await adminA.c.from('tournament_lineup').delete().eq('tournament_id', tour).eq('player_id', pJan)
lineup = (await adminA.c.from('tournament_lineup').select('player_id').eq('tournament_id', tour)).data ?? []
ok('odznaczenie Jana (nie jedzie)', !r.error && lineup.length === 1)
r = await adminA.c.from('tournament_lineup').insert({ parish_id: adminA.parishId, tournament_id: tour, player_id: pJan })
ok('ponowne zaznaczenie Jana', !r.error, r.error?.message)
const pOla = (await adminA.c.from('tournament_players').insert({ parish_id: adminA.parishId, team_id: teamA2, profile_id: ola.id }).select('id').single()).data?.id
r = await adminA.c.from('tournament_lineup').insert({ parish_id: adminA.parishId, tournament_id: tour, player_id: pOla })
ok('zawodnik niezgłoszonej drużyny nie trafi do składu', !!r.error)
r = await adminA.c.from('tournament_players').update({ team_id: teamA }).eq('id', pOla)
lineup = (await adminA.c.from('tournament_lineup').select('player_id').eq('tournament_id', tour)).data ?? []
ok('przeniesiona do zgłoszonej drużyny → sama dopisana do składu', !r.error && lineup.some(l => l.player_id === pOla), r.error?.message)
r = await adminB.c.from('tournament_entries').insert({ parish_id: adminB.parishId, tournament_id: tour, team_id: teamB })
ok('opiekun B nie zgłosi drużyny na turniej A', !!r.error)
r = await adminA.c.from('tournament_entries').delete().eq('tournament_id', tour).eq('team_id', teamA)
lineup = (await adminA.c.from('tournament_lineup').select('player_id').eq('tournament_id', tour)).data ?? []
ok('wycofanie drużyny czyści jej skład', !r.error && lineup.length === 0)

console.log('\n6. Usunięcie zawodnika i konta')
r = await adminA.c.from('tournament_players').delete().eq('id', pJan)
const asgAfter = (await adminA.c.from('tournament_kit_assignments').select('player_id, player_name, status').eq('id', asg2).single()).data
ok('usunięty zawodnik: wydanie zostaje z imieniem w historii',
  !r.error && asgAfter?.player_id === null && asgAfter?.player_name === 'Jan Spoza' && asgAfter?.status === 'out', JSON.stringify(asgAfter))
r = await kuba.c.rpc('delete_my_account')
const kubaRow = (await adminA.c.from('tournament_players').select('id').eq('id', pKuba)).data ?? []
ok('usunięte konto ministranta → znika z drużyny', !r.error && kubaRow.length === 0, r.error?.message)

console.log('\n7. Wyłączenie flagi')
await adminA.c.from('parishes').update({ tournaments_enabled: false }).eq('id', adminA.parishId)
r = await adminA.c.from('tournament_teams').select('id')
ok('flaga wyłączona → dane ukryte', !r.error && r.data.length === 0)

console.log(`\nWynik: ${passed} OK, ${failed} błędów\n`)
process.exit(failed ? 1 : 0)
