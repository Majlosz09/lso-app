// Opiekun parafii, który sam też służy: przełącznik „Jestem też ministrantem” (profil)
// i skróty do panelu opiekuna na pulpicie ministranta. RPC set_admin_serves (migracja 20261227000000).
import { useState } from 'react'
import { Pressable, StyleSheet, Switch, View } from 'react-native'
import Toast from 'react-native-toast-message'
import { useRouter } from 'expo-router'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { useTheme } from '../../lib/ThemeContext'
import { isAdminMinistrant } from '../../lib/navigation'
import { AppText, Button, Card } from '../ui'

/** Profil opiekuna: czy służy też jako ministrant (ranking, dyżury, widok ministranta). */
export function AdminServesCard() {
  const router = useRouter()
  const { colors: c } = useTheme()
  const { profile, fetchProfile } = useAuthStore()
  const [busy, setBusy] = useState(false)
  if (!profile || !(profile.role === 'admin' || profile.is_admin)) return null
  const serves = isAdminMinistrant(profile)

  const toggle = async () => {
    if (busy) return
    const next = !serves
    setBusy(true)
    const { error } = await supabase.rpc('set_admin_serves', { p_profile_id: profile.id, p_serves: next })
    if (error) {
      setBusy(false)
      Toast.show({ type: 'error', text1: 'Nie udało się przełączyć', text2: error.message })
      return
    }
    await fetchProfile()
    setBusy(false)
    Toast.show({
      type: 'success',
      text1: next ? 'Jesteś też ministrantem' : 'Tylko opiekun',
      text2: next ? 'Zbierasz punkty i bierzesz dyżury. Panel opiekuna masz pod przyciskiem „Panel opiekuna”.' : 'Nie występujesz już w rankingu ministrantów.',
    })
    router.replace((next ? '/(tabs)' : '/(admin)/(admin-tabs)') as any)
  }

  return (
    <Card style={styles.card}>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: serves, disabled: busy }} onPress={toggle} style={styles.row}>
        <View style={styles.flex}>
          <AppText variant="bodyStrong">Jestem też ministrantem</AppText>
          <AppText variant="small" muted>
            {serves
              ? 'Zbierasz punkty, bierzesz dyżury i jesteś w rankingu — jak każdy ministrant. Uprawnienia opiekuna zostają.'
              : 'Włącz, jeśli sam służysz: będziesz w rankingu, grafiku i zobaczysz widok ministranta. Uprawnienia opiekuna zostają.'}
          </AppText>
        </View>
        <Switch value={serves} disabled={busy} onValueChange={toggle} trackColor={{ true: c.primary, false: c.inputBorder }} thumbColor="#FFFFFF" />
      </Pressable>
    </Card>
  )
}

/** Pulpit ministranta: skróty do panelu opiekuna dla opiekuna-ministranta. */
export function AdminPanelCard() {
  const router = useRouter()
  const { colors: c } = useTheme()
  const profile = useAuthStore(s => s.profile)
  if (!isAdminMinistrant(profile)) return null
  return (
    <Card style={styles.card}>
      <AppText variant="eyebrow" color={c.goldInk}>Opiekun parafii</AppText>
      <AppText variant="small" muted>Służysz jako ministrant, a parafią zarządzasz w panelu opiekuna.</AppText>
      <View style={styles.buttons}>
        <Button compact label="Panel opiekuna" icon="shield-account" style={styles.grow} onPress={() => router.push('/(admin)/(admin-tabs)' as any)} />
        <Button compact label="Członkowie" icon="account-group" variant="secondary" style={styles.grow} onPress={() => router.push('/(admin)/(admin-tabs)/members' as any)} />
        <Button compact label="Grafik" icon="calendar-month" variant="secondary" style={styles.grow} onPress={() => router.push('/(admin)/(admin-tabs)/schedules' as any)} />
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  buttons: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  grow: { flexGrow: 1, minWidth: 100 },
})
