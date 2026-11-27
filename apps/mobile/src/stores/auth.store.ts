import { create } from 'zustand';
import type {
  AuthResponse,
  LoginPayload,
  Organization,
  RegisterPayload,
  SafeUser,
} from '@lexmate/types';
import { SecureStorage } from '../lib/secure-store';
import { ApiError } from '../lib/api-client';
import { authService } from '../services/auth.service';
import { localDb } from '../lib/local-storage';
import { syncEngine } from '../lib/sync-engine';

const TOKEN_KEY = 'lexmate_auth_token';
const REFRESH_TOKEN_KEY = 'lexmate_refresh_token';
const PROFILE_CACHE_KEY = 'lexmate_cached_profile';

const GUEST_USER: SafeUser = {
  id: 'guest_user_local',
  organizationId: 'local_org',
  name: 'Offline Advocate',
  email: 'offline@lexmate.local',
  role: 'LAWYER',
  isActive: true,
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
};

const GUEST_ORGANIZATION: Organization = {
  id: 'local_org',
  name: 'Local Mobile Practice',
  slug: 'local-practice',
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

interface CachedProfile {
  user: SafeUser;
  organization: Organization;
}

interface AuthState {
  user: SafeUser | null;
  organization: Organization | null;
  token: string | null;
  isAuthenticated: boolean;
  isGuest: boolean;
  isLoading: boolean;
  setAuth: (response: AuthResponse) => Promise<void>;
  login: (payload: LoginPayload) => Promise<AuthResponse>;
  register: (payload: RegisterPayload) => Promise<AuthResponse>;
  enterGuestMode: () => Promise<void>;
  logout: () => Promise<void>;
  initializeAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  organization: null,
  token: null,
  isAuthenticated: false,
  isGuest: false,
  isLoading: true,

  setAuth: async (response: AuthResponse) => {
    await SecureStorage.setItem(TOKEN_KEY, response.tokens.accessToken);
    if (response.tokens.refreshToken) {
      await SecureStorage.setItem(REFRESH_TOKEN_KEY, response.tokens.refreshToken);
    }
    await SecureStorage.setItem(
      PROFILE_CACHE_KEY,
      JSON.stringify({ user: response.user, organization: response.organization }),
    );
    await localDb.setAppMode('AUTHENTICATED');
    await localDb.update((db) => {
      db.defaultOrgId = response.organization.id;
    });

    set({
      user: response.user,
      organization: response.organization,
      token: response.tokens.accessToken,
      isAuthenticated: true,
      isGuest: false,
      isLoading: false,
    });

    // Sync any offline/guest records created locally to cloud in chunks
    void syncEngine.syncNow();
  },

  login: async (payload: LoginPayload) => {
    const response = await authService.login(payload);
    await get().setAuth(response);
    return response;
  },

  register: async (payload: RegisterPayload) => {
    const response = await authService.register(payload);
    await get().setAuth(response);
    return response;
  },

  enterGuestMode: async () => {
    await localDb.setAppMode('GUEST');
    set({
      user: GUEST_USER,
      organization: GUEST_ORGANIZATION,
      token: null,
      isAuthenticated: false,
      isGuest: true,
      isLoading: false,
    });
  },

  logout: async () => {
    await SecureStorage.deleteItem(TOKEN_KEY);
    await SecureStorage.deleteItem(REFRESH_TOKEN_KEY);
    await SecureStorage.deleteItem(PROFILE_CACHE_KEY);
    await localDb.setAppMode(null);
    await localDb.clearSyncedRemoteCache();
    set({
      user: null,
      organization: null,
      token: null,
      isAuthenticated: false,
      isGuest: false,
      isLoading: false,
    });
  },

  initializeAuth: async () => {
    try {
      const token = await SecureStorage.getItem(TOKEN_KEY);
      if (token) {
        let cached: CachedProfile | null = null;
        try {
          const rawProfile = await SecureStorage.getItem(PROFILE_CACHE_KEY);
          if (rawProfile) cached = JSON.parse(rawProfile) as CachedProfile;
        } catch {
          cached = null;
        }

        // Hydrate cached user immediately so offline launch stays logged in seamlessly
        set({
          token,
          user: cached?.user ?? null,
          organization: cached?.organization ?? null,
          isAuthenticated: true,
          isGuest: false,
          isLoading: false,
        });

        try {
          const profile = await authService.getProfile();
          await SecureStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
          await localDb.update((db) => {
            db.defaultOrgId = profile.organization.id;
          });
          set({
            user: profile.user,
            organization: profile.organization,
            isAuthenticated: true,
            isGuest: false,
            isLoading: false,
          });
          void syncEngine.syncNow();
        } catch (err) {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            await SecureStorage.deleteItem(TOKEN_KEY);
            await SecureStorage.deleteItem(REFRESH_TOKEN_KEY);
            await SecureStorage.deleteItem(PROFILE_CACHE_KEY);
            set({
              user: null,
              organization: null,
              token: null,
              isAuthenticated: false,
              isGuest: false,
              isLoading: false,
            });
          } else {
            // Network/timeout offline: keep valid token and cached profile intact
            void syncEngine.refreshStatus();
          }
        }
        return;
      }

      const savedMode = await localDb.getAppMode();
      if (savedMode === 'GUEST') {
        set({
          user: GUEST_USER,
          organization: GUEST_ORGANIZATION,
          token: null,
          isAuthenticated: false,
          isGuest: true,
          isLoading: false,
        });
        void syncEngine.refreshStatus();
        return;
      }

      set({
        user: null,
        organization: null,
        token: null,
        isAuthenticated: false,
        isGuest: false,
        isLoading: false,
      });
    } catch {
      set({
        user: null,
        organization: null,
        token: null,
        isAuthenticated: false,
        isGuest: false,
        isLoading: false,
      });
    }
  },
}));
