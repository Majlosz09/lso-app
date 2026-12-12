// Arkusze kadry turniejowej: kategoria, drużyna, zawodnik, dodawanie zawodnika.
// Usuwanie potwierdzane w tym samym arkuszu (bez okna na oknie — kłopotliwe na iOS).
import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Toast from 'react-native-toast-message'
import { supabase } from '../../lib/supabase'
import { useTheme } from '../../lib/ThemeContext'
import { AppText, Badge, Button, Chip, Icon, Segmented, Sheet, TextField } from '../ui'
import {
  isExternal, parseRocznik, playerName, playerRocznik, playersCountLabel, rocznikRangeLabel,
  rocznikStatus, TournamentCategory, TournamentPlayer, TournamentTeam,
} from '../../lib/tournaments'
import { useParishMinistrants } from '../../hooks/useTournamentRoster'
import { KitsApi } from '../../hooks/useTournamentKits'
import { kitLabel } from '../../lib/tournamentKits'
import { PlayerKitBox } from './KitSheets'

const fail = (text1: string, e: { message: string }) => Toast.show({ type: 'error', text1, text2: e.message })

/** Znaczek rocznika: ostrzeżenie, gdy poza kategorią albo nieznany. */
export function RocznikBadge({ rocznik, category }: { rocznik: number | null; category: TournamentCategory | null | undefined }) {
  const s = rocznikStatus(rocznik, category)
  if (s === 'outside') return <Badge label="poza kategorią" tone="danger" style={styles.mid} />
  if (s === 'unknown') return <Badge label="brak rocznika" tone="muted" style={styles.mid} />
  return null
}

// ───────────── Kategoria ─────────────

export function CategorySheet({
  visible, category, parishId, teamCount, playerCount, onClose, onSaved,
}: {
  visible: boolean
  category: TournamentCategory | null
  parishId: string
  teamCount: number
  playerCount: number
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    if (!visible) return
    setName(category?.name ?? '')
    setFrom(category?.rocznik_from?.toString() ?? '')
    setTo(category?.rocznik_to?.toString() ?? '')
    setConfirm(false)
  }, [visible, category])

  const save = async () => {
    if (!name.trim()) { Toast.show({ type: 'error', text1: 'Podaj nazwę kategorii' }); return }
    const a = parseRocznik(from), b = parseRocznik(to)
    if (a.error || b.error) { Toast.show({ type: 'error', text1: a.error ?? b.error }); return }
    if (a.value != null && b.value != null && a.value > b.value) {
      Toast.show({ type: 'error', text1: 'Rocznik „od” jest późniejszy niż „do”' }); return
    }
    const row = { name: name.trim(), rocznik_from: a.value, rocznik_to: b.value }
    setSaving(true)
    const { error } = category
      ? await supabase.from('tournament_categories').update(row).eq('id', category.id)
      : await supabase.from('tournament_categories').insert({ ...row, parish_id: parishId })
    setSaving(false)
    if (error) { fail('Nie zapisano', error); return }
    Toast.show({ type: 'success', text1: category ? 'Zapisano kategorię' : 'Dodano kategorię' })
    onSaved(); onClose()
  }

  const remove = async () => {
    if (!category) return
    setSaving(true)
    const { error } = await supabase.from('tournament_categories').delete().eq('id', category.id)
    setSaving(false)
    if (error) { fail('Nie usunięto', error); return }
    Toast.show({ type: 'success', text1: 'Usunięto kategorię' })
    onSaved(); onClose()
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      eyebrow="Kategoria wiekowa"
      title={confirm ? 'Usunąć kategorię?' : category ? category.name : 'Nowa kategoria'}
      footer={confirm ? (
        <>
          <Button label="Usuń kategorię" variant="danger" onPress={remove} loading={saving} />
          <Button label="Wróć" variant="secondary" onPress={() => setConfirm(false)} />
        </>
      ) : (
        <>
          <Button label="Zapisz" icon="check" onPress={save} loading={saving} />
          {category && <Button label="Usuń" icon="delete" variant="ghost" onPress={() => setConfirm(true)} />}
        </>
      )}
    >
      {confirm ? (
        <AppText muted>
          {teamCount
            ? `Razem z nią znikną drużyny (${teamCount}) i ich zawodnicy (${playersCountLabel(playerCount)}). Stroje wydane tym zawodnikom zostaną na liście wydanych.`
            : 'Kategoria nie ma drużyn.'}
        </AppText>
      ) : (
        <>
          <TextField label="Nazwa" placeholder="np. Młodziki, Szkoła podstawowa 4–6" value={name} onChangeText={setName} maxLength={80} />
          <View style={styles.row}>
            <TextField containerStyle={styles.flex} label="Rocznik od" placeholder="np. 2013" value={from}
              onChangeText={setFrom} keyboardType="number-pad" maxLength={4} />
            <TextField containerStyle={styles.flex} label="Rocznik do" placeholder="np. 2015" value={to}
              onChangeText={setTo} keyboardType="number-pad" maxLength={4} />
          </View>
          <AppText variant="small" muted>
            Zawodnik spoza zakresu dostanie ostrzeżenie, ale można go dopisać. Zakres poprawiasz raz w roku.
          </AppText>
        </>
      )}
    </Sheet>
  )
}

