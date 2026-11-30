import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Linking, Modal, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { fileUrl, type NowPlaying, type PickedImage, type RadioProvider } from '../../lib/api';
import { Button, colors, Icon, RING, st } from '../ui';
import { DRIFT_MS, targetNow, type PlayerReport, type SyncTarget } from './sync';
import { YouTubePlayer } from './YouTubePlayer';

export type { SyncTarget, PlayerReport } from './sync';

const PROVIDER_LABEL: Record<RadioProvider, string> = { youtube: 'YouTube', spotify: 'Spotify', file: 'Own music' };
const PROVIDER_ICON: Record<RadioProvider, string> = { youtube: 'logo-youtube', spotify: 'musical-note', file: 'disc' };

/** Animated equaliser bars, the "on air" sign. */
export function Equalizer({ playing, color = '#fff' }: { playing: boolean; color?: string }) {
  const bars = useRef([0, 1, 2, 3].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    if (!playing) {
      bars.forEach((b) => b.setValue(0.3));
      return;
    }
    const loops = bars.map((b, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(b, { toValue: 1, duration: 300 + i * 90, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(b, { toValue: 0.25, duration: 300 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [playing, bars]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 18 }}>
      {bars.map((b, i) => (
        <Animated.View key={i} style={{ width: 4, height: 18, borderRadius: 2, backgroundColor: color, transform: [{ scaleY: b }] }} />
      ))}
    </View>
  );
}

/** Plays the host's uploaded music file, kept in sync with `target`. */
function FilePlayer({ url, target, onReport, host }: { url: string; target: SyncTarget | null; onReport?: (r: PlayerReport) => void; host: boolean }) {
  const player = useAudioPlayer(fileUrl(url));
  const status = useAudioPlayerStatus(player);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }).catch(() => {});
  }, []);

  const apply = (t: SyncTarget) => {
    const want = targetNow(t) / 1000;
    if (Math.abs(player.currentTime - want) * 1000 > DRIFT_MS) void player.seekTo(want).catch(() => {});
    if (t.playing) player.play();
    else player.pause();
  };

  useEffect(() => {
    if (target && status.isLoaded) apply(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, status.isLoaded]);

  useEffect(() => {
    onReport?.({ positionMs: Math.round(status.currentTime * 1000), playing: status.playing });
    // A browser may block audio until a tap.
    setBlocked(!host && !!target?.playing && status.isLoaded && !status.playing && !status.isBuffering);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.floor(status.currentTime), status.playing, status.isLoaded]);

  return blocked && target ? (
    <Pressable onPress={() => apply(target)} style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 18, paddingVertical: 10, alignSelf: 'center' }}>
      <Text style={{ fontWeight: '800', color: colors.text }}>Tap to listen along</Text>
    </Pressable>
  ) : null;
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * The radio on stage: the official YouTube player, the host's own music, or a Spotify
 * card (each listener plays it in their own Spotify). Shown in the middle of the live screen.
 */
