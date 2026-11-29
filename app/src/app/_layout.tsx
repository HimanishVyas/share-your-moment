import { registerGlobals } from '@livekit/react-native';
import { Stack } from 'expo-router';
import { colors } from '../components/ui';
import { SessionProvider } from '../lib/session';

// WebRTC globals for livekit-client. Must run before any room connects.
registerGlobals();

export default function RootLayout() {
  return (
    <SessionProvider>
      <Stack screenOptions={{ headerTintColor: colors.brand }}>
        <Stack.Screen name="index" options={{ title: 'Share Your Moment' }} />
        <Stack.Screen name="start" options={{ title: 'Start a Moment' }} />
        <Stack.Screen name="moment" options={{ title: 'Moment', headerBackVisible: false, gestureEnabled: false }} />
        <Stack.Screen name="connections" options={{ title: 'Connections' }} />
      </Stack>
    </SessionProvider>
  );
}
