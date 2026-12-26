import { SeasonArchive } from '../../components/points/SeasonArchive'
import { useAuthStore } from '../../stores/authStore'

export default function MemberPointSeasons() {
  const profile = useAuthStore(s => s.profile)
  return <SeasonArchive parishId={profile?.parish_id} highlight={profile?.id ? [profile.id] : []} backHref="/(tabs)/points" />
}
