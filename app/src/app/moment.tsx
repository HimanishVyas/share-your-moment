import { AudioSession, LiveKitRoom, useDataChannel, useLocalParticipant, useRemoteParticipants, useTracks, VideoTrack, isTrackReference } from '@livekit/react-native';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Track, type LocalVideoTrack } from 'livekit-client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Easing, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RadioSheet, RadioStage, type PlayerReport, type SyncTarget } from '../components/radio/Radio';
import { Avatar, Button, colors, duration, Icon, IconButton, LivePill, RING, st, type IconName } from '../components/ui';
import { fileUrl, type MediaKind, type NowPlaying, type PickedImage, type Photo } from '../lib/api';
import { currentLocation } from '../lib/location';
import { LIVE_MEDIA, MEDIA_GRADIENT, MEDIA_ICON, MEDIA_LABELS } from '../lib/media';
import { RoomAudio } from '../lib/RoomAudio';
import { useSession, type ActiveRoom } from '../lib/session';

// react-native-web's Switch colours its thumb separately.
const webThumb = { activeThumbColor: '#fff' } as object;

const REACTIONS = ['❤️', '😍', '🔥', '👏', '🙏', '😂'];
const HEARTBEAT_MS = 30_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Close the live screen and land on the tabs, without stacking a second copy of them. */
function goHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** What goes over the 'radio' data channel. */
type RadioMsg = (NowPlaying & { stop?: false }) | { stop: true };
const RADIO_SYNC_MS = 5_000;
const RADIO_SAVE_MS = 20_000;

type StageState = { media: MediaKind; photo: Photo | null };
type Chat = { id: number; from: string; text: string; mine?: boolean };
type Summary = { durationS: number; peak: number; reactions: number; kept: number };

/**
 * The live room, full screen. LiveKit carries the audio/video; nothing is recorded.
 * The host publishes mic (and camera when switched to it) and can put photos on stage.
 * Listeners only subscribe; they can comment and react over the data channel.
 */
export default function MomentScreen() {
  const { room, setRoom } = useSession();
  const [ended, setEnded] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    void AudioSession.startAudioSession();
    return () => {
      void AudioSession.stopAudioSession();
    };
  }, []);

  if (!room) {
    return (
      <View style={[st.screen, st.pad, { justifyContent: 'center' }]}>
        <Text style={st.body}>No Moment open.</Text>
        <Button title="Home" onPress={goHome} />
      </View>
    );
  }

  const leave = () => {
    setRoom(null);
    goHome();
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <StatusBar style="light" />
      <LiveKitRoom
        serverUrl={room.livekit.url}
        token={room.livekit.token}
        connect={!ended && !summary}
        audio={room.role === 'host'}
        video={room.role === 'host' && room.moment.media === 'camera'}
        options={{ videoCaptureDefaults: { facingMode: 'user' } }}
        onDisconnected={() => setEnded(true)}
      >
        <RoomAudio />
        {summary ? (
          <HostSummary room={room} summary={summary} onDone={leave} />
        ) : ended && room.role === 'listener' ? (
          <ListenerEnded room={room} onLeave={leave} />
        ) : room.role === 'host' ? (
          <HostView room={room} onEnded={setSummary} />
        ) : (
          <ListenerView room={room} onLeave={leave} />
        )}
      </LiveKitRoom>
    </View>
  );
}

// ---- shared pieces ----------------------------------------------------------

type Floater = { id: number; emoji: string; x: number; anim: Animated.Value };

