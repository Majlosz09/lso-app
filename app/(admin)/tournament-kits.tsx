import { useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { useAuthStore } from '../../stores/authStore'
import { useTheme } from '../../lib/ThemeContext'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { useTournamentKits } from '../../hooks/useTournamentKits'
import { useTournamentRoster } from '../../hooks/useTournamentRoster'
import { dayMonth } from '../../lib/dates'
import { AppText, Badge, Button, Card, ListRow, Segmented } from '../../components/ui'
import { KeyboardScrollView } from '../../components/ui/KeyboardScrollView'
import { AddKitsSheet, KitSheet, KitStateBadge } from '../../components/tournaments/KitSheets'
import { kitLabel, kitsCountLabel, kitState, TournamentKit } from '../../lib/tournamentKits'

type Filter = 'all' | 'out' | 'free'

/** Stroje turniejowe: komplety z numerami, kto ma który, kto nie oddał. */
export default function TournamentKitsScreen() {
  const { colors: c } = useTheme()
  const isDesktop = useIsDesktop()
  const parish = useAuthStore(s => s.parish)
  const api = useTournamentKits()
  const roster = useTournamentRoster()
  const [filter, setFilter] = useState<Filter>('all')
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  if (!parish?.tournaments_enabled) {
    return <View style={[styles.center, { backgroundColor: c.bg }]}><AppText muted>Turnieje nie są włączone w tej parafii.</AppText></View>
  }
  if (api.loading) return <View style={[styles.center, { backgroundColor: c.bg }]}><ActivityIndicator color={c.primary} /></View>

  const stateOf = (k: TournamentKit) => kitState(k, api.currentByKit[k.id])
  const outCount = api.kits.filter(k => stateOf(k) === 'out').length
  const freeCount = api.kits.filter(k => stateOf(k) === 'free').length
  const shown = api.kits.filter(k => filter === 'all' || stateOf(k) === filter)
  // grupowanie po komplecie (kolorze)
  const groups = [...new Set(shown.map(k => k.set_name))]

  return (
    <KeyboardScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[styles.body, isDesktop && styles.desktop]}>
      <Card large style={styles.head}>
        <AppText variant="eyebrow" color={c.goldInk}>Stroje</AppText>
        <AppText variant="title">{kitsCountLabel(api.kits.length)}</AppText>
        <View style={styles.badges}>
          <Badge label={`${outCount} u zawodników`} tone={outCount ? 'gold' : 'muted'} />
          <Badge label={`${freeCount} wolnych`} tone="success" />
        </View>
        <Button compact label="Dodaj stroje" icon="plus" onPress={() => setAdding(true)} style={styles.addBtn} />
      </Card>

      {api.error && <AppText color={c.dangerStrong}>{`Nie udało się wczytać strojów: ${api.error.message}`}</AppText>}

      {api.kits.length > 0 && (
        <Segmented<Filter>
          options={[{ value: 'all', label: 'Wszystkie' }, { value: 'out', label: 'Nie oddane' }, { value: 'free', label: 'Wolne' }]}
          value={filter}
          onChange={setFilter}
        />
      )}

      {api.kits.length === 0 ? (
        <Card large><AppText muted>Dodaj stroje parafii — od razu cały zakres numerów, np. 1-15.</AppText></Card>
      ) : shown.length === 0 ? (
        <Card large><AppText muted>{filter === 'out' ? 'Wszystkie stroje są oddane.' : 'Nie ma wolnych strojów.'}</AppText></Card>
      ) : groups.map(g => (
        <View key={g || '_'} style={styles.group}>
          {groups.length > 1 || g ? <AppText variant="eyebrow" color={c.goldInk} style={styles.groupTitle}>{g || 'Bez nazwy kompletu'}</AppText> : null}
          <Card flush>
            {shown.filter(k => k.set_name === g).map((k, i) => {
              const cur = api.currentByKit[k.id]
              return (
                <ListRow
                  key={k.id}
                  first={i === 0}
                  icon="tshirt-crew"
                  title={`${kitLabel(k, false)}${k.size ? ` · ${k.size}` : ''}`}
                  subtitle={cur ? `${cur.player_name} · od ${dayMonth(cur.issued_at)}` : k.notes ?? undefined}
                  right={<KitStateBadge kit={k} current={cur} />}
                  onPress={() => setOpenId(k.id)}
                />
              )
            })}
          </Card>
        </View>
      ))}

      <AddKitsSheet visible={adding} api={api} onClose={() => setAdding(false)} />
      <KitSheet
        visible={!!openId}
        kit={openId ? api.kitById(openId) : null}
        api={api}
        roster={roster}
        onClose={() => setOpenId(null)}
      />
    </KeyboardScrollView>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  body: { padding: 16, gap: 12, paddingBottom: 32 },
  desktop: { padding: 28, paddingHorizontal: 32, maxWidth: 760, width: '100%' },
  head: { gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  addBtn: { alignSelf: 'flex-start', marginTop: 4 },
  group: { gap: 6 },
  groupTitle: { paddingHorizontal: 4 },
})
