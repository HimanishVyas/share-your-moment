import type { MediaKind } from './api';

export const MEDIA_LABELS: Record<MediaKind, string> = {
  audio: 'Live sound',
  voice: 'Voice',
  camera: 'Camera',
  image: 'Photos',
  video: 'Video',
  screen: 'Screen',
  radio: 'Radio',
};

/** What a Moment can start with. Photos are shared from inside a live Moment. */
export const START_MEDIA: MediaKind[] = ['radio', 'audio', 'voice', 'camera'];
/** What the host can switch between while live. */
export const LIVE_MEDIA: MediaKind[] = ['radio', 'audio', 'voice', 'camera', 'image'];

/** Ionicons names. */
export const MEDIA_ICON: Record<MediaKind, string> = {
  audio: 'musical-notes',
  voice: 'mic',
  camera: 'videocam',
  image: 'images',
  video: 'film',
  screen: 'phone-portrait',
  radio: 'radio',
};

/** Background gradient per media type, used on tiles and the live stage. */
export const MEDIA_GRADIENT: Record<MediaKind, [string, string, string]> = {
  audio: ['#3A1C71', '#D76D77', '#FFAF7B'],
  voice: ['#0F2027', '#2C5364', '#38B2AC'],
  camera: ['#141E30', '#243B55', '#4A6FA5'],
  image: ['#42275A', '#734B6D', '#C06C84'],
  video: ['#1F1C2C', '#928DAB', '#C9C6DB'],
  screen: ['#232526', '#414345', '#6B6E70'],
  radio: ['#0B0B2B', '#5B247A', '#E8590C'],
};
