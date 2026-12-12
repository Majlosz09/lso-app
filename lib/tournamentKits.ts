// Stroje turniejowe — czysta logika: numery, etykiety, status kompletu.
// Komplet liczymy jako całość (bez rozbijania na koszulkę/spodenki) — decyzja właściciela.

export type TournamentKit = {
  id: string
  parish_id: string
  /** komplet / kolor; '' = jedyny komplet */
  set_name: string
  number: number
  size: string | null
  notes: string | null
  /** false = wycofany (np. zgubiony) — nie da się go wydać */
  active: boolean
}

export type KitAssignmentStatus = 'out' | 'returned' | 'lost'

export type KitAssignment = {
  id: string
  parish_id: string
  kit_id: string
  player_id: string | null
  /** imię zapamiętane przy wydaniu (zostaje po usunięciu zawodnika) */
  player_name: string
  status: KitAssignmentStatus
  issued_at: string
  returned_at: string | null
}

export const MAX_KITS_AT_ONCE = 60

/**
 * Numery z pola tekstowego: „1-15”, „1–15, 20, 22”, „7”.
 * Zwraca posortowane, bez powtórzeń; błąd przy złym zapisie albo zbyt wielu naraz.
 */
export function parseKitNumbers(text: string): { numbers: number[]; error?: string } {
  const t = text.trim()
  if (!t) return { numbers: [], error: 'Podaj numer albo zakres, np. 1-15' }
  const out = new Set<number>()
  for (const raw of t.split(/[,;\s]+/).filter(Boolean)) {
    const m = raw.match(/^(\d{1,3})(?:[-–—](\d{1,3}))?$/)
    if (!m) return { numbers: [], error: `Nie rozumiem „${raw}” — wpisz np. 1-15, 20` }
    const a = Number(m[1]), b = m[2] != null ? Number(m[2]) : a
    if (b < a) return { numbers: [], error: `Zakres „${raw}” jest odwrócony` }
    if (b - a + 1 > MAX_KITS_AT_ONCE) return { numbers: [], error: `Najwyżej ${MAX_KITS_AT_ONCE} strojów naraz` }
    for (let n = a; n <= b; n++) out.add(n)
    if (out.size > MAX_KITS_AT_ONCE) return { numbers: [], error: `Najwyżej ${MAX_KITS_AT_ONCE} strojów naraz` }
  }
  return { numbers: [...out].sort((x, y) => x - y) }
}

/** „nr 7” albo „nr 7 · białe”. */
export function kitLabel(k: Pick<TournamentKit, 'number' | 'set_name'>, withSet = true): string {
  return withSet && k.set_name.trim() ? `nr ${k.number} · ${k.set_name.trim()}` : `nr ${k.number}`
}

export type KitState = 'free' | 'out' | 'retired'

export function kitState(kit: Pick<TournamentKit, 'active'>, current: KitAssignment | null | undefined): KitState {
  if (current) return 'out'
  return kit.active ? 'free' : 'retired'
}

/** Sortowanie: komplet (pusty pierwszy), potem numer. */
export function compareKits(a: TournamentKit, b: TournamentKit): number {
  return a.set_name.localeCompare(b.set_name, 'pl') || a.number - b.number
}

/** Bieżące wydania (status 'out') po komplecie i po zawodniku. */
export function currentAssignments(assignments: KitAssignment[]) {
  const byKit: Record<string, KitAssignment> = {}
  const byPlayer: Record<string, KitAssignment> = {}
  for (const a of assignments) {
    if (a.status !== 'out') continue
    byKit[a.kit_id] = a
    if (a.player_id) byPlayer[a.player_id] = a
  }
  return { byKit, byPlayer }
}

/** Polska odmiana: 1 strój, 2 stroje, 5 strojów. */
export function kitsCountLabel(n: number): string {
  const a = Math.abs(n)
  if (a === 1) return '1 strój'
  if (a % 10 >= 2 && a % 10 <= 4 && (a % 100 < 12 || a % 100 > 14)) return `${n} stroje`
  return `${n} strojów`
}
