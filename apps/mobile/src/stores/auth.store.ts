import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type {
  AuthResponse,
  LoginPayload,
  Organization,
  RegisterPayload,
  SafeUser,
} from '@kanoondeck/types';
import { SecureStorage } from '../lib/secure-store';
import { ApiError, isOfflineOrNetworkError } from '../lib/api-client';
import { authService } from '../services/auth.service';
import { localDb } from '../lib/local-storage';
import { syncEngine } from '../lib/sync-engine';

const TOKEN_KEY = 'kanoondeck_auth_token';
const REFRESH_TOKEN_KEY = 'kanoondeck_refresh_token';
const PROFILE_CACHE_KEY = 'kanoondeck_cached_profile';
const GUEST_PROFILE_KEY = 'kanoondeck_guest_profile';
const AVATAR_DIR = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? ''}kanoondeck_db/`;

const DEFAULT_GUEST_USER: SafeUser = {
  id: 'guest_user_local',
  organizationId: 'local_org',
  name: 'Offline Advocate',
  email: 'offline@kanoondeck.local',
  role: 'LAWYER',
  isActive: true,
  avatarUrl: null,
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

/**
 * Persists a chosen photo or remote data URI on local disk so `SecureStore`
 * never exceeds its 2 KB limit while staying available completely offline.
 */
async function cacheAvatarLocally(uriOrDataUrl?: string | null): Promise<string | null> {
  if (!uriOrDataUrl) return null;
  if (Platform.OS === 'web' || !AVATAR_DIR) return uriOrDataUrl;

  try {
    await FileSystem.makeDirectoryAsync(AVATAR_DIR, { intermediates: true }).catch(() => null);
    const targetUri = `${AVATAR_DIR}profile_avatar_${Date.now()}.jpg`;

    // Clean up previous avatar files first
    const files = await FileSystem.readDirectoryAsync(AVATAR_DIR).catch(() => [] as string[]);
    for (const f of files) {
      if (f.startsWith('profile_avatar_') && `${AVATAR_DIR}${f}` !== uriOrDataUrl) {
        await FileSystem.deleteAsync(`${AVATAR_DIR}${f}`, { idempotent: true }).catch(() => null);
      }
    }

    if (uriOrDataUrl.startsWith('data:image/')) {
      const b64 = uriOrDataUrl.split(',')[1] ?? '';
      await FileSystem.writeAsStringAsync(targetUri, b64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return targetUri;
    }

    if (uriOrDataUrl.startsWith('http://') || uriOrDataUrl.startsWith('https://')) {
      const res = await FileSystem.downloadAsync(uriOrDataUrl, targetUri);
      return res.uri;
    }

    if (uriOrDataUrl.startsWith(AVATAR_DIR)) {
      return uriOrDataUrl;
    }

    await FileSystem.copyAsync({ from: uriOrDataUrl, to: targetUri });
    return targetUri;
  } catch {
    return uriOrDataUrl.length < 1500 ? uriOrDataUrl : null;
  }
}

async function clearLocalAvatar(): Promise<void> {
  if (Platform.OS === 'web' || !AVATAR_DIR) return;
  const files = await FileSystem.readDirectoryAsync(AVATAR_DIR).catch(() => [] as string[]);
  for (const f of files) {
    if (f.startsWith('profile_avatar_')) {
      await FileSystem.deleteAsync(`${AVATAR_DIR}${f}`, { idempotent: true }).catch(() => null);
    }
  }
}

function sanitizeUserForSecureStore(user: SafeUser): SafeUser {
  if (user.avatarUrl && user.avatarUrl.length > 512) {
    return { ...user, avatarUrl: null };
  }
  return user;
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
  updateProfile: (patch: {
    name?: string;
    avatarUri?: string | null;
  }) => Promise<SafeUser>;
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
    const localAvatar = await cacheAvatarLocally(response.user.avatarUrl);
    const hydratedUser: SafeUser = { ...response.user, avatarUrl: localAvatar };

    await Promise.all([
      SecureStorage.setItem(TOKEN_KEY, response.tokens.accessToken),
      response.tokens.refreshToken
        ? SecureStorage.setItem(REFRESH_TOKEN_KEY, response.tokens.refreshToken)
        : Promise.resolve(),
      SecureStorage.setItem(
        PROFILE_CACHE_KEY,
        JSON.stringify({
          user: sanitizeUserForSecureStore(hydratedUser),
          organization: response.organization,
        }),
      ),
      localDb.setAppMode('AUTHENTICATED'),
      localDb.update((db) => {
        db.defaultOrgId = response.organization.id;
      }),
    ]);

    set({
      user: hydratedUser,
      organization: response.organization,
      token: response.tokens.accessToken,
      isAuthenticated: true,
      isGuest: false,
      isLoading: false,
    });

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
    let guestUser = DEFAULT_GUEST_USER;
    try {
      const rawGuest = await SecureStorage.getItem(GUEST_PROFILE_KEY);
      if (rawGuest) {
        const parsed = JSON.parse(rawGuest) as Partial<SafeUser>;
        guestUser = { ...DEFAULT_GUEST_USER, ...parsed };
      }
    } catch {
      // Use default guest profile
    }
    set({
      user: guestUser,
      organization: GUEST_ORGANIZATION,
      token: null,
      isAuthenticated: false,
      isGuest: true,
      isLoading: false,
    });
  },

  updateProfile: async (patch: { name?: string; avatarUri?: string | null }) => {
    const state = get();
    const currentUser = state.user ?? DEFAULT_GUEST_USER;
    const nextName = patch.name !== undefined ? patch.name.trim() : currentUser.name;

    let nextLocalAvatar = currentUser.avatarUrl ?? null;
    let cloudAvatarPayload: string | null | undefined;

    if (patch.avatarUri !== undefined) {
      if (patch.avatarUri === null) {
        await clearLocalAvatar();
        nextLocalAvatar = null;
        cloudAvatarPayload = null;
      } else {
        nextLocalAvatar = await cacheAvatarLocally(patch.avatarUri);
        if (state.isAuthenticated && nextLocalAvatar) {
          if (Platform.OS === 'web') {
            cloudAvatarPayload = nextLocalAvatar;
          } else {
            try {
              const b64 = await FileSystem.readAsStringAsync(nextLocalAvatar, {
                encoding: FileSystem.EncodingType.Base64,
              });
              cloudAvatarPayload = `data:image/jpeg;base64,${b64}`;
            } catch {
              cloudAvatarPayload = undefined;
            }
          }
        }
      }
    }

    let nextUser: SafeUser = {
      ...currentUser,
      name: nextName,
      avatarUrl: nextLocalAvatar,
      updatedAt: new Date().toISOString(),
    };
    let nextOrg = state.organization ?? GUEST_ORGANIZATION;

    if (state.isAuthenticated) {
      try {
        const res = await authService.updateProfile({
          ...(patch.name !== undefined ? { name: nextName } : {}),
          ...(cloudAvatarPayload !== undefined ? { avatarUrl: cloudAvatarPayload } : {}),
        });
        nextUser = {
          ...res.user,
          avatarUrl: nextLocalAvatar ?? res.user.avatarUrl ?? null,
        };
        nextOrg = res.organization;
      } catch (err) {
        if (!isOfflineOrNetworkError(err)) {
          throw err;
        }
        // Offline fallback: keep local update active
      }

      await SecureStorage.setItem(
        PROFILE_CACHE_KEY,
        JSON.stringify({
          user: sanitizeUserForSecureStore(nextUser),
          organization: nextOrg,
        }),
      );
    } else {
      await SecureStorage.setItem(
        GUEST_PROFILE_KEY,
        JSON.stringify({
          name: nextUser.name,
          avatarUrl: sanitizeUserForSecureStore(nextUser).avatarUrl,
        }),
      );
    }

    set({ user: nextUser, organization: nextOrg });
    return nextUser;
  },

  logout: async () => {
    await Promise.all([
      SecureStorage.deleteItem(TOKEN_KEY),
      SecureStorage.deleteItem(REFRESH_TOKEN_KEY),
      SecureStorage.deleteItem(PROFILE_CACHE_KEY),
      localDb.setAppMode(null),
      localDb.clearSyncedRemoteCache(),
    ]);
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
          const localAvatar =
            (await cacheAvatarLocally(profile.user.avatarUrl)) ??
            cached?.user?.avatarUrl ??
            null;
          const hydratedUser: SafeUser = { ...profile.user, avatarUrl: localAvatar };

          await SecureStorage.setItem(
            PROFILE_CACHE_KEY,
            JSON.stringify({
              user: sanitizeUserForSecureStore(hydratedUser),
              organization: profile.organization,
            }),
          );
          await localDb.update((db) => {
            db.defaultOrgId = profile.organization.id;
          });
          set({
            user: hydratedUser,
            organization: profile.organization,
            isAuthenticated: true,
            isGuest: false,
            isLoading: false,
          });
          void syncEngine.syncNow();
        } catch (err) {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            await Promise.all([
              SecureStorage.deleteItem(TOKEN_KEY),
              SecureStorage.deleteItem(REFRESH_TOKEN_KEY),
              SecureStorage.deleteItem(PROFILE_CACHE_KEY),
            ]);
            set({
              user: null,
              organization: null,
              token: null,
              isAuthenticated: false,
              isGuest: false,
              isLoading: false,
            });
          } else {
            void syncEngine.refreshStatus();
          }
        }
        return;
      }

      const savedMode = await localDb.getAppMode();
      if (savedMode === 'GUEST') {
        let guestUser = DEFAULT_GUEST_USER;
        try {
          const rawGuest = await SecureStorage.getItem(GUEST_PROFILE_KEY);
          if (rawGuest) {
            const parsed = JSON.parse(rawGuest) as Partial<SafeUser>;
            guestUser = { ...DEFAULT_GUEST_USER, ...parsed };
          }
        } catch {
          // Ignore
        }
        set({
          user: guestUser,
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
