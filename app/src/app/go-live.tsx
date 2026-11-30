import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chips, Icon, IconButton, RING, st } from '../components/ui';
import type { MediaKind, Mode } from '../lib/api';
import { currentLocation } from '../lib/location';
import { MEDIA_GRADIENT, MEDIA_ICON, MEDIA_LABELS, START_MEDIA } from '../lib/media';
import { useSession } from '../lib/session';

// react-native-web's Switch colours its thumb separately.
const webThumb = { activeThumbColor: '#fff' } as object;

const RADII = [50, 100, 250, 500, 1000, 5000] as const;
const radiusLabel = (m: number) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);

/**
 * Go Live: a full-screen, camera-style composer. Pick what you're sharing along the
 * bottom (like camera modes), who can join, and hit the big button.
 */
export default function GoLive() {
  const { api, setRoom } = useSession();
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<Mode>('nearby');
  const [radius, setRadius] = useState<string>('100');
  const [anon, setAnon] = useState(true);
  const [media, setMedia] = useState<MediaKind>('camera');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setError(null);
    if (!title.trim()) {
      setError('Give your Moment a title first.');
      return;
    }
    setBusy(true);
    try {
      let res;
      if (mode === 'nearby') {
        const location = await currentLocation();
        if (!location) throw new Error('A nearby Moment needs your location. It is never shown to anyone.');
        res = await api.startMoment({ mode, title: title.trim(), media, radiusM: Number(radius), anonymous: anon, location });
      } else {
        res = await api.startMoment({ mode, title: title.trim(), media });
      }
      setRoom({ role: 'host', moment: res.moment, livekit: res.livekit, photos: [] });
      router.replace('/moment');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <LinearGradient colors={MEDIA_GRADIENT[media]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}>
      <StatusBar style="light" />
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={[st.between, { paddingHorizontal: 12, height: 50 }]}>
            <IconButton name="close" color="#fff" size={30} label="Close" onPress={() => router.back()} />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>New Moment</Text>
            <View style={{ width: 38 }} />
          </View>

          <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
            <View style={{ alignItems: 'center', paddingVertical: 18 }}>
              <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={MEDIA_ICON[media]} size={58} color="#fff" />
              </View>
            </View>
            <TextInput
              placeholder="What's the moment?"
              placeholderTextColor="rgba(255,255,255,0.6)"
              value={title}
              onChangeText={setTitle}
              maxLength={80}
              style={{ color: '#fff', fontSize: 28, fontWeight: '800', textAlign: 'center' }}
              multiline
              accessibilityLabel="Title"
            />
            <Text style={{ color: 'rgba(255,255,255,0.75)', textAlign: 'center', fontSize: 13 }}>Sunset at the lake, train to Kochi, chai with a live band…</Text>

            <View style={{ backgroundColor: 'rgba(0,0,0,0.28)', borderRadius: 18, padding: 14, gap: 12 }}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>Who can join</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(
                  [
                    ['nearby', 'location', 'People nearby'],
                    ['followers', 'people', 'My followers'],
                  ] as const
                ).map(([value, icon, label]) => (
                  <Pressable
                    key={value}
                    onPress={() => setMode(value)}
                    accessibilityState={{ selected: mode === value }}
                    style={{ flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 12, backgroundColor: mode === value ? '#fff' : 'rgba(255,255,255,0.14)' }}
                  >
                    <Icon name={icon} size={16} color={mode === value ? '#000' : '#fff'} />
                    <Text style={{ fontWeight: '700', color: mode === value ? '#000' : '#fff' }}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              {mode === 'nearby' ? (
                <>
                  <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>Anyone inside this radius can see and join. No follow needed.</Text>
                  <Chips dark value={radius} onChange={setRadius} options={RADII.map((r) => ({ value: String(r), label: radiusLabel(r) }))} />
                  <View style={st.between}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: '#fff', fontWeight: '700' }}>Stay anonymous</Text>
                      <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>People see a random name instead of yours.</Text>
                    </View>
                    <Switch value={anon} onValueChange={setAnon} trackColor={{ true: RING[1], false: 'rgba(255,255,255,0.3)' }} thumbColor="#fff" {...webThumb} />
                  </View>
                </>
              ) : (
                <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>Your followers can join from anywhere. They know you, so your name is shown.</Text>
              )}
            </View>
            {error ? <Text style={{ color: '#FFD7D7', textAlign: 'center', fontWeight: '600' }}>{error}</Text> : null}
          </ScrollView>

          {/* Camera-style mode picker and the big Go Live button */}
          <View style={{ alignItems: 'center', gap: 14, paddingBottom: 18 }}>
            <View style={{ flexDirection: 'row', gap: 22 }}>
              {START_MEDIA.map((m) => (
                <Pressable key={m} onPress={() => setMedia(m)} accessibilityState={{ selected: media === m }} accessibilityRole="button">
                  <Text style={{ color: media === m ? '#fff' : 'rgba(255,255,255,0.55)', fontWeight: media === m ? '800' : '600', fontSize: 14, letterSpacing: 0.5 }}>{MEDIA_LABELS[m].toUpperCase()}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={start} disabled={busy} accessibilityRole="button" accessibilityLabel="Go live" style={({ pressed }) => ({ opacity: pressed || busy ? 0.7 : 1 })}>
              <LinearGradient colors={RING} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: 84, height: 84, borderRadius: 42, padding: 5 }}>
                <View style={{ flex: 1, borderRadius: 40, backgroundColor: 'rgba(0,0,0,0.25)', borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: '#fff', fontWeight: '900', fontSize: 15 }}>{busy ? '…' : 'LIVE'}</Text>
                </View>
              </LinearGradient>
            </Pressable>
            <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>Nothing is recorded. It disappears when you end it.</Text>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}
