import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import Toast from 'react-native-toast-message'
import { useRouter } from 'expo-router'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { useTheme } from '../../lib/ThemeContext'
import { sans } from '../../lib/theme'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { localDateStr, pl } from '../../lib/dates'
import { parseDateInput } from '../../lib/importPoints'
import { fullDate } from '../../lib/pointSeasons'
import { type BatchRow, type PointBatch, groupBatches, toDateInput } from '../../lib/pointEdits'
import { AppText, Button, Card, Icon, TextField } from '../../components/ui'
import { KeyboardScrollView } from '../../components/ui/KeyboardScrollView'
import { PointEditSheet, type PointEditTarget } from '../../components/points/PointEditSheet'

const plPoints = (n: number) => `${n > 0 ? '+' : ''}${n} pkt`
const entries = (n: number) => `${n} ${pl(n, ['wpis', 'wpisy', 'wpisów'])}`
const people = (n: number) => `${n} ${pl(n, ['osoba', 'osoby', 'osób'])}`

/**
 * Wpisy zbiorcze (import punktów z Excela): zmiana daty całej paczki, poprawka punktów jednej osoby,
 * usunięcie całej paczki. Pojedyncze wpisy poprawia się też w profilu ministranta.
 */
export default function PointBatchesScreen() {
  const router = useRouter()
  const isDesktop = useIsDesktop()
  const { colors: c } = useTheme()
  const admin = useAuthStore(s => s.profile)
  const [batches, setBatches] = useState<PointBatch[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [dateText, setDateText] = useState('')
  const [busy, setBusy] = useState<'date' | 'delete' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [target, setTarget] = useState<PointEditTarget | null>(null)

  const load = useCallback(async () => {
    if (!admin?.parish_id) return
    const { data, error } = await supabase.from('points')
      .select('id, profile_id, amount, reason, created_at, source, point_date, batch_id, profile:profiles!points_profile_id_fkey(full_name)')
      .eq('parish_id', admin.parish_id).not('batch_id', 'is', null)
      .order('created_at', { ascending: false }).limit(2000)
    if (error) { Toast.show({ type: 'error', text1: 'Nie wczytano wpisów', text2: error.message }); setBatches([]); return }
    setBatches(groupBatches(((data ?? []) as any[]).map(r => ({ ...r, full_name: r.profile?.full_name ?? 'Usunięta osoba' })) as BatchRow[]))
  }, [admin?.parish_id])

  useEffect(() => { load() }, [load])

  const current = batches?.find(b => b.id === open) ?? null
  useEffect(() => {
    setConfirmDelete(false)
    if (current) setDateText(toDateInput(current.date))
  }, [open, current?.date])

  const today = localDateStr()
  const dateIso = parseDateInput(dateText)
  const dateError = !dateIso ? 'Wpisz datę jak 30.09.2026' : dateIso > today ? 'Data nie może być w przyszłości' : null

  const changeDate = async () => {
    if (!current || !dateIso || dateError) return
    setBusy('date')
    const { error } = await supabase.rpc('set_points_date', { p_ids: current.rows.map(r => r.id), p_date: dateIso })
    setBusy(null)
    if (error) { Toast.show({ type: 'error', text1: 'Nie zmieniono daty', text2: error.message }); return }
    Toast.show({ type: 'success', text1: `Nowa data: ${fullDate(dateIso)}`, text2: entries(current.count) })
    load()
  }

  const removeBatch = async () => {
    if (!current) return
    if (!confirmDelete) { setConfirmDelete(true); return }
    setBusy('delete')
    const { error } = await supabase.rpc('delete_points', { p_ids: current.rows.map(r => r.id) })
    setBusy(null)
    if (error) { Toast.show({ type: 'error', text1: 'Nie usunięto', text2: error.message }); return }
    Toast.show({ type: 'success', text1: 'Usunięto cały wpis', text2: `${people(current.count)}, ${plPoints(-current.total)}` })
    setOpen(null)
    load()
  }

  return (
    <KeyboardScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[styles.body, isDesktop && styles.desktop]} keyboardShouldPersistTaps="handled">
      <Card large style={styles.card}>
        <AppText variant="eyebrow" color={c.goldInk}>Wpisy zbiorcze</AppText>
        <AppText variant="small" muted>
          Punkty dopisane importem z Excela. Możesz zmienić datę całego wpisu (od niej zależy, do którego sezonu
          liczą się punkty), poprawić punkty jednej osoby albo usunąć cały wpis. Pojedyncze punkty — za służby
          i przyznane ręcznie — poprawisz w profilu ministranta, w „Historii punktów”.
        </AppText>
        <Button label="Nowy import" icon="table-arrow-up" variant="secondary" compact style={styles.self}
          onPress={() => router.push('/(admin)/import-points' as any)} />
      </Card>

      {batches === null ? <ActivityIndicator color={c.primary} style={styles.pad} /> : batches.length === 0 ? (
        <Card><AppText muted>Nie ma jeszcze wpisów zbiorczych.</AppText></Card>
      ) : batches.map(b => {
        const isOpen = b.id === open
        return (
          <Card key={b.id} flush>
            <Pressable style={styles.head} onPress={() => setOpen(isOpen ? null : b.id)} accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong" numberOfLines={1}>{b.reason}</AppText>
                <AppText variant="small" muted>{`${fullDate(b.date)} · ${people(b.count)} · razem ${plPoints(b.total)}`}</AppText>
              </View>
              <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size={20} color={c.subtext} />
            </Pressable>

            {isOpen && (
              <View style={[styles.inner, { borderTopColor: c.borderLight }]}>
                <View style={styles.dateRow}>
                  <TextField label="Data całego wpisu" value={dateText} onChangeText={setDateText} placeholder="30.09.2026"
                    hint={dateError ?? undefined} hintTone="danger" style={styles.date} />
                  <Button label="Zmień datę" icon="calendar-edit" compact loading={busy === 'date'}
                    disabled={!!busy || !!dateError || dateIso === b.date} onPress={changeDate} style={styles.dateBtn} />
                </View>

                {b.rows.map((r, i) => (
                  <Pressable key={r.id} style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: c.borderLight }]}
                    onPress={() => setTarget({ ...r, name: r.full_name })} accessibilityRole="button"
                    accessibilityLabel={`Popraw: ${r.full_name}, ${r.amount} pkt`}>
                    <AppText style={styles.flex} numberOfLines={1}>{r.full_name}</AppText>
                    {r.reason !== b.reason && <AppText variant="small" muted numberOfLines={1} style={styles.reason}>{r.reason}</AppText>}
                    <AppText style={[styles.amt, { color: r.amount >= 0 ? '#2F7D4F' : '#B3261E' }]}>{plPoints(r.amount)}</AppText>
                    <Icon name="pencil-outline" size={16} color={c.subtext} />
                  </Pressable>
                ))}

                <Button
                  label={confirmDelete ? `Na pewno usunąć ${entries(b.count)} (${plPoints(-b.total)})?` : 'Usuń cały wpis'}
                  icon="trash-can-outline"
                  variant={confirmDelete ? 'danger' : 'ghost'}
                  compact
                  loading={busy === 'delete'}
                  disabled={!!busy}
                  onPress={removeBatch}
                />
              </View>
            )}
          </Card>
        )
      })}

      <PointEditSheet
        target={target}
        onClose={() => setTarget(null)}
        onSaved={() => { setTarget(null); load() }}
      />
    </KeyboardScrollView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  self: { alignSelf: 'flex-start' },
  body: { padding: 16, gap: 12, paddingBottom: 32 },
  desktop: { padding: 28, paddingHorizontal: 32, maxWidth: 820, width: '100%' },
  card: { gap: 8 },
  pad: { padding: 24 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16 },
  inner: { borderTopWidth: 1, padding: 16, paddingTop: 12, gap: 8 },
  dateRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap', marginBottom: 4 },
  date: { width: 160 },
  dateBtn: { marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  reason: { maxWidth: 160 },
  amt: { ...sans(800), fontSize: 15 },
})
