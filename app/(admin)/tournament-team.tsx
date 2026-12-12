import { useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useAuthStore } from '../../stores/authStore'
import { useTheme } from '../../lib/ThemeContext'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { useTournamentRoster } from '../../hooks/useTournamentRoster'
import { useTournamentKits } from '../../hooks/useTournamentKits'
import { kitLabel } from '../../lib/tournamentKits'
import { AppText, Badge, Button, Card, ListRow } from '../../components/ui'
import { KeyboardScrollView } from '../../components/ui/KeyboardScrollView'
import {
  AddPlayerSheet, PlayerSheet, RocznikBadge, TeamSheet,
} from '../../components/tournaments/RosterSheets'
import {
  isExternal, playerName, playerRocznik, playersCountLabel, rocznikRangeLabel, teamWarnings, TournamentPlayer,
} from '../../lib/tournaments'

/** Drużyna turniejowa: zawodnicy z rocznikami i ostrzeżeniami, dodawanie, przenoszenie, usuwanie. */
export default function TournamentTeamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { colors: c } = useTheme()
  const isDesktop = useIsDesktop()
  const parish = useAuthStore(s => s.parish)
  const roster = useTournamentRoster()
  const kits = useTournamentKits()
  const [adding, setAdding] = useState(false)
  const [editTeam, setEditTeam] = useState(false)
  const [player, setPlayer] = useState<TournamentPlayer | null>(null)

  const back = () => (router.canGoBack() ? router.back() : router.replace('/(admin)/tournaments' as any))

  if (!parish?.tournaments_enabled) {
    return <View style={[styles.center, { backgroundColor: c.bg }]}><AppText muted>Turnieje nie są włączone w tej parafii.</AppText></View>
  }
  if (roster.loading) return <View style={[styles.center, { backgroundColor: c.bg }]}><ActivityIndicator color={c.primary} /></View>

  const team = roster.teams.find(t => t.id === id)
  if (!team) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <AppText muted>Nie ma takiej drużyny — mogła zostać usunięta.</AppText>
        <Button compact label="Wróć do turniejów" variant="secondary" onPress={back} />
      </View>
    )
  }
  const category = roster.categories.find(k => k.id === team.category_id) ?? null
  const players = roster.playersOf(team.id)
  const w = teamWarnings(players, category)

  return (
    <KeyboardScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[styles.body, isDesktop && styles.desktop]}>
      <Card large style={styles.head}>
        <AppText variant="eyebrow" color={c.goldInk}>
          {category ? `${category.name} · ${rocznikRangeLabel(category)}` : 'Drużyna'}
        </AppText>
        <AppText variant="title">{team.name}</AppText>
        <View style={styles.badges}>
          <Badge label={playersCountLabel(players.length)} tone="navy" />
          {w.outside > 0 && <Badge label={`${w.outside} poza kategorią`} tone="danger" />}
          {w.unknown > 0 && <Badge label={`${w.unknown} bez rocznika`} tone="muted" />}
        </View>
        <View style={styles.actions}>
          <Button compact label="Dodaj zawodnika" icon="account-plus" onPress={() => setAdding(true)} style={styles.grow} />
          <Button compact label="Edytuj drużynę" icon="pencil" variant="secondary" onPress={() => setEditTeam(true)} style={styles.grow} />
        </View>
      </Card>

      {players.length === 0 ? (
        <Card large><AppText muted>Drużyna nie ma jeszcze zawodników.</AppText></Card>
      ) : (
        <Card flush>
          {players.map((p, i) => {
            const rocznik = playerRocznik(p)
            const cur = kits.currentByPlayer[p.id]
            const kit = cur ? kits.kitById(cur.kit_id) : null
            return (
              <ListRow
                key={p.id}
                first={i === 0}
                icon={isExternal(p) ? 'account-outline' : 'account-check'}
                title={playerName(p)}
                subtitle={[
                  rocznik ? `rocznik ${rocznik}` : 'brak rocznika',
                  isExternal(p) ? 'spoza aplikacji' : null,
                  p.notes,
                ].filter(Boolean).join(' · ')}
                right={
                  <View style={styles.right}>
                    <RocznikBadge rocznik={rocznik} category={category} />
                    {kit && <Badge label={kitLabel(kit)} tone="navy" style={styles.mid} />}
                  </View>
                }
                onPress={() => setPlayer(p)}
              />
            )
          })}
        </Card>
      )}

      {parish && (
        <>
          <AddPlayerSheet
            visible={adding}
            team={team}
            category={category}
            parishId={parish.id}
            allPlayers={roster.players}
            teams={roster.teams}
            onClose={() => setAdding(false)}
            onSaved={roster.refresh}
          />
          <TeamSheet
            visible={editTeam}
            team={team}
            categoryId={team.category_id}
            categories={roster.categories}
            parishId={parish.id}
            playerCount={players.length}
            onClose={() => setEditTeam(false)}
            onSaved={roster.refresh}
            onDeleted={back}
          />
          <PlayerSheet
            visible={!!player}
            player={player}
            categories={roster.categories}
            teams={roster.teams}
            kits={kits}
            onClose={() => setPlayer(null)}
            onSaved={roster.refresh}
          />
        </>
      )}
    </KeyboardScrollView>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  body: { padding: 16, gap: 12, paddingBottom: 32 },
  desktop: { padding: 28, paddingHorizontal: 32, maxWidth: 760, width: '100%' },
  head: { gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  grow: { flexGrow: 1, minWidth: 150 },
  mid: { alignSelf: 'center' },
  right: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 190 },
})
