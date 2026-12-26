import { SeasonArchive } from '../../components/points/SeasonArchive'
import { useAuthStore } from '../../stores/authStore'

export default function AdminPointSeasons() {
  const profile = useAuthStore(s => s.profile)
  const full = profile?.role === 'admin' || !!profile?.is_admin
  return <SeasonArchive parishId={profile?.parish_id} canReopen={full} header={false} backHref="/(admin)/(admin-tabs)/points" />
}