// ───────────── Drużyna ─────────────

export function TeamSheet({
  visible, team, categoryId, categories, parishId, playerCount, onClose, onSaved, onDeleted,
}: {
  visible: boolean
  team: TournamentTeam | null
  /** kategoria dla nowej drużyny */
  categoryId: string | null
  categories: TournamentCategory[]
  parishId: string
  playerCount: number
  onClose: () => void
  onSaved: () => void
  onDeleted?: () => void
}) {
  const [name, setName] = useState('')
  const [cat, setCat] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    if (!visible) return
    setName(team?.name ?? '')
    setCat(team?.category_id ?? categoryId)
    setConfirm(false)
  }, [visible, team, categoryId])

  const save = async () => {
    if (!name.trim()) { Toast.show({ type: 'error', text1: 'Podaj nazwę drużyny' }); return }
    if (!cat) { Toast.show({ type: 'error', text1: 'Wybierz kategorię' }); return }
    const row = { name: name.trim(), category_id: cat }
    setSaving(true)
    const { error } = team
      ? await supabase.from('tournament_teams').update(row).eq('id', team.id)
      : await supabase.from('tournament_teams').insert({ ...row, parish_id: parishId })
    setSaving(false)
    if (error) { fail('Nie zapisano', error); return }
    Toast.show({ type: 'success', text1: team ? 'Zapisano drużynę' : 'Dodano drużynę' })
    onSaved(); onClose()
  }

  const remove = async () => {
    if (!team) return
    setSaving(true)
    const { error } = await supabase.from('tournament_teams').delete().eq('id', team.id)
    setSaving(false)
    if (error) { fail('Nie usunięto', error); return }
    Toast.show({ type: 'success', text1: 'Usunięto drużynę' })
    onSaved(); onClose(); onDeleted?.()
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      eyebrow="Drużyna"
      title={confirm ? 'Usunąć drużynę?' : team ? team.name : 'Nowa drużyna'}
      footer={confirm ? (
        <>
          <Button label="Usuń drużynę" variant="danger" onPress={remove} loading={saving} />
          <Button label="Wróć" variant="secondary" onPress={() => setConfirm(false)} />
        </>
      ) : (
        <>
          <Button label="Zapisz" icon="check" onPress={save} loading={saving} />
          {team && <Button label="Usuń" icon="delete" variant="ghost" onPress={() => setConfirm(true)} />}
        </>
      )}
    >
      {confirm ? (
        <AppText muted>
          {playerCount
            ? `Razem z nią z kadry znikną jej zawodnicy (${playersCountLabel(playerCount)}). Wydane im stroje zostaną na liście wydanych.`
            : 'Drużyna nie ma zawodników.'}
        </AppText>
      ) : (
        <>
          <TextField label="Nazwa" placeholder="np. Drużyna I, Młodsi A" value={name} onChangeText={setName} maxLength={80} />
          {categories.length > 1 && (
            <>
              <AppText variant="label" muted>Kategoria</AppText>
              <View style={styles.chips}>
                {categories.map(k => <Chip key={k.id} label={k.name} selected={cat === k.id} onPress={() => setCat(k.id)} />)}
              </View>
            </>
          )}
        </>
      )}
    </Sheet>
  )
}