export function RadioStage({
  np,
  target,
  host,
  onReport,
  onTogglePlay,
  onPick,
}: {
  np: NowPlaying | null;
  target: SyncTarget | null;
  host: boolean;
  onReport?: (r: PlayerReport) => void;
  onTogglePlay?: () => void;
  onPick?: () => void;
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  if (!np) {
    return (
      <View style={{ alignItems: 'center', gap: 14, paddingHorizontal: 30 }}>
        <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="radio" size={58} color="#fff" />
        </View>
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18, textAlign: 'center' }}>{host ? 'Your station is on air' : 'The host is picking a song…'}</Text>
        {host ? <Button title="Pick something to play" icon="musical-notes" onPress={() => onPick?.()} /> : null}
      </View>
    );
  }

  const playing = target?.playing ?? np.playing;
  const pos = target ? targetNow(target) : np.positionMs;
  return (
    // The host's side rail sits on the right, so leave room for it.
    <View style={{ width: '100%', paddingLeft: 18, paddingRight: host ? 72 : 18, gap: 12 }}>
      <View style={[st.row, { gap: 8 }]}>
        <View style={{ backgroundColor: colors.live, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 10, letterSpacing: 1 }}>ON AIR</Text>
        </View>
        <Equalizer playing={playing} />
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '700' }}>
          {PROVIDER_LABEL[np.provider].toUpperCase()} · {np.provider === 'spotify' ? 'listen along' : mmss(pos)}
        </Text>
      </View>

      {np.provider === 'youtube' ? (
        <YouTubePlayer videoId={np.ref} target={target} controls={host} onReport={onReport} />
      ) : (
        <LinearGradient
          colors={np.provider === 'spotify' ? ['#1DB954', '#0E5A2A', '#121212'] : [RING[0], RING[1], RING[2]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ width: '100%', aspectRatio: 1.4, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
        >
          {np.thumb ? <Image source={{ uri: np.thumb }} style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.55 }} /> : null}
          <Icon name={PROVIDER_ICON[np.provider]} size={64} color="#fff" />
          {np.provider === 'file' && np.url ? <FilePlayer url={np.url} target={target} onReport={onReport} host={host} /> : null}
        </LinearGradient>
      )}

      <View style={{ gap: 2 }}>
        <Text numberOfLines={2} style={{ color: '#fff', fontWeight: '900', fontSize: 20 }}>
          {np.title}
        </Text>
        {np.author ? <Text style={{ color: 'rgba(255,255,255,0.8)' }}>{np.author}</Text> : null}
      </View>

      {np.provider === 'spotify' && np.link ? (
        <View style={{ gap: 6 }}>
          <Pressable onPress={() => void Linking.openURL(np.link!)} style={{ backgroundColor: '#1DB954', borderRadius: 24, paddingVertical: 12, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
            <Icon name="play" size={18} color="#000" />
            <Text style={{ fontWeight: '800', color: '#000' }}>{host ? 'Open in Spotify' : 'Play along in Spotify'}</Text>
          </Pressable>
          <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>
            {host ? 'Play it in Spotify. Listeners get a button to play the same song in their own Spotify.' : 'Plays the same song in your own Spotify, while you keep listening to the host here.'}
          </Text>
        </View>
      ) : null}
      {host && np.provider === 'file' ? (
        <Pressable onPress={onTogglePlay} accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} style={{ alignSelf: 'center', width: 56, height: 56, borderRadius: 28, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={playing ? 'pause' : 'play'} size={28} color="#000" />
        </Pressable>
      ) : null}
      {!host && np.provider !== 'spotify' ? (
        <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>
          {np.provider === 'youtube' ? 'Playing from YouTube on your phone, in sync with the host.' : "Playing the host's own music, in sync."}
        </Text>
      ) : null}
    </View>
  );
}

/** Host's sheet to put something on the radio. */
export function RadioSheet({
  visible,
  onClose,
  onLink,
  onFile,
  onStop,
  playing,
}: {
  visible: boolean;
  onClose: () => void;
  onLink: (provider: 'youtube' | 'spotify', link: string) => Promise<void>;
  onFile: (file: PickedImage) => Promise<void>;
  onStop?: () => void;
  playing: boolean;
}) {
  const [tab, setTab] = useState<RadioProvider>('youtube');
  const [link, setLink] = useState('');
  const [file, setFile] = useState<PickedImage | null>(null);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setLink('');
      setFile(null);
      setRights(false);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    setFile({ uri: a.uri, fileName: a.name, mimeType: a.mimeType, file: a.file });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={onClose} />
      <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, gap: 14, paddingBottom: 34 }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line }} />
        <View style={st.between}>
          <Text style={st.h2}>Play on your radio</Text>
          {playing && onStop ? <Button small kind="secondary" title="Stop radio" icon="stop" onPress={onStop} /> : null}
        </View>
        <View style={{ flexDirection: 'row', backgroundColor: colors.soft, borderRadius: 12, padding: 3 }}>
          {(['youtube', 'spotify', 'file'] as const).map((p) => (
            <Pressable key={p} onPress={() => setTab(p)} accessibilityState={{ selected: tab === p }} style={{ flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center', backgroundColor: tab === p ? '#fff' : 'transparent' }}>
              <Text style={{ fontWeight: '700', color: tab === p ? colors.text : colors.muted }}>{PROVIDER_LABEL[p]}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'file' ? (
          <>
            <Text style={st.muted}>Stream a song from your phone. Use only music you made or have the right to share.</Text>
            <Button kind="secondary" icon="folder-open-outline" title={file ? (file.fileName ?? 'Music file') : 'Choose a music file'} onPress={() => void pick()} />
            <View style={st.between}>
              <Text style={[st.body, { flex: 1 }]}>I own this music or have the right to share it</Text>
              <Switch value={rights} onValueChange={setRights} trackColor={{ true: RING[1], false: colors.line }} thumbColor="#fff" />
            </View>
            <Button title="Upload and play" icon="play" busy={busy} disabled={!file || !rights} onPress={() => file && void run(() => onFile(file))} />
            <Text style={st.muted}>The file is deleted when your Moment ends.</Text>
          </>
        ) : (
          <>
            <Text style={st.muted}>
              {tab === 'youtube'
                ? 'Paste a YouTube or YouTube Music link. Listeners play it from YouTube on their own phones, in sync with you.'
                : 'Paste a Spotify song link (Share, then Copy link). Listeners get a button to play it in their own Spotify.'}
            </Text>
            <TextInput
              value={link}
              onChangeText={setLink}
              placeholder={tab === 'youtube' ? 'https://youtu.be/…' : 'https://open.spotify.com/track/…'}
              placeholderTextColor={colors.faint}
              autoCapitalize="none"
              autoCorrect={false}
              style={st.input}
              accessibilityLabel={`${PROVIDER_LABEL[tab]} link`}
            />
            <Button title="Play" icon="play" busy={busy} disabled={!link.trim()} onPress={() => void run(() => onLink(tab as 'youtube' | 'spotify', link.trim()))} />
          </>
        )}
        {error ? <Text style={st.error}>{error}</Text> : null}
        <View style={[st.row, { gap: 6 }]}>
          <Icon name="headset-outline" size={14} color={colors.muted} />
          <Text style={[st.muted, { flex: 1 }]}>Wear headphones so your mic doesn't pick up the music. You can keep talking over it.</Text>
        </View>
      </View>
    </Modal>
  );
}
