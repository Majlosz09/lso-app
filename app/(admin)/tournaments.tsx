import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useAuthStore } from '../../stores/authStore'
import { useTheme } from '../../lib/ThemeContext'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { useTournamentRoster } from '../../hooks/useTournamentRoster'
import { useTournamentKits } from '../../hooks/useTournamentKits'
import { useTournaments } from '../../hooks/useTournaments'
import { localDateStr, longDateCap, relativeDay } from '../../lib/dates'
import { kitsCountLabel } from '../../lib/tournamentKits'
import { AppText, Badge, Button, Card, Icon, ListRow } from '../../components/ui'
import { KeyboardScrollView } from '../../components/ui/KeyboardScrollView'
import { CategorySheet, TeamSheet } from '../../components/tournaments/RosterSheets'
import {
  playersCountLabel, rocznikRangeLabel, splitTournaments, teamsCountLabel, teamWarnings, Tournament, TournamentCategory,
} from '../../lib/tournaments'

/** Turnieje ministranckie (moduł schowany, flaga parafii): kategorie wiekowe i stałe drużyny. */
export default function TournamentsScreen() {
  const router = useRouter()
  const { colors: c } = useTheme()
  const isDesktop = useIsDesktop()
  const parish = useAuthStore(s => s.parish)
  const roster = useTournamentRoster()
  const kits = useTournamentKits()
  const events = useTournaments()
  const [showPast, setShowPast] = useState(false)
  const [catSheet, setCatSheet] = useState<{ category: TournamentCategory | null } | null>(null)
  const [newTeamFor, setNewTeamFor] = useState<string | null>(null)

  if (!parish?.tournaments_enabled) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <AppText muted style={styles.centerText}>Turnieje nie są włączone w tej parafii.</AppText>
      </View>
    )
  }
  if (roster.loading || events.loading) return <View style={[styles.center, { backgroundColor: c.bg }]}><ActivityIndicator color={c.primary} /></View>

  const catTeams = (id: string) => roster.teamsOf(id)
  const catPlayers = (id: string) => catTeams(id).reduce((n, t) => n + roster.playersOf(t.id).length, 0)
  const editing = catSheet?.category ?? null

  return (
    <KeyboardScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[styles.body, isDesktop && styles.desktop]}>
      <AppText variant="small" muted style={styles.intro}>
        Najbliższe turnieje ze zgłoszonymi drużynami, a niżej stała kadra: kategorie wiekowe z rocznikami,
        drużyny i zawodnicy (z aplikacji albo spoza niej) oraz stroje.
      </AppText>

      {(() => {
        const today = localDateStr()
        const { upcoming, past } = splitTournaments(events.tournaments, today)
        const row = (t: Tournament, i: number) => (
          <ListRow
            key={t.id}
            first={i === 0}
            icon="trophy"
            title={t.name}
            subtitle={[
              t.date ? `${longDateCap(t.date)} · ${relativeDay(t.date, today)}` : 'bez daty',
              t.place,
              teamsCountLabel(events.entriesOf(t.id).length),
            ].filter(Boolean).join(' · ')}
            onPress={() => router.push({ pathname: '/(admin)/tournament-event', params: { id: t.id } } as any)}
          />
        )
        return (
          <>
            <View style={styles.sectionHead}>
              <AppText variant="eyebrow" color={c.goldInk} style={styles.flex}>Najbliższe turnieje</AppText>
              <Button compact label="Dodaj turniej" icon="plus" variant="secondary"
                onPress={() => router.push({ pathname: '/(admin)/tournament-event', params: { id: 'new' } } as any)} />
            </View>
            {upcoming.length ? <Card flush>{upcoming.map(row)}</Card>
              : <Card large><AppText variant="small" muted>Brak zaplanowanych turniejów.</AppText></Card>}
            {past.length > 0 && (
              <>
                <Button compact variant="ghost" icon={showPast ? 'chevron-up' : 'chevron-down'}
                  label={showPast ? 'Ukryj minione' : `Minione turnieje (${past.length})`} onPress={() => setShowPast(v => !v)} />
                {showPast && <Card flush>{past.map(row)}</Card>}
              </>
            )}
            <AppText variant="eyebrow" color={c.goldInk} style={styles.sectionTitle}>Kadra i stroje</AppText>
          </>
        )
      })()}

      <Card flush>
        <ListRow
          first
          icon="tshirt-crew"
          title="Stroje"
          subtitle={kits.kits.length
            ? `${kitsCountLabel(kits.kits.length)} · ${Object.keys(kits.currentByKit).length} u zawodników`
            : 'Komplety z numerami, kto ma który'}
          onPress={() => router.push('/(admin)/tournament-kits' as any)}
        />
      </Card>

      {roster.error && <AppText color={c.dangerStrong}>{`Nie udało się wczytać kadry: ${roster.error.message}`}</AppText>}

      {roster.categories.length === 0 && !roster.error && (
        <Card large style={styles.card}>
          <AppText variant="bodyStrong">Zacznij od kategorii</AppText>
          <AppText variant="small" muted>Np. „Młodziki” z rocznikami 2013–2015. Potem dodasz w niej drużyny i zawodników.</AppText>
        </Card>
      )}

      {roster.categories.map(cat => {
        const teams = catTeams(cat.id)
        return (
          <Card key={cat.id} flush>
            <Pressable accessibilityRole="button" accessibilityLabel={`Edytuj kategorię ${cat.name}`}
              onPress={() => setCatSheet({ category: cat })} style={styles.catHead}>
              <View style={styles.flex}>
                <AppText variant="eyebrow" color={c.goldInk}>{rocznikRangeLabel(cat)}</AppText>
                <AppText variant="title">{cat.name}</AppText>
              </View>
              <Icon name="pencil" size={20} color={c.subtext} />
            </Pressable>
            {teams.map(t => {
              const players = roster.playersOf(t.id)
              const w = teamWarnings(players, cat)
              return (
                <ListRow
                  key={t.id}
                  icon="shield-account"
                  title={t.name}
                  subtitle={playersCountLabel(players.length)}
                  right={
                    <View style={styles.rowRight}>
                      {w.outside > 0 && <Badge label={`${w.outside} poza kategorią`} tone="danger" style={styles.mid} />}
                      <Icon name="chevron-right" size={20} color={c.subtext} />
                    </View>
                  }
                  onPress={() => router.push({ pathname: '/(admin)/tournament-team', params: { id: t.id } } as any)}
                />
              )
            })}
            <View style={styles.catFoot}>
              <Button compact label="Dodaj drużynę" icon="plus" variant="secondary" onPress={() => setNewTeamFor(cat.id)} />
            </View>
          </Card>
        )
      })}

      <Button label="Dodaj kategorię" icon="plus" onPress={() => setCatSheet({ category: null })} />

      {parish && (
        <>
          <CategorySheet
            visible={!!catSheet}
            category={editing}
            parishId={parish.id}
            teamCount={editing ? catTeams(editing.id).length : 0}
            playerCount={editing ? catPlayers(editing.id) : 0}
            onClose={() => setCatSheet(null)}
            onSaved={roster.refresh}
          />
          <TeamSheet
            visible={!!newTeamFor}
            team={null}
            categoryId={newTeamFor}
            categories={roster.categories}
            parishId={parish.id}
            playerCount={0}
            onClose={() => setNewTeamFor(null)}
            onSaved={roster.refresh}
          />
        </>
      )}
    </KeyboardScrollView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  mid: { alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centerText: { textAlign: 'center' },
  body: { padding: 16, gap: 12, paddingBottom: 32 },
  desktop: { padding: 28, paddingHorizontal: 32, maxWidth: 760, width: '100%' },
  intro: { paddingHorizontal: 4 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  sectionTitle: { paddingHorizontal: 4, marginTop: 8 },
  card: { gap: 6 },
  catHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  catFoot: { padding: 12, alignItems: 'flex-start' },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
})
