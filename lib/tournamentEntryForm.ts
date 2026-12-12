// Lista zgłoszeniowa na turniej — WSTĘPNY WZÓR własny (organizator nie dał jeszcze formularza).
// Cały wygląd listy siedzi w tym pliku: gdy przyjdzie wzór organizatora, podmieniamy tylko
// buildEntryFormHtml / buildEntryFormSheets; dane zbiera buildEntryForm.
import { longDateCap } from './dates'
import { esc } from './printSchedule'
import { Cell, Sheet, sheetName } from './xlsx'
import { KitAssignment, TournamentKit } from './tournamentKits'
import {
  comparePlayers, playerName, playerRocznik, rocznikRangeLabel, Tournament, TournamentCategory, TournamentLineup,
  TournamentPlayer, TournamentTeam,
} from './tournaments'

export type EntryFormPlayer = { name: string; rocznik: number | null; kit: number | null }
export type EntryFormTeam = { team: string; category: string; range: string; players: EntryFormPlayer[] }
export type EntryForm = {
  tournament: string
  date: string | null
  place: string | null
  parish: string
  teams: EntryFormTeam[]
}

/** Zbiera dane listy: tylko zaznaczeni („jedzie”) zawodnicy wybranych drużyn, nr stroju = aktualnie wydany komplet. */
export function buildEntryForm(opts: {
  tournament: Pick<Tournament, 'name' | 'date' | 'place'>
  parish: string
  teams: TournamentTeam[]
  categories: TournamentCategory[]
  players: TournamentPlayer[]
  lineup: Pick<TournamentLineup, 'player_id'>[]
  kits: Pick<TournamentKit, 'id' | 'number'>[]
  assignments: Pick<KitAssignment, 'kit_id' | 'player_id' | 'status'>[]
}): EntryForm {
  const going = new Set(opts.lineup.map(l => l.player_id))
  const kitNo = new Map(opts.kits.map(k => [k.id, k.number]))
  const playerKit = new Map<string, number>()
  for (const a of opts.assignments) {
    if (a.status === 'out' && a.player_id && kitNo.has(a.kit_id)) playerKit.set(a.player_id, kitNo.get(a.kit_id)!)
  }
  return {
    tournament: opts.tournament.name,
    date: opts.tournament.date,
    place: opts.tournament.place,
    parish: opts.parish,
    teams: opts.teams.map(team => {
      const cat = opts.categories.find(k => k.id === team.category_id)
      return {
        team: team.name,
        category: cat?.name ?? '',
        range: cat ? rocznikRangeLabel(cat) : '',
        players: opts.players
          .filter(p => p.team_id === team.id && going.has(p.id))
          .sort(comparePlayers)
          .map(p => ({ name: playerName(p), rocznik: playerRocznik(p), kit: playerKit.get(p.id) ?? null })),
      }
    }),
  }
}

const whenWhere = (f: EntryForm) => [f.date ? `${longDateCap(f.date)} ${f.date.slice(0, 4)}` : null, f.place].filter(Boolean).join(' · ')

