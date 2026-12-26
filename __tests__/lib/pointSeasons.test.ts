jest.mock('../../lib/supabase', () => ({ supabase: {} }))
import { defaultSeasonClose, defaultSeasonName, pointDay, seasonNotStarted, seasonRange } from '../../lib/pointSeasons'

describe('defaultSeasonClose', () => {
  it('po Wigilii: koniec 24 grudnia, nowy sezon od 1 stycznia', () => {
    expect(defaultSeasonClose(null, '2026-12-26')).toEqual({ dateTo: '2026-12-24', nextStart: '2027-01-01', name: 'Sezon 2026' })
  })
  it('w samą Wigilię też 24.12 → 1.01', () => {
    expect(defaultSeasonClose('2026-01-01', '2026-12-24')).toMatchObject({ dateTo: '2026-12-24', nextStart: '2027-01-01' })
  })
  it('zamknięcie w styczniu po fakcie: koniec zeszłej Wigilii', () => {
    expect(defaultSeasonClose('2026-01-01', '2027-01-04')).toEqual({ dateTo: '2026-12-24', nextStart: '2027-01-01', name: 'Sezon 2026' })
  })
  it('sezon zaczęty w tym styczniu nie kończy się przed swoim początkiem', () => {
    expect(defaultSeasonClose('2027-01-01', '2027-01-10')).toMatchObject({ dateTo: '2027-01-10', nextStart: '2027-01-11' })
  })
  it('inny termin (np. wrzesień): koniec dziś, start jutro', () => {
    expect(defaultSeasonClose('2025-09-01', '2026-08-31')).toEqual({ dateTo: '2026-08-31', nextStart: '2026-09-01', name: 'Sezon 2025/2026' })
  })
})

describe('pomocnicze', () => {
  it('nazwa sezonu', () => {
    expect(defaultSeasonName(null, '2026-12-24')).toBe('Sezon 2026')
    expect(defaultSeasonName('2025-09-01', '2026-06-30')).toBe('Sezon 2025/2026')
  })
  it('dzień punktu: data służby, inaczej data wpisu', () => {
    expect(pointDay({ created_at: '2026-12-27T10:00:00Z', schedule: { date: '2026-12-24' } })).toBe('2026-12-24')
    expect(pointDay({ created_at: '2026-12-27T10:00:00Z', schedule: null })).toBe('2026-12-27')
  })
  it('przerwa między sezonami', () => {
    expect(seasonNotStarted('2027-01-01', '2026-12-26')).toBe(true)
    expect(seasonNotStarted('2027-01-01', '2027-01-01')).toBe(false)
    expect(seasonNotStarted(null, '2026-12-26')).toBe(false)
  })
  it('opis okresu', () => {
    expect(seasonRange(null, '2026-12-24')).toBe('do 24 grudnia 2026')
    expect(seasonRange('2026-01-01', '2026-12-24')).toBe('1 stycznia 2026 – 24 grudnia 2026')
  })
})
