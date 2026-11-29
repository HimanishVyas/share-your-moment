import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { Button, Card, s } from '../components/ui';
import type { IncomingRequest, OutgoingRequest, Person } from '../lib/api';
import { useSession } from '../lib/session';

export default function Connections() {
  const { api } = useSession();
  const [incoming, setIncoming] = useState<IncomingRequest[]>([]);
  const [outgoing, setOutgoing] = useState<OutgoingRequest[]>([]);
  const [followers, setFollowers] = useState<Person[]>([]);
  const [following, setFollowing] = useState<Person[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [i, o, fr, fg] = await Promise.all([api.incoming(), api.outgoing(), api.followers(), api.following()]);
      setIncoming(i.requests);
      setOutgoing(o.requests);
      setFollowers(fr.people);
      setFollowing(fg.people);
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

  const act = (fn: () => Promise<unknown>) => async () => {
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
      {error ? <Text style={s.error}>{error}</Text> : null}

      <Text style={s.h2}>Want to connect with you</Text>
      {incoming.length === 0 ? <Text style={s.muted}>No requests.</Text> : null}
      {incoming.map((r) => (
        <Card key={r.id}>
          <Text style={s.body}>
            <Text style={{ fontWeight: '600' }}>{r.from.name}</Text> joined “{r.moment.title}”
          </Text>
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Button title="Accept" onPress={act(() => api.accept(r.id))} />
            </View>
            <View style={{ flex: 1 }}>
              <Button kind="secondary" title="Ignore" onPress={act(() => api.ignore(r.id))} />
            </View>
          </View>
          <Text style={s.muted}>Ignoring is silent. They won't be told.</Text>
        </Card>
      ))}

      <Text style={s.h2}>Requests you sent</Text>
      {outgoing.length === 0 ? <Text style={s.muted}>None yet.</Text> : null}
      {outgoing.map((r) => (
        <Text key={r.id} style={s.body}>
          {r.to.name} · “{r.moment.title}” · {r.status === 'accepted' ? 'Accepted' : 'Sent'}
        </Text>
      ))}

      <Text style={s.h2}>Followers ({followers.length})</Text>
      {followers.map((p) => (
        <View key={p.id} style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.body}>{p.name}</Text>
          <Text style={s.error} onPress={act(() => api.removeFollower(p.id))}>
            Remove
          </Text>
        </View>
      ))}

      <Text style={s.h2}>Following ({following.length})</Text>
      {following.map((p) => (
        <View key={p.id} style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.body}>{p.name}</Text>
          <Text style={s.error} onPress={act(() => api.unfollow(p.id))}>
            Unfollow
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}
