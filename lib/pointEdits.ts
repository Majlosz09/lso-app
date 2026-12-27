// Edycja przyznanych punktów (opiekun): pojedyncze wpisy i wpisy zbiorcze (import).
import { pointDay } from './pointSeasons'

export type EditablePoint = {
  id: string
  amount: number
  reason: string
  created_at: string
  source: string
  point_date?: string | null
  batch_id?: string | null
  schedule?: { id: string; title: string; date: string; time?: string | null } | null
}

export type BatchRow = EditablePoint & { profile_id: string; full_name: string }

export type PointBatch = {
  id: string
  /** dzień wpisu (YYYY-MM-DD) — najczęstszy w paczce */
  date: string
  /** najczęstszy powód */
  reason: string
  count: number
  total: number
  rows: BatchRow[]
}

export const MAX_POINTS = 10000

/** Identyfikator wpisu zbiorczego (UUID v4). */
export function uuidV4(): string {
  const bytes = new Uint8Array(16)
  const c = (globalThis as any).crypto
  if (c?.getRandomValues) c.getRandomValues(bytes)
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const h = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** „12”, „-5”, „+3” → liczba całkowita ≠ 0 w zakresie ±10000, inaczej null. */
export function parsePointsAmount(s: string): number | null {
  const t = s.trim().replace(/^\+/, '')
  if (!/^-?\d{1,5}$/.test(t)) return null
  const n = Number(t)
  return n !== 0 && Math.abs(n) <= MAX_POINTS ? n : null
}

/** „2026-09-30” → „30.09.2026” (do pola tekstowego). */
export function toDateInput(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

/** Skąd jest wpis — krótki opis dla opiekuna. */
export function pointSourceLabel(p: Pick<EditablePoint, 'source' | 'batch_id'>): string {
  if (p.batch_id) return 'Import'
  switch (p.source) {
    case 'checkin': return 'Obecność'
    case 'function': return 'Funkcja'
    case 'penalty': return 'Kara'
    case 'challenge': return 'Wyzwanie'
    default: return 'Ręcznie'
  }
}

function mostCommon(values: string[]): string {
  const n = new Map<string, number>()
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1)
  let best = values[0] ?? ''
  for (const [v, c] of n) if (c > (n.get(best) ?? 0)) best = v
  return best
}

/** Wiersze z batch_id → paczki, najnowsze najpierw; w paczce osoby alfabetycznie. */
export function groupBatches(rows: BatchRow[]): PointBatch[] {
  const by = new Map<string, BatchRow[]>()
  for (const r of rows) {
    if (!r.batch_id) continue
    const list = by.get(r.batch_id)
    if (list) list.push(r)
    else by.set(r.batch_id, [r])
  }
  return [...by.entries()]
    .map(([id, list]) => ({
      id,
      date: mostCommon(list.map(r => pointDay(r))),
      reason: mostCommon(list.map(r => r.reason)),
      count: list.length,
      total: list.reduce((s, r) => s + r.amount, 0),
      rows: [...list].sort((a, b) => a.full_name.localeCompare(b.full_name, 'pl')),
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.count - a.count)
}

/** Historia punktów: najnowszy dzień punktu najpierw. */
export function sortByPointDay<T extends EditablePoint>(rows: T[]): T[] {
  return [...rows].sort((a, b) => pointDay(b).localeCompare(pointDay(a)) || b.created_at.localeCompare(a.created_at))
}
