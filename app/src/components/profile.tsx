import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { fileUrl, type ArchiveItem, type Profile } from '../lib/api';
import { Avatar, colors, duration, Icon, RING, st } from './ui';

function Stat({ n, label, onPress }: { n: number; label: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ alignItems: 'center', flex: 1 }} accessibilityRole={onPress ? 'button' : undefined}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{n}</Text>
      <Text style={{ fontSize: 13, color: colors.text }}>{label}</Text>
    </Pressable>
  );
}

/** Avatar, counts, name and bio. Used for your own profile and other people's. */
export function ProfileHeader({ p, own, children }: { p: Profile; own?: boolean; children?: ReactNode }) {
  const live = !!p.live;
  return (
    <View style={{ paddingHorizontal: 14, paddingTop: 8, gap: 12 }}>
      <View style={[st.row, { gap: 18 }]}>
        <Avatar name={p.name} hue={p.avatarHue} size={84} ring={live} live={live} />
        <View style={[st.row, { flex: 1 }]}>
          <Stat n={p.moments} label="Moments" />
          <Stat n={p.followers} label="Followers" onPress={own ? () => router.push('/people?tab=followers') : undefined} />
          <Stat n={p.following} label="Following" onPress={own ? () => router.push('/people?tab=following') : undefined} />
        </View>
      </View>
      <View style={{ gap: 2 }}>
        <Text style={[st.body, st.bold]}>{p.name}</Text>
        {p.bio ? <Text style={st.body}>{p.bio}</Text> : own ? <Text style={st.muted}>Add a bio so people know who they're connecting with.</Text> : null}
        {p.followsYou ? <Text style={[st.muted, { marginTop: 2 }]}>Follows you</Text> : null}
      </View>
      {children}
    </View>
  );
}

const daysLabel = (d: number) => (d <= 1 ? 'Last day' : `${d}d left`);

/** One square in the private archive grid. */
export function ArchiveTile({ item, onPress }: { item: ArchiveItem; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ width: '33.333%', padding: 1 }} accessibilityRole="button" accessibilityLabel={`Kept from ${item.moment.title}`}>
      <View style={{ aspectRatio: 1, backgroundColor: colors.soft, overflow: 'hidden' }}>
        {item.kind === 'photo' && item.url ? (
          <Image source={{ uri: fileUrl(item.url) }} style={{ width: '100%', height: '100%' }} />
        ) : (
          <LinearGradient colors={RING} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, padding: 8, justifyContent: 'space-between' }}>
            <Icon name="sparkles" size={18} color="#fff" />
            <View>
              <Text numberOfLines={2} style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>
                {item.moment.title}
              </Text>
              <Text style={{ color: '#fff', fontSize: 11, opacity: 0.9 }}>
                {duration(item.durationS)} · {item.peakListeners} joined
              </Text>
            </View>
          </LinearGradient>
        )}
        <View style={{ position: 'absolute', top: 5, right: 5, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2, flexDirection: 'row', gap: 3, alignItems: 'center' }}>
          <Icon name="time-outline" size={10} color="#fff" />
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{daysLabel(item.daysLeft)}</Text>
        </View>
      </View>
    </Pressable>
  );
}
