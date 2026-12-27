import { activeNavItem, equivalentRoute, isRootPath, NAV, navRoleFor, topbarTitle } from '../../lib/navigation'

describe('navigation', () => {
  it('menus per role match the handoff', () => {
    expect(NAV.member.map(i => i.label)).toEqual(['Pulpit', 'Grafik', 'Punkty', 'Czat', 'Ogłoszenia', 'Wiedza'])
    expect(NAV.admin.map(i => i.label)).toEqual([
      'Pulpit', 'Grafik', 'Członkowie', 'Zgłoszenia', 'Punkty', 'Statystyki', 'Ogłoszenia', 'Czat', 'Wiedza', 'Ustawienia parafii',
    ])
    expect(NAV.parent.map(i => i.label)).toEqual(['Dom', 'Dyżury dzieci', 'Punkty', 'Ogłoszenia', 'Czat'])
  })

  it('navRoleFor: parent > admin/admin-area > member', () => {
    expect(navRoleFor({ role: 'parent' }, true)).toBe('parent')
    expect(navRoleFor({ role: 'admin' }, false)).toBe('admin')
    expect(navRoleFor({ role: 'member' }, true)).toBe('admin') // ministrant z prawami admina w panelu
    expect(navRoleFor({ role: 'member' }, false)).toBe('member')
    expect(navRoleFor(null, false)).toBe('member')
  })

  it('highlights parent menu item for sub-pages', () => {
    expect(activeNavItem('admin', '/member-detail')?.key).toBe('members')
    expect(activeNavItem('admin', '/point-rules')?.key).toBe('settings')
    expect(activeNavItem('admin', '/wiedza')?.key).toBe('wiedza')
    // opiekun pod adresem /wiedza trafia do swojego widoku Wiedzy, nie na Pulpit
    expect(equivalentRoute('admin', '/wiedza')).toBe('/(admin)/wiedza')
    expect(equivalentRoute('member', '/wiedza')).toBe('/(tabs)/wiedza')
    expect(activeNavItem('member', '/chat/abc-123')?.key).toBe('chat')
    expect(activeNavItem('member', '/wiedza/szaty')?.key).toBe('wiedza')
    expect(activeNavItem('member', '/')?.key).toBe('home')
  })

  it('topbar titles', () => {
    expect(topbarTitle('admin', '/')).toBe('Pulpit opiekuna')
    expect(topbarTitle('parent', '/schedule')).toBe('Dyżury dzieci')
    expect(topbarTitle('member', '/schedule')).toBe('Grafik')
    expect(topbarTitle('admin', '/schedule-form')).toBe('Nowa służba')
    expect(topbarTitle('member', '/chat/xyz')).toBe('Czat')
  })

  it('root vs sub-page (back button)', () => {
    expect(isRootPath('admin', '/statistics')).toBe(true)
    expect(isRootPath('admin', '/member-detail')).toBe(false)
    expect(isRootPath('member', '/')).toBe(true)
  })
})

describe('opiekun, który jest też ministrantem', () => {
  const { isAdminMinistrant, navItemsFor, NAV } = require('../../lib/navigation')
  it('rozpoznaje role member + is_admin', () => {
    expect(isAdminMinistrant({ role: 'member', is_admin: true })).toBe(true)
    expect(isAdminMinistrant({ role: 'admin', is_admin: false })).toBe(false)
    expect(isAdminMinistrant({ role: 'member', is_admin: false })).toBe(false)
  })
  it('dokłada przełącznik widoku tylko jemu', () => {
    const me = { role: 'member', is_admin: true }
    expect(navItemsFor('member', me).at(-1).href).toBe('/(admin)/(admin-tabs)')
    expect(navItemsFor('admin', me).at(-1).href).toBe('/(tabs)')
    expect(navItemsFor('member', { role: 'member' })).toBe(NAV.member)
    expect(navItemsFor('admin', { role: 'admin' })).toBe(NAV.admin)
  })
})

describe('startViewTarget (opiekun-ministrant na starcie w panelu)', () => {
  const { startViewTarget } = require('../../lib/navigation')
  it('ostatnio w panelu → zostaje', () => {
    expect(startViewTarget('/', 'admin')).toBeNull()
    expect(startViewTarget('/points', 'admin')).toBeNull()
  })
  it('nowa karta / telefon: tylko „/” → pulpit ministranta', () => {
    expect(startViewTarget('/', null)).toBe('/(tabs)')
    expect(startViewTarget('/points', null)).toBeNull()
  })
  it('ostatnio w widoku ministranta → odpowiednik u ministranta', () => {
    expect(startViewTarget('/points', 'member')).toBe('/(tabs)/points')
    expect(startViewTarget('/', 'member')).toBe('/(tabs)')
  })
  it('adres tylko z panelu zostaje w panelu', () => {
    expect(startViewTarget('/members', 'member')).toBeNull()
  })
})
