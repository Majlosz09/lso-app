import {
  compareKits, currentAssignments, KitAssignment, kitLabel, kitsCountLabel, kitState, parseKitNumbers, TournamentKit,
} from '../../lib/tournamentKits'

const kit = (number: number, set_name = '', active = true): TournamentKit =>
  ({ id: `k${set_name}${number}`, parish_id: 'p', set_name, number, size: null, notes: null, active })
const asg = (kit_id: string, player_id: string | null, status: KitAssignment['status']): KitAssignment =>
  ({ id: `${kit_id}-${status}`, parish_id: 'p', kit_id, player_id, player_name: 'X', status, issued_at: '2026-12-01', returned_at: status === 'out' ? null : '2026-12-05' })

describe('stroje — numery', () => {
  it('pojedynczy numer, zakres i lista', () => {
    expect(parseKitNumbers('7')).toEqual({ numbers: [7] })
    expect(parseKitNumbers('1-4')).toEqual({ numbers: [1, 2, 3, 4] })
    expect(parseKitNumbers('10–12, 3; 3 20')).toEqual({ numbers: [3, 10, 11, 12, 20] })
  })
  it('błędy', () => {
    expect(parseKitNumbers('').error).toBeTruthy()
    expect(parseKitNumbers('abc').error).toBeTruthy()
    expect(parseKitNumbers('9-3').error).toBeTruthy()
    expect(parseKitNumbers('1-100').error).toBeTruthy()
    expect(parseKitNumbers('1000').error).toBeTruthy()
  })
})

describe('stroje — etykiety i stan', () => {
  it('etykieta z kompletem albo bez', () => {
    expect(kitLabel(kit(7))).toBe('nr 7')
    expect(kitLabel(kit(7, 'białe'))).toBe('nr 7 · białe')
    expect(kitLabel(kit(7, 'białe'), false)).toBe('nr 7')
  })
  it('stan kompletu', () => {
    expect(kitState(kit(1), null)).toBe('free')
    expect(kitState(kit(1, '', false), null)).toBe('retired')
    expect(kitState(kit(1), asg('k1', 'p1', 'out'))).toBe('out')
  })
  it('sortowanie: komplet, potem numer', () => {
    const list = [kit(10, 'białe'), kit(2), kit(1, 'białe'), kit(1)]
    expect(list.sort(compareKits).map(k => kitLabel(k))).toEqual(['nr 1', 'nr 2', 'nr 1 · białe', 'nr 10 · białe'])
  })
  it('bieżące wydania tylko ze statusem „u zawodnika”', () => {
    const { byKit, byPlayer } = currentAssignments([asg('k1', 'p1', 'returned'), asg('k1', 'p2', 'out'), asg('k2', null, 'out'), asg('k3', 'p3', 'lost')])
    expect(Object.keys(byKit).sort()).toEqual(['k1', 'k2'])
    expect(Object.keys(byPlayer)).toEqual(['p2'])
  })
  it('odmiana', () => {
    expect(kitsCountLabel(1)).toBe('1 strój')
    expect(kitsCountLabel(3)).toBe('3 stroje')
    expect(kitsCountLabel(5)).toBe('5 strojów')
    expect(kitsCountLabel(22)).toBe('22 stroje')
    expect(kitsCountLabel(12)).toBe('12 strojów')
  })
})
