import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Modal, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArchiveTile, ProfileHeader } from '../../components/profile';
import { Avatar, Button, colors, duration, Empty, Icon, IconButton, RING, st } from '../../components/ui';
import { fileUrl, type ArchiveItem, type Profile as ProfileT } from '../../lib/api';
import { useSession } from '../../lib/session';

/** Your profile: counts, bio, and your private Moment archive. */
export default function Profile() {
  const { api, me, setMe } = useSession();
  const [p, setP] = useState<ProfileT | null>(null);
  const [items, setItems] = useState<ArchiveItem[]>([]);
  const [retention, setRetention] = useState(7);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<ArchiveItem | null>(null);
  const [menu, setMenu] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [prof, arch] = await Promise.all([api.me(), api.archive()]);
      setP(prof);
      setItems(arch.items);
      setRetention(arch.retentionDays);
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

  const remove = async (item: ArchiveItem) => {
    setOpen(null);
    await api.deleteArchiveItem(item.id).catch(() => {});
    void refresh();
  };

  return (
    <SafeAreaView style={st.screen} edges={['top']}>
      <View style={[st.between, { paddingHorizontal: 14, height: 50 }]}>
        <View style={st.row}>
          <Icon name="lock-closed-outline" size={16} />
          <Text style={{ fontSize: 21, fontWeight: '800', color: colors.text }}>{p?.handle ?? me?.name}</Text>
        </View>
        <View style={st.row}>
          <IconButton name="add-circle-outline" label="Start a Moment" onPress={() => router.push('/go-live')} />
          <IconButton name="menu" label="Menu" onPress={() => setMenu(true)} />
        </View>
      </View>

      <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />} contentContainerStyle={{ paddingBottom: 30 }}>
        {error ? <Text style={[st.error, { padding: 14 }]}>{error}</Text> : null}
        {p ? (
          <ProfileHeader p={p} own>
            <View style={st.row}>
              <Button title="Edit profile" kind="secondary" small onPress={() => router.push('/edit-profile')} style={{ flex: 1 }} />
              <Button title="Go live" small icon="radio-outline" onPress={() => router.push('/go-live')} style={{ flex: 1 }} />
            </View>
          </ProfileHeader>
        ) : null}

        <View style={[st.row, { justifyContent: 'center', marginTop: 18, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line, borderBottomWidth: 1, borderBottomColor: colors.text }]}>
          <Icon name="archive-outline" size={20} />
          <Text style={[st.body, st.bold]}>Private archive</Text>
        </View>
        <View style={[st.row, { paddingHorizontal: 14, paddingVertical: 10 }]}>
          <Icon name="lock-closed" size={13} color={colors.muted} />
          <Text style={[st.muted, { flex: 1 }]}>Only you can see this. Things you Keep during a Moment stay here for {retention} days, then delete themselves. Nothing from the live stream is ever recorded.</Text>
        </View>
        {items.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {items.map((i) => (
              <ArchiveTile key={i.id} item={i} onPress={() => setOpen(i)} />
            ))}
          </View>
        ) : (
          <Empty icon="bookmark-outline" title="Nothing kept yet" body="While you're live, share a photo and tap Keep on it. When you end a Moment you can also keep a summary card." />
        )}
      </ScrollView>

      {/* Archive item viewer */}
      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', padding: 16, gap: 14 }}>
          {open ? (
            <>
              <View style={st.between}>
                <View>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 17 }}>{open.moment.title}</Text>
                  <Text style={{ color: '#ccc', fontSize: 13 }}>
                    {new Date(open.moment.startedAt).toLocaleString()} · deletes in {open.daysLeft} day{open.daysLeft === 1 ? '' : 's'}
                  </Text>
                </View>
                <IconButton name="close" color="#fff" label="Close" onPress={() => setOpen(null)} />
              </View>
              {open.kind === 'photo' && open.url ? (
                <Image source={{ uri: fileUrl(open.url) }} style={{ width: '100%', aspectRatio: 1, borderRadius: 12 }} resizeMode="contain" />
              ) : (
                <LinearGradient colors={RING} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 16, padding: 22, gap: 14 }}>
                  <Icon name="sparkles" size={30} color="#fff" />
                  <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>{open.moment.title}</Text>
                  <View style={[st.row, { gap: 20 }]}>
                    {[
                      ['time-outline', duration(open.durationS)],
                      ['people-outline', `${open.peakListeners} joined`],
                      ['heart-outline', `${open.reactions} reactions`],
                    ].map(([icon, label]) => (
                      <View key={icon} style={st.row}>
                        <Icon name={icon} size={16} color="#fff" />
                        <Text style={{ color: '#fff', fontWeight: '700' }}>{label}</Text>
                      </View>
                    ))}
                  </View>
                  <Text style={{ color: '#fff', opacity: 0.9 }}>{open.moment.mode === 'nearby' ? 'A nearby Moment' : 'For your followers'}</Text>
                </LinearGradient>
              )}
              <Button title="Delete now" kind="light" icon="trash-outline" onPress={() => void remove(open)} />
            </>
          ) : null}
        </View>
      </Modal>

      {/* Menu sheet */}
      <Modal visible={menu} transparent animationType="slide" onRequestClose={() => setMenu(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setMenu(false)} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, gap: 4, paddingBottom: 34 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 10 }} />
          {me ? (
            <View style={[st.row, { paddingBottom: 10 }]}>
              <Avatar name={me.name} hue={me.avatarHue} size={36} />
              <Text style={[st.body, st.bold]}>{me.name}</Text>
            </View>
          ) : null}
          {(
            [
              ['people-outline', 'Followers and following', () => router.push('/people?tab=followers')],
              ['swap-horizontal', 'Switch account', () => setMe(null)],
            ] as const
          ).map(([icon, label, fn]) => (
            <Pressable
              key={label}
              onPress={() => {
                setMenu(false);
                fn();
              }}
              style={[st.row, { paddingVertical: 14, gap: 14 }]}
            >
              <Icon name={icon} size={22} />
              <Text style={st.body}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </Modal>
    </SafeAreaView>
  );
}
