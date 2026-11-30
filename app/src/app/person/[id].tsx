import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { ProfileHeader } from '../../components/profile';
import { Button, colors, Empty, Icon, st } from '../../components/ui';
import type { Profile } from '../../lib/api';
import { useJoin } from '../../lib/discover';
import { useSession } from '../../lib/session';

/**
 * Someone else's profile. You can't follow from here: following only happens when
 * they accept a connection request you sent from one of their Moments.
 */
export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, me } = useSession();
  const [p, setP] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const { join, joining, error: joinError } = useJoin();

  const refresh = useCallback(async () => {
    try {
      setP(await api.profile(id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, id]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const unfollow = async () => {
    setConfirm(false);
    await api.unfollow(id).catch(() => {});
    void refresh();
  };

  const own = me?.id === id;

  return (
    <ScrollView style={st.screen} refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />} contentContainerStyle={{ paddingBottom: 30 }}>
      <Stack.Screen options={{ title: p?.handle ?? '' }} />
      {error ? <Text style={[st.error, { padding: 14 }]}>{error}</Text> : null}
      {p ? (
        <ProfileHeader p={p} own={own}>
          {own ? null : p.live ? (
            <Button title={joining ? 'Joining…' : `Watch live: ${p.live.title}`} icon="radio" busy={!!joining} onPress={() => p.live && void join(p.live)} />
          ) : null}
          {!own && p.youFollow ? (
            confirm ? (
              <View style={st.row}>
                <Button title="Unfollow" kind="danger" small onPress={() => void unfollow()} style={{ flex: 1 }} />
                <Button title="Cancel" kind="secondary" small onPress={() => setConfirm(false)} style={{ flex: 1 }} />
              </View>
            ) : (
              <Button title="Following" kind="secondary" small icon="chevron-down" onPress={() => setConfirm(true)} />
            )
          ) : null}
          {joinError ? <Text style={st.error}>{joinError}</Text> : null}
        </ProfileHeader>
      ) : null}

      {p && !own ? (
        <View style={{ marginTop: 18, borderTopWidth: 1, borderTopColor: colors.line }}>
          {p.youFollow ? (
            <Empty
              icon="radio-outline"
              title={p.live ? `${p.name} is live now` : 'No live Moment right now'}
              body={`When ${p.name} goes live for followers, it shows at the top of your Home feed. Moments aren't recorded, so there's nothing to look back on here.`}
            />
          ) : (
            <View style={{ alignItems: 'center', gap: 8, padding: 26 }}>
              <Icon name="lock-closed-outline" size={34} />
              <Text style={st.h2}>Connect through a Moment</Text>
              <Text style={[st.muted, { textAlign: 'center', fontSize: 14 }]}>
                You can follow {p.name} by joining one of their Moments and tapping Connect. If they accept, their follower-only Moments show up for you.
              </Text>
            </View>
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}
