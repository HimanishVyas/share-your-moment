import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Button, Chips, Field, s } from '../components/ui';
import type { MediaKind, Mode } from '../lib/api';
import { currentLocation } from '../lib/location';
import { LIVE_MEDIA, MEDIA_LABELS } from '../lib/media';
import { useSession } from '../lib/session';

const RADII = [50, 100, 250, 500, 1000, 5000] as const;
const radiusLabel = (m: number) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);

export default function Start() {
  const { api, setRoom } = useSession();
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<Mode>('nearby');
  const [radius, setRadius] = useState<string>('100');
  const [anon, setAnon] = useState<'yes' | 'no'>('yes');
  const [media, setMedia] = useState<MediaKind>('audio');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      let res;
      if (mode === 'nearby') {
        const location = await currentLocation();
        if (!location) throw new Error('A nearby Moment needs your location. It is never shown to anyone.');
        res = await api.startMoment({ mode, title: title.trim(), media, radiusM: Number(radius), anonymous: anon === 'yes', location });
      } else {
        res = await api.startMoment({ mode, title: title.trim(), media });
      }
      setRoom({ role: 'host', moment: res.moment, livekit: res.livekit });
      router.replace('/moment');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <Field label="What's the moment?" placeholder="Sunset at Saputara, train to Kochi…" value={title} onChangeText={setTitle} maxLength={80} />

      <Text style={s.label}>Who can join</Text>
      <Chips
        value={mode}
        onChange={setMode}
        options={[
          { value: 'nearby', label: 'People nearby' },
          { value: 'followers', label: 'My followers, anywhere' },
        ]}
      />

      {mode === 'nearby' ? (
        <>
          <Text style={s.label}>Radius</Text>
          <Chips value={radius} onChange={setRadius} options={RADII.map((r) => ({ value: String(r), label: radiusLabel(r) }))} />
          <Text style={s.label}>Show my name?</Text>
          <Chips
            value={anon}
            onChange={setAnon}
            options={[
              { value: 'yes', label: 'Stay anonymous' },
              { value: 'no', label: 'Show my name' },
            ]}
          />
        </>
      ) : (
        <Text style={s.muted}>Followers already know who you are, so this Moment shows your name.</Text>
      )}

      <Text style={s.label}>Start with</Text>
      <Chips value={media} onChange={setMedia} options={LIVE_MEDIA.map((m) => ({ value: m, label: MEDIA_LABELS[m] }))} />
      <Text style={s.muted}>You can switch any time while live. Nothing is recorded, and the Moment disappears when you end it.</Text>

      {error ? <Text style={s.error}>{error}</Text> : null}
      <Button title={busy ? 'Starting…' : 'Go live'} disabled={busy || !title.trim()} onPress={start} />
    </ScrollView>
  );
}
