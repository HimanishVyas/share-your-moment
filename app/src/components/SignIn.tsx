import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, type Person } from '../lib/api';
import { useSession } from '../lib/session';
import { Avatar, Button, Icon, st } from './ui';

/** Dev sign-in: pick a name, or continue as an account already on this server. */
export default function SignIn() {
  const { setMe } = useSession();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [accounts, setAccounts] = useState<Person[]>([]);

  useEffect(() => {
    api(null)
      .devAccounts()
      .then((r) => setAccounts(r.people))
      .catch(() => {});
  }, []);

  const signUp = async () => {
    setError(null);
    setBusy(true);
    try {
      setMe(await api(null).devSignUp(name.trim()));
    } catch (e) {
      setError(`${(e as Error).message}. Is the server running?`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <LinearGradient colors={['#FFB000', '#E8590C', '#D6246E', '#7B2FF7']} locations={[0, 0.35, 0.7, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, gap: 18 }} keyboardShouldPersistTaps="handled">
            <View style={{ alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <View style={{ width: 84, height: 84, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="radio" size={46} color="#fff" />
              </View>
              <Text style={{ color: '#fff', fontSize: 34, fontWeight: '900', letterSpacing: -0.5 }}>Share Your Moment</Text>
              <Text style={{ color: '#fff', fontSize: 16, opacity: 0.9, textAlign: 'center' }}>Share your moment. Experience it together.</Text>
            </View>

            <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 18, gap: 12 }}>
              <Text style={st.h2}>Create your account</Text>
              <TextInput placeholder="Your name" placeholderTextColor="#9CA3AF" value={name} onChangeText={setName} autoComplete="name" style={st.input} onSubmitEditing={() => name.trim() && void signUp()} />
              {error ? <Text style={st.error}>{error}</Text> : null}
              <Button title="Continue" disabled={!name.trim()} busy={busy} onPress={signUp} />
              <Text style={[st.muted, { textAlign: 'center' }]}>Test sign-in only. Real accounts come before launch.</Text>
            </View>

            {accounts.length ? (
              <View style={{ gap: 10 }}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Or continue as</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
                  {accounts.map((p) => (
                    <Pressable key={p.id} onPress={() => setMe(p)} style={{ alignItems: 'center', gap: 6, width: 68 }} accessibilityRole="button" accessibilityLabel={`Continue as ${p.name}`}>
                      <View style={{ borderWidth: 2, borderColor: '#fff', borderRadius: 30 }}>
                        <Avatar name={p.name} hue={p.avatarHue} size={52} />
                      </View>
                      <Text numberOfLines={1} style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>
                        {p.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}
