import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/authStore'
import { Tournament, TournamentEntry, TournamentLineup } from '../lib/tournaments'

type Data = { tournaments: Tournament[]; entries: TournamentEntry[]; lineup: TournamentLineup[] }

/**
 * Turnieje parafii: wydarzenia, zgłoszone drużyny i skład wyjazdowy.
 * Zgłoszenie drużyny wpisuje do składu wszystkich jej zawodników (trigger w bazie),
 * wycofanie drużyny czyści jej skład.
 */
export function useTournaments() {
  const parishId = useAuthStore(s => s.profile?.parish_id)
  const qc = useQueryClient()
  const key = ['tournaments', parishId]
  const { data, isLoading, error } = useQuery({
    queryKey: key,
    enabled: !!parishId,
    queryFn: async (): Promise<Data> => {
      const [t, e, l] = await Promise.all([
        supabase.from('tournaments').select('*').eq('parish_id', parishId!),
        supabase.from('tournament_entries').select('tournament_id, team_id, parish_id').eq('parish_id', parishId!),
        supabase.from('tournament_lineup').select('tournament_id, player_id, parish_id').eq('parish_id', parishId!),
      ])
      const err = t.error ?? e.error ?? l.error
      if (err) throw err
      return {
        tournaments: (t.data ?? []) as Tournament[],
        entries: (e.data ?? []) as TournamentEntry[],
        lineup: (l.data ?? []) as TournamentLineup[],
      }
    },
  })
  const d: Data = data ?? { tournaments: [], entries: [], lineup: [] }
  const refresh = () => qc.invalidateQueries({ queryKey: key })
  const done = <E,>(error: E) => { if (!error) refresh(); return error }

  return {
    ...d,
    loading: isLoading,
    error: error as Error | null,
    refresh,
    byId: (id: string) => d.tournaments.find(t => t.id === id) ?? null,
    entriesOf: (tournamentId: string) => d.entries.filter(e => e.tournament_id === tournamentId),
    lineupOf: (tournamentId: string) => d.lineup.filter(l => l.tournament_id === tournamentId),

    save: async (row: Pick<Tournament, 'name' | 'date' | 'place' | 'notes'>, id?: string) => {
      if (id) {
        const { error } = await supabase.from('tournaments').update(row).eq('id', id)
        return { id, error: done(error) }
      }
      const { data: ins, error } = await supabase.from('tournaments').insert({ ...row, parish_id: parishId }).select('id').single()
      return { id: (ins as { id: string } | null)?.id ?? null, error: done(error) }
    },
    remove: async (id: string) => done((await supabase.from('tournaments').delete().eq('id', id)).error),
    enter: async (tournamentId: string, teamId: string) =>
      done((await supabase.from('tournament_entries').insert({ tournament_id: tournamentId, team_id: teamId, parish_id: parishId })).error),
    withdraw: async (tournamentId: string, teamId: string) =>
      done((await supabase.from('tournament_entries').delete().eq('tournament_id', tournamentId).eq('team_id', teamId)).error),
    setGoing: async (tournamentId: string, playerId: string, going: boolean) => done(going
      ? (await supabase.from('tournament_lineup').insert({ tournament_id: tournamentId, player_id: playerId, parish_id: parishId })).error
      : (await supabase.from('tournament_lineup').delete().eq('tournament_id', tournamentId).eq('player_id', playerId)).error),
  }
}

export type TournamentsApi = ReturnType<typeof useTournaments>
