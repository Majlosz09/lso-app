import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import Toast from 'react-native-toast-message'
import { useAuthStore } from '../../stores/authStore'
import { useTheme } from '../../lib/ThemeContext'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { useTournaments } from '../../hooks/useTournaments'
import { useTournamentRoster } from '../../hooks/useTournamentRoster'
import { useTournamentKits } from '../../hooks/useTournamentKits'
import { localDateStr, longDateCap, relativeDay } from '../../lib/dates'
import { kitLabel } from '../../lib/tournamentKits'
import {
  goingCount, isUpcoming, playerName, playersCountLabel, playerRocznik, rocznikRangeLabel, teamsCountLabel, TournamentTeam,
} from '../../lib/tournaments'
import { AppText, Badge, Button, Card, Icon, ListRow, Sheet, TextField } from '../../components/ui'
import { KeyboardScrollView } from '../../components/ui/KeyboardScrollView'
import { DatePickerModal } from '../../components/DatePickerModal'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { RocznikBadge } from '../../components/tournaments/RosterSheets'
import { EntryFormSheet } from '../../components/tournaments/EntryFormSheet'

type Form = { name: string; date: string; place: string; notes: string }

/** Turniej: dane wydarzenia, zgłoszone drużyny i skład wyjazdowy (kto jedzie). `id=new` = nowy turniej. */
export default function TournamentEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const isNew = !id || id === 'new'
  const router = useRouter()
  const { colors: c } = useTheme()
  const isDesktop = useIsDesktop()
  const parish = useAuthStore(s => s.parish)
  const api = useTournaments()
  const roster = useTournamentRoster()
  const kits = useTournamentKits()
  const tournament = isNew ? null : api.byId(id!)

  const [form, setForm] = useState<Form | null>(isNew ? { name: '', date: '', place: '', notes: '' } : null)
  const [pickDate, setPickDate] = useState(false)
  const [saving, setSaving] = useState(false)
  const [entering, setEntering] = useState(false)
  const [withdrawTeam, setWithdrawTeam] = useState<TournamentTeam | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [entryForm, setEntryForm] = useState(false)
  const [busyPlayer, setBusyPlayer] = useState<string | null>(null)
  // po zapisaniu nowego turnieju adres zmienia się z „new” na jego id — wtedy pokazujemy turniej
  useEffect(() => { if (!isNew) setForm(null) }, [id])

  const back = () => (router.canGoBack() ? router.back() : router.replace('/(admin)/tournaments' as any))

  if (!parish?.tournaments_enabled) {
    return <View style={[styles.center, { backgroundColor: c.bg }]}><AppText muted>Turnieje nie są włączone w tej parafii.</AppText></View>
  }
  if (api.loading || roster.loading) return <View style={[styles.center, { backgroundColor: c.bg }]}><ActivityIndicator color={c.primary} /></View>
  if (!isNew && !tournament) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <AppText muted>Nie ma takiego turnieju — mógł zostać usunięty.</AppText>
        <Button compact label="Wróć do turniejów" variant="secondary" onPress={back} />
      </View>
    )
  }

  const save = async () => {
    if (!form) return
    if (!form.name.trim()) { Toast.show({ type: 'error', text1: 'Podaj nazwę turnieju' }); return }
    setSaving(true)
    const r = await api.save({
      name: form.name.trim(), date: form.date || null, place: form.place.trim() || null, notes: form.notes.trim() || null,
    }, tournament?.id)
    setSaving(false)
    if (r.error) { Toast.show({ type: 'error', text1: 'Nie zapisano', text2: r.error.message }); return }
    Toast.show({ type: 'success', text1: tournament ? 'Zapisano turniej' : 'Dodano turniej' })
    if (!tournament) {
      // nowy: przejście pod adres zapisanego turnieju (formularz zostaje do chwili zmiany ekranu)
      if (r.id) router.replace({ pathname: '/(admin)/tournament-event', params: { id: r.id } } as any)
      return
    }
    setForm(null)
  }

  // ───── formularz (nowy / edycja) ─────
  if (form) {
    return (
      <KeyboardScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[styles.body, isDesktop && styles.desktop]} keyboardShouldPersistTaps="handled">
        <Card large style={styles.card}>
          <AppText variant="eyebrow" color={c.goldInk}>{tournament ? 'Edycja turnieju' : 'Nowy turniej'}</AppText>
          <TextField label="Nazwa" placeholder="np. Turniej Ministrancki Diecezji" value={form.name} onChangeText={v => setForm({ ...form, name: v })} maxLength={120} />
          <AppText variant="label" muted>Data</AppText>
          <View style={styles.row}>
            <Button compact icon="calendar" variant="secondary" style={styles.grow}
              label={form.date ? longDateCap(form.date) : 'Wybierz datę'} onPress={() => setPickDate(true)} />
            {!!form.date && <Button compact label="Bez daty" variant="ghost" onPress={() => setForm({ ...form, date: '' })} />}
          </View>
          <TextField label="Miejsce (opcjonalnie)" placeholder="np. Hala sportowa, ul. …" value={form.place} onChangeText={v => setForm({ ...form, place: v })} maxLength={200} />
          <TextField label="Uwagi (opcjonalnie)" placeholder="np. zbiórka 8:00 przy kościele" value={form.notes} onChangeText={v => setForm({ ...form, notes: v })} multiline maxLength={1000} />
          <Button label="Zapisz" icon="check" onPress={save} loading={saving} />
          <Button label="Anuluj" variant="ghost" onPress={() => (tournament ? setForm(null) : back())} />
        </Card>
        <DatePickerModal visible={pickDate} value={form.date} onConfirm={d => setForm(f => f && { ...f, date: d })} onClose={() => setPickDate(false)} />
      </KeyboardScrollView>
    )
  }

  if (!tournament) return <View style={[styles.center, { backgroundColor: c.bg }]}><ActivityIndicator color={c.primary} /></View>
  const t = tournament
  const entries = api.entriesOf(t.id)
  const lineup = api.lineupOf(t.id)
  const going = new Set(lineup.map(l => l.player_id))
  const catOrder = (teamId: string) => {
    const team = roster.teams.find(x => x.id === teamId)
    return roster.categories.findIndex(k => k.id === team?.category_id)
  }
  const enteredTeams = entries
    .map(e => roster.teams.find(x => x.id === e.team_id))
    .filter((x): x is TournamentTeam => !!x)
    .sort((a, b) => catOrder(a.id) - catOrder(b.id) || a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pl'))
  const enteredIds = new Set(enteredTeams.map(x => x.id))
  const totalGoing = enteredTeams.reduce((n, team) => n + goingCount(roster.playersOf(team.id).map(p => p.id), lineup), 0)
  const today = localDateStr()

  const toggle = async (playerId: string) => {
    setBusyPlayer(playerId)
    const err = await api.setGoing(t.id, playerId, !going.has(playerId))
    setBusyPlayer(null)
    if (err) Toast.show({ type: 'error', text1: 'Nie zapisano', text2: err.message })
  }

  const enter = async (team: TournamentTeam) => {
    const err = await api.enter(t.id, team.id)
    if (err) { Toast.show({ type: 'error', text1: 'Nie zgłoszono', text2: err.message }); return }
    Toast.show({ type: 'success', text1: `Zgłoszono: ${team.name}` })
  }

  const withdraw = async () => {
    const team = withdrawTeam
    setWithdrawTeam(null)
    if (!team) return
    const err = await api.withdraw(t.id, team.id)
    if (err) Toast.show({ type: 'error', text1: 'Nie wycofano', text2: err.message })
    else Toast.show({ type: 'success', text1: `Wycofano: ${team.name}` })
  }

  const removeTournament = async () => {
    setConfirmDelete(false)
    const err = await api.remove(t.id)
    if (err) { Toast.show({ type: 'error', text1: 'Nie usunięto', text2: err.message }); return }
    Toast.show({ type: 'success', text1: 'Usunięto turniej' })
    back()
  }

  return (
    <KeyboardScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[styles.body, isDesktop && styles.desktop]}>
      <Card large style={styles.card}>
        <AppText variant="eyebrow" color={c.goldInk}>
          {t.date ? `${longDateCap(t.date)} · ${relativeDay(t.date, today)}` : 'Bez daty'}
        </AppText>
        <AppText variant="title">{t.name}</AppText>
        {!!t.place && <AppText variant="small" muted>{t.place}</AppText>}
        {!!t.notes && <AppText variant="small">{t.notes}</AppText>}
        <View style={styles.badges}>
          <Badge label={teamsCountLabel(enteredTeams.length)} tone="navy" />
          <Badge label={`jedzie ${totalGoing}`} tone={totalGoing ? 'gold' : 'muted'} />
          {!isUpcoming(t, today) && <Badge label="minął" tone="muted" />}
        </View>
        <View style={styles.row}>
          <Button compact label="Zgłoś drużynę" icon="plus" style={styles.grow} onPress={() => setEntering(true)} />
          <Button compact label="Edytuj" icon="pencil" variant="secondary" style={styles.grow}
            onPress={() => setForm({ name: t.name, date: t.date ?? '', place: t.place ?? '', notes: t.notes ?? '' })} />
        </View>
        {enteredTeams.length > 0 && (
          <Button compact label="Lista zgłoszeniowa" icon="file-document" variant="secondary" onPress={() => setEntryForm(true)} />
        )}
      </Card>

      {enteredTeams.length === 0 && (
        <Card large><AppText muted>Zgłoś drużyny — wszyscy ich zawodnicy trafią do składu, a potem odznaczysz tych, którzy nie jadą.</AppText></Card>
      )}

      {enteredTeams.map(team => {
        const cat = roster.categories.find(k => k.id === team.category_id) ?? null
        const players = roster.playersOf(team.id)
        const n = goingCount(players.map(p => p.id), lineup)
        return (
          <Card key={team.id} flush>
            <View style={styles.teamHead}>
              <View style={styles.flex}>
                <AppText variant="eyebrow" color={c.goldInk}>{cat ? `${cat.name} · ${rocznikRangeLabel(cat)}` : 'Drużyna'}</AppText>
                <AppText variant="bodyStrong">{team.name}</AppText>
                <AppText variant="small" muted>{`jedzie ${n} z ${players.length}`}</AppText>
              </View>
              <Button compact label="Wycofaj" variant="ghost" onPress={() => setWithdrawTeam(team)} />
            </View>
            {players.length === 0 && <AppText variant="small" muted style={styles.emptyTeam}>Drużyna nie ma zawodników.</AppText>}
            {players.map(p => {
              const on = going.has(p.id)
              const rocznik = playerRocznik(p)
              const cur = kits.currentByPlayer[p.id]
              const kit = cur ? kits.kitById(cur.kit_id) : null
              return (
                <Pressable key={p.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                  accessibilityLabel={`${playerName(p)} — ${on ? 'jedzie' : 'nie jedzie'}`}
                  disabled={busyPlayer === p.id} onPress={() => toggle(p.id)}
                  style={({ pressed, hovered }: any) => [styles.player, { borderTopColor: c.borderLight },
                    (pressed || hovered) && { backgroundColor: c.highlight }]}>
                  <Icon name={on ? 'checkbox-marked' : 'checkbox-blank-outline'} filled size={24} color={on ? c.primary : c.iconMuted} />
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" color={on ? c.text : c.subtext}>{playerName(p)}</AppText>
                    <AppText variant="small" muted>{rocznik ? `rocznik ${rocznik}` : 'brak rocznika'}</AppText>
                  </View>
                  <RocznikBadge rocznik={rocznik} category={cat} />
                  {kit && <Badge label={kitLabel(kit)} tone="navy" style={styles.mid} />}
                </Pressable>
              )
            })}
          </Card>
        )
      })}

      <Button label="Usuń turniej" icon="delete" variant="ghost" onPress={() => setConfirmDelete(true)} />

      <Sheet visible={entering} onClose={() => setEntering(false)} eyebrow={t.name} title="Zgłoś drużynę"
        footer={<Button label="Gotowe" variant="secondary" onPress={() => setEntering(false)} />}>
        {roster.teams.length === 0 ? <AppText muted>Najpierw dodaj drużyny w kategoriach.</AppText> : roster.categories.map(cat => {
          const teams = roster.teamsOf(cat.id)
          if (!teams.length) return null
          return (
            <View key={cat.id} style={styles.sheetGroup}>
              <AppText variant="eyebrow" color={c.goldInk}>{`${cat.name} · ${rocznikRangeLabel(cat)}`}</AppText>
              {teams.map(team => enteredIds.has(team.id) ? (
                <ListRow key={team.id} icon="check" title={team.name} subtitle="już zgłoszona" right={<View />} />
              ) : (
                <ListRow key={team.id} icon="shield-account" title={team.name}
                  subtitle={playersCountLabel(roster.playersOf(team.id).length)} onPress={() => enter(team)}
                  right={<Icon name="plus-circle" size={22} color={c.primary} />} />
              ))}
            </View>
          )
        })}
      </Sheet>

      <EntryFormSheet visible={entryForm} onClose={() => setEntryForm(false)} tournament={t} parish={parish.name}
        teams={enteredTeams} categories={roster.categories} players={roster.players} lineup={lineup}
        kits={kits.kits} assignments={kits.assignments} />

      <ConfirmDialog
        visible={!!withdrawTeam}
        title="Wycofać drużynę?"
        message={`„${withdrawTeam?.name ?? ''}” zniknie z turnieju razem ze składem. Możesz ją zgłosić ponownie — wtedy wszyscy zawodnicy znów będą zaznaczeni.`}
        confirmText="Wycofaj"
        destructive
        onCancel={() => setWithdrawTeam(null)}
        onConfirm={withdraw}
      />
      <ConfirmDialog
        visible={confirmDelete}
        title="Usunąć turniej?"
        message="Zniknie razem ze zgłoszonymi drużynami i składem. Kadra i stroje zostają."
        confirmText="Usuń"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={removeTournament}
      />
    </KeyboardScrollView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  body: { padding: 16, gap: 12, paddingBottom: 32 },
  desktop: { padding: 28, paddingHorizontal: 32, maxWidth: 760, width: '100%' },
  card: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  grow: { flexGrow: 1, minWidth: 140 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  emptyTeam: { paddingHorizontal: 16, paddingBottom: 14 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, cursor: 'pointer' } as any,
  mid: { alignSelf: 'center' },
  sheetGroup: { gap: 4 },
})