/** Emoji that float up the right edge, like live-video reactions. */
function useFloaters() {
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const next = useRef(0);
  const add = useCallback((emoji: string) => {
    const f: Floater = { id: next.current++, emoji, x: Math.random() * 40, anim: new Animated.Value(0) };
    setFloaters((all) => [...all.slice(-14), f]);
    Animated.timing(f.anim, { toValue: 1, duration: 2600, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => setFloaters((all) => all.filter((x) => x.id !== f.id)));
  }, []);
  const layer = (
    <View pointerEvents="none" style={{ position: 'absolute', right: 10, bottom: 140, width: 80, height: 360 }}>
      {floaters.map((f) => (
        <Animated.Text
          key={f.id}
          style={{
            position: 'absolute',
            bottom: 0,
            right: f.x,
            fontSize: 34,
            opacity: f.anim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: f.anim.interpolate({ inputRange: [0, 1], outputRange: [0, -340] }) },
              { scale: f.anim.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0.4, 1.15, 1] }) },
            ],
          }}
        >
          {f.emoji}
        </Animated.Text>
      ))}
    </View>
  );
  return { add, layer };
}

function useReactions(onReaction: (emoji: string) => void) {
  const { send } = useDataChannel('reactions', (msg) => {
    const emoji = decoder.decode(msg.payload);
    if (REACTIONS.includes(emoji)) onReaction(emoji);
  });
  return (emoji: string) => {
    void send(encoder.encode(emoji), { reliable: false });
    onReaction(emoji);
  };
}

/** Ephemeral comments over the data channel. Never sent to the server, never stored. */
function useChat(myName: string) {
  const [chat, setChat] = useState<Chat[]>([]);
  const next = useRef(0);
  const push = (c: Omit<Chat, 'id'>) => setChat((all) => [...all.slice(-30), { ...c, id: next.current++ }]);
  const { send } = useDataChannel('chat', (msg) => {
    try {
      const { text } = JSON.parse(decoder.decode(msg.payload)) as { text: string };
      if (typeof text === 'string' && text.trim()) push({ from: msg.from?.name ?? 'Someone', text: text.slice(0, 200) });
    } catch {
      // ignore malformed
    }
  });
  const say = (text: string) => {
    const t = text.trim().slice(0, 200);
    if (!t) return;
    void send(encoder.encode(JSON.stringify({ text: t })), { reliable: true });
    push({ from: myName, text: t, mine: true });
  };
  return { chat, say };
}

/** The full-screen background: live camera, a photo on stage, or an animated gradient for audio. */
function Stage({ stage, radio }: { stage: StageState; radio?: ReactNode }) {
  const tracks = useTracks([Track.Source.Camera]).filter(isTrackReference);
  const cam = tracks[0];
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  if (stage.media === 'camera' && cam) {
    return <VideoTrack trackRef={cam} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} objectFit="cover" />;
  }
  if (stage.media === 'image' && stage.photo) {
    return (
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000', justifyContent: 'center' }}>
        <Image source={{ uri: fileUrl(stage.photo.url) }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
      </View>
    );
  }
  const media = stage.media;
  if (media === 'radio') {
    return (
      <LinearGradient colors={MEDIA_GRADIENT.radio} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', paddingBottom: 150, paddingTop: 90 }}>
        {radio}
      </LinearGradient>
    );
  }
  return (
    <LinearGradient colors={MEDIA_GRADIENT[media]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: 240,
          height: 240,
          borderRadius: 120,
          backgroundColor: 'rgba(255,255,255,0.12)',
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.15] }) }],
        }}
      />
      <View style={{ width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={MEDIA_ICON[media]} size={64} color="#fff" />
      </View>
      <Text style={{ color: '#fff', marginTop: 20, fontWeight: '700', opacity: 0.85 }}>
        {stage.media === 'camera' ? 'Starting camera…' : stage.media === 'image' ? 'Photos' : `${MEDIA_LABELS[media]} · live`}
      </Text>
    </LinearGradient>
  );
}

