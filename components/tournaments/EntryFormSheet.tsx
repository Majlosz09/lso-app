import { useEffect, useState } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import Toast from 'react-native-toast-message'
import * as Print from 'expo-print'
import * as FileSystem from 'expo-file-system/legacy' // SDK 54+: stare API tylko z /legacy
import { useTheme } from '../../lib/ThemeContext'
import { shareFile } from '../../lib/export'
import { buildXlsx, toBase64 } from '../../lib/xlsx'
import { buildEntryForm, buildEntryFormHtml, buildEntryFormSheets, entryFormFileName } from '../../lib/tournamentEntryForm'
import { KitAssignment, TournamentKit } from '../../lib/tournamentKits'
import {
  goingCount, Tournament, TournamentCategory, TournamentLineup, TournamentPlayer, TournamentTeam,
} from '../../lib/tournaments'
import { AppText, Button, Icon, Sheet } from '../ui'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function downloadWeb(content: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/** Plik w cache pod czytelną nazwą (zastępuje poprzedni o tej samej nazwie). */
async function toCache(from: string | null, name: string, base64?: string): Promise<string> {
  const uri = (FileSystem.cacheDirectory ?? '') + name
  await FileSystem.deleteAsync(uri, { idempotent: true })
  if (base64 !== undefined) await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 })
  else if (from) await FileSystem.moveAsync({ from, to: uri })
  return uri
}

/** „Lista zgłoszeniowa”: wybór drużyn → wydruk/PDF albo Excel. Wzór listy: lib/tournamentEntryForm.ts. */
export function EntryFormSheet({ visible, onClose, tournament, parish, teams, categories, players, lineup, kits, assignments }: {
  visible: boolean
  onClose: () => void
  tournament: Tournament
  parish: string
  /** zgłoszone drużyny, w kolejności z ekranu */
  teams: TournamentTeam[]
  categories: TournamentCategory[]
  players: TournamentPlayer[]
  lineup: TournamentLineup[]
  kits: TournamentKit[]
  assignments: KitAssignment[]
}) {
  const { colors: c } = useTheme()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<'pdf' | 'xlsx' | null>(null)
  // przy otwarciu zaznaczone wszystkie zgłoszone drużyny
  useEffect(() => { if (visible) setPicked(new Set(teams.map(t => t.id))) }, [visible])

  const chosen = teams.filter(t => picked.has(t.id))
  const form = () => buildEntryForm({ tournament, parish, teams: chosen, categories, players, lineup, kits, assignments })
  const toggle = (id: string) => setPicked(s => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })

  const printPdf = async () => {
    const f = form()
    const html = buildEntryFormHtml(f)
    if (Platform.OS === 'web') {
      const win = window.open('', '_blank')
      if (!win) { Toast.show({ type: 'error', text1: 'Przeglądarka zablokowała okno', text2: 'Zezwól na wyskakujące okna dla tej strony.' }); return }
      const bar = '<div class="no-print" style="position:sticky;top:0;background:#0B2E5C;padding:10px 16px;display:flex;justify-content:space-between;align-items:center;margin:0 0 12px;border-radius:8px"><span style="color:#fff;font-weight:600;font-family:Arial">Podgląd listy</span><button onclick="window.print()" style="background:#fff;color:#0B2E5C;border:none;padding:7px 16px;border-radius:6px;font-weight:700;cursor:pointer">🖨 Drukuj / Zapisz PDF</button></div><style>@media print{.no-print{display:none!important}}</style>'
      win.document.open()
      win.document.write(html.replace('<body>', '<body>' + bar))
      win.document.close()
      onClose()
      return
    }
    setBusy('pdf')
    try {
      const { uri } = await Print.printToFileAsync({ html })
      await shareFile(await toCache(uri, entryFormFileName(f, 'pdf')))
      onClose()
    } catch (e: any) {
      Toast.show({ type: 'error', text1: 'Nie udało się przygotować PDF', text2: e?.message })
    } finally {
      setBusy(null)
    }
  }

  const excel = async () => {
    const f = form()
    const bytes = buildXlsx(buildEntryFormSheets(f))
    const name = entryFormFileName(f, 'xlsx')
    if (Platform.OS === 'web') { downloadWeb(bytes as BlobPart, XLSX_TYPE, name); onClose(); return }
    setBusy('xlsx')
    try {
      await shareFile(await toCache(null, name, toBase64(bytes)))
      onClose()
    } catch (e: any) {
      Toast.show({ type: 'error', text1: 'Nie udało się przygotować pliku', text2: e?.message })
    } finally {
      setBusy(null)
    }
  }

  const none = chosen.length === 0
  return (
    <Sheet visible={visible} onClose={onClose} eyebrow={tournament.name} title="Lista zgłoszeniowa"
      footer={
        <View style={styles.footer}>
          <Button label={Platform.OS === 'web' ? 'Drukuj / PDF' : 'Zapisz PDF'} icon="printer" style={styles.grow}
            onPress={printPdf} loading={busy === 'pdf'} disabled={none || !!busy} />
          <Button label="Excel" icon="file-excel" variant="secondary" style={styles.grow}
            onPress={excel} loading={busy === 'xlsx'} disabled={none || !!busy} />
        </View>
      }>
      <AppText variant="small" muted>
        Wstępny wzór: każda drużyna na osobnej stronie — zaznaczeni zawodnicy z rocznikiem i numerem stroju, miejsce na opiekuna i podpis księdza.
      </AppText>
      {teams.length === 0 && <AppText muted>Najpierw zgłoś drużyny do turnieju.</AppText>}
      {teams.map(team => {
        const on = picked.has(team.id)
        const team_players = players.filter(p => p.team_id === team.id)
        const n = goingCount(team_players.map(p => p.id), lineup)
        return (
          <Pressable key={team.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={team.name}
            onPress={() => toggle(team.id)}
            style={({ pressed, hovered }: any) => [styles.row, { borderColor: c.borderLight }, (pressed || hovered) && { backgroundColor: c.highlight }]}>
            <Icon name={on ? 'checkbox-marked' : 'checkbox-blank-outline'} filled size={24} color={on ? c.primary : c.iconMuted} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{team.name}</AppText>
              <AppText variant="small" muted>{n ? `na liście: ${n}` : 'nikt nie jest zaznaczony — lista będzie pusta'}</AppText>
            </View>
          </Pressable>
        )
      })}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grow: { flexGrow: 1, minWidth: 140 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderRadius: 12, cursor: 'pointer' } as any,
})
