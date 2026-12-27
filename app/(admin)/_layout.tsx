import { useEffect } from 'react'
import { View, ActivityIndicator } from 'react-native'
import { Stack, usePathname, useRouter } from 'expo-router'
import { redirectForRole, helperAllowed, navRoleFor, isAdminMinistrant, startView, startViewTarget, lastArea } from '../../lib/navigation'
import { useAuthStore } from '../../stores/authStore'
import { useTheme } from '../../lib/ThemeContext'
import { useNavHeaderOptions } from '../../components/layout/navOptions'

export default function AdminLayout() {
  const { profile, parish, isLoading } = useAuthStore()
  const router = useRouter()
  const pathname = usePathname()
  const { colors } = useTheme()
  const headerOptions = useNavHeaderOptions()

  const fullAccess = profile?.role === 'admin' || (profile?.role === 'member' && profile?.is_admin)
  // pomocnik opiekuna: tylko grafik, zgłoszenia, tryb zakrystii i turnieje
  const helper = profile?.role === 'member' && !!profile?.is_helper && profile?.approved !== false
  const hasAccess = fullAccess || (helper && helperAllowed(pathname))

  useEffect(() => {
    if (isLoading || !profile || !startView.pending) return
    startView.pending = false
    if (!isAdminMinistrant(profile)) return
    const target = startViewTarget(pathname, lastArea())
    // nawigator na starcie jeszcze się układa — natychmiastowe replace bywa ignorowane
    if (target) setTimeout(() => router.replace(target as any), 0)
  }, [profile, isLoading, pathname])

  useEffect(() => {
    // profil wczytuje się chwilę po sesji — bez niego nie oceniamy dostępu (odświeżenie podstrony na webie)
    if (!isLoading && profile && !hasAccess) {
      // także pomocnik: wspólne adresy webowe („/”, „/profile”, „/points”…) → jego własny ekran ministranta
      router.replace(redirectForRole(navRoleFor(profile, false), pathname) as any)
    }
    if (!isLoading && fullAccess && parish && parish.setup_done === false) {
      router.replace('/(admin)/onboarding')
    }
  }, [profile, parish, isLoading, pathname])

  if (isLoading || !profile || !hasAccess) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    )
  }

  return (
    <Stack
      screenOptions={headerOptions}
    >
      <Stack.Screen name="(admin-tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="schedule-detail" options={{ title: 'Szczegóły służby' }} />
      <Stack.Screen name="schedule-form" options={{ title: 'Nowa służba' }} />
      <Stack.Screen name="award-points" options={{ title: 'Przyznaj punkty' }} />
      <Stack.Screen name="import-points" options={{ title: 'Import punktów' }} />
      <Stack.Screen name="point-batches" options={{ title: 'Wpisy zbiorcze' }} />
      <Stack.Screen name="point-seasons" options={{ title: 'Archiwum sezonów' }} />
      <Stack.Screen name="member-detail" options={{ title: 'Profil członka' }} />
      <Stack.Screen name="rank-management" options={{ title: 'Zarządzaj rangami' }} />
      <Stack.Screen name="parish-settings" options={{ title: 'Ustawienia parafii' }} />
      <Stack.Screen name="mass-schedule" options={{ title: 'Rozkład Mszy' }} />
      <Stack.Screen name="churches" options={{ title: 'Kościoły i kaplice' }} />
      <Stack.Screen name="kiosk" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="auto-schedule" options={{ title: 'Ułóż grafik' }} />
      <Stack.Screen name="functions" options={{ title: 'Funkcje liturgiczne' }} />
      <Stack.Screen name="import-members" options={{ title: 'Dodaj ministrantów' }} />
      <Stack.Screen name="promotions" options={{ title: 'Gotowi do awansu' }} />
      <Stack.Screen name="challenges" options={{ title: 'Wyzwania sezonowe' }} />
      <Stack.Screen name="monthly-report" options={{ title: 'Raport miesięczny' }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      <Stack.Screen name="point-rules" options={{ title: 'Reguły punktowania' }} />
      <Stack.Screen name="schedule-series" options={{ title: 'Nowy cykl służb' }} />
      <Stack.Screen name="schedule-day" options={{ title: 'Służby w dniu' }} />
      <Stack.Screen name="badge-management" options={{ title: 'Odznaki' }} />
      <Stack.Screen name="rank-assignment" options={{ title: 'Przydziel rangi' }} />
      <Stack.Screen name="recurring-assignments" options={{ title: 'Stałe dyżury' }} />
      <Stack.Screen name="chat-reports" options={{ title: 'Zgłoszenia z czatu' }} />
      <Stack.Screen name="wiedza" options={{ headerShown: false }} />
      <Stack.Screen name="tournaments" options={{ title: 'Turnieje' }} />
      <Stack.Screen name="tournament-team" options={{ title: 'Drużyna' }} />
      <Stack.Screen name="tournament-kits" options={{ title: 'Stroje' }} />
      <Stack.Screen name="tournament-event" options={{ title: 'Turniej' }} />
    </Stack>
  )
}
