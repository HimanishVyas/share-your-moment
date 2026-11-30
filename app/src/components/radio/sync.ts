/**
 * Where the radio should be right now. `at` is the local Date.now() when `positionMs`
 * was true, so a playing track's position moves on with the clock.
 */
export type SyncTarget = { positionMs: number; playing: boolean; at: number };

export const targetNow = (t: SyncTarget) => t.positionMs + (t.playing ? Date.now() - t.at : 0);

/** How far apart (ms) a listener may drift before we seek to catch up. */
export const DRIFT_MS = 2000;

/** What a player reports back about itself. */
export type PlayerReport = { positionMs: number; playing: boolean };

/**
 * The YouTube IFrame Player page, shared by the native WebView and the web build.
 * `send` posts {type:'time'|'ended'|'error'|'blocked', ...} back to the app.
 */
export function youtubeScript(opts: { videoId: string; controls: boolean; origin: string }) {
  return `
var player, ready = false, pending = null, started = false;
function send(m){ try { window.__symSend(JSON.stringify(m)); } catch (e) {} }
function onYouTubeIframeAPIReady(){
  player = new YT.Player('sym-yt', {
    width: '100%', height: '100%', videoId: ${JSON.stringify(opts.videoId)},
    playerVars: { playsinline: 1, autoplay: 1, controls: ${opts.controls ? 1 : 0}, rel: 0, modestbranding: 1, origin: ${JSON.stringify(opts.origin)} },
    events: {
      onReady: function(){ ready = true; if (pending) { window.__symApply(pending); pending = null; } },
      onStateChange: function(e){ if (e.data === 1) started = true; if (e.data === 0) send({ type: 'ended' }); report(); },
      onError: function(e){ send({ type: 'error', code: e.data }); }
    }
  });
}
function report(){ if (ready && player.getCurrentTime) send({ type: 'time', ms: Math.round(player.getCurrentTime() * 1000), playing: player.getPlayerState() === 1, started: started }); }
window.__symApply = function(t){
  if (!ready) { pending = t; return; }
  var want = (t.positionMs + (t.playing ? Date.now() - t.at : 0)) / 1000;
  if (Math.abs(player.getCurrentTime() - want) * 1000 > ${DRIFT_MS}) player.seekTo(want, true);
  if (t.playing) player.playVideo(); else player.pauseVideo();
};
var __iv = setInterval(report, 1000);
`;
}