/** HTML do druku / PDF: każda drużyna na osobnej stronie A4. */
export function buildEntryFormHtml(f: EntryForm): string {
  const pages = f.teams.map(t => {
    const rows = t.players.map((p, i) => `<tr><td class="c">${i + 1}</td><td>${esc(p.name)}</td><td class="c">${p.rocznik ?? ''}</td><td class="c">${p.kit ?? ''}</td></tr>`).join('')
    // kilka pustych wierszy na dopisanie ręczne
    const blanks = Array.from({ length: Math.max(2, 12 - t.players.length) }, (_, i) =>
      `<tr><td class="c muted">${t.players.length + i + 1}</td><td></td><td></td><td></td></tr>`).join('')
    return `<section class="page">
<p class="eyebrow">Lista zgłoszeniowa</p>
<h1>${esc(f.tournament)}</h1>
${whenWhere(f) ? `<p class="sub">${esc(whenWhere(f))}</p>` : ''}
<table class="meta">
<tr><th>Parafia</th><td>${esc(f.parish)}</td></tr>
<tr><th>Kategoria</th><td>${esc([t.category, t.range].filter(Boolean).join(' · '))}</td></tr>
<tr><th>Drużyna</th><td><b>${esc(t.team)}</b></td></tr>
</table>
<table class="list">
<thead><tr><th class="lp">Lp.</th><th>Imię i nazwisko</th><th class="w">Rocznik</th><th class="w">Nr stroju</th></tr></thead>
<tbody>${rows}${blanks}</tbody>
</table>
<div class="foot">
<p>Opiekun drużyny: <span class="line"></span></p>
<p>Telefon opiekuna: <span class="line short"></span></p>
<div class="sign"><span class="line"></span><br><small>pieczęć parafii i podpis księdza</small></div>
</div>
</section>`
  }).join('\n')
  return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><title>${esc(`Lista zgłoszeniowa — ${f.tournament}`)}</title>
<style>
@page { size: A4; margin: 16mm; }
body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; }
@media screen { body { max-width: 760px; margin: 0 auto; padding: 16px; } }
.page { page-break-after: always; padding: 4px 0; }
.page:last-child { page-break-after: auto; }
.eyebrow { text-transform: uppercase; letter-spacing: .12em; font-size: 11px; color: #8a6d1f; margin: 0 0 4px; font-weight: 700; }
h1 { font-size: 22px; margin: 0; color: #0B2E5C; }
.sub { margin: 4px 0 0; color: #444; font-size: 13px; }
table { border-collapse: collapse; width: 100%; }
.meta { margin: 16px 0; font-size: 13px; }
.meta th { text-align: left; width: 110px; color: #555; font-weight: 600; padding: 3px 0; }
.meta td { padding: 3px 0; }
.list th, .list td { border: 1px solid #999; padding: 7px 8px; font-size: 13px; }
.list thead th { background: #0B2E5C; color: #fff; text-align: left; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.list td { height: 18px; }
.lp { width: 38px; } .w { width: 90px; }
.c { text-align: center; } .muted { color: #aaa; }
.foot { margin-top: 28px; font-size: 13px; }
.foot p { margin: 0 0 14px; }
.line { display: inline-block; border-bottom: 1px solid #333; width: 300px; height: 14px; vertical-align: bottom; }
.line.short { width: 180px; }
.sign { margin-top: 36px; text-align: right; }
.sign .line { width: 260px; }
.sign small { color: #555; }
</style></head><body>
${pages || '<p>Brak zgłoszonych drużyn.</p>'}
</body></html>`
}

/** Arkusze .xlsx: jeden arkusz na drużynę (ten sam układ co wydruk). */
export function buildEntryFormSheets(f: EntryForm): Sheet[] {
  const used = new Set<string>()
  return f.teams.map(t => {
    let name = sheetName(t.team)
    for (let i = 2; used.has(name.toLowerCase()); i++) name = sheetName(`${t.team.slice(0, 27)} (${i})`)
    used.add(name.toLowerCase())
    const rows: Cell[][] = [
      [`Lista zgłoszeniowa — ${f.tournament}`],
      [whenWhere(f)],
      ['Parafia', f.parish],
      ['Kategoria', [t.category, t.range].filter(Boolean).join(' · ')],
      ['Drużyna', t.team],
      [],
      ['Lp.', 'Imię i nazwisko', 'Rocznik', 'Nr stroju'],
      ...t.players.map((p, i) => [i + 1, p.name, p.rocznik, p.kit] as Cell[]),
      [],
      ['Opiekun drużyny', ''],
      ['Telefon opiekuna', ''],
      ['Pieczęć i podpis księdza', ''],
    ]
    return { name, rows, headerRow: 6, titleRows: [0], widths: [22, 34, 10, 11] }
  })
}

/** Nazwa pliku bez polskich znaków i spacji. */
export function entryFormFileName(f: Pick<EntryForm, 'tournament' | 'date'>, ext: string): string {
  const slug = f.tournament.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'turniej'
  return `lista-zgloszeniowa-${slug}${f.date ? `-${f.date}` : ''}.${ext}`
}
