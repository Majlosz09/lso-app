import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import Toast from 'react-native-toast-message'
import { supabase } from '../../lib/supabase'
import { useTheme } from '../../lib/ThemeContext'
import type { ParishFunction } from '../../hooks/useFunctions'
import { ChoiceCard } from '../auth/formParts'
import { AppText, Button, Sheet } from '../ui'

export type FunctionBonusTarget = {
  scheduleId: string
  profileId: string
  /** np. „Msza Święta · 18:00” */
  eyebrow?: string
  /** funkcje tej osoby, które dają punkty (bonus_points > 0) */
  functions: ParishFunction[]
  /** kiosk: arkusz zaraz po meldowaniu — „Nie” zamyka bez zapisu */
  afterCheckIn?: boolean
}

/** Funkcje danej osoby z bonusem punktowym (lektor +2…). */
export function bonusFunctionsOf(functions: ParishFunction[], held: Set<string> | undefined): ParishFunction[] {
  return functions.filter(f => (f.bonus_points ?? 0) > 0 && !!held?.has(f.id))
}

/**
 * „Pełniłeś dziś funkcję?” — ministrant (telefon, tablet w zakrystii) albo opiekun zaznacza funkcje pełnione
 * na służbie; każda dodaje swoje punkty (RPC set_function_bonuses ustawia pełną listę).
 */
export function FunctionBonusSheet({ target, onClose, onSaved }: {
  target: FunctionBonusTarget | null
  onClose: () => void
  /** points = suma punktów za zaznaczone funkcje, ids = zaznaczone funkcje */
  onSaved: (points: number, ids: string[]) => void
}) {
  const { colors: c } = useTheme()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [initial, setInitial] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!target) return
    setLoading(true)
    supabase.from('points').select('function_id')
      .eq('schedule_id', target.scheduleId).eq('profile_id', target.profileId).eq('source', 'function')
      .then(({ data }) => {
        const ids = new Set((data ?? []).map((p: any) => p.function_id).filter(Boolean) as string[])
        setSelected(ids)
        setInitial(ids)
        setLoading(false)
      })
  }, [target?.scheduleId, target?.profileId])

  const toggle = (id: string) => setSelected(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  const changed = selected.size !== initial.size || [...selected].some(id => !initial.has(id))
  const total = (target?.functions ?? []).filter(f => selected.has(f.id)).reduce((sum, f) => sum + (f.bonus_points ?? 0), 0)

  const save = async () => {
    if (!target) return
    if (!changed) { onSaved(total, [...selected]); return }
    setSaving(true)
    const { error } = await supabase.rpc('set_function_bonuses', {
      p_schedule_id: target.scheduleId, p_profile_id: target.profileId, p_function_ids: [...selected],
    })
    setSaving(false)
    if (error) { Toast.show({ type: 'error', text1: 'Nie zapisano', text2: error.message }); return }
    onSaved(total, [...selected])
  }

  return (
    <Sheet
      visible={!!target}
      onClose={onClose}
      eyebrow={target?.eyebrow}
      title="Pełniłeś dziś funkcję?"
      footer={
        <>
          <Button
            label={total > 0 ? `Zapisz · +${total} pkt` : target?.afterCheckIn ? 'Nie, tylko służba' : 'Zapisz'}
            icon="check" variant="gold" onPress={save} loading={saving} disabled={loading}
          />
          {!target?.afterCheckIn && <Button label="Anuluj" variant="secondary" onPress={onClose} />}
        </>
      }
    >
      <AppText muted>Zaznacz tylko to, co naprawdę robiłeś na tej służbie. Opiekun to widzi i może poprawić.</AppText>
      {loading ? <ActivityIndicator color={c.primary} /> : (
        <View style={styles.list}>
          {(target?.functions ?? []).map(f => (
            <ChoiceCard
              key={f.id}
              icon="account-star"
              title={`${f.name} · +${f.bonus_points} pkt`}
              subtitle={f.description ?? undefined}
              selected={selected.has(f.id)}
              onPress={() => toggle(f.id)}
              multi
            />
          ))}
        </View>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  list: { gap: 8 },
})
