import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { api, type LiveKitAccess, type MomentCard } from './api';

type Me = { id: string; name: string };

/** The room you are in right now, handed from the Start / Discover screens to the Moment screen. */
export type ActiveRoom = { role: 'host' | 'listener'; moment: MomentCard; livekit: LiveKitAccess; alias?: string; alreadyFollowing?: boolean; requestSent?: boolean };

type Session = {
  me: Me | null;
  setMe: (m: Me | null) => void;
  api: ReturnType<typeof api>;
  room: ActiveRoom | null;
  setRoom: (r: ActiveRoom | null) => void;
};

const Ctx = createContext<Session | null>(null);

/** Holds the signed-in user. Dev-only: kept in memory, gone when the app restarts. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [room, setRoom] = useState<ActiveRoom | null>(null);
  const value = useMemo(() => ({ me, setMe, api: api(me?.id ?? null), room, setRoom }), [me, room]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}
