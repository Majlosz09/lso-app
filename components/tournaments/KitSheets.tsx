// Stroje turniejowe: dodawanie kompletów, karta kompletu (wydanie / oddanie / zgubienie / historia)
// i ramka „Strój” w karcie zawodnika. Potwierdzenia w tym samym arkuszu (bez okna na oknie).
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Toast from 'react-native-toast-message'
import { useTheme } from '../../lib/ThemeContext'
import { dayMonth } from '../../lib/dates'
import { AppText, Badge, Button, Chip, Icon, Sheet, TextField } from '../ui'
import { KitsApi } from '../../hooks/useTournamentKits'
import {
  KitAssignment, kitLabel, kitsCountLabel, kitState, parseKitNumbers, TournamentKit,
} from '../../lib/tournamentKits'
import { playerName, TournamentCategory, TournamentPlayer, TournamentTeam } from '../../lib/tournaments'

const fail = (text1: string, e: { message: string } | null) => {
  if (e) Toast.show({ type: 'error', text1, text2: e.message })
  return !!e
}

/** Znaczek stanu kompletu. */
export function KitStateBadge({ kit, current }: { kit: TournamentKit; current: KitAssignment | undefined }) {
  const s = kitState(kit, current)
  if (s === 'out') return <Badge label="u zawodnika" tone="gold" style={styles.mid} />
  if (s === 'retired') return <Badge label="wycofany" tone="muted" style={styles.mid} />
  return <Badge label="wolny" tone="success" style={styles.mid} />
}

const statusText: Record<KitAssignment['status'], string> = { out: 'ma u siebie', returned: 'oddał', lost: 'zgubiony' }

// ───────────── Dodawanie kompletów ─────────────

export function AddKitsSheet({ visible, api, onClose }: { visible: boolean; api: KitsApi; onClose: () => void }) {
  const [setName, setSetName] = useState('')
  const [numbers, setNumbers] = useState('')
  const [size, setSize] = useState('')
  const [saving, setSaving] = useState(false)
  const sets = [...new Set(api.kits.map(k => k.set_name).filter(Boolean))]

  useEffect(() => { if (visible) { setNumbers(''); setSize('') } }, [visible])

  const parsed = parseKitNumbers(numbers)
  const save = async () => {
    if (parsed.error) { Toast.show({ type: 'error', text1: parsed.error }); return }
    setSaving(true)
    const r = await api.addKits(setName.trim(), parsed.numbers, size.trim() || null)
    setSaving(false)
    if (fail('Nie dodano', r.error)) return
    Toast.show({
      type: 'success',
      text1: r.added ? `Dodano ${kitsCountLabel(r.added)}` : 'Nic nie dodano',
      text2: r.skipped ? `Pominięte (już są): ${r.skipped}` : undefined,
    })
    if (r.added) onClose()
  }

  return (
    <Sheet visible={visible} onClose={onClose} eyebrow="Stroje" title="Dodaj stroje"
      footer={<Button label={parsed.numbers.length > 1 ? `Dodaj ${kitsCountLabel(parsed.numbers.length)}` : 'Dodaj'} icon="plus" onPress={save} loading={saving} />}>
      <TextField label="Numery" placeholder="np. 1-15 albo 3, 7, 10" value={numbers} onChangeText={setNumbers}
        autoCorrect={false} hint={numbers.trim() && parsed.error ? parsed.error : 'Jeden numer, zakres albo lista po przecinku.'}
        hintTone={numbers.trim() && parsed.error ? 'danger' : 'muted'} />
      <TextField label="Komplet / kolor (opcjonalnie)" placeholder="np. białe, wyjazdowe" value={setName} onChangeText={setSetName} maxLength={40} />
      {sets.length > 0 && (
        <View style={styles.chips}>
          {sets.map(s => <Chip key={s} label={s} selected={setName === s} onPress={() => setSetName(s)} />)}
        </View>
      )}
      <TextField label="Rozmiar (opcjonalnie, dla wszystkich)" placeholder="np. M, 152" value={size} onChangeText={setSize} maxLength={20} />
    </Sheet>
  )
}

// ───────────── Karta kompletu ─────────────

type RosterLite = { players: TournamentPlayer[]; teams: TournamentTeam[]; categories: TournamentCategory[] }

