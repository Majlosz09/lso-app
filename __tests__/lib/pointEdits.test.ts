import { groupBatches, parsePointsAmount, pointSourceLabel, sortByPointDay, toDateInput, uuidV4, type BatchRow } from '../../lib/pointEdits'
import { pointDay } from '../../lib/pointSeasons'

const row = (over: Partial<BatchRow>): BatchRow => ({
  id: Math.random().toString(36).slice(2), amount: 10, reason: 'Import', created_at: '2026-09-30T10:00:00.000Z',
  source: 'manual', profile_id: 'p', full_name: 'Jan', batch_id: 'b1', point_date: null, schedule: null, ...over,
})

describe('pointEdits', () => {
  it('uuidV4 ma format v4', () => {
    const a = uuidV4(), b = uuidV4()
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(a).not.toBe(b)
  })

  it('parsePointsAmount: liczby całkowite ≠ 0 w zakresie', () => {
    expect(parsePointsAmount('12')).toBe(12)
    expect(parsePointsAmount(' +3 ')).toBe(3)
    expect(parsePointsAmount('-2')).toBe(-2)
    expect(parsePointsAmount('0')).toBeNull()
    expect(parsePointsAmount('1.5')).toBeNull()
    expect(parsePointsAmount('10001')).toBeNull()
    expect(parsePointsAmount('')).toBeNull()
  })

  it('toDateInput', () => {
    expect(toDateInput('2026-09-03')).toBe('03.09.2026')
  })

  it('pointSourceLabel', () => {
    expect(pointSourceLabel({ source: 'manual', batch_id: 'x' })).toBe('Import')
    expect(pointSourceLabel({ source: 'checkin' })).toBe('Obecność')
    expect(pointSourceLabel({ source: 'manual' })).toBe('Ręcznie')
  })

  it('pointDay: ręczna data ma pierwszeństwo przed datą służby', () => {
    expect(pointDay({ created_at: '2026-09-30T10:00:00Z', point_date: '2026-09-01', schedule: { date: '2026-09-20' } })).toBe('2026-09-01')
    expect(pointDay({ created_at: '2026-09-30T10:00:00Z', point_date: null, schedule: { date: '2026-09-20' } })).toBe('2026-09-20')
  })

  it('groupBatches: paczki po batch_id, sumy, najnowsze najpierw, osoby alfabetycznie', () => {
    const out = groupBatches([
      row({ batch_id: 'old', created_at: '2025-12-20T11:00:00Z', full_name: 'Zenek', amount: 5 }),
      row({ batch_id: 'new', full_name: 'Zenek', amount: 30 }),
      row({ batch_id: 'new', full_name: 'Antek', amount: -5, reason: 'Kara' }),
      row({ batch_id: 'new', full_name: 'Bartek', amount: 20 }),
      row({ batch_id: null, full_name: 'Bez paczki' }),
    ])
    expect(out.map(b => b.id)).toEqual(['new', 'old'])
    expect(out[0]).toMatchObject({ count: 3, total: 45, reason: 'Import', date: '2026-09-30' })
    expect(out[0].rows.map(r => r.full_name)).toEqual(['Antek', 'Bartek', 'Zenek'])
  })

  it('sortByPointDay: według dnia punktu', () => {
    const rows = sortByPointDay([
      row({ id: 'a', created_at: '2026-09-30T10:00:00Z', point_date: '2026-01-01' }),
      row({ id: 'b', created_at: '2026-05-01T10:00:00Z' }),
    ])
    expect(rows.map(r => r.id)).toEqual(['b', 'a'])
  })
})
