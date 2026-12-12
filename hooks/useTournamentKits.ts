import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/authStore'
import { localDateStr } from '../lib/dates'
import {
  compareKits, currentAssignments, KitAssignment, KitAssignmentStatus, TournamentKit,
} from '../lib/tournamentKits'

type KitsData = { kits: TournamentKit[]; assignments: KitAssignment[] }

/** Stroje parafii i wszystkie wydania (z historią). Dane są małe — jedno zapytanie na tabelę. */
export function useTournamentKits() {
  const parishId = useAuthStore(s => s.profile?.parish_id)
  const qc = useQueryClient()
  const key = ['tournament-kits', parishId]
  const { data, isLoading, error } = useQuery({
    queryKey: key,
    enabled: !!parishId,
    queryFn: async (): Promise<KitsData> => {
      const [kits, asg] = await Promise.all([
        supabase.from('tournament_kits').select('*').eq('parish_id', parishId!),
        supabase.from('tournament_kit_assignments').select('*').eq('parish_id', parishId!)
          .order('issued_at', { ascending: false }).order('created_at', { ascending: false }),
      ])
      const err = kits.error ?? asg.error
      if (err) throw err
      return {
        kits: ((kits.data ?? []) as TournamentKit[]).sort(compareKits),
        assignments: (asg.data ?? []) as KitAssignment[],
      }
    },
  })
  const kits = data?.kits ?? []
  const assignments = data?.assignments ?? []
  const { byKit, byPlayer } = currentAssignments(assignments)
  const refresh = () => qc.invalidateQueries({ queryKey: key })

  /** Wydanie kompletu zawodnikowi (data: dziś, czas lokalny). */
  const issue = async (kitId: string, playerId: string) => {
    const { error } = await supabase.from('tournament_kit_assignments').insert({
      parish_id: parishId, kit_id: kitId, player_id: playerId, issued_at: localDateStr(),
    })
    if (!error) refresh()
    return error
  }

  /** Zamknięcie wydania: oddany albo zgubiony (zgubiony komplet od razu wycofany z użytku). */
  const close = async (a: KitAssignment, status: Exclude<KitAssignmentStatus, 'out'>) => {
    const today = localDateStr()
    const { error } = await supabase.from('tournament_kit_assignments')
      .update({ status, returned_at: today < a.issued_at ? a.issued_at : today }).eq('id', a.id)
    if (!error && status === 'lost') {
      await supabase.from('tournament_kits').update({ active: false }).eq('id', a.kit_id)
    }
    if (!error) refresh()
    return error
  }

  /** Dodanie kompletów o podanych numerach (pomija numery, które już są w tym komplecie). */
  const addKits = async (setName: string, numbers: number[], size: string | null) => {
    const taken = new Set(kits.filter(k => k.set_name === setName).map(k => k.number))
    const fresh = numbers.filter(n => !taken.has(n))
    if (fresh.length === 0) return { added: 0, skipped: numbers.length, error: null }
    const { error } = await supabase.from('tournament_kits').insert(
      fresh.map(number => ({ parish_id: parishId, set_name: setName, number, size })),
    )
    if (!error) refresh()
    return { added: error ? 0 : fresh.length, skipped: numbers.length - fresh.length, error }
  }

  const updateKit = async (id: string, patch: Partial<Pick<TournamentKit, 'size' | 'notes' | 'active' | 'set_name' | 'number'>>) => {
    const { error } = await supabase.from('tournament_kits').update(patch).eq('id', id)
    if (!error) refresh()
    return error
  }

  /** Usunięcie kompletu — tylko gdy nigdy nie był wydany (inaczej „Wycofaj”, żeby została historia). */
  const removeKit = async (id: string) => {
    const { error } = await supabase.from('tournament_kits').delete().eq('id', id)
    if (!error) refresh()
    return error
  }

  return {
    kits, assignments, loading: isLoading, error: error as Error | null,
    currentByKit: byKit, currentByPlayer: byPlayer,
    historyOf: (kitId: string) => assignments.filter(a => a.kit_id === kitId),
    kitById: (id: string) => kits.find(k => k.id === id) ?? null,
    refresh, issue, close, addKits, updateKit, removeKit,
  }
}

export type KitsApi = ReturnType<typeof useTournamentKits>
