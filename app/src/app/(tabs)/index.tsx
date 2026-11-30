import { router } from 'expo-router';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MomentPost, NewStoryBubble, StoryBubble } from '../../components/moments';
import { Button, colors, Empty, IconButton, st } from '../../components/ui';
import { useDiscover, useJoin } from '../../lib/discover';
import { useSession } from '../../lib/session';

/** Home: a row of live "stories" at the top, then a feed of live Moments you can join. */
export default function Home() {
  const { me, pending } = useSession();
  const { nearby, following, loading, loaded, noLocation, error, refresh } = useDiscover();
  const { join, joining, error: joinError } = useJoin();
  const all = [...following, ...nearby];

  return (
    <SafeAreaView style={st.screen} edges={['top']}>
      <View style={[st.between, { paddingHorizontal: 14, height: 50 }]}>
        <Text style={{ fontSize: 24, fontWeight: '900', letterSpacing: -0.6, color: colors.text }}>
          Share Your <Text style={{ color: colors.brand }}>Moment</Text>
        </Text>
        <View style={st.row}>
          <IconButton name="add-circle-outline" label="Start a Moment" onPress={() => router.push('/go-live')} />
          <IconButton name="heart-outline" label="Activity" badge={pending} onPress={() => router.navigate('/activity')} />
        </View>
      </View>

      <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, paddingVertical: 8, gap: 4 }}>
          {me ? <NewStoryBubble name={me.name} hue={me.avatarHue} /> : null}
          {all.map((m) => (
            <StoryBubble key={m.id} m={m} busy={joining === m.id} onPress={() => void join(m)} />
          ))}
        </ScrollView>
        <View style={st.divider} />

        {error || joinError ? <Text style={[st.error, { padding: 14 }]}>{joinError ?? error}</Text> : null}
        {noLocation ? (
          <Text style={[st.muted, { paddingHorizontal: 14, paddingTop: 10 }]}>Allow location to see Moments happening around you. Your exact location is never shown to anyone.</Text>
        ) : null}

        {all.length ? (
          <View style={{ paddingTop: 6 }}>
            {following.length ? <Text style={[st.label, { paddingHorizontal: 14, paddingTop: 8 }]}>FROM PEOPLE YOU FOLLOW</Text> : null}
            {following.map((m) => (
              <MomentPost key={m.id} m={m} busy={joining === m.id} onJoin={() => void join(m)} />
            ))}
            {nearby.length ? <Text style={[st.label, { paddingHorizontal: 14, paddingTop: 8 }]}>HAPPENING NEAR YOU</Text> : null}
            {nearby.map((m) => (
              <MomentPost key={m.id} m={m} busy={joining === m.id} onJoin={() => void join(m)} />
            ))}
          </View>
        ) : loaded ? (
          <Empty icon="radio-outline" title="Nobody's live right now" body="When someone near you, or someone you follow, starts a Moment, it shows up here. Pull down to refresh.">
            <Button title="Start a Moment" icon="add" onPress={() => router.push('/go-live')} style={{ marginTop: 8, alignSelf: 'stretch' }} />
          </Empty>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
