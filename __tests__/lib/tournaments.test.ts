import {
  comparePlayers, goingCount, isUpcoming, parseRocznik, playerName, playerRocznik, playersCountLabel, rocznikRangeLabel,
  splitTournaments, teamsCountLabel,
  rocznikStatus, teamWarnings, TournamentCategory, TournamentPlayer,
} from '../../lib/tournaments'

const cat = (from: number | null, to: number | null): TournamentCategory =>
  ({ id: 'c', parish_id: 'p', name: 'K', rocznik_from: from, rocznik_to: to, sort_order: 0 })

const app = (id: string, full_name: string, rocznik: number | null): TournamentPlayer => ({
  id, parish_id: 'p', team_id: 't', profile_id: 'u-' + id, first_name: null, last_name: null,
  rocznik: null, notes: null, profile: { full_name, rocznik },
})
const ext = (id: string, first: string, last: string, rocznik: number | null): TournamentPlayer => ({
  id, parish_id: 'p', team_id: 't', profile_id: null, first_name: first, last_name: last,
  rocznik, notes: null, profile: null,
})

describe('turnieje — zawodnicy', () => {
  it('imię i rocznik z profilu albo wpisane ręcznie', () => {
    expect(playerName(app('1', 'Kuba Nowak', 2014))).toBe('Kuba Nowak')
    expect(playerRocznik(app('1', 'Kuba Nowak', 2014))).toBe(2014)
    expect(playerName(ext('2', 'Jan', 'Kowalski', 2013))).toBe('Jan Kowalski')
    expect(playerRocznik(ext('2', 'Jan', 'Kowalski', 2013))).toBe(2013)
  })

  it('profil bez rocznika daje null, nawet gdy w wierszu coś jest', () => {
    expect(playerRocznik({ ...app('1', 'A', null), rocznik: 2010 })).toBeNull()
  })

  it('sortuje po nazwisku (ostatni wyraz pełnego imienia)', () => {
    const list = [app('1', 'Kuba Zieliński', 2014), ext('2', 'Jan', 'Adamski', 2013), app('3', 'Ola Łuczak', 2014)]
    expect(list.sort(comparePlayers).map(playerName)).toEqual(['Jan Adamski', 'Ola Łuczak', 'Kuba Zieliński'])
  })

  it('liczba zawodników', () => {
    expect(playersCountLabel(0)).toBe('0 zawodników')
    expect(playersCountLabel(1)).toBe('1 zawodnik')
    expect(playersCountLabel(3)).toBe('3 zawodników')
  })
})

describe('turnieje — roczniki', () => {
  it('status względem kategorii', () => {
    expect(rocznikStatus(2014, cat(2013, 2015))).toBe('ok')
    expect(rocznikStatus(2013, cat(2013, 2015))).toBe('ok')
    expect(rocznikStatus(2012, cat(2013, 2015))).toBe('outside')
    expect(rocznikStatus(2016, cat(2013, 2015))).toBe('outside')
    expect(rocznikStatus(null, cat(2013, 2015))).toBe('unknown')
    expect(rocznikStatus(2000, cat(null, null))).toBe('no-range')
    expect(rocznikStatus(2016, cat(2013, null))).toBe('ok')
    expect(rocznikStatus(2016, cat(null, 2015))).toBe('outside')
  })

  it('opis zakresu', () => {
    expect(rocznikRangeLabel(cat(2013, 2015))).toBe('roczniki 2013–2015')
    expect(rocznikRangeLabel(cat(2014, 2014))).toBe('rocznik 2014')
    expect(rocznikRangeLabel(cat(2013, null))).toBe('roczniki od 2013')
    expect(rocznikRangeLabel(cat(null, 2015))).toBe('roczniki do 2015')
    expect(rocznikRangeLabel(cat(null, null))).toBe('bez zakresu roczników')
  })

  it('rocznik z pola tekstowego', () => {
    expect(parseRocznik('')).toEqual({ value: null })
    expect(parseRocznik(' 2014 ')).toEqual({ value: 2014 })
    expect(parseRocznik('14').error).toBeTruthy()
    expect(parseRocznik('1900').error).toBeTruthy()
  })

  it('ostrzeżenia drużyny', () => {
    const players = [app('1', 'A', 2014), app('2', 'B', 2010), ext('3', 'C', 'D', null)]
    expect(teamWarnings(players, cat(2013, 2015))).toEqual({ outside: 1, unknown: 1 })
    expect(teamWarnings(players, cat(null, null))).toEqual({ outside: 0, unknown: 0 })
  })
})

describe('turnieje — wydarzenia', () => {
  const t = (name: string, date: string | null) => ({ name, date })
  it('dzieli na nadchodzące i minione', () => {
    const { upcoming, past } = splitTournaments(
      [t('Bez daty', null), t('Za tydzień', '2026-12-19'), t('Dziś', '2026-12-12'), t('Listopad', '2026-11-20'), t('Październik', '2026-10-01')],
      '2026-12-12',
    )
    expect(upcoming.map(x => x.name)).toEqual(['Dziś', 'Za tydzień', 'Bez daty'])
    expect(past.map(x => x.name)).toEqual(['Listopad', 'Październik'])
    expect(isUpcoming({ date: '2026-12-11' }, '2026-12-12')).toBe(false)
  })
  it('ilu jedzie', () => {
    expect(goingCount(['a', 'b', 'c'], [{ player_id: 'a' }, { player_id: 'c' }, { player_id: 'x' }])).toBe(2)
  })
  it('odmiana drużyn', () => {
    expect(teamsCountLabel(1)).toBe('1 drużyna')
    expect(teamsCountLabel(3)).toBe('3 drużyny')
    expect(teamsCountLabel(5)).toBe('5 drużyn')
  })
})
