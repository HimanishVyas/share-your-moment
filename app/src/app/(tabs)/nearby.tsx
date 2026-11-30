import { useEffect, useRef } from 'react';
import { Animated, Easing, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MomentTile } from '../../components/moments';
import { colors, Empty, Icon, st } from '../../components/ui';
import { useDiscover, useJoin } from '../../lib/discover';

function Radar({ count }: { count: number }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View style={{ alignItems: 'center', paddingVertical: 22, gap: 12 }}>
      <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          style={{
            position: 'absolute',
            width: 120,
            height: 120,
            borderRadius: 60,
            backgroundColor: colors.brand,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
          }}
        />
        <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="location" size={28} color="#fff" />
        </View>
      </View>
      <Text style={st.h2}>{count === 0 ? 'Looking around you…' : count === 1 ? '1 Moment around you' : `${count} Moments around you`}</Text>
      <Text style={[st.muted, { textAlign: 'center', paddingHorizontal: 30 }]}>You only see Moments whose radius you're inside. Distances are rounded so no one can be pinpointed.</Text>
    </View>
  );
}

/** Nearby: a radar and a grid of the Moments you're close enough to join. */
export default function Nearby() {
  const { nearby, loading, loaded, noLocation, error, refresh } = useDiscover();
  const { join, error: joinError } = useJoin();
  return (
    <SafeAreaView style={st.screen} edges={['top']}>
      <View style={{ paddingHorizontal: 14, height: 50, justifyContent: 'center' }}>
        <Text style={st.h1}>Nearby</Text>
      </View>
      <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}>
        <Radar count={nearby.length} />
        {error || joinError ? <Text style={[st.error, { padding: 14 }]}>{joinError ?? error}</Text> : null}
        {noLocation ? <Empty icon="location-outline" title="Location is off" body="Allow location so we can show Moments happening around you." /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {nearby.map((m) => (
            <MomentTile key={m.id} m={m} onPress={() => void join(m)} />
          ))}
        </View>
        {loaded && !noLocation && nearby.length === 0 ? <Text style={[st.muted, { textAlign: 'center', padding: 20 }]}>Nothing in range yet. Pull down to refresh.</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