// ───────────── Zawodnik (edycja, przeniesienie, usunięcie) ─────────────

export function PlayerSheet({
  visible, player, categories, teams, kits, onClose, onSaved,
}: {
  visible: boolean
  player: TournamentPlayer | null
  categories: TournamentCategory[]
  teams: TournamentTeam[]
  /** stroje — ramka „Strój” i ostrzeżenie przy usuwaniu */
  kits?: KitsApi
  onClose: () => void
  onSaved: () => void
}) {
  const { colors: c } = useTheme()
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [rocznik, setRocznik] = useState('')
  const [notes, setNotes] = useState('')
  const [teamId, setTeamId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    if (!visible || !player) return
    setFirst(player.first_name ?? '')
    setLast(player.last_name ?? '')
    setRocznik(player.rocznik?.toString() ?? '')
    setNotes(player.notes ?? '')
    setTeamId(player.team_id)
    setConfirm(false)
  }, [visible, player])

  if (!player) return null
  const external = isExternal(player)
  const catName = (t: TournamentTeam) => categories.find(k => k.id === t.category_id)?.name ?? ''
  const curKitAsg = kits?.currentByPlayer[player.id]
  const curKit = curKitAsg ? kits!.kitById(curKitAsg.kit_id) : null

  const save = async () => {
    const row: Record<string, unknown> = { notes: notes.trim() || null, team_id: teamId }
    if (external) {
      if (!first.trim() || !last.trim()) { Toast.show({ type: 'error', text1: 'Podaj imię i nazwisko' }); return }
      const r = parseRocznik(rocznik)
      if (r.error) { Toast.show({ type: 'error', text1: r.error }); return }
      Object.assign(row, { first_name: first.trim(), last_name: last.trim(), rocznik: r.value })
    }
    setSaving(true)
    const { error } = await supabase.from('tournament_players').update(row).eq('id', player.id)
    setSaving(false)
    if (error) { fail('Nie zapisano', error); return }
    Toast.show({ type: 'success', text1: teamId !== player.team_id ? 'Przeniesiono zawodnika' : 'Zapisano' })
    onSaved(); onClose()
  }

  const remove = async () => {
    setSaving(true)
    const { error } = await supabase.from('tournament_players').delete().eq('id', player.id)
    setSaving(false)
    if (error) { fail('Nie usunięto', error); return }
    Toast.show({ type: 'success', text1: 'Usunięto z drużyny' })
    onSaved(); onClose()
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      eyebrow={external ? 'Zawodnik spoza aplikacji' : 'Ministrant z aplikacji'}
      title={confirm ? 'Usunąć z drużyny?' : playerName(player)}
      footer={confirm ? (
        <>
          <Button label="Usuń z drużyny" variant="danger" onPress={remove} loading={saving} />
          <Button label="Wróć" variant="secondary" onPress={() => setConfirm(false)} />
        </>
      ) : (
        <>
          <Button label="Zapisz" icon="check" onPress={save} loading={saving} />
          <Button label="Usuń z drużyny" icon="account-remove" variant="ghost" onPress={() => setConfirm(true)} />
        </>
      )}
    >
      {confirm ? (
        <AppText muted>
          {`${playerName(player)} zniknie z drużyny. Możesz go później dopisać do innej kategorii.${curKit
            ? ` Ma u siebie strój ${kitLabel(curKit)} — zostanie on na liście „Nie oddane”, dopóki nie oznaczysz go jako oddany. Lepiej najpierw odbierz strój.`
            : ''}`}
        </AppText>
      ) : (
        <>
          {external ? (
            <>
              <View style={styles.row}>
                <TextField containerStyle={styles.flex} label="Imię" value={first} onChangeText={setFirst} maxLength={60} />
                <TextField containerStyle={styles.flex} label="Nazwisko" value={last} onChangeText={setLast} maxLength={60} />
              </View>
              <TextField label="Rocznik" placeholder="np. 2014" value={rocznik} onChangeText={setRocznik}
                keyboardType="number-pad" maxLength={4} />
            </>
          ) : (
            <AppText variant="small" muted>
              {`Imię i rocznik pochodzą z profilu w aplikacji${playerRocznik(player) ? ` (rocznik ${playerRocznik(player)})` : ' — rocznik nieuzupełniony, popraw go w profilu członka'}.`}
            </AppText>
          )}
          <TextField label="Uwagi (opcjonalnie)" placeholder="np. bramkarz, kapitan" value={notes} onChangeText={setNotes} maxLength={300} />
          {kits && <PlayerKitBox player={player} api={kits} />}
          {teams.length > 1 && (
            <>
              <AppText variant="label" muted>Drużyna</AppText>
              <View style={styles.chips}>
                {teams.map(t => (
                  <Chip key={t.id} label={categories.length > 1 ? `${catName(t)} · ${t.name}` : t.name}
                    selected={teamId === t.id} onPress={() => setTeamId(t.id)} />
                ))}
              </View>
              {teamId !== player.team_id && (
                <View style={styles.row}>
                  <Icon name="information" size={16} color={c.subtext} />
                  <AppText variant="small" muted style={styles.flex}>Zapisz, żeby przenieść do wybranej drużyny.</AppText>
                </View>
              )}
            </>
          )}
        </>
      )}
    </Sheet>
  )
}

