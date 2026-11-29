import { randomUUID } from 'node:crypto';
import type { ConnectionRequest, Moment, User } from './types.js';

/**
 * In-memory store for the starter. Data is lost on restart.
 * Next step: PostgreSQL + PostGIS (or Redis GEO for the live Moments) behind the same shape.
 */
export class MemoryStore {
  users = new Map<string, User>();
  moments = new Map<string, Moment>();
  requests = new Map<string, ConnectionRequest>();
  /** followerId -> set of user ids they follow */
  following = new Map<string, Set<string>>();

  id(): string {
    return randomUUID();
  }

  follows(followerId: string, targetId: string): boolean {
    return this.following.get(followerId)?.has(targetId) ?? false;
  }

  follow(followerId: string, targetId: string) {
    const set = this.following.get(followerId) ?? new Set<string>();
    set.add(targetId);
    this.following.set(followerId, set);
  }

  unfollow(followerId: string, targetId: string) {
    this.following.get(followerId)?.delete(targetId);
  }

  followersOf(targetId: string): string[] {
    return [...this.following.entries()].filter(([, s]) => s.has(targetId)).map(([id]) => id);
  }
}
