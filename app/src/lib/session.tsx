import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type LiveKitAccess, type MomentCard, type Person, type Photo } from './api';

/** The room you are in right now, handed from Go Live / Home to the Moment screen. */
export type ActiveRoom = {
  role: 'host' | 'listener';
  moment: MomentCard;
  livekit: LiveKitAccess;
  alias?: string;
  alreadyFollowing?: boolean;
  requestSent?: boolean;
  photos?: Photo[];
};

type Session = {
  me: Person | null;
  ready: boolean;
  setMe: (m: Person | null) => void;
  api: ReturnType<typeof api>;
  room: ActiveRoom | null;
  setRoom: (r: ActiveRoom | null) => void;
  /** Pending connection requests, for the Activity badge. */
  pending: number;
  refreshPending: () => Promise<void>;
};

const Ctx = createContext<Session | null>(null);
const KEY = 'sym.me';
const POLL_MS = 20_000;

/** Holds the signed-in user (dev sign-in, remembered on the device). */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMeState] = useState<Person | null>(null);
  const [ready, setReady] = useState(false);
  const [room, setRoom] = useState<ActiveRoom | null>(null);
  const [pending, setPending] = useState(0);
  const client = useMemo(() => api(me?.id ?? null), [me?.id]);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => raw && setMeState(JSON.parse(raw) as Person))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const setMe = useCallback((m: Person | null) => {
    setMeState(m);
    setPending(0);
    void (m ? AsyncStorage.setItem(KEY, JSON.stringify(m)) : AsyncStorage.removeItem(KEY)).catch(() => {});
  }, []);

  const refreshPending = useCallback(async () => {
    if (!me) return;
    try {
      setPending((await client.incoming()).requests.length);
    } catch (e) {
      // The account was wiped on the server (dev database reset): sign out.
      if ((e as Error).message.startsWith('Unknown user')) setMe(null);
    }
  }, [client, me, setMe]);

  useEffect(() => {
    void refreshPending();
    const t = setInterval(() => void refreshPending(), POLL_MS);
    return () => clearInterval(t);
  }, [refreshPending]);

  const value = useMemo(
    () => ({ me, ready, setMe, api: client, room, setRoom, pending, refreshPending }),
    [me, ready, setMe, client, room, pending, refreshPending],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}
