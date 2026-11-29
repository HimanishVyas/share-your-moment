import { AudioSession, LiveKitRoom, useDataChannel, useLocalParticipant, useRemoteParticipants, useTracks, VideoTrack, isTrackReference } from '@livekit/react-native';
import { router } from 'expo-router';
import { Track } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Chips, s } from '../components/ui';
import type { MediaKind } from '../lib/api';
import { currentLocation } from '../lib/location';
import { LIVE_MEDIA, MEDIA_ICON, MEDIA_LABELS } from '../lib/media';
import { useSession, type ActiveRoom } from '../lib/session';

const REACTIONS = ['❤️', '😍', '🔥', '👏', '🙏', '😂'];
const HEARTBEAT_MS = 30_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * The live room. LiveKit carries the audio/video; nothing is recorded.
 * The host publishes mic (and camera when switched to it). Listeners only subscribe.
 */
export default function MomentScreen() {
  const { room, setRoom } = useSession();
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    void AudioSession.startAudioSession();
    return () => {
      void AudioSession.stopAudioSession();
    };
  }, []);

  if (!room) {
    return (
      <View style={[s.screen, s.pad]}>
        <Text style={s.body}>No Moment open.</Text>
        <Button title="Home" onPress={() => router.replace('/')} />
      </View>
    );
  }

  const leave = () => {
    setRoom(null);
    router.replace('/');
  };

  return (
    <LiveKitRoom
      serverUrl={room.livekit.url}
      token={room.livekit.token}
      connect={!ended}
      audio={room.role === 'host'}
      video={room.role === 'host' && room.moment.media === 'camera'}
      onDisconnected={() => setEnded(true)}
    >
      {ended && room.role === 'listener' ? (
        <View style={[s.screen, s.pad]}>
          <Text style={s.h1}>This Moment has ended</Text>
          <Text style={s.muted}>It's gone now. Nothing was recorded.</Text>
          <ConnectButton room={room} />
          <Button kind="secondary" title="Back to discover" onPress={leave} />
        </View>
      ) : room.role === 'host' ? (
        <HostView room={room} onEnd={leave} />
      ) : (
        <ListenerView room={room} onLeave={leave} />
      )}
    </LiveKitRoom>
  );
}

function useReactions() {
  const [recent, setRecent] = useState<string[]>([]);
  const { send } = useDataChannel('reactions', (msg) => {
    const emoji = decoder.decode(msg.payload);
    if (REACTIONS.includes(emoji)) setRecent((r) => [...r.slice(-7), emoji]);
  });
  const react = (emoji: string) => {
    void send(encoder.encode(emoji), { reliable: false });
    setRecent((r) => [...r.slice(-7), emoji]);
  };
  return { recent, react };
}

function Stage({ mediaLabel }: { mediaLabel: string }) {
  const tracks = useTracks([Track.Source.Camera]).filter(isTrackReference);
  const cam = tracks[0];
  return (
    <View style={{ height: 320, borderRadius: 12, overflow: 'hidden', backgroundColor: '#1D1D1F', alignItems: 'center', justifyContent: 'center' }}>
      {cam ? (
        <VideoTrack trackRef={cam} style={{ width: '100%', height: '100%' }} objectFit="cover" />
      ) : (
        <Text style={{ color: '#fff', fontSize: 18 }}>{mediaLabel}</Text>
      )}
    </View>
  );
}

