import type { MediaKind } from './api';

export const MEDIA_LABELS: Record<MediaKind, string> = {
  audio: 'Music / sound',
  voice: 'Voice',
  camera: 'Live camera',
  image: 'Photo',
  video: 'Video',
  screen: 'Screen',
};

/** What the starter can actually send today. The rest are on the roadmap (see README). */
export const LIVE_MEDIA: MediaKind[] = ['audio', 'voice', 'camera'];

export const MEDIA_ICON: Record<MediaKind, string> = { audio: '🎵', voice: '🎙️', camera: '📷', image: '🖼️', video: '🎬', screen: '📱' };
