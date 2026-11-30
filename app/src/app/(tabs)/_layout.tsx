import { LinearGradient } from 'expo-linear-gradient';
import { router, Tabs } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Avatar, colors, Icon, RING } from '../../components/ui';
import { useSession } from '../../lib/session';

/** Bottom tabs: Home, Nearby, Go live (centre), Activity, Profile. */
export default function TabsLayout() {
  const { me, pending } = useSession();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.text,
        tabBarStyle: { borderTopColor: colors.line, height: 62, paddingTop: 6 },
      }}
    >
      <Tabs.Screen name="index" options={{ tabBarAccessibilityLabel: 'Home', tabBarIcon: ({ focused }) => <Icon name={focused ? 'home' : 'home-outline'} size={27} /> }} />
      <Tabs.Screen name="nearby" options={{ tabBarAccessibilityLabel: 'Nearby', tabBarIcon: ({ focused }) => <Icon name={focused ? 'compass' : 'compass-outline'} size={29} /> }} />
      <Tabs.Screen
        name="create"
        options={{
          tabBarAccessibilityLabel: 'Go live',
          tabBarButton: () => (
            <Pressable onPress={() => router.push('/go-live')} accessibilityRole="button" accessibilityLabel="Go live" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <LinearGradient colors={[RING[0], RING[1], RING[2]]} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: 46, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="add" size={26} color="#fff" />
              </LinearGradient>
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          tabBarAccessibilityLabel: 'Activity',
          tabBarBadge: pending || undefined,
          tabBarBadgeStyle: { backgroundColor: colors.live, fontSize: 10 },
          tabBarIcon: ({ focused }) => <Icon name={focused ? 'heart' : 'heart-outline'} size={28} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          tabBarAccessibilityLabel: 'Profile',
          tabBarIcon: ({ focused }) => (
            <View style={{ borderWidth: focused ? 2 : 0, borderColor: colors.text, borderRadius: 16, padding: focused ? 1 : 3 }}>
              <Avatar name={me?.name ?? '?'} hue={me?.avatarHue ?? 0} size={24} />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}
