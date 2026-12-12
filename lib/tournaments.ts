// Turnieje ministranckie — czysta logika (bez Supabase): nazwy, roczniki, ostrzeżenia.
// Plan: docs/superpowers/plans/2026-12-11-turnieje-design.md

export type TournamentCategory = {
  id: string
  parish_id: string
  name: string
  rocznik_from: number | null
  rocznik_to: number | null
  sort_order: number
}

export type TournamentTeam = {
  id: string
  parish_id: string
  category_id: string
  name: string
  sort_order: number
}

export type TournamentPlayer = {
  id: string
  parish_id: string
  team_id: string
  profile_id: string | null
  first_name: string | null
  last_name: string | null
  rocznik: number | null
  notes: string | null
  /** ministrant z aplikacji — imię i rocznik z profilu */
  profile?: { full_name: string | null; rocznik: number | null } | null
}

/** Imię i nazwisko zawodnika (z profilu albo wpisane ręcznie). */
export function playerName(p: Pick<TournamentPlayer, 'first_name' | 'last_name' | 'profile'>): string {
  if (p.profile) return p.profile.full_name?.trim() || 'Ministrant'
  return [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || 'Bez nazwiska'
}

/** Rocznik zawodnika (z profilu albo wpisany ręcznie). */
export function playerRocznik(p: Pick<TournamentPlayer, 'rocznik' | 'profile' | 'profile_id'>): number | null {
  return p.profile_id ? p.profile?.rocznik ?? null : p.rocznik
}

/** Zawodnik spoza aplikacji (bez konta). */
export const isExternal = (p: Pick<TournamentPlayer, 'profile_id'>) => !p.profile_id

export type RocznikStatus = 'ok' | 'outside' | 'unknown' | 'no-range'

/** Czy rocznik pasuje do kategorii. Poza zakresem → tylko ostrzeżenie (decyzja właściciela). */
export function rocznikStatus(
  rocznik: number | null | undefined,
  cat: Pick<TournamentCategory, 'rocznik_from' | 'rocznik_to'> | null | undefined,
): RocznikStatus {
  if (!cat || (cat.rocznik_from == null && cat.rocznik_to == null)) return 'no-range'
  if (rocznik == null) return 'unknown'
  if (cat.rocznik_from != null && rocznik < cat.rocznik_from) return 'outside'
  if (cat.rocznik_to != null && rocznik > cat.rocznik_to) return 'outside'
  return 'ok'
}

/** Opis zakresu roczników: „roczniki 2013–2015”, „rocznik 2014”, „od 2013”, „do 2015”, „bez zakresu”. */
export function rocznikRangeLabel(cat: Pick<TournamentCategory, 'rocznik_from' | 'rocznik_to'>): string {
  const { rocznik_from: a, rocznik_to: b } = cat
  if (a != null && b != null) return a === b ? `rocznik ${a}` : `roczniki ${a}–${b}`
  if (a != null) return `roczniki od ${a}`
  if (b != null) return `roczniki do ${b}`
  return 'bez zakresu roczników'
}

/** Rocznik z pola tekstowego: pusty → null, poza 1950–2100 albo nie-liczba → błąd. */
export function parseRocznik(text: string): { value: number | null; error?: string } {
  const t = text.trim()
  if (!t) return { value: null }
  if (!/^\d{4}$/.test(t)) return { value: null, error: 'Rocznik to cztery cyfry, np. 2014' }
  const n = Number(t)
  if (n < 1950 || n > 2100) return { value: null, error: 'Rocznik spoza zakresu 1950–2100' }
  return { value: n }
}

const collator = new Intl.Collator('pl', { sensitivity: 'base' })

/** Sortowanie po nazwisku (ostatni wyraz), potem po imieniu. */
export function comparePlayers(a: TournamentPlayer, b: TournamentPlayer): number {
  const key = (p: TournamentPlayer) => {
    if (!p.profile_id) return [p.last_name ?? '', p.first_name ?? '']
    const parts = playerName(p).split(/\s+/)
    return [parts[parts.length - 1] ?? '', parts.slice(0, -1).join(' ')]
  }
  const [al, af] = key(a), [bl, bf] = key(b)
  return collator.compare(al, bl) || collator.compare(af, bf)
}

/** Ile zawodników w drużynie ma rocznik poza kategorią albo nieznany. */
export function teamWarnings(players: TournamentPlayer[], cat: TournamentCategory | null | undefined) {
  let outside = 0, unknown = 0
  for (const p of players) {
    const s = rocznikStatus(playerRocznik(p), cat)
    if (s === 'outside') outside++
    else if (s === 'unknown') unknown++
  }
  return { outside, unknown }
}

/** Polska odmiana: 1 zawodnik, 2 zawodników… (rzeczownik „zawodnik” ma w dopełniaczu l.mn. „zawodników”). */
export function playersCountLabel(n: number): string {
  return n === 1 ? '1 zawodnik' : `${n} zawodników`
}

// ───────────── Turnieje (wydarzenia) ─────────────

export type Tournament = {
  id: string
  parish_id: string
  name: string
  date: string | null
  place: string | null
  notes: string | null
}

export type TournamentEntry = { tournament_id: string; team_id: string; parish_id: string }
export type TournamentLineup = { tournament_id: string; player_id: string; parish_id: string }

/** Nadchodzący: bez daty albo dziś i później (dzień lokalny). */
export const isUpcoming = (t: Pick<Tournament, 'date'>, today: string) => !t.date || t.date >= today

/** Nadchodzące od najbliższego (bez daty na końcu), minione od najnowszego. */
export function splitTournaments<T extends Pick<Tournament, 'date' | 'name'>>(list: T[], today: string) {
  const upcoming = list.filter(t => isUpcoming(t, today)).sort((a, b) =>
    a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : a.name.localeCompare(b.name, 'pl'))
  const past = list.filter(t => !isUpcoming(t, today)).sort((a, b) => b.date!.localeCompare(a.date!))
  return { upcoming, past }
}

/** Ilu z drużyny jedzie: zawodnicy drużyny obecni w składzie turnieju. */
export function goingCount(teamPlayerIds: string[], lineup: Pick<TournamentLineup, 'player_id'>[]): number {
  const going = new Set(lineup.map(l => l.player_id))
  return teamPlayerIds.filter(id => going.has(id)).length
}

/** Polska odmiana: 1 drużyna, 2 drużyny, 5 drużyn. */
export function teamsCountLabel(n: number): string {
  const a = Math.abs(n)
  if (a === 1) return '1 drużyna'
  if (a % 10 >= 2 && a % 10 <= 4 && (a % 100 < 12 || a % 100 > 14)) return `${n} drużyny`
  return `${n} drużyn`
}
