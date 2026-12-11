import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/authStore'
import {
  comparePlayers, TournamentCategory, TournamentPlayer, TournamentTeam,
} from '../lib/tournaments'

export type Roster = {
  categories: TournamentCategory[]
  teams: TournamentTeam[]
  players: TournamentPlayer[]
}

const byOrder = <T extends { sort_order: number; name: string }>(a: T, b: T) =>
  a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pl')

/** Kadra turniejowa parafii: kategorie → drużyny → zawodnicy (jedno zapytanie na tabelę, dane są małe). */
export function useTournamentRoster() {
  const parishId = useAuthStore(s => s.profile?.parish_id)
  const qc = useQueryClient()
  const key = ['tournament-roster', parishId]
  const { data, isLoading, error } = useQuery({
    queryKey: key,
    enabled: !!parishId,
    queryFn: async (): Promise<Roster> => {
      const [cats, teams, players] = await Promise.all([
        supabase.from('tournament_categories').select('*').eq('parish_id', parishId!),
        supabase.from('tournament_teams').select('*').eq('parish_id', parishId!),
        supabase.from('tournament_players')
          .select('*, profile:profiles(full_name, rocznik)').eq('parish_id', parishId!),
      ])
      const err = cats.error ?? teams.error ?? players.error
      if (err) throw err
      return {
        categories: ((cats.data ?? []) as TournamentCategory[]).sort(byOrder),
        teams: ((teams.data ?? []) as TournamentTeam[]).sort(byOrder),
        players: ((players.data ?? []) as TournamentPlayer[]).sort(comparePlayers),
      }
    },
  })
  const roster: Roster = data ?? { categories: [], teams: [], players: [] }
  return {
    ...roster,
    loading: isLoading,
    error: error as Error | null,
    teamsOf: (categoryId: string) => roster.teams.filter(t => t.category_id === categoryId),
    playersOf: (teamId: string) => roster.players.filter(p => p.team_id === teamId),
    refresh: () => qc.invalidateQueries({ queryKey: key }),
  }
}

export type ParishMember = { id: string; full_name: string | null; rocznik: number | null }

/** Ministranci parafii (zatwierdzeni) do wyboru przy dodawaniu zawodnika z aplikacji. */
export function useParishMinistrants(enabled: boolean) {
  const parishId = useAuthStore(s => s.profile?.parish_id)
  const { data, isLoading } = useQuery({
    queryKey: ['parish-ministrants', parishId],
    enabled: enabled && !!parishId,
    staleTime: 60_000,
    queryFn: async (): Promise<ParishMember[]> => {
      const { data, error } = await supabase.from('profiles')
        .select('id, full_name, rocznik')
        .eq('parish_id', parishId!).eq('role', 'member').eq('approved', true)
      if (error) throw error
      return ((data ?? []) as ParishMember[])
        .sort((a, b) => (a.full_name ?? '').localeCompare(b.full_name ?? '', 'pl'))
    },
  })
  return { members: data ?? [], loading: isLoading }
}
