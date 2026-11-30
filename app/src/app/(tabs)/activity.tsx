import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Button, colors, Empty, st, timeAgo } from '../../components/ui';
import type { IncomingRequest, OutgoingRequest } from '../../lib/api';
import { useSession } from '../../lib/session';

/**
 * Activity: connection requests from people who joined your Moments (Accept or Ignore,
 * and ignoring is silent), plus the requests you sent.
 */
export default function Activity() {
  const { api, refreshPending } = useSession();
  const [incoming, setIncoming] = useState<IncomingRequest[]>([]);
  const [outgoing, setOutgoing] = useState<OutgoingRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, 'accepted' | 'ignored'>>({});

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [i, o] = await Promise.all([api.incoming(), api.outgoing()]);
      setIncoming(i.requests);
      setOutgoing([...o.requests].reverse());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const decide = async (r: IncomingRequest, accept: boolean) => {
    try {
      await (accept ? api.accept(r.id) : api.ignore(r.id));
      setDone((d) => ({ ...d, [r.id]: accept ? 'accepted' : 'ignored' }));
      void refreshPending();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <SafeAreaView style={st.screen} edges={['top']}>
      <View style={{ paddingHorizontal: 14, height: 50, justifyContent: 'center' }}>
        <Text style={st.h1}>Activity</Text>
      </View>
      <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />} contentContainerStyle={{ paddingBottom: 30 }}>
        {error ? <Text style={[st.error, { padding: 14 }]}>{error}</Text> : null}

        <Text style={[st.h2, { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 4 }]}>Connection requests</Text>
        {incoming.length === 0 ? (
          <Text style={[st.muted, { paddingHorizontal: 14, paddingBottom: 6 }]}>When someone who joined your Moment wants to connect, they show up here.</Text>
        ) : null}
        {incoming.map((r) => (
          <View key={r.id} style={[st.row, { paddingHorizontal: 14, paddingVertical: 10, gap: 12 }]}>
            <Pressable onPress={() => router.push(`/person/${r.from.id}`)}>
              <Avatar name={r.from.name} hue={r.from.avatarHue} size={46} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={st.body}>
                <Text style={st.bold}>{r.from.name}</Text> joined “{r.moment.title}” and wants to connect. <Text style={st.muted}>{timeAgo(r.createdAt)}</Text>
              </Text>
            </View>
            {done[r.id] ? (
              <Text style={st.muted}>{done[r.id] === 'accepted' ? 'Now follows you' : 'Ignored'}</Text>
            ) : (
              <View style={st.row}>
                <Button small title="Accept" onPress={() => void decide(r, true)} />
                <Button small kind="secondary" title="Ignore" onPress={() => void decide(r, false)} />
              </View>
            )}
          </View>
        ))}
        {incoming.length ? <Text style={[st.muted, { paddingHorizontal: 14 }]}>Accepting lets them follow you. Ignoring is silent: they are never told.</Text> : null}

        <View style={[st.divider, { marginVertical: 14 }]} />
        <Text style={[st.h2, { paddingHorizontal: 14, paddingBottom: 4 }]}>Requests you sent</Text>
        {outgoing.length === 0 ? (
          <Empty icon="person-add-outline" title="No requests yet" body="Join a Moment and tap Connect to ask the broadcaster if you can follow them." />
        ) : null}
        {outgoing.map((r) => {
          const accepted = r.status === 'accepted';
          return (
            <Pressable
              key={r.id}
              disabled={!accepted || !r.to.id}
              onPress={() => r.to.id && router.push(`/person/${r.to.id}`)}
              style={[st.row, { paddingHorizontal: 14, paddingVertical: 10, gap: 12 }]}
            >
              <Avatar name={r.to.name} hue={r.to.avatarHue ?? 0} anonymous={!accepted && !r.to.id} size={46} />
              <View style={{ flex: 1 }}>
                <Text style={st.body}>
                  {accepted ? (
                    <>
                      <Text style={st.bold}>{r.to.name}</Text> accepted. You now follow them.
                    </>
                  ) : (
                    <>
                      You asked <Text style={st.bold}>{r.to.name}</Text> to connect, from “{r.moment.title}”.
                    </>
                  )}{' '}
                  <Text style={st.muted}>{timeAgo(r.createdAt)}</Text>
                </Text>
              </View>
              <Text style={{ color: accepted ? colors.brand : colors.muted, fontWeight: '600', fontSize: 13 }}>{accepted ? 'Following' : 'Sent'}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