export function KitSheet({
  visible, kit, api, roster, onClose,
}: { visible: boolean; kit: TournamentKit | null; api: KitsApi; roster: RosterLite; onClose: () => void }) {
  const { colors: c } = useTheme()
  const [mode, setMode] = useState<'view' | 'issue' | 'lost' | 'delete'>('view')
  const [size, setSize] = useState('')
  const [notes, setNotes] = useState('')
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!visible || !kit) return
    setMode('view'); setSearch('')
    setSize(kit.size ?? ''); setNotes(kit.notes ?? '')
  }, [visible, kit?.id])

  if (!kit) return null
  const current = api.currentByKit[kit.id]
  const state = kitState(kit, current)
  const history = api.historyOf(kit.id)
  const teamName = (id: string) => roster.teams.find(t => t.id === id)?.name ?? ''

  const run = async (fn: () => Promise<{ message: string } | null>, ok: string, close = false) => {
    setSaving(true)
    const e = await fn()
    setSaving(false)
    if (fail('Nie zapisano', e)) return
    Toast.show({ type: 'success', text1: ok })
    if (close) onClose(); else setMode('view')
  }

  const saveDetails = () => run(() => api.updateKit(kit.id, { size: size.trim() || null, notes: notes.trim() || null }), 'Zapisano')

  const q = search.trim().toLowerCase()
  const candidates = roster.players.filter(p => !q || playerName(p).toLowerCase().includes(q))

  let body
  let footer
  if (mode === 'issue') {
    body = (
      <>
        <TextField placeholder="Szukaj zawodnika…" value={search} onChangeText={setSearch} autoCorrect={false} />
        {candidates.length === 0 ? <AppText muted>{roster.players.length ? 'Nikt nie pasuje do wyszukiwania.' : 'Najpierw dodaj zawodników w drużynach.'}</AppText> : candidates.map(p => {
          const has = api.currentByPlayer[p.id]
          const hasKit = has ? api.kitById(has.kit_id) : null
          return (
            <Pressable key={p.id} accessibilityRole="button" disabled={!!has || saving}
              onPress={() => run(() => api.issue(kit.id, p.id), `Wydano ${kitLabel(kit)}: ${playerName(p)}`, true)}
              style={({ pressed }) => [styles.pick, { borderColor: c.borderLight, opacity: has ? 0.45 : pressed ? 0.6 : 1 }]}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{playerName(p)}</AppText>
                <AppText variant="small" muted>{[teamName(p.team_id), hasKit ? `ma już ${kitLabel(hasKit)}` : null].filter(Boolean).join(' · ')}</AppText>
              </View>
              {!has && <Icon name="tshirt-crew" size={22} color={c.primary} />}
            </Pressable>
          )
        })}
      </>
    )
    footer = <Button label="Wróć" variant="secondary" onPress={() => setMode('view')} />
  } else if (mode === 'lost') {
    body = <AppText muted>{`Komplet ${kitLabel(kit)} zostanie oznaczony jako zgubiony u: ${current?.player_name ?? '—'} i wycofany z użytku. Gdy się znajdzie, przywrócisz go jednym przyciskiem.`}</AppText>
    footer = (
      <>
        <Button label="Oznacz jako zgubiony" variant="danger" loading={saving} onPress={() => current && run(() => api.close(current, 'lost'), 'Oznaczono jako zgubiony')} />
        <Button label="Wróć" variant="secondary" onPress={() => setMode('view')} />
      </>
    )
  } else if (mode === 'delete') {
    body = <AppText muted>Komplet nie był nigdy wydany, więc zniknie bez śladu.</AppText>
    footer = (
      <>
        <Button label="Usuń komplet" variant="danger" loading={saving} onPress={() => run(() => api.removeKit(kit.id), 'Usunięto komplet', true)} />
        <Button label="Wróć" variant="secondary" onPress={() => setMode('view')} />
      </>
    )
  } else {
    body = (
      <>
        <View style={styles.state}>
          <KitStateBadge kit={kit} current={current} />
          <AppText variant="small" muted style={styles.flex}>
            {state === 'out' ? `${current!.player_name} · od ${dayMonth(current!.issued_at)}`
              : state === 'retired' ? 'Nie można go wydać, dopóki go nie przywrócisz.' : 'Leży w magazynie.'}
          </AppText>
        </View>
        {state === 'out' && (
          <View style={styles.row}>
            <Button compact label="Oddany" icon="check" style={styles.grow} loading={saving}
              onPress={() => run(() => api.close(current!, 'returned'), `Oddany: ${kitLabel(kit)}`)} />
            <Button compact label="Zgubiony" icon="alert-circle" variant="secondary" style={styles.grow} onPress={() => setMode('lost')} />
          </View>
        )}
        {state === 'free' && <Button compact label="Wydaj zawodnikowi" icon="tshirt-crew" onPress={() => setMode('issue')} />}
        {state === 'retired' && <Button compact label="Przywróć do użytku" icon="restore" variant="secondary" loading={saving}
          onPress={() => run(() => api.updateKit(kit.id, { active: true }), 'Przywrócono')} />}

        <View style={styles.row}>
          <TextField containerStyle={styles.flex} label="Rozmiar" placeholder="np. M" value={size} onChangeText={setSize} maxLength={20} />
          <TextField containerStyle={styles.flex2} label="Uwagi" placeholder="np. bez getrów" value={notes} onChangeText={setNotes} maxLength={300} />
        </View>

        <AppText variant="label" muted>Historia</AppText>
        {history.length === 0 ? <AppText variant="small" muted>Jeszcze nie był wydany.</AppText> : history.map(h => (
          <View key={h.id} style={[styles.hist, { borderColor: c.borderLight }]}>
            <AppText variant="bodyStrong" style={styles.flex}>{h.player_name || '—'}</AppText>
            <AppText variant="small" muted>
              {`${dayMonth(h.issued_at)}${h.returned_at ? ` – ${dayMonth(h.returned_at)}` : ''} · ${statusText[h.status]}`}
            </AppText>
          </View>
        ))}
      </>
    )
    footer = (
      <>
        <Button label="Zapisz" icon="check" onPress={saveDetails} loading={saving} />
        {state === 'free' && (history.length === 0
          ? <Button label="Usuń komplet" icon="delete" variant="ghost" onPress={() => setMode('delete')} />
          : <Button label="Wycofaj z użytku" icon="archive" variant="ghost" loading={saving}
              onPress={() => run(() => api.updateKit(kit.id, { active: false }), 'Wycofano')} />)}
      </>
    )
  }

  return (
    <Sheet visible={visible} onClose={onClose} eyebrow={kit.set_name || 'Strój'}
      title={mode === 'issue' ? `Komu wydać ${kitLabel(kit, false)}?` : mode === 'lost' ? 'Zgubiony?' : mode === 'delete' ? 'Usunąć komplet?' : `Strój ${kitLabel(kit, false)}`}
      footer={footer}>
      {body}
    </Sheet>
  )
}

