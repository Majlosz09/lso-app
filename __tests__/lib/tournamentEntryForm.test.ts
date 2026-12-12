import { buildEntryForm, buildEntryFormHtml, buildEntryFormSheets, entryFormFileName } from '../../lib/tournamentEntryForm'
import { TournamentPlayer } from '../../lib/tournaments'

const player = (id: string, team_id: string, first: string, last: string, rocznik: number | null): TournamentPlayer =>
  ({ id, parish_id: 'p', team_id, profile_id: null, first_name: first, last_name: last, rocznik, notes: null })

const base = {
  tournament: { name: 'Turniej <Dekanalny>', date: '2026-12-19', place: 'Hala MOSiR' },
  parish: 'Parafia św. Michała',
  categories: [{ id: 'c1', parish_id: 'p', name: 'Młodziki', rocznik_from: 2013, rocznik_to: 2015, sort_order: 0 }],
  teams: [{ id: 't1', parish_id: 'p', category_id: 'c1', name: 'Michał I', sort_order: 0 }],
  players: [
    player('a', 't1', 'Janek', 'Wróbel', 2014),
    player('b', 't1', 'Antek', 'Zieliński', 2013),
    player('c', 't1', 'Bartek', 'Adamski', null),
    player('x', 't2', 'Obcy', 'Gracz', 2014),
  ],
  lineup: [{ player_id: 'a' }, { player_id: 'c' }, { player_id: 'x' }],
  kits: [{ id: 'k10', number: 10 }, { id: 'k3', number: 3 }],
  assignments: [
    { kit_id: 'k10', player_id: 'a', status: 'out' as const },
    { kit_id: 'k3', player_id: 'c', status: 'returned' as const },
  ],
}

describe('lista zgłoszeniowa', () => {
  it('tylko zaznaczeni z danej drużyny, po nazwisku, nr aktualnie wydanego stroju', () => {
    const f = buildEntryForm(base)
    expect(f.teams).toHaveLength(1)
    expect(f.teams[0]).toMatchObject({ team: 'Michał I', category: 'Młodziki', range: 'roczniki 2013–2015' })
    expect(f.teams[0].players).toEqual([
      { name: 'Bartek Adamski', rocznik: null, kit: null },
      { name: 'Janek Wróbel', rocznik: 2014, kit: 10 },
    ])
  })

  it('HTML: escapowanie, nagłówek, strona na drużynę', () => {
    const html = buildEntryFormHtml(buildEntryForm(base))
    expect(html).toContain('Turniej &lt;Dekanalny&gt;')
    expect(html).not.toContain('<Dekanalny>')
    expect(html).toContain('19 grudnia 2026 · Hala MOSiR')
    expect(html).toContain('Janek Wróbel')
    expect(html).not.toContain('Antek')
    expect(html.match(/<section class="page">/g)).toHaveLength(1)
  })

  it('xlsx: arkusz na drużynę z wierszem nagłówka i zawodnikami', () => {
    const f = buildEntryForm({ ...base, teams: [...base.teams, { ...base.teams[0], id: 't2' }] })
    const sheets = buildEntryFormSheets(f)
    expect(sheets.map(s => s.name)).toEqual(['Michał I', 'Michał I (2)'])
    const s = sheets[0]
    expect(s.rows[s.headerRow!]).toEqual(['Lp.', 'Imię i nazwisko', 'Rocznik', 'Nr stroju'])
    expect(s.rows[s.headerRow! + 2]).toEqual([2, 'Janek Wróbel', 2014, 10])
  })

  it('nazwa pliku bez polskich znaków', () => {
    expect(entryFormFileName({ tournament: 'Turniej Ministrancki — Łódź', date: '2026-12-19' }, 'pdf'))
      .toBe('lista-zgloszeniowa-turniej-ministrancki-lodz-2026-12-19.pdf')
    expect(entryFormFileName({ tournament: '!!!', date: null }, 'xlsx')).toBe('lista-zgloszeniowa-turniej.xlsx')
  })
})
