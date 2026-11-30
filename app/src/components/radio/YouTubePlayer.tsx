import { useEffect, useMemo, useRef, type ComponentType, type Ref } from 'react';
import { View } from 'react-native';
import RNWebView, { type WebViewProps } from 'react-native-webview';
import { type PlayerReport, type SyncTarget, youtubeScript } from './sync';

type Handle = { injectJavaScript: (js: string) => void };
// The package's class typing doesn't line up with React 19's; describe what we use.
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<Handle> }>;

/** Embedded YouTube player (the official IFrame player, shown on screen as YouTube requires). */
export function YouTubePlayer({ videoId, target, controls, onReport }: { videoId: string; target: SyncTarget | null; controls: boolean; onReport?: (r: PlayerReport) => void }) {
  const web = useRef<Handle>(null);
  const origin = 'https://shareyourmoment.app';
  const html = useMemo(
    () => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#sym-yt{margin:0;height:100%;width:100%;background:#000}</style></head>
<body><div id="sym-yt"></div><script>window.__symSend=function(s){window.ReactNativeWebView.postMessage(s)};${youtubeScript({ videoId, controls, origin })}</script>
<script src="https://www.youtube.com/iframe_api"></script></body></html>`,
    [videoId, controls],
  );

  useEffect(() => {
    if (target) web.current?.injectJavaScript(`window.__symApply(${JSON.stringify(target)});true;`);
  }, [target]);

  return (
    <View style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', borderRadius: 14, overflow: 'hidden' }}>
      <WebView
        ref={web}
        source={{ html, baseUrl: origin }}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        onLoadEnd={() => target && web.current?.injectJavaScript(`window.__symApply(${JSON.stringify(target)});true;`)}
        onMessage={(e) => {
          try {
            const m = JSON.parse(e.nativeEvent.data) as { type: string; ms?: number; playing?: boolean };
            if (m.type === 'time' && onReport) onReport({ positionMs: m.ms ?? 0, playing: !!m.playing });
          } catch {
            // ignore
          }
        }}
        style={{ backgroundColor: '#000' }}
      />
    </View>
  );
}
