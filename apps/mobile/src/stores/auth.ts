import { create } from "zustand";
import { getAuthToken, setAuthToken, storage, KEYS, hydrateStorage } from "@/lib/storage";
import { registerPushToken, unregisterPushToken } from "@/lib/push";
import { api, ApiError } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { wsClient } from "@/lib/ws";

type User = {
  id: string;
  name: string;
  avatar?: string | null;
  globalRole?: string;
  tier?: string;
};

type AuthState = {
  token: string | null;
  user: User | null;
  isReady: boolean;
  hydrate: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Swaps a sign-in more than a day old for a fresh one. */
  renew: () => Promise<void>;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
};

/** What this phone still holds of whoever was signed in: their connection,
 *  what was waiting to go out on it, and every answer kept for their screens. */
function forgetPerson() {
  wsClient.close();
  queryClient.clear();
}

const RENEW_EVERY_MS = 12 * 3600_000;
let renewAsked = 0;

async function fetchFullUser(id: string): Promise<User | null> {
  try {
    const p = await api<any>(`/profile/${id}`);
    if (!p?.id) return null;
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      globalRole: p.globalRole,
      tier: p.tier,
    };
  } catch {
    return null;
  }
}

export const useAuth = create<AuthState>((set, get) => ({
  token: null,
  user: null,
  isReady: false,
  hydrate: async () => {
    await hydrateStorage();
    const token = getAuthToken();
    const userRaw = storage.getString(KEYS.userId);
    let user: User | null = null;
    if (userRaw) {
      try {
        user = JSON.parse(userRaw);
      } catch {}
    }
    set({ token, user, isReady: true });
    if (token) {
      // A screen opened straight from a link asked before the token was read.
      wsClient.resume();
      get().renew();
      registerPushToken().catch(() => {});
      if (user?.id) {
        fetchFullUser(user.id)
          .then((full) => {
            if (full) {
              storage.set(KEYS.userId, JSON.stringify(full));
              set({ user: full });
            }
          })
          .catch(() => {});
      }
    }
  },
  refreshUser: async () => {
    const id = get().user?.id;
    if (!id) return;
    const full = await fetchFullUser(id);
    if (full) {
      storage.set(KEYS.userId, JSON.stringify(full));
      set({ user: full });
    }
  },
  renew: async () => {
    const token = getAuthToken();
    if (!token || Date.now() - renewAsked < RENEW_EVERY_MS) return;
    renewAsked = Date.now();
    const r = await api<{ token?: string }>("/auth/renew", { method: "POST" }).catch((e) => {
      if (!(e instanceof ApiError)) renewAsked = 0; // no signal: ask again next time
      return null;
    });
    if (!r?.token || token !== getAuthToken()) return;
    setAuthToken(r.token);
    set({ token: r.token });
  },
  signIn: (token, user) => {
    if (get().user?.id !== user.id) forgetPerson();
    renewAsked = Date.now();
    setAuthToken(token);
    storage.set(KEYS.userId, JSON.stringify(user));
    set({ token, user });
    wsClient.resume();
    registerPushToken().catch(() => {});
    fetchFullUser(user.id)
      .then((full) => {
        if (full) {
          storage.set(KEYS.userId, JSON.stringify(full));
          set({ user: full });
        }
      })
      .catch(() => {});
  },
  signOut: () => {
    unregisterPushToken().catch(() => {});
    forgetPerson();
    setAuthToken(null);
    storage.remove(KEYS.userId);
    set({ token: null, user: null });
  },
}));
