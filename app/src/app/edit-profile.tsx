import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Avatar, Button, Field, st } from '../components/ui';
import { useSession } from '../lib/session';

export default function EditProfile() {
  const { api, me, setMe } = useSession();
  const [name, setName] = useState(me?.name ?? '');
  const [handle, setHandle] = useState(me?.handle ?? '');
  const [bio, setBio] = useState('');
  const [hue, setHue] = useState(me?.avatarHue ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      api
        .me()
        .then((p) => {
          setName(p.name);
          setHandle(p.handle ?? '');
          setBio(p.bio);
          setHue(p.avatarHue);
        })
        .catch(() => {});
    }, [api]),
  );

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await api.updateMe({ name: name.trim(), handle: handle.trim().toLowerCase(), bio: bio.trim(), avatarHue: hue });
      setMe({ id: p.id, name: p.name, handle: p.handle, avatarHue: p.avatarHue });
      router.back();
    } catch (e) {
      setError((e as Error).message === 'Invalid input' ? 'Usernames use 3 to 30 lowercase letters, numbers, dots or underscores.' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={st.screen} contentContainerStyle={st.pad}>
      <View style={{ alignItems: 'center', gap: 12, paddingVertical: 8 }}>
        <Avatar name={name || '?'} hue={hue} size={90} />
        <View style={[st.wrap, { justifyContent: 'center' }]}>
          {Array.from({ length: 12 }, (_, i) => (
            <Pressable key={i} onPress={() => setHue(i)} accessibilityLabel={`Colour ${i + 1}`} style={{ borderWidth: 2, borderColor: i === hue ? '#000' : 'transparent', borderRadius: 18, padding: 1 }}>
              <Avatar name="" hue={i} size={28} />
            </Pressable>
          ))}
        </View>
      </View>
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
      <Field label="Username" value={handle} onChangeText={setHandle} autoCapitalize="none" maxLength={30} />
      <Field label="Bio" value={bio} onChangeText={setBio} maxLength={150} multiline placeholder="Music on trains, sunsets, chai…" />
      {error ? <Text style={st.error}>{error}</Text> : null}
      <Button title="Save" busy={busy} disabled={!name.trim()} onPress={save} />
    </ScrollView>
  );
}
