import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Toast from 'react-native-toast-message'
import { supabase } from '../../lib/supabase'
import { localDateStr } from '../../lib/dates'
import { parseDateInput } from '../../lib/importPoints'
import { pointDay } from '../../lib/pointSeasons'
import { type EditablePoint, parsePointsAmount, pointSourceLabel, toDateInput } from '../../lib/pointEdits'
import { AppText, Button, Chip, Sheet, TextField } from '../ui'

export type PointEditTarget = EditablePoint & { name: string }

/** Wynik zapisu: nowy stan wpisu albo null, gdy wpis usunięto. */
export type PointEditResult = { id: string; amount: number; reason: string; day: string } | null

/**
 * Opiekun poprawia jeden wpis punktów: liczbę, dzień i powód — albo usuwa wpis.
 * Data jako pole tekstowe (bez okna wyboru daty nad arkuszem — na iOS zagnieżdżone okna bywają zawodne).
 */
export function PointEditSheet({ target, onClose, onSaved }: {
  target: PointEditTarget | null
  onClose: () => void
  onSaved: (id: string, result: PointEditResult) => void
}) {
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!target) return
    setAmount(String(target.amount))
    setDate(toDateInput(pointDay(target)))
    setReason(target.reason ?? '')
    setConfirmDelete(false)
  }, [target])

  const today = localDateStr()
  const parsedAmount = parsePointsAmount(amount)
  const dateIso = parseDateInput(date)
  const dateError = !dateIso ? 'Wpisz datę jak 30.09.2026' : dateIso > today ? 'Data nie może być w przyszłości' : null
  const reasonError = reason.trim().length > 120 ? 'Najwyżej 120 znaków' : null
  const unchanged = !!target && parsedAmount === target.amount && dateIso === pointDay(target)
    && reason.trim() === (target.reason ?? '').trim()
  const isCheckin = target?.source === 'checkin'

  const save = async () => {
    if (!target || parsedAmount === null || !dateIso || dateError || reasonError) return
    setBusy(true)
    const { error } = await supabase.rpc('edit_point', {
      p_point_id: target.id, p_amount: parsedAmount, p_date: dateIso, p_reason: reason.trim(),
    })
    setBusy(false)
    if (error) { Toast.show({ type: 'error', text1: 'Nie zapisano', text2: error.message }); return }
    Toast.show({ type: 'success', text1: 'Zapisano wpis punktów', text2: target.name })
    onSaved(target.id, { id: target.id, amount: parsedAmount, reason: reason.trim() || target.reason, day: dateIso })
  }

  const remove = async () => {
    if (!target) return
    if (!confirmDelete) { setConfirmDelete(true); return }
    setBusy(true)
    const { error } = await supabase.rpc('delete_points', { p_ids: [target.id] })
    setBusy(false)
    if (error) { Toast.show({ type: 'error', text1: 'Nie usunięto', text2: error.message }); return }
    Toast.show({ type: 'success', text1: 'Usunięto wpis punktów', text2: target.name })
    onSaved(target.id, null)
  }

  const serviceDay = target?.schedule?.date ?? null

  return (
    <Sheet
      visible={!!target}
      onClose={onClose}
      eyebrow={target ? `${target.name} · ${pointSourceLabel(target)}` : undefined}
      title="Wpis punktów"
      footer={
        <>
          <Button label="Zapisz" onPress={save} loading={busy && !confirmDelete}
            disabled={busy || parsedAmount === null || !!dateError || !!reasonError || unchanged} />
          <Button label="Anuluj" variant="secondary" onPress={onClose} />
        </>
      }
    >
      {target?.schedule && (
        <AppText variant="small" muted>
          {`Za służbę: ${target.schedule.title} · ${toDateInput(target.schedule.date)}${target.schedule.time ? ' ' + target.schedule.time.slice(0, 5) : ''}`}
        </AppText>
      )}
      <TextField
        label="Liczba punktów"
        value={amount}
        onChangeText={setAmount}
        keyboardType="numbers-and-punctuation"
        hint={parsedAmount === null ? 'Liczba całkowita, np. 5 albo -2 (bez zera — wpis możesz usunąć)' : undefined}
        hintTone="danger"
      />
      <TextField
        label="Data przyznania"
        value={date}
        onChangeText={setDate}
        placeholder="30.09.2026"
        hint={dateError ?? 'Od tej daty zależy, do którego sezonu liczą się punkty'}
        hintTone={dateError ? 'danger' : undefined}
      />
      <View style={styles.chips}>
        <Chip label="Dziś" selected={dateIso === today} onPress={() => setDate(toDateInput(today))} />
        {serviceDay && serviceDay <= today && (
          <Chip label="Dzień służby" selected={dateIso === serviceDay} onPress={() => setDate(toDateInput(serviceDay))} />
        )}
      </View>
      <TextField
        label="Powód"
        value={reason}
        onChangeText={setReason}
        hint={reasonError ?? undefined}
        hintTone="danger"
      />
      {isCheckin && (
        <AppText variant="small" muted>Obecność na służbie zostaje — zmieniasz tylko punkty.</AppText>
      )}
      <Button
        label={confirmDelete ? 'Na pewno usunąć ten wpis?' : 'Usuń wpis'}
        icon="trash-can-outline"
        variant={confirmDelete ? 'danger' : 'ghost'}
        compact
        loading={busy && confirmDelete}
        disabled={busy}
        onPress={remove}
      />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
})