function HostView({ room, onEnd }: { room: ActiveRoom; onEnd: () => void }) {
  const { api } = useSession();
  const { localParticipant } = useLocalParticipant();
  const listeners = useRemoteParticipants();
  const [media, setMedia] = useState<MediaKind>(room.moment.media);
  const [error, setError] = useState<string | null>(null);
  const { recent } = useReactions();
  const { send: sendState } = useDataChannel('state');
  const id = room.moment.id;

  // Keep the Moment alive in discovery. A nearby broadcaster on the move updates their location.
  const nearby = room.moment.mode === 'nearby';
  const beat = useRef<() => Promise<void>>(async () => {});
  beat.current = async () => {
    try {
      const location = nearby ? await currentLocation() : null;
      await api.heartbeat(id, location ?? undefined);
    } catch {
      // Network blip; next beat will retry.
    }
  };
  useEffect(() => {
    const t = setInterval(() => void beat.current(), HEARTBEAT_MS);
    return () => clearInterval(t);
  }, []);

  const switchTo = async (next: MediaKind) => {
    setError(null);
    try {
      await localParticipant.setMicrophoneEnabled(true);
      await localParticipant.setCameraEnabled(next === 'camera');
      await api.switchMedia(id, next);
      setMedia(next);
      void sendState(encoder.encode(JSON.stringify({ media: next })), { reliable: true });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const end = async () => {
    try {
      await api.endMoment(id);
    } finally {
      onEnd();
    }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <Text style={s.h1}>🔴 {room.moment.title}</Text>
      <Text style={s.muted}>
        You're live as {room.moment.broadcaster.name}
        {room.moment.broadcaster.anonymous ? ' (anonymous)' : ''} · {listeners.length} here now
      </Text>
      <Stage mediaLabel={`${MEDIA_ICON[media]} ${MEDIA_LABELS[media]}`} />
      <Text style={{ fontSize: 28 }}>{recent.join(' ')}</Text>
      <Text style={s.label}>Sharing</Text>
      <Chips value={media} onChange={switchTo} options={LIVE_MEDIA.map((m) => ({ value: m, label: MEDIA_LABELS[m] }))} />
      {media === 'audio' ? <Text style={s.muted}>Your microphone picks up the music around you. Direct app-audio sharing is on the roadmap.</Text> : null}
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Button kind="danger" title="End Moment" onPress={end} />
      <Text style={s.muted}>When you end it, the live Moment disappears for everyone. Nothing is recorded.</Text>
    </ScrollView>
  );
}

function ListenerView({ room, onLeave }: { room: ActiveRoom; onLeave: () => void }) {
  const [media, setMedia] = useState<MediaKind>(room.moment.media);
  // Everyone else in the room except the broadcaster.
  const others = useRemoteParticipants().filter((p) => !p.identity.startsWith('host-'));
  const { recent, react } = useReactions();
  useDataChannel('state', (msg) => {
    try {
      const { media: next } = JSON.parse(decoder.decode(msg.payload)) as { media: MediaKind };
      if (LIVE_MEDIA.includes(next)) setMedia(next);
    } catch {
      // ignore malformed
    }
  });

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <Text style={s.h1}>{room.moment.title}</Text>
      <Text style={s.muted}>
        with {room.moment.broadcaster.name}
        {room.moment.broadcaster.anonymous ? ' (anonymous)' : ''} · you are "{room.alias}" · {others.length === 1 ? '1 other listener' : `${others.length} other listeners`} here
      </Text>
      <Stage mediaLabel={`${MEDIA_ICON[media]} ${MEDIA_LABELS[media]}`} />
      <Text style={{ fontSize: 28, minHeight: 34 }}>{recent.join(' ')}</Text>
      <View style={s.row}>
        {REACTIONS.map((e) => (
          <Text key={e} onPress={() => react(e)} style={{ fontSize: 30, padding: 4 }} accessibilityRole="button" accessibilityLabel={`React ${e}`}>
            {e}
          </Text>
        ))}
      </View>
      <ConnectButton room={room} />
      <Button kind="secondary" title="Leave" onPress={onLeave} />
    </ScrollView>
  );
}

function ConnectButton({ room }: { room: ActiveRoom }) {
  const { api, setRoom } = useSession();
  const done = room.alreadyFollowing || room.requestSent;
  const [state, setState] = useState<'idle' | 'sent' | 'error'>(done ? 'sent' : 'idle');
  const [msg, setMsg] = useState<string | null>(room.alreadyFollowing ? 'You follow them.' : room.requestSent ? 'Request sent.' : null);
  if (room.role !== 'listener') return null;
  return (
    <View style={{ gap: 4 }}>
      <Button
        kind="secondary"
        title={state === 'sent' ? 'Request sent' : 'Send a connection request'}
        disabled={state === 'sent'}
        onPress={async () => {
          try {
            await api.connect(room.moment.id);
            setRoom({ ...room, requestSent: true });
            setState('sent');
            setMsg('If they accept, you will follow them and see their future Moments.');
          } catch (e) {
            setState('error');
            setMsg((e as Error).message);
          }
        }}
      />
      {msg ? <Text style={state === 'error' ? s.error : s.muted}>{msg}</Text> : null}
    </View>
  );
}
