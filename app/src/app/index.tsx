import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { Button, Card, Field, s } from '../components/ui';
import type { MomentCard } from '../lib/api';
import { currentLocation } from '../lib/location';
import { MEDIA_ICON, MEDIA_LABELS } from '../lib/media';
import { useSession } from '../lib/session';

/**
 * Home: sign in (dev only), then discover Moments nearby and from people you follow.
 */
export default function Home() {
  const { me, setMe, api, setRoom } = useSession();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [nearby, setNearby] = useState<MomentCard[]>([]);
  const [following, setFollowing] = useState<MomentCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [noLocation, setNoLocation] = useState(false);

  const refresh = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    setError(null);
    try {
      const live = await api.myLiveMoment();
      if (live.moment) {
        // You are already broadcasting (e.g. the app restarted). Go back in.
        const { livekit } = await api.hostToken(live.moment.id);
        setRoom({ role: 'host', moment: live.moment, livekit });
        router.push('/moment');
        return;
      }
      const at = await currentLocation();
      setNoLocation(!at);
      const res = await api.discover(at ?? { lat: 0, lng: 0 });
      setNearby(at ? res.nearby : []);
      setFollowing(res.following);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [api, me, setRoom]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const join = async (m: MomentCard) => {
    setError(null);
    try {
      const at = m.mode === 'nearby' ? await currentLocation() : null;
      const res = await api.join(m.id, at ?? undefined);
      setRoom({ role: 'listener', moment: res.moment, livekit: res.livekit, alias: res.you.alias, alreadyFollowing: res.alreadyFollowing });
      router.push('/moment');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!me) {
    return (
      <ScrollView style={s.screen} contentContainerStyle={s.pad}>
        <Text style={s.h1}>Share your moment.{'\n'}Experience it together.</Text>
        <Text style={s.muted}>Dev sign-in only. Real accounts are not built yet.</Text>
        <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" />
        {error ? <Text style={s.error}>{error}</Text> : null}
        <Button
          title="Continue"
          disabled={!name.trim()}
          onPress={async () => {
            setError(null);
            try {
              setMe(await api.devSignUp(name.trim()));
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
      <Text style={s.h1}>Hi {me.name}</Text>
      <Button title="Start a Moment" onPress={() => router.push('/start')} />
      {error ? <Text style={s.error}>{error}</Text> : null}

      <Text style={s.h2}>Happening near you</Text>
      {noLocation ? <Text style={s.muted}>Allow location to see Moments around you.</Text> : null}
      {!noLocation && nearby.length === 0 ? <Text style={s.muted}>Nothing nearby right now. Pull down to refresh.</Text> : null}
      {nearby.map((m) => (
        <MomentRow key={m.id} m={m} onJoin={() => join(m)} />
      ))}

      <Text style={s.h2}>From people you follow</Text>
      {following.length === 0 ? <Text style={s.muted}>No one you follow is live.</Text> : null}
      {following.map((m) => (
        <MomentRow key={m.id} m={m} onJoin={() => join(m)} />
      ))}

      <View style={{ height: 8 }} />
      <Button kind="secondary" title="Connections and followers" onPress={() => router.push('/connections')} />
      <Button kind="secondary" title="Switch user" onPress={() => setMe(null)} />
    </ScrollView>
  );
}

function MomentRow({ m, onJoin }: { m: MomentCard; onJoin: () => void }) {
  return (
    <Card>
      <Text style={s.h2}>
        {MEDIA_ICON[m.media]} {m.title}
      </Text>
      <Text style={s.muted}>
        {m.broadcaster.name}
        {m.broadcaster.anonymous ? ' (anonymous)' : ''} · {MEDIA_LABELS[m.media]}
        {m.distance ? ` · ${m.distance}` : ''} · {m.participantCount} joined
      </Text>
      <Button title="Join" onPress={onJoin} />
    </Card>
  );
}