function TopBar({ room, count, right }: { room: ActiveRoom; count: number; right: React.ReactNode }) {
  const b = room.moment.broadcaster;
  return (
    <LinearGradient colors={['rgba(0,0,0,0.55)', 'transparent']} style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: 26 }}>
      <View style={st.between}>
        <View style={[st.row, { flex: 1 }]}>
          <Avatar name={b.name} anonymous={b.anonymous} size={36} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>
              {b.name}
            </Text>
            <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}>
              {room.moment.title}
            </Text>
          </View>
          <LivePill count={count} />
        </View>
        <View style={{ marginLeft: 8 }}>{right}</View>
      </View>
      <View style={[st.row, { marginTop: 8, gap: 6 }]}>
        <Icon name={room.moment.mode === 'nearby' ? 'location' : 'people'} size={12} color="rgba(255,255,255,0.85)" />
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}>
          {room.moment.mode === 'nearby' ? `Nearby${b.anonymous ? ' · anonymous' : ''}` : 'Followers'} · not recorded
        </Text>
      </View>
    </LinearGradient>
  );
}

function ChatList({ chat }: { chat: Chat[] }) {
  return (
    <View style={{ maxHeight: 190, paddingLeft: 12, paddingRight: 64 }}>
      <ScrollView ref={(r) => r?.scrollToEnd({ animated: false })} showsVerticalScrollIndicator={false}>
        {chat.slice(-12).map((c) => (
          <View key={c.id} style={[st.row, { paddingVertical: 4, alignItems: 'flex-start' }]}>
            <Avatar name={c.from} size={26} anonymous={!c.mine && /\d+$/.test(c.from)} hue={c.from.length} />
            <Text style={{ color: '#fff', flex: 1, fontSize: 14, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>
              <Text style={{ fontWeight: '800' }}>{c.from} </Text>
              {c.text}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function CommentBar({ onSend, extra }: { onSend: (t: string) => void; extra?: React.ReactNode }) {
  const [text, setText] = useState('');
  const send = () => {
    onSend(text);
    setText('');
  };
  return (
    <View style={[st.row, { paddingHorizontal: 12, paddingVertical: 8 }]}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.55)', borderRadius: 24, paddingLeft: 14, paddingRight: 4, height: 44 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Add a comment…"
          placeholderTextColor="rgba(255,255,255,0.7)"
          style={{ flex: 1, color: '#fff', fontSize: 15 }}
          onSubmitEditing={send}
          returnKeyType="send"
          maxLength={200}
          accessibilityLabel="Comment"
        />
        {text.trim() ? <IconButton name="send" color="#fff" size={20} label="Send comment" onPress={send} /> : null}
      </View>
      {extra}
    </View>
  );
}

function RailButton({ icon, label, on, onPress, busy }: { icon: IconName; label: string; on?: boolean; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} style={{ alignItems: 'center', gap: 3 }}>
      <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#fff' : 'rgba(0,0,0,0.4)' }}>
        {busy ? <ActivityIndicator color={on ? '#000' : '#fff'} /> : <Icon name={icon} size={22} color={on ? '#000' : '#fff'} />}
      </View>
      <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{label}</Text>
    </Pressable>
  );
}

// ---- host -------------------------------------------------------------------

function HostView({ room, onEnded }: { room: ActiveRoom; onEnded: (s: Summary) => void }) {
  const { api } = useSession();
  const { localParticipant } = useLocalParticipant();
  const listeners = useRemoteParticipants();
  const [stage, setStage] = useState<StageState>({ media: room.moment.media, photo: null });
  const [photos, setPhotos] = useState<Photo[]>(room.photos ?? []);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [ending, setEnding] = useState(false);
  const [keepSummary, setKeepSummary] = useState(true);
  const [busyEnd, setBusyEnd] = useState(false);
  const [front, setFront] = useState(true);
  const [np, setNp] = useState<NowPlaying | null>(room.moment.nowPlaying ?? null);
  const [target, setTarget] = useState<SyncTarget | null>(() =>
    room.moment.nowPlaying ? { positionMs: room.moment.nowPlaying.positionMs, playing: room.moment.nowPlaying.playing, at: Date.now() } : null,
  );
  const [radioSheet, setRadioSheet] = useState(room.moment.media === 'radio' && !room.moment.nowPlaying);
  const report = useRef<PlayerReport | null>(null);
  const floaters = useFloaters();
  const reactionCount = useRef(0);
  const peak = useRef(0);
  const react = useReactions((e) => {
    reactionCount.current += 1;
    floaters.add(e);
  });
  const { chat, say } = useChat(room.moment.broadcaster.name);
  const { send: sendState } = useDataChannel('state');
  const { send: sendRadio } = useDataChannel('radio');
  const id = room.moment.id;
  peak.current = Math.max(peak.current, listeners.length);

  // Photos already shared (e.g. the app restarted mid-Moment).
  useEffect(() => {
    api
      .photos(id)
      .then((r) => setPhotos(r.photos))
      .catch(() => {});
  }, [api, id]);

  const broadcast = useCallback((s: StageState) => void sendState(encoder.encode(JSON.stringify(s)), { reliable: true }), [sendState]);
  // ---- radio: where the host's player is, shared with everyone every few seconds
  const radioNow = useCallback((): { positionMs: number; playing: boolean } => {
    if (np?.provider !== 'spotify' && report.current) return report.current;
    return target ? { positionMs: Math.round(target.positionMs + (target.playing ? Date.now() - target.at : 0)), playing: target.playing } : { positionMs: 0, playing: false };
  }, [np, target]);
  const sendRadioNow = useCallback(() => {
    const msg: RadioMsg = np ? { ...np, ...radioNow() } : { stop: true };
    void sendRadio(encoder.encode(JSON.stringify(msg)), { reliable: true });
  }, [np, radioNow, sendRadio]);
  const saveRadio = useCallback(async () => {
    if (!np) return;
    const now = radioNow();
    await api
      .setNowPlaying(id, { provider: np.provider, link: np.link ?? undefined, trackId: np.provider === 'file' ? np.ref : undefined, ...now })
      .catch(() => {});
  }, [api, id, np, radioNow]);
  useEffect(() => {
    if (!np) return;
    const a = setInterval(sendRadioNow, RADIO_SYNC_MS);
    const b = setInterval(() => void saveRadio(), RADIO_SAVE_MS);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [np, sendRadioNow, saveRadio]);
  // Pausing or resuming (e.g. with the YouTube controls) is shared straight away.
  const lastPlaying = useRef<boolean | null>(null);
  const onReport = useCallback(
    (r: PlayerReport) => {
      report.current = r;
      if (lastPlaying.current !== null && lastPlaying.current !== r.playing) {
        sendRadioNow();
        void saveRadio();
      }
      lastPlaying.current = r.playing;
    },
    [sendRadioNow, saveRadio],
  );

  // Tell newcomers what's on stage and on the radio.
  useEffect(() => {
    if (listeners.length) {
      broadcast(stage);
      if (np) sendRadioNow();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listeners.length, broadcast, stage]);

  const playOnRadio = async (next: NowPlaying) => {
    report.current = null;
    lastPlaying.current = null;
    setNp(next);
    const t = { positionMs: 0, playing: true, at: Date.now() };
    setTarget(t);
    await show({ media: 'radio', photo: null });
    void sendRadio(encoder.encode(JSON.stringify({ ...next, positionMs: 0, playing: true } satisfies RadioMsg)), { reliable: true });
  };
  const playLink = async (provider: 'youtube' | 'spotify', link: string) => {
    const res = await api.setNowPlaying(id, { provider, link, positionMs: 0, playing: true });
    await playOnRadio(res.nowPlaying);
  };
  const playFile = async (file: PickedImage) => {
    const t = await api.uploadTrack(id, file);
    const res = await api.setNowPlaying(id, { provider: 'file', trackId: t.id, positionMs: 0, playing: true });
    await playOnRadio(res.nowPlaying);
  };
  const stopRadio = async () => {
    setRadioSheet(false);
    setNp(null);
    setTarget(null);
    report.current = null;
    void sendRadio(encoder.encode(JSON.stringify({ stop: true } satisfies RadioMsg)), { reliable: true });
    await api.stopRadio(id).catch(() => {});
  };
  const togglePlay = () => {
    const now = radioNow();
    setTarget({ positionMs: now.positionMs, playing: !now.playing, at: Date.now() });
  };

  // Keep the Moment alive in discovery. A nearby broadcaster on the move updates their location.
  const nearby = room.moment.mode === 'nearby';
  const beat = useRef<() => Promise<void>>(async () => {});
  beat.current = async () => {
    try {
      const location = nearby ? await currentLocation() : null;
      await api.heartbeat(id, location ?? undefined, { peakListeners: peak.current, reactions: reactionCount.current });
    } catch {
      // Network blip; next beat will retry.
    }
  };
  useEffect(() => {
    const t = setInterval(() => void beat.current(), HEARTBEAT_MS);
    return () => clearInterval(t);
  }, []);

  const show = async (next: StageState) => {
    setError(null);
    if (next.media !== 'radio' && np) void stopRadio();
    try {
      await localParticipant.setMicrophoneEnabled(true);
      await localParticipant.setCameraEnabled(next.media === 'camera', { facingMode: front ? 'user' : 'environment' });
      if (next.media !== stage.media) await api.switchMedia(id, next.media);
      setStage(next);
      broadcast(next);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pickPhoto = async () => {
    setError(null);
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    setUploading(true);
    try {
      const p = await api.sharePhoto(id, { uri: a.uri, mimeType: a.mimeType, fileName: a.fileName, file: a.file });
      setPhotos((all) => [...all, p]);
      await show({ media: 'image', photo: p });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const toggleKeep = async (p: Photo) => {
    try {
      const updated = await api.keepPhoto(id, p.id, !p.kept);
      setPhotos((all) => all.map((x) => (x.id === p.id ? updated : x)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const flip = async () => {
    const track = localParticipant.getTrackPublication(Track.Source.Camera)?.track as LocalVideoTrack | undefined;
    const next = !front;
    try {
      await track?.restartTrack({ facingMode: next ? 'user' : 'environment' });
      setFront(next);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const end = async () => {
    setBusyEnd(true);
    const durationS = Math.round((Date.now() - new Date(room.moment.startedAt).getTime()) / 1000);
    try {
      await api.endMoment(id, { keepSummary, peakListeners: peak.current, reactions: reactionCount.current });
    } catch {
      // Ending still closes the room on our side; the server auto-ends silent Moments.
    }
    onEnded({ durationS, peak: peak.current, reactions: reactionCount.current, kept: photos.filter((p) => p.kept).length + (keepSummary ? 1 : 0) });
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Stage stage={stage} radio={<RadioStage np={np} target={target} host onReport={onReport} onTogglePlay={togglePlay} onPick={() => setRadioSheet(true)} />} />
      <SafeAreaView pointerEvents="box-none" style={{ flex: 1, justifyContent: 'space-between' }}>
        <TopBar
          room={room}
          count={listeners.length}
          right={
            <Pressable onPress={() => setEnding(true)} accessibilityRole="button" accessibilityLabel="End Moment" style={{ backgroundColor: colors.live, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 7 }}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>End</Text>
            </Pressable>
          }
        />

        {/* Right rail: what you're sharing */}
        <View style={{ position: 'absolute', right: 8, top: 112, gap: 10 }}>
          {LIVE_MEDIA.filter((m) => m !== 'image').map((m) => (
            <RailButton
              key={m}
              icon={MEDIA_ICON[m] as IconName}
              label={MEDIA_LABELS[m]}
              on={stage.media === m}
              onPress={() => {
                if (m === 'radio') {
                  if (np) void show({ media: 'radio', photo: null });
                  setRadioSheet(true);
                } else void show({ media: m, photo: null });
              }}
            />
          ))}
          <RailButton icon="image" label="Photo" busy={uploading} on={stage.media === 'image'} onPress={() => void pickPhoto()} />
          {stage.media === 'camera' ? <RailButton icon="camera-reverse" label="Flip" onPress={() => void flip()} /> : null}
        </View>
        {floaters.layer}

        <View>
          {error ? <Text style={{ color: '#FFD7D7', paddingHorizontal: 12, fontWeight: '600' }}>{error}</Text> : null}
          {photos.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingBottom: 8 }}>
              {photos.map((p) => (
                <Pressable key={p.id} onPress={() => void show({ media: 'image', photo: p })} accessibilityLabel="Show this photo">
                  <Image source={{ uri: fileUrl(p.url) }} style={{ width: 56, height: 56, borderRadius: 8, borderWidth: stage.photo?.id === p.id ? 2 : 0, borderColor: '#fff' }} />
                  <Pressable
                    onPress={() => void toggleKeep(p)}
                    accessibilityRole="button"
                    accessibilityLabel={p.kept ? 'Kept. Tap to un-keep' : 'Keep in my private archive'}
                    style={{ position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: p.kept ? RING[1] : 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fff' }}
                  >
                    <Icon name={p.kept ? 'bookmark' : 'bookmark-outline'} size={12} color="#fff" />
                  </Pressable>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <ChatList chat={chat} />
          <CommentBar onSend={say} extra={<IconButton name="heart" color="#fff" size={28} label="React" onPress={() => react('❤️')} />} />
        </View>
      </SafeAreaView>

      <RadioSheet visible={radioSheet} onClose={() => setRadioSheet(false)} onLink={playLink} onFile={playFile} onStop={() => void stopRadio()} playing={!!np} />

      {/* End sheet: decide what to keep, then end */}
      <Modal visible={ending} transparent animationType="slide" onRequestClose={() => setEnding(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={() => setEnding(false)} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, gap: 14, paddingBottom: 34 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line }} />
          <Text style={st.h2}>End your Moment?</Text>
          <Text style={st.muted}>It disappears for everyone. Nothing from the live stream was recorded.</Text>
          {photos.length ? (
            <>
              <Text style={st.label}>Tap a photo to keep it in your private archive</Text>
              <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
                {photos.map((p) => (
                  <Pressable key={p.id} onPress={() => void toggleKeep(p)} accessibilityLabel={p.kept ? 'Kept' : 'Keep'}>
                    <Image source={{ uri: fileUrl(p.url) }} style={{ width: 72, height: 72, borderRadius: 10, opacity: p.kept ? 1 : 0.55 }} />
                    <View style={{ position: 'absolute', right: 4, top: 4 }}>
                      <Icon name={p.kept ? 'bookmark' : 'bookmark-outline'} size={18} color={p.kept ? RING[1] : '#fff'} />
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}
          <View style={st.between}>
            <View style={{ flex: 1 }}>
              <Text style={[st.body, st.bold]}>Keep a summary card</Text>
              <Text style={st.muted}>Title, time, how many joined and reacted.</Text>
            </View>
            <Switch value={keepSummary} onValueChange={setKeepSummary} trackColor={{ true: RING[1], false: colors.line }} thumbColor="#fff" {...webThumb} />
          </View>
          <View style={[st.row, { gap: 6 }]}>
            <Icon name="lock-closed" size={13} color={colors.muted} />
            <Text style={[st.muted, { flex: 1 }]}>Kept items are only visible to you and delete themselves after 7 days. Everything else is deleted now.</Text>
          </View>
          <Button title="End Moment" kind="danger" busy={busyEnd} onPress={() => void end()} />
          <Button title="Keep going" kind="secondary" onPress={() => setEnding(false)} />
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function HostSummary({ room, summary, onDone }: { room: ActiveRoom; summary: Summary; onDone: () => void }) {
  return (
    <LinearGradient colors={RING} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 18 }}>
        <Icon name="sparkles" size={40} color="#fff" />
        <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900' }}>That was a Moment.</Text>
        <Text style={{ color: '#fff', fontSize: 17, opacity: 0.95 }}>“{room.moment.title}” has ended and is gone for everyone.</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {(
            [
              ['time-outline', duration(summary.durationS), 'live'],
              ['people-outline', String(summary.peak), 'joined at once'],
              ['heart-outline', String(summary.reactions), 'reactions'],
            ] as const
          ).map(([icon, n, label]) => (
            <View key={label} style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 14, padding: 12, gap: 4 }}>
              <Icon name={icon} size={18} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900' }}>{n}</Text>
              <Text style={{ color: '#fff', fontSize: 12 }}>{label}</Text>
            </View>
          ))}
        </View>
        <Text style={{ color: '#fff' }}>
          {summary.kept ? `${summary.kept} item${summary.kept === 1 ? '' : 's'} kept in your private archive for 7 days.` : 'Nothing was kept.'} New connection requests will show in Activity.
        </Text>
        <View style={{ gap: 10, marginTop: 8 }}>
          {summary.kept ? (
            <Pressable
              onPress={() => {
                onDone();
                setTimeout(() => router.navigate('/profile'), 0);
              }}
              style={{ backgroundColor: '#fff', borderRadius: 12, paddingVertical: 14, alignItems: 'center' }}
            >
              <Text style={{ fontWeight: '800', color: colors.text }}>View archive</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onDone} style={{ backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: 12, paddingVertical: 14, alignItems: 'center' }}>
            <Text style={{ fontWeight: '800', color: '#fff' }}>Done</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

// ---- listener ---------------------------------------------------------------

function ListenerView({ room, onLeave }: { room: ActiveRoom; onLeave: () => void }) {
  const last = room.photos?.[room.photos.length - 1] ?? null;
  const [stage, setStage] = useState<StageState>({ media: room.moment.media, photo: room.moment.media === 'image' ? last : null });
  const others = useRemoteParticipants().filter((p) => !p.identity.startsWith('host-'));
  const floaters = useFloaters();
  const react = useReactions(floaters.add);
  const { chat, say } = useChat(room.alias ?? 'You');
  const [showEmoji, setShowEmoji] = useState(false);
  const [np, setNp] = useState<NowPlaying | null>(room.moment.nowPlaying ?? null);
  const [target, setTarget] = useState<SyncTarget | null>(() =>
    room.moment.nowPlaying ? { positionMs: room.moment.nowPlaying.positionMs, playing: room.moment.nowPlaying.playing, at: Date.now() } : null,
  );
  useDataChannel('radio', (msg) => {
    try {
      const m = JSON.parse(decoder.decode(msg.payload)) as RadioMsg;
      if (m.stop) {
        setNp(null);
        setTarget(null);
      } else if (m.provider && m.ref) {
        setNp((prev) => (prev && prev.ref === m.ref && prev.provider === m.provider ? prev : m));
        setTarget({ positionMs: m.positionMs, playing: m.playing, at: Date.now() });
      }
    } catch {
      // ignore malformed
    }
  });
  useDataChannel('state', (msg) => {
    try {
      const next = JSON.parse(decoder.decode(msg.payload)) as StageState;
      if (LIVE_MEDIA.includes(next.media)) setStage({ media: next.media, photo: next.photo ?? null });
    } catch {
      // ignore malformed
    }
  });

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Stage stage={stage} radio={<RadioStage np={np} target={target} host={false} />} />
      <SafeAreaView pointerEvents="box-none" style={{ flex: 1, justifyContent: 'space-between' }}>
        <TopBar room={room} count={others.length + 1} right={<IconButton name="close" color="#fff" size={30} label="Leave" onPress={onLeave} />} />
        {floaters.layer}
        <View>
          <View style={{ paddingHorizontal: 12, paddingBottom: 6 }}>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12 }}>You're “{room.alias}” here. Others don't see your real name.</Text>
          </View>
          <ChatList chat={chat} />
          {showEmoji ? (
            <View style={[st.row, { paddingHorizontal: 12, gap: 4 }]}>
              {REACTIONS.map((e) => (
                <Pressable key={e} onPress={() => react(e)} accessibilityRole="button" accessibilityLabel={`React ${e}`} style={{ padding: 6, backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 22 }}>
                  <Text style={{ fontSize: 26 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <CommentBar
            onSend={say}
            extra={
              <>
                <IconButton name={showEmoji ? 'happy' : 'happy-outline'} color="#fff" size={28} label="Emoji reactions" onPress={() => setShowEmoji((v) => !v)} />
                <IconButton name="heart" color="#fff" size={28} label="React with a heart" onPress={() => react('❤️')} />
                <ConnectIcon room={room} />
              </>
            }
          />
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

function useConnect(room: ActiveRoom) {
  const { api, setRoom } = useSession();
  const done = room.alreadyFollowing || room.requestSent;
  const [state, setState] = useState<'idle' | 'sent' | 'error'>(done ? 'sent' : 'idle');
  const [msg, setMsg] = useState<string | null>(room.alreadyFollowing ? 'You follow them.' : room.requestSent ? 'Request sent.' : null);
  const connect = async () => {
    try {
      await api.connect(room.moment.id);
      setRoom({ ...room, requestSent: true });
      setState('sent');
      setMsg('Request sent. If they accept, you follow them.');
    } catch (e) {
      setState('error');
      setMsg((e as Error).message);
    }
  };
  return { state, msg, connect };
}

function ConnectIcon({ room }: { room: ActiveRoom }) {
  const { state, msg, connect } = useConnect(room);
  const [toast, setToast] = useState(false);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(false), 3000);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <View>
      <IconButton
        name={state === 'sent' ? 'person-circle' : 'person-add'}
        color="#fff"
        size={27}
        label={state === 'sent' ? 'Request sent' : 'Ask to connect'}
        onPress={() => {
          if (state !== 'sent') void connect();
          setToast(true);
        }}
      />
      {toast && msg ? (
        <View style={{ position: 'absolute', bottom: 48, right: 0, width: 230, backgroundColor: 'rgba(0,0,0,0.8)', borderRadius: 10, padding: 10 }}>
          <Text style={{ color: '#fff', fontSize: 13 }}>{state === 'idle' ? 'Ask the broadcaster to connect' : msg}</Text>
        </View>
      ) : null}
    </View>
  );
}

function ListenerEnded({ room, onLeave }: { room: ActiveRoom; onLeave: () => void }) {
  const { state, msg, connect } = useConnect(room);
  return (
    <LinearGradient colors={['#1F1C2C', '#3A3557']} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
        <Icon name="moon-outline" size={40} color="#fff" />
        <Text style={{ color: '#fff', fontSize: 28, fontWeight: '900' }}>This Moment has ended</Text>
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 16 }}>“{room.moment.title}” is gone now. Nothing was recorded.</Text>
        <View style={{ backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 16, padding: 16, gap: 10 }}>
          <View style={st.row}>
            <Avatar name={room.moment.broadcaster.name} anonymous={room.moment.broadcaster.anonymous} size={40} />
            <Text style={{ color: '#fff', fontWeight: '700', flex: 1 }}>{room.moment.broadcaster.name}</Text>
          </View>
          <Text style={{ color: 'rgba(255,255,255,0.8)' }}>Enjoyed it? You can still ask to connect for the next 30 minutes. If they accept, you'll follow them.</Text>
          <Button title={state === 'sent' ? 'Request sent' : 'Ask to connect'} icon={state === 'sent' ? 'checkmark' : 'person-add'} disabled={state === 'sent'} onPress={() => void connect()} />
          {msg ? <Text style={{ color: state === 'error' ? '#FFD7D7' : 'rgba(255,255,255,0.8)' }}>{msg}</Text> : null}
        </View>
        <Button title="Back to Home" kind="light" onPress={onLeave} />
      </SafeAreaView>
    </LinearGradient>
  );
}
