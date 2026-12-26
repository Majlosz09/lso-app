// Archiwum sezonów punktacji — końcowy ranking każdego zamkniętego sezonu.
// Jeden komponent dla ministranta, rodzica i opiekuna (opiekun może cofnąć ostatnie zamknięcie).
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import Toast from 'react-native-toast-message'
import { useRouter } from 'expo-router'
import { supabase } from '../../lib/supabase'
import { useTheme } from '../../lib/ThemeContext'
import { sans } from '../../lib/theme'
import { pl } from '../../lib/dates'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { fetchSeasonResults, fullDate, PointSeason, SeasonResult, seasonNotStarted, seasonRange, usePointSeason } from '../../lib/pointSeasons'
import { ConfirmDialog } from '../ConfirmDialog'
import { AppText, Button, Card, Icon, ScreenHeader } from '../ui'

type Props = {
  parishId: string | null | undefined
  /** wyróżnione osoby (ja / moje dzieci) */
  highlight?: string[]
  /** opiekun: przycisk „Cofnij zamknięcie” przy ostatnim sezonie */
  canReopen?: boolean
  /** nagłówek z „Wstecz” na telefonie (panel opiekuna ma nagłówek nawigacji) */
  header?: boolean
  backHref: string
}

const MEDALS = ['#C9A55A', '#D9D6CF', '#C98E5A']

export function SeasonArchive({ parishId, highlight = [], canReopen, header = true, backHref }: Props) {
  const router = useRouter()
  const isDesktop = useIsDesktop()
  const { colors: c } = useTheme()
  const { start, seasons, loaded, reload } = usePointSeason(parishId)
  const [open, setOpen] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, SeasonResult[]>>({})
  const [reopen, setReopen] = useState<PointSeason | null>(null)
  const [busy, setBusy] = useState(false)

  // najnowszy sezon rozwinięty od razu
  useEffect(() => {
    if (loaded && seasons.length && open === null) toggle(seasons[0].id)
  }, [loaded, seasons.length])

  const toggle = async (id: string) => {
    if (open === id) { setOpen(''); return }
    setOpen(id)
    if (!results[id]) {
      const rows = await fetchSeasonResults(id)
      setResults(r => ({ ...r, [id]: rows }))
    }
  }

  const doReopen = async () => {
    if (!reopen) return
    const s = reopen
    setReopen(null)
    setBusy(true)
    const { error } = await supabase.rpc('reopen_points_season', { p_season_id: s.id })
    setBusy(false)
    if (error) { Toast.show({ type: 'error', text1: 'Nie udało się cofnąć', text2: error.message }); return }
    Toast.show({ type: 'success', text1: `Cofnięto zamknięcie: ${s.name}`, text2: 'Ranking znów liczy punkty z tego sezonu' })
    setOpen(null)
    reload()
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.replace(backHref as any))

  const body = !loaded ? <ActivityIndicator color={c.primary} style={styles.loader} /> : (
    <View style={styles.list}>
      <Card style={styles.info}>
        <Icon name="calendar-range" size={20} color={c.goldInk} />
        <AppText variant="small" muted style={styles.flex}>
          {start
            ? `${seasonNotStarted(start) ? 'Nowy sezon zaczyna się' : 'Bieżący sezon liczy się od'} ${fullDate(start)}. Tu zostają końcowe rankingi poprzednich sezonów — punkty z nich nie przepadają, po prostu nowy sezon zaczyna się od zera.`
            : 'Ranking liczy wszystkie punkty od początku. Gdy opiekun zamknie sezon (np. przed kolędą), jego końcowy ranking trafi tutaj, a nowy sezon zacznie się od zera.'}
        </AppText>
      </Card>
      {seasons.length === 0 ? (
        <AppText muted style={styles.empty}>Nie ma jeszcze zamkniętych sezonów.</AppText>
      ) : seasons.map((s, si) => {
        const isOpen = open === s.id
        const rows = results[s.id]
        return (
          <Card key={s.id} flush>
            <Pressable onPress={() => toggle(s.id)} style={styles.head} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{s.name}</AppText>
                <AppText variant="small" muted>{seasonRange(s.date_from, s.date_to)}</AppText>
              </View>
              <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size={22} color={c.subtext} />
            </Pressable>
            {isOpen && (
              !rows ? <ActivityIndicator color={c.primary} style={styles.pad} /> : (
                <View>
                  {rows.length === 0 ? <AppText muted style={styles.pad}>W tym sezonie nikt nie zdobył punktów.</AppText> : rows.map(r => {
                    const mine = !!r.profile_id && highlight.includes(r.profile_id)
                    const medal = MEDALS[r.place - 1]
                    return (
                      <View key={r.id} style={[styles.row, { borderTopColor: c.borderLight }, mine && { backgroundColor: c.goldSurface }]}>
                        <View style={[styles.pos, medal ? { backgroundColor: medal } : { borderWidth: 1, borderColor: c.inputBorder }]}>
                          <AppText style={[styles.posText, { color: medal ? '#14213A' : c.subtext }]}>{r.place}</AppText>
                        </View>
                        <View style={styles.flex}>
                          <AppText style={[styles.name, mine && sans(800)]} numberOfLines={1}>{r.full_name}</AppText>
                          <AppText variant="small" muted>{`${r.services} ${pl(r.services, ['służba', 'służby', 'służb'])}`}</AppText>
                        </View>
                        <AppText style={[styles.pts, { color: c.text }]}>{r.points}</AppText>
                      </View>
                    )
                  })}
                  {canReopen && si === 0 && (
                    <View style={[styles.reopen, { borderTopColor: c.borderLight }]}>
                      <AppText variant="small" muted style={styles.flex}>{`Zamknięty ${fullDate(s.closed_at.slice(0, 10))}. Nowy sezon od ${fullDate(s.next_start)}.`}</AppText>
                      <Button compact variant="ghost" icon="undo" label="Cofnij zamknięcie" loading={busy} onPress={() => setReopen(s)} />
                    </View>
                  )}
                </View>
              )
            )}
          </Card>
        )
      })}
    </View>
  )

  return (
    <ScrollView style={{ backgroundColor: c.bg }}>
      {header && !isDesktop && <ScreenHeader eyebrow="Punkty" title="Archiwum sezonów" onBack={goBack} />}
      <View style={[styles.body, isDesktop && styles.desktop]}>{body}</View>
      <ConfirmDialog
        visible={!!reopen}
        title={`Cofnąć zamknięcie „${reopen?.name ?? ''}”?`}
        message="Sezon wróci jako bieżący: ranking znów policzy jego punkty, a zapisany końcowy ranking zostanie usunięty z archiwum. Punkty nie zmieniają się."
        confirmText="Cofnij"
        onCancel={() => setReopen(null)}
        onConfirm={doReopen}
      />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  loader: { marginTop: 40 },
  pad: { padding: 14 },
  body: { padding: 16, paddingBottom: 32 },
  desktop: { padding: 28, paddingHorizontal: 32, maxWidth: 820, width: '100%', alignSelf: 'center' },
  list: { gap: 12 },
  info: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  empty: { textAlign: 'center', marginTop: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14, cursor: 'pointer' } as any,
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1 },
  pos: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  posText: { ...sans(800), fontSize: 12 },
  name: { ...sans(600), fontSize: 15 },
  pts: { ...sans(800), fontSize: 16, fontVariant: ['tabular-nums'] },
  reopen: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1 },
})
