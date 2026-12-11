import { create } from 'zustand';
import { SecureStorage } from '../lib/secure-store';

export const PREFS_KEY = 'kanoondeck_user_settings';

export type AppLanguage = 'English (India)' | 'English (US)' | 'Hindi (हिन्दी)';
export type AppCurrency = 'INR' | 'USD' | 'GBP';

export interface AppPreferences {
  language: AppLanguage;
  currency: AppCurrency;
  autoSync: boolean;
  hearingReminders: boolean;
}

export const DEFAULT_PREFS: AppPreferences = {
  language: 'English (India)',
  currency: 'INR',
  autoSync: true,
  hearingReminders: true,
};

type TranslationKey =
  | 'tabHome'
  | 'tabCases'
  | 'tabCalendar'
  | 'tabClients'
  | 'tabMore'
  | 'hearings'
  | 'deadlines'
  | 'tasks'
  | 'todaysSchedule'
  | 'upcomingDeadlines'
  | 'viewAll'
  | 'searchSchedule'
  | 'myCases'
  | 'calendar'
  | 'clients'
  | 'more'
  | 'settings';

const TRANSLATIONS: Record<'en' | 'hi', Record<TranslationKey, string>> = {
  en: {
    tabHome: 'Home',
    tabCases: 'Cases',
    tabCalendar: 'Calendar',
    tabClients: 'Clients',
    tabMore: 'More',
    hearings: 'Hearings',
    deadlines: 'Deadlines',
    tasks: 'Tasks',
    todaysSchedule: "Today's Schedule",
    upcomingDeadlines: 'Upcoming Deadlines',
    viewAll: 'View All',
    searchSchedule: 'Search schedule, deadlines...',
    myCases: 'My Cases',
    calendar: 'Calendar',
    clients: 'Clients',
    more: 'More',
    settings: 'Settings',
  },
  hi: {
    tabHome: 'होम',
    tabCases: 'मुकदमे',
    tabCalendar: 'कैलेंडर',
    tabClients: 'मुवक्किल',
    tabMore: 'अधिक',
    hearings: 'सुनवाई',
    deadlines: 'समय-सीमा',
    tasks: 'कार्य',
    todaysSchedule: 'आज की सुनवाई',
    upcomingDeadlines: 'आगामी समय-सीमा',
    viewAll: 'सभी देखें',
    searchSchedule: 'सुनवाई या कार्य खोजें...',
    myCases: 'मेरे मुकदमे',
    calendar: 'कैलेंडर',
    clients: 'मुवक्किल',
    more: 'अधिक',
    settings: 'सेटिंग्स',
  },
};

export const getNumberLocale = (language: AppLanguage): string =>
  language === 'English (US)' ? 'en-US' : 'en-IN';

export const translate = (language: AppLanguage, key: TranslationKey): string =>
  language.startsWith('Hindi') ? TRANSLATIONS.hi[key] : TRANSLATIONS.en[key];

interface PrefsState extends AppPreferences {
  initialized: boolean;
  initializePrefs: () => Promise<void>;
  updatePrefs: (patch: Partial<AppPreferences>) => Promise<void>;
}

export const usePrefsStore = create<PrefsState>((set, get) => ({
  ...DEFAULT_PREFS,
  initialized: false,

  initializePrefs: async () => {
    try {
      const raw = await SecureStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppPreferences>;
        set({
          language: parsed.language ?? DEFAULT_PREFS.language,
          currency:
            parsed.currency === 'USD' || parsed.currency === 'GBP' ? parsed.currency : 'INR',
          autoSync: parsed.autoSync ?? DEFAULT_PREFS.autoSync,
          hearingReminders: parsed.hearingReminders ?? DEFAULT_PREFS.hearingReminders,
          initialized: true,
        });
        return;
      }
    } catch {
      // Ignore malformed stored settings
    }
    set({ initialized: true });
  },

  updatePrefs: async (patch: Partial<AppPreferences>) => {
    const current = get();
    const next: AppPreferences = {
      language: patch.language ?? current.language,
      currency: patch.currency ?? current.currency,
      autoSync: patch.autoSync ?? current.autoSync,
      hearingReminders: patch.hearingReminders ?? current.hearingReminders,
    };
    set(next);
    await SecureStorage.setItem(PREFS_KEY, JSON.stringify(next));
  },
}));
