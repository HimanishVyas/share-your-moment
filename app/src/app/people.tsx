import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Avatar, Button, colors, Empty, st } from '../components/ui';
import type { Person } from '../lib/api';
import { useSession } from '../lib/session';

type Tab = 'followers' | 'following';

/** Your followers and the people you follow, with Remove and Unfollow. */
export default function People() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'following' ? 'following' : 'followers');
  const { api, me } = useSession();
  const [followers, setFollowers] = useState<Person[]>([]);
  const [following, setFollowing] = useState<Person[]>([]);

  const refresh = useCallback(async () => {
    const [a, b] = await Promise.all([api.followers(), api.following()]);
    setFollowers(a.people);
    setFollowing(b.people);
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      void refresh().catch(() => {});
    }, [refresh]),
  );

  const list = tab === 'followers' ? followers : following;
  const act = async (p: Person) => {
    await (tab === 'followers' ? api.removeFollower(p.id) : api.unfollow(p.id)).catch(() => {});
    void refresh();
  };

  return (
    <View style={st.screen}>
      <Stack.Screen options={{ title: me?.name ?? '' }} />
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.line }}>
        {(
          [
            ['followers', `${followers.length} followers`],
            ['following', `${following.length} following`],
          ] as const
        ).map(([key, label]) => (
          <Pressable key={key} onPress={() => setTab(key)} style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: tab === key ? colors.text : 'transparent' }}>
            <Text style={[st.body, { fontWeight: tab === key ? '700' : '500', color: tab === key ? colors.text : colors.muted }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView>
        {list.length === 0 ? (
          <Empty
            icon="people-outline"
            title={tab === 'followers' ? 'No followers yet' : "You don't follow anyone yet"}
            body={tab === 'followers' ? 'People who join your Moments can ask to connect. Accept, and they follow you.' : 'Join a Moment and tap Connect. If they accept, you follow them.'}
          />
        ) : null}
        {list.map((p) => (
          <View key={p.id} style={[st.row, { paddingHorizontal: 14, paddingVertical: 10, gap: 12 }]}>
            <Pressable onPress={() => router.push(`/person/${p.id}`)} style={[st.row, { flex: 1, gap: 12 }]}>
              <Avatar name={p.name} hue={p.avatarHue} size={46} />
              <View>
                <Text style={[st.body, st.bold]}>{p.handle ?? p.name}</Text>
                <Text style={st.muted}>{p.name}</Text>
              </View>
            </Pressable>
            <Button small kind="secondary" title={tab === 'followers' ? 'Remove' : 'Unfollow'} onPress={() => void act(p)} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
