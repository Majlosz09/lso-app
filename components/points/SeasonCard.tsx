// Opiekun: bieżący sezon punktacji + zamknięcie sezonu (ranking do archiwum, nowy sezon od zera).
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Toast from 'react-native-toast-message'
import { useRouter } from 'expo-router'
import { supabase } from '../../lib/supabase'
import { useTheme } from '../../lib/ThemeContext'
import { addDays, localDateStr } from '../../lib/dates'
import { defaultSeasonClose, fullDate, seasonAgeDays, seasonNotStarted, usePointSeason } from '../../lib/pointSeasons'
import { DatePickerModal } from '../DatePickerModal'
import { AppText, Button, Card, TextField } from '../ui'

type Form = { name: string; dateTo: string; nextStart: string }

export function SeasonCard({ parishId, onChanged }: { parishId: string | null | undefined; onChanged?: () => void }) {
  const router = useRouter()
  const { colors: c } = useTheme()
  const { start, seasons, reload } = usePointSeason(parishId)
  const [form, setForm] = useState<Form | null>(null)
  const [pick, setPick] = useState<'to' | 'next' | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  const today = localDateStr()
  const age = seasonAgeDays(start, today)
  const pause = seasonNotStarted(start, today)

  const openClose = () => { setForm(defaultSeasonClose(start, today)); setConfirm(false) }

  const save = async () => {
    if (!form) return
    setBusy(true)
    const { error } = await supabase.rpc('close_points_season', { p_name: form.name.trim(), p_date_to: form.dateTo, p_next_start: form.nextStart })
    setBusy(false)
    setConfirm(false)
    if (error) { Toast.show({ type: 'error', text1: 'Nie zamknięto sezonu', text2: error.message }); return }
    Toast.show({ type: 'success', text1: `${form.name.trim()} zamknięty`, text2: `Nowy sezon od ${fullDate(form.nextStart)}` })
    setForm(null)
    await reload()
    onChanged?.()
  }

  const formError = !form ? null
    : !form.name.trim() ? 'Podaj nazwę sezonu'
    : form.dateTo > today ? 'Sezon zamkniesz najwcześniej w jego ostatnim dniu'
    : start && form.dateTo < start ? `Sezon zaczął się ${fullDate(start)}`
    : form.nextStart <= form.dateTo ? 'Nowy sezon musi zacząć się po ostatnim dniu starego'
    : null

  return (
    <Card style={styles.card}>
      <AppText variant="eyebrow" color={c.goldInk}>Sezon punktacji</AppText>
      <AppText variant="bodyStrong">
        {pause ? `Przerwa — nowy sezon od ${fullDate(start!)}` : start ? `Bieżący sezon od ${fullDate(start)}` : 'Liczone od początku (bez sezonów)'}
      </AppText>
      <AppText variant="small" muted>
        {pause
          ? 'Punkty z tych dni nie liczą się do żadnego sezonu. Ranking wystartuje od zera w dniu startu.'
          : 'Zamknięcie sezonu (np. przed kolędą) zapisuje końcowy ranking w archiwum i zaczyna liczenie od zera. Żadne punkty nie są usuwane.'}
      </AppText>
      {age != null && age >= 365 && !pause && (
        <AppText variant="small" color={c.goldInk}>Sezon trwa już ponad rok — czas go zamknąć?</AppText>
      )}
      {!form && <View style={styles.row}>
        {!pause && <Button compact icon="flag-checkered" label="Zakończ sezon" onPress={openClose} style={styles.flex} />}
        <Button compact variant="secondary" icon="archive" label={seasons.length ? `Archiwum (${seasons.length})` : 'Archiwum'}
          onPress={() => router.push('/(admin)/point-seasons' as any)} style={styles.flex} />
      </View>}

        {form && (
          <View style={[styles.form, { borderTopColor: c.borderLight }]}>
            <AppText variant="bodyStrong">Zakończ sezon</AppText>
            <TextField label="Nazwa (widoczna w archiwum)" value={form.name} maxLength={60} onChangeText={v => { setConfirm(false); setForm({ ...form, name: v }) }} />
            <View style={styles.row}>
              {([['to', 'Ostatni dzień sezonu', form.dateTo], ['next', 'Nowy sezon od', form.nextStart]] as const).map(([k, label, v]) => (
                <Pressable key={k} onPress={() => setPick(k)} style={[styles.dateBox, { backgroundColor: c.inputBg }]} accessibilityRole="button">
                  <AppText variant="small" muted>{label}</AppText>
                  <AppText variant="bodyStrong">{fullDate(v)}</AppText>
                </Pressable>
              ))}
            </View>
            <AppText variant="small" muted>
              {`Do końcowego rankingu wejdą punkty${start ? ` od ${fullDate(start)}` : ' od początku'} do ${fullDate(form.dateTo)} włącznie — także za służby z tych dni wpisane później, ale tylko jeśli zdążysz je wpisać przed zamknięciem.`}
            </AppText>
            {form.nextStart > form.dateTo && (
              <AppText variant="small" muted>
                {form.nextStart === addDay(form.dateTo)
                  ? 'Nowy sezon zaczyna się od razu następnego dnia.'
                  : `Punkty z dni między ${fullDate(addDay(form.dateTo))} a ${fullDate(addDay(form.nextStart, -1))} nie liczą się do żadnego sezonu (zostają w historii).`}
              </AppText>
            )}
            {!!formError && <AppText variant="small" color={c.dangerStrong}>{formError}</AppText>}
            {confirm && !formError && (
              <AppText variant="small" color={c.goldInk}>
                {`Na pewno? Końcowy ranking trafi do archiwum (zobaczą go ministranci i rodzice), a ranking zacznie się od zera ${fullDate(form.nextStart)}. Pomyłkę cofniesz w archiwum.`}
              </AppText>
            )}
            <View style={styles.row}>
              <Button compact variant="ghost" label="Anuluj" onPress={() => { setForm(null); setConfirm(false) }} style={styles.flex} />
              {confirm
                ? <Button compact label="Tak, zamknij sezon" icon="check" loading={busy} disabled={!!formError} onPress={save} style={styles.flex} />
                : <Button compact label="Zakończ sezon" icon="flag-checkered" disabled={!!formError} onPress={() => setConfirm(true)} style={styles.flex} />}
            </View>
          </View>
        )}

      {form && (
        <DatePickerModal
          visible={!!pick}
          value={pick === 'next' ? form.nextStart : form.dateTo}
          maxDate={pick === 'to' ? today : undefined}
          minDate={pick === 'next' ? addDay(form.dateTo) : start ?? undefined}
          onConfirm={d => {
            setConfirm(false)
            setForm(pick === 'to' ? { ...form, dateTo: d, nextStart: form.nextStart <= d ? addDay(d) : form.nextStart } : { ...form, nextStart: d })
            setPick(null)
          }}
          onClose={() => setPick(null)}
        />
      )}
    </Card>
  )
}

const addDay = (s: string, n = 1) => addDays(s, n)

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { gap: 8 },
  row: { flexDirection: 'row', gap: 10, marginTop: 4 },
  form: { gap: 12, marginTop: 6, paddingTop: 12, borderTopWidth: 1 },
  dateBox: { flex: 1, borderRadius: 12, padding: 12, gap: 2, cursor: 'pointer' } as any,
})
