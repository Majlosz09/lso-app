import { useEffect, useState } from 'react'
import { SeasonArchive } from '../../components/points/SeasonArchive'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'

export default function ParentPointSeasons() {
  const profile = useAuthStore(s => s.profile)
  const [kids, setKids] = useState<string[]>([])
  useEffect(() => {
    if (!profile?.id) return
    supabase.from('profiles').select('id').eq('parent_id', profile.id)
      .then(({ data }) => setKids((data ?? []).map((k: any) => k.id)))
  }, [profile?.id])
  return <SeasonArchive parishId={profile?.parish_id} highlight={kids} backHref="/(parent)/(parent-tabs)/points" />
}
