// Sezony punktacji: ranking liczy punkty od parishes.points_season_start, zamknięte sezony leżą w archiwum
// (point_seasons + point_season_results). Migracja 20261226000000_point_seasons_coadmin.sql.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { addDays, dayMonth, localDateStr, parseDate } from './dates'

export type PointSeason = {
  id: string
  name: string
  date_from: string | null
  date_to: string
  next_start: string
  closed_at: string
}

export type SeasonResult = {
  id: string
  profile_id: string | null
  full_name: string
  place: number
  points: number
  services: number
}

/** „Dzień” punktu jak w bazie: ręczna data (point_date), data służby, a bez służby — data wpisu (czas lokalny). */
export function pointDay(p: { created_at: string; point_date?: string | null; schedule?: { date: string } | null }): string {
  return p.point_date ?? p.schedule?.date ?? localDateStr(new Date(p.created_at))
}

/** „29 września 2026” */
export function fullDate(s: string): string {
  return `${dayMonth(s)} ${s.slice(0, 4)}`
}

/** Krótki opis okresu sezonu: „1 stycznia 2026 – 24 grudnia 2026” albo „do 24 grudnia 2026”. */
export function seasonRange(from: string | null, to: string): string {
  return from ? `${fullDate(from)} – ${fullDate(to)}` : `do ${fullDate(to)}`
}

/**
 * Propozycja przy zamykaniu sezonu. Typowo parafie kończą rok punktacji przed kolędą (24 grudnia)
 * i zaczynają nowy 1 stycznia — w tym oknie podpowiadamy właśnie to; w innym terminie: koniec dziś, start jutro.
 * Opiekun może obie daty zmienić.
 */
export function defaultSeasonClose(start: string | null, today: string = localDateStr()) {
  const y = Number(today.slice(0, 4))
  // 24–31 grudnia → koniec 24.12, start 1.01; w styczniu (zamknięcie „po fakcie”) → koniec 24.12 zeszłego roku
  const month = today.slice(5, 7)
  let dateTo = today
  if (month === '12' && today >= `${y}-12-24`) dateTo = `${y}-12-24`
  else if (month === '01') dateTo = `${y - 1}-12-24`
  if (start && dateTo < start) dateTo = today
  const nextStart = dateTo.endsWith('-12-24') ? `${Number(dateTo.slice(0, 4)) + 1}-01-01` : addDays(dateTo, 1)
  return { dateTo, nextStart, name: defaultSeasonName(start, dateTo) }
}

/** „Sezon 2026” gdy sezon mieści się w jednym roku (albo trwał od początku), inaczej „Sezon 2025/2026”. */
export function defaultSeasonName(start: string | null, dateTo: string): string {
  const endY = dateTo.slice(0, 4)
  const startY = start?.slice(0, 4)
  return !startY || startY === endY ? `Sezon ${endY}` : `Sezon ${startY}/${endY}`
}

/** Komunikat dla rankingu, gdy nowy sezon jeszcze się nie zaczął (przerwa między sezonami). */
export function seasonNotStarted(start: string | null, today: string = localDateStr()): boolean {
  return !!start && start > today
}

/** Ile dni sezon trwa — do podpowiedzi „minął rok, zamknąć sezon?”. */
export function seasonAgeDays(start: string | null, today: string = localDateStr()): number | null {
  if (!start) return null
  return Math.round((parseDate(today).getTime() - parseDate(start).getTime()) / 86_400_000)
}

/** Początek bieżącego sezonu + lista zamkniętych sezonów parafii (najnowszy pierwszy). */
export function usePointSeason(parishId: string | null | undefined) {
  const [start, setStart] = useState<string | null>(null)
  const [seasons, setSeasons] = useState<PointSeason[]>([])
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(async () => {
    if (!parishId) return
    const [pRes, sRes] = await Promise.all([
      supabase.from('parishes').select('points_season_start').eq('id', parishId).maybeSingle(),
      supabase.from('point_seasons').select('id, name, date_from, date_to, next_start, closed_at')
        .eq('parish_id', parishId).order('date_to', { ascending: false }),
    ])
    // przed migracją kolumny / tabeli nie ma — wtedy zachowanie jak dotąd (bez sezonów)
    setStart(pRes.error ? null : ((pRes.data as any)?.points_season_start ?? null))
    setSeasons(sRes.error ? [] : ((sRes.data ?? []) as PointSeason[]))
    setLoaded(true)
  }, [parishId])

  useEffect(() => { load() }, [load])
  return { start, seasons, loaded, reload: load }
}

export async function fetchSeasonResults(seasonId: string): Promise<SeasonResult[]> {
  const { data } = await supabase.from('point_season_results')
    .select('id, profile_id, full_name, place, points, services')
    .eq('season_id', seasonId).order('place').order('full_name')
  return (data ?? []) as SeasonResult[]
}