// ───────────── Ramka „Strój” w karcie zawodnika ─────────────

export function PlayerKitBox({ player, api }: { player: TournamentPlayer; api: KitsApi }) {
  const { colors: c } = useTheme()
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmLost, setConfirmLost] = useState(false)
  useEffect(() => { setPicking(false); setConfirmLost(false) }, [player.id])
  const current = api.currentByPlayer[player.id]
  const kit = current ? api.kitById(current.kit_id) : null
  const free = api.kits.filter(k => k.active && !api.currentByKit[k.id])

  const act = async (fn: () => Promise<{ message: string } | null>, ok: string) => {
    setBusy(true)
    const e = await fn()
    setBusy(false)
    if (fail('Nie zapisano', e)) return
    Toast.show({ type: 'success', text1: ok })
    setPicking(false)
    setConfirmLost(false)
  }

  return (
    <View style={[styles.box, { borderColor: c.borderLight }]}>
      <AppText variant="label" muted>Strój</AppText>
      {current && kit ? (
        <>
          <AppText variant="bodyStrong">{`${kitLabel(kit)}${kit.size ? ` (${kit.size})` : ''} · od ${dayMonth(current.issued_at)}`}</AppText>
          {confirmLost ? (
            <>
              <AppText variant="small" muted>Strój zostanie oznaczony jako zgubiony i wycofany z użytku (przywrócisz go w „Stroje”).</AppText>
              <View style={styles.row}>
                <Button compact label="Tak, zgubiony" variant="danger" style={styles.grow} loading={busy}
                  onPress={() => act(() => api.close(current, 'lost'), 'Oznaczono jako zgubiony')} />
                <Button compact label="Wróć" variant="secondary" style={styles.grow} onPress={() => setConfirmLost(false)} />
              </View>
            </>
          ) : (
            <View style={styles.row}>
              <Button compact label="Oddany" icon="check" style={styles.grow} loading={busy}
                onPress={() => act(() => api.close(current, 'returned'), `Oddany: ${kitLabel(kit)}`)} />
              <Button compact label="Zgubiony" icon="alert-circle" variant="secondary" style={styles.grow}
                onPress={() => setConfirmLost(true)} />
            </View>
          )}
        </>
      ) : picking ? (
        free.length === 0 ? <AppText variant="small" muted>Brak wolnych strojów — dodasz je w „Stroje”.</AppText> : (
          <View style={styles.chips}>
            {free.map(k => (
              <Chip key={k.id} label={`${kitLabel(k)}${k.size ? ` (${k.size})` : ''}`}
                onPress={() => !busy && act(() => api.issue(k.id, player.id), `Wydano ${kitLabel(k)}`)} />
            ))}
          </View>
        )
      ) : (
        <View style={styles.row}>
          <AppText variant="small" muted style={styles.flex}>Nie ma stroju.</AppText>
          <Button compact label="Wydaj strój" icon="tshirt-crew" variant="secondary" onPress={() => setPicking(true)} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  mid: { alignSelf: 'center' },
  flex2: { flex: 2, minWidth: 0 },
  grow: { flexGrow: 1, minWidth: 120 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  state: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1 },
  hist: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1 },
  box: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
})
