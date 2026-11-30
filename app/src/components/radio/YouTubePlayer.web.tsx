import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { type PlayerReport, type SyncTarget, youtubeScript } from './sync';

type Win = Window & { __symApply?: (t: SyncTarget) => void; __symSend?: (s: string) => void; onYouTubeIframeAPIReady?: () => void; YT?: unknown };

/** Web build: the same official YouTube IFrame player, mounted straight into the page. */
export function YouTubePlayer({ videoId, target, controls, onReport }: { videoId: string; target: SyncTarget | null; controls: boolean; onReport?: (r: PlayerReport) => void }) {
  const [needsTap, setNeedsTap] = useState(false);
  const report = useRef(onReport);
  report.current = onReport;
  const latest = useRef(target);
  latest.current = target;

  useEffect(() => {
    const w = window as Win;
    w.__symSend = (s: string) => {
      const m = JSON.parse(s) as { type: string; ms?: number; playing?: boolean; started?: boolean };
      if (m.type === 'time') {
        report.current?.({ positionMs: m.ms ?? 0, playing: !!m.playing });
        // The browser blocked autoplay with sound: ask for a tap.
        setNeedsTap(!!latest.current?.playing && !m.started);
      }
    };
    const host = document.getElementById('sym-yt-host');
    if (!host) return;
    host.innerHTML = '<div id="sym-yt" style="width:100%;height:100%"></div>';
    // Run the shared player script (defines onYouTubeIframeAPIReady and __symApply).
    const stop = new Function(
      youtubeScript({ videoId, controls, origin: window.location.origin }) +
        ';window.onYouTubeIframeAPIReady=onYouTubeIframeAPIReady;return function(){clearInterval(__iv);try{player&&player.destroy()}catch(e){}};',
    )() as () => void;
    if (w.YT && (w.YT as { Player?: unknown }).Player) w.onYouTubeIframeAPIReady?.();
    else if (!document.getElementById('sym-yt-api')) {
      const tag = document.createElement('script');
      tag.id = 'sym-yt-api';
      tag.src = 'https://www.youtube.com/iframe_api';
      document.body.appendChild(tag);
    }
    return () => {
      stop();
      w.__symApply = undefined;
      host.innerHTML = '';
    };
  }, [videoId, controls]);

  useEffect(() => {
    if (target) (window as Win).__symApply?.(target);
  }, [target]);

  return (
    <View style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', borderRadius: 14, overflow: 'hidden' }}>
      <View nativeID="sym-yt-host" style={{ width: '100%', height: '100%' }} />
      {needsTap ? (
        <Pressable
          onPress={() => latest.current && (window as Win).__symApply?.({ ...latest.current })}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' }}
        >
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>Tap to listen along</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
