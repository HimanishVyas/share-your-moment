import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import type { MomentCard } from '../lib/api';
import { MEDIA_GRADIENT, MEDIA_ICON, MEDIA_LABELS } from '../lib/media';
import { Avatar, Button, colors, Icon, LivePill, st, timeAgo } from './ui';

const hueOf = (id: string | null) => (id ? parseInt(id.replace(/-/g, '').slice(0, 6), 16) % 12 : 0);

export function where(m: MomentCard) {
  return m.mode === 'followers' ? 'For followers' : (m.distance ?? 'Nearby');
}

/** A round "story" bubble for a live Moment, in the row at the top of Home. */
export function StoryBubble({ m, onPress, busy }: { m: MomentCard; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Join ${m.title}`} style={{ width: 76, alignItems: 'center', gap: 4, opacity: busy ? 0.5 : 1 }}>
      <Avatar name={m.broadcaster.name} hue={hueOf(m.broadcaster.id)} anonymous={m.broadcaster.anonymous} size={62} ring live />
      <Text numberOfLines={1} style={{ fontSize: 12, color: colors.text, maxWidth: 74 }}>
        {m.broadcaster.anonymous ? m.broadcaster.name.split(' ').slice(0, 2).join(' ') : m.broadcaster.name}
      </Text>
    </Pressable>
  );
}

export function NewStoryBubble({ name, hue }: { name: string; hue: number }) {
  return (
    <Pressable onPress={() => router.push('/go-live')} accessibilityRole="button" accessibilityLabel="Start a Moment" style={{ width: 76, alignItems: 'center', gap: 4 }}>
      <View>
        <View style={{ padding: 4 }}>
          <Avatar name={name} hue={hue} size={62} />
        </View>
        <View style={{ position: 'absolute', right: 2, bottom: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.brand, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="add" size={15} color="#fff" />
        </View>
      </View>
      <Text style={{ fontSize: 12, color: colors.muted }}>Your Moment</Text>
    </Pressable>
  );
}

/** A full-width feed post for a live Moment. */
export function MomentPost({ m, onJoin, busy }: { m: MomentCard; onJoin: () => void; busy?: boolean }) {
  const openProfile = m.broadcaster.id ? () => router.push(`/person/${m.broadcaster.id}`) : undefined;
  return (
    <View style={{ marginBottom: 18 }}>
      <View style={[st.between, { paddingHorizontal: 12, paddingVertical: 10 }]}>
        <Pressable onPress={openProfile} disabled={!openProfile} style={st.row}>
          <Avatar name={m.broadcaster.name} hue={hueOf(m.broadcaster.id)} anonymous={m.broadcaster.anonymous} size={34} ring />
          <View>
            <Text style={[st.body, st.bold]}>{m.broadcaster.name}</Text>
            <Text style={st.muted}>
              {where(m)} · started {timeAgo(m.startedAt)}
            </Text>
          </View>
        </Pressable>
        {m.broadcaster.anonymous ? <Icon name="eye-off-outline" size={18} color={colors.muted} /> : null}
      </View>
      <Pressable onPress={onJoin} accessibilityRole="button" accessibilityLabel={`Join ${m.title}`}>
        <LinearGradient colors={MEDIA_GRADIENT[m.media]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ aspectRatio: 4 / 5, maxHeight: 460, width: '100%', justifyContent: 'space-between', padding: 14 }}>
          <LivePill count={m.participantCount} />
          <View style={{ alignItems: 'center', gap: 10 }}>
            <View style={{ width: 92, height: 92, borderRadius: 46, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={MEDIA_ICON[m.media]} size={44} color="#fff" />
            </View>
            <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600', opacity: 0.85 }}>{m.media === 'radio' ? 'Personal radio · on air' : `${MEDIA_LABELS[m.media]} · live now`}</Text>
          </View>
          <View style={{ gap: 6 }}>
            {m.nowPlaying ? (
              <View style={[st.row, { backgroundColor: 'rgba(0,0,0,0.35)', alignSelf: 'flex-start', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5, maxWidth: '100%' }]}>
                <Icon name="musical-notes" size={14} color="#fff" />
                <Text numberOfLines={1} style={{ color: '#fff', fontWeight: '700', fontSize: 13, flexShrink: 1 }}>
                  {m.nowPlaying.title}
                </Text>
              </View>
            ) : null}
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800' }} numberOfLines={2}>
              {m.title}
            </Text>
          </View>
        </LinearGradient>
      </Pressable>
      <View style={{ paddingHorizontal: 12, paddingTop: 10 }}>
        <Button title={busy ? 'Joining…' : 'Join Moment'} icon="radio-outline" onPress={onJoin} busy={busy} />
      </View>
    </View>
  );
}

/** A grid tile, for the Nearby tab. */
export function MomentTile({ m, onPress }: { m: MomentCard; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ width: '50%', padding: 1 }} accessibilityRole="button" accessibilityLabel={`Join ${m.title}`}>
      <LinearGradient colors={MEDIA_GRADIENT[m.media]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ aspectRatio: 3 / 4, padding: 10, justifyContent: 'space-between' }}>
        <View style={st.between}>
          <LivePill />
          <Icon name={MEDIA_ICON[m.media]} size={18} color="#fff" />
        </View>
        <View style={{ gap: 4 }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }} numberOfLines={2}>
            {m.title}
          </Text>
          <Text style={{ color: '#fff', opacity: 0.85, fontSize: 12 }} numberOfLines={1}>
            {m.broadcaster.name} · {where(m)}
          </Text>
          <View style={st.row}>
            <Icon name="people" size={13} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 12 }}>{m.participantCount} joined</Text>
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}