// ───────────── Dodawanie zawodnika ─────────────

type Mode = 'app' | 'external'

export function AddPlayerSheet({
  visible, team, category, parishId, allPlayers, teams, onClose, onSaved,
}: {
  visible: boolean
  team: TournamentTeam
  category: TournamentCategory | null
  parishId: string
  /** wszyscy zawodnicy parafii — kto już gra w innej drużynie */
  allPlayers: TournamentPlayer[]
  teams: TournamentTeam[]
  onClose: () => void
  onSaved: () => void
}) {
  const { colors: c } = useTheme()
  const [mode, setMode] = useState<Mode>('app')
  const [search, setSearch] = useState('')
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [rocznik, setRocznik] = useState('')
  const [saving, setSaving] = useState(false)
  /** ministrant z innej drużyny — czeka na potwierdzenie przeniesienia */
  const [moving, setMoving] = useState<{ playerId: string; name: string; from: string } | null>(null)
  const { members, loading } = useParishMinistrants(visible)

  useEffect(() => {
    if (!visible) return
    setMode('app'); setSearch(''); setFirst(''); setLast(''); setRocznik(''); setMoving(null)
  }, [visible])

  const byProfile = useMemo(
    () => Object.fromEntries(allPlayers.filter(p => p.profile_id).map(p => [p.profile_id!, p])),
    [allPlayers],
  )
  const teamName = (id: string) => teams.find(t => t.id === id)?.name ?? 'inna drużyna'
  const q = search.trim().toLowerCase()
  const list = members
    .filter(m => byProfile[m.id]?.team_id !== team.id)
    .filter(m => !q || (m.full_name ?? '').toLowerCase().includes(q))

  const addMember = async (m: { id: string; full_name: string | null }) => {
    const existing = byProfile[m.id]
    if (existing) { setMoving({ playerId: existing.id, name: m.full_name ?? 'Ministrant', from: teamName(existing.team_id) }); return }
    setSaving(true)
    const { error } = await supabase.from('tournament_players').insert({ parish_id: parishId, team_id: team.id, profile_id: m.id })
    setSaving(false)
    if (error) { fail('Nie dodano', error); return }
    Toast.show({ type: 'success', text1: `Dodano: ${m.full_name ?? 'ministrant'}` })
    onSaved()
  }

  const confirmMove = async () => {
    if (!moving) return
    setSaving(true)
    const { error } = await supabase.from('tournament_players').update({ team_id: team.id }).eq('id', moving.playerId)
    setSaving(false)
    if (error) { fail('Nie przeniesiono', error); return }
    Toast.show({ type: 'success', text1: `Przeniesiono: ${moving.name}` })
    setMoving(null)
    onSaved()
  }

  const addExternal = async () => {
    if (!first.trim() || !last.trim()) { Toast.show({ type: 'error', text1: 'Podaj imię i nazwisko' }); return }
    const r = parseRocznik(rocznik)
    if (r.error) { Toast.show({ type: 'error', text1: r.error }); return }
    setSaving(true)
    const { error } = await supabase.from('tournament_players').insert({
      parish_id: parishId, team_id: team.id, first_name: first.trim(), last_name: last.trim(), rocznik: r.value,
    })
    setSaving(false)
    if (error) { fail('Nie dodano', error); return }
    Toast.show({ type: 'success', text1: `Dodano: ${first.trim()} ${last.trim()}` })
    setFirst(''); setLast(''); setRocznik('')
    onSaved()
  }

  const footer = moving ? (
    <>
      <Button label="Przenieś do tej drużyny" onPress={confirmMove} loading={saving} />
      <Button label="Wróć" variant="secondary" onPress={() => setMoving(null)} />
    </>
  ) : mode === 'external' ? (
    <Button label="Dodaj do drużyny" icon="account-plus" onPress={addExternal} loading={saving} />
  ) : (
    <Button label="Gotowe" variant="secondary" onPress={onClose} />
  )

  return (
    <Sheet visible={visible} onClose={onClose} eyebrow={team.name}
      title={moving ? 'Przenieść zawodnika?' : 'Dodaj zawodnika'} footer={footer}>
      {moving ? (
        <AppText muted>{`${moving.name} gra teraz w drużynie „${moving.from}”. Ministrant może być tylko w jednej drużynie — przenieść go do „${team.name}”?`}</AppText>
      ) : (
        <>
          <Segmented<Mode>
            options={[{ value: 'app', label: 'Z aplikacji' }, { value: 'external', label: 'Spoza aplikacji' }]}
            value={mode}
            onChange={setMode}
          />
          {mode === 'app' ? (
            <>
              <TextField placeholder="Szukaj ministranta…" value={search} onChangeText={setSearch} autoCorrect={false} />
              {category && <AppText variant="small" muted>{`Kategoria: ${rocznikRangeLabel(category)}`}</AppText>}
              {loading ? <AppText muted>Wczytywanie…</AppText> : list.length === 0 ? (
                <AppText muted>{q ? 'Nikt nie pasuje do wyszukiwania.' : 'Wszyscy ministranci są już w tej drużynie.'}</AppText>
              ) : list.map(m => {
                const other = byProfile[m.id]
                return (
                  <Pressable key={m.id} accessibilityRole="button" disabled={saving} onPress={() => addMember(m)}
                    style={({ pressed }) => [styles.member, { borderColor: c.borderLight, opacity: pressed ? 0.6 : 1 }]}>
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong">{m.full_name ?? 'Ministrant'}</AppText>
                      <AppText variant="small" muted>
                        {[m.rocznik ? `rocznik ${m.rocznik}` : 'brak rocznika', other ? `teraz: ${teamName(other.team_id)}` : null].filter(Boolean).join(' · ')}
                      </AppText>
                    </View>
                    <RocznikBadge rocznik={m.rocznik} category={category} />
                    <Icon name={other ? 'swap-horizontal' : 'plus-circle'} size={22} color={c.primary} />
                  </Pressable>
                )
              })}
            </>
          ) : (
            <>
              <AppText variant="small" muted>
                Dla osób bez konta w aplikacji. Zapisujemy tylko imię, nazwisko i rocznik.
              </AppText>
              <View style={styles.row}>
                <TextField containerStyle={styles.flex} label="Imię" value={first} onChangeText={setFirst} maxLength={60} />
                <TextField containerStyle={styles.flex} label="Nazwisko" value={last} onChangeText={setLast} maxLength={60} />
              </View>
              <TextField label="Rocznik" placeholder="np. 2014" value={rocznik} onChangeText={setRocznik}
                keyboardType="number-pad" maxLength={4}
                hint={rocznikStatus(parseRocznik(rocznik).value, category) === 'outside' ? 'Rocznik poza kategorią — dopiszemy z ostrzeżeniem' : undefined}
                hintTone="danger" />
            </>
          )}
        </>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  mid: { alignSelf: 'center' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1 },
})
