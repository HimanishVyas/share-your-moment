import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { LatLng, MomentCard } from './api';
import { currentLocation } from './location';
import { useSession } from './session';

const POLL_MS = 15_000;

/** Live Moments around you and from people you follow. Refreshes while the screen is focused. */
export function useDiscover() {
  const { api, me, setRoom } = useSession();
  const [nearby, setNearby] = useState<MomentCard[]>([]);
  const [following, setFollowing] = useState<MomentCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [noLocation, setNoLocation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const at = useRef<LatLng | null>(null);

  const refresh = useCallback(
    async (quiet = false) => {
      if (!me) return;
      if (!quiet) setLoading(true);
      try {
        const live = await api.myLiveMoment();
        if (live.moment) {
          // You are already broadcasting (e.g. the app restarted). Go back in.
          const { livekit } = await api.hostToken(live.moment.id);
          setRoom({ role: 'host', moment: live.moment, livekit });
          router.push('/moment');
          return;
        }
        at.current = (await currentLocation()) ?? at.current;
        setNoLocation(!at.current);
        const res = await api.discover(at.current ?? { lat: 0, lng: 0 });
        setNearby(at.current ? res.nearby : []);
        setFollowing(res.following);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
        setLoaded(true);
      }
    },
    [api, me, setRoom],
  );

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const t = setInterval(() => void refresh(true), POLL_MS);
      return () => clearInterval(t);
    }, [refresh]),
  );

  return { nearby, following, loading, loaded, noLocation, error, refresh };
}

/** Join a Moment and open the live screen. */
export function useJoin() {
  const { api, setRoom } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState<string | null>(null);
  const join = useCallback(
    async (m: MomentCard) => {
      setError(null);
      setJoining(m.id);
      try {
        const at = m.mode === 'nearby' ? await currentLocation() : null;
        const res = await api.join(m.id, at ?? undefined);
        setRoom({ role: 'listener', moment: res.moment, livekit: res.livekit, alias: res.you.alias, alreadyFollowing: res.alreadyFollowing, photos: res.photos });
        router.push('/moment');
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setJoining(null);
      }
    },
    [api, setRoom],
  );
  return { join, error, joining, clearError: () => setError(null) };
}
