import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { localDb } from '../lib/local-storage';
import { SecureStorage } from '../lib/secure-store';
import { formatDateDDMMYYYY } from './date';

const PREFS_KEY = 'kanoondeck_user_settings';
const MAX_SCHEDULED_ITEMS = 55;

let handlerConfigured = false;
let channelsConfigured = false;
let isSyncingReminders = false;

export function configureNotificationHandler(): void {
  if (Platform.OS === 'web' || handlerConfigured) return;
  handlerConfigured = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

async function ensureChannels(): Promise<void> {
  if (Platform.OS !== 'android' || channelsConfigured) return;
  channelsConfigured = true;

  await Promise.all([
    Notifications.setNotificationChannelAsync('hearings', {
      name: 'Court Hearings',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1E3A8A',
    }),
    Notifications.setNotificationChannelAsync('deadlines', {
      name: 'Tasks & Deadlines',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      lightColor: '#DC2626',
    }),
    Notifications.setNotificationChannelAsync('payments', {
      name: 'Payments & Billing',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: 'default',
      lightColor: '#F59E0B',
    }),
  ]);
}

async function areRemindersEnabled(): Promise<boolean> {
  try {
    const raw = await SecureStorage.getItem(PREFS_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { hearingReminders?: boolean };
    return parsed.hearingReminders !== false;
  } catch {
    return true;
  }
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    configureNotificationHandler();
    await ensureChannels();

    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;

    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

interface PendingSchedule {
  triggerDate: Date;
  channelId: 'hearings' | 'deadlines' | 'payments';
  title: string;
  body: string;
  route: string;
}

function atLocalHour(isoDateOrDay: string, hour: number, minute: number): Date | null {
  const day = isoDateOrDay.slice(0, 10);
  const parts = day.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [year, month, date] = parts;
  return new Date(year, month - 1, date, hour, minute, 0, 0);
}

/**
 * Rebuilds upcoming local device notifications from localDb so edited, completed,
 * or deleted hearings/tasks/payments stay strictly synchronized without stale alerts.
 */
export async function syncDeviceReminders(): Promise<number> {
  if (Platform.OS === 'web' || isSyncingReminders) return 0;
  isSyncingReminders = true;

  try {
    configureNotificationHandler();
    await ensureChannels();

    const enabled = await areRemindersEnabled();
    if (!enabled) {
      await Notifications.cancelAllScheduledNotificationsAsync().catch(() => null);
      return 0;
    }

    const perms = await Notifications.getPermissionsAsync().catch(() => null);
    if (!perms || perms.status !== 'granted') {
      return 0;
    }

    const db = await localDb.load();
    const now = Date.now();
    const inThirtyDays = now + 30 * 24 * 60 * 60 * 1000;
    const candidates: PendingSchedule[] = [];
    const scheduledHearingDaysByCase = new Set<string>();

    // 1. Court Hearings (2 hours before + evening prior at 20:00)
    Object.values(db.hearings).forEach((h) => {
      if (h.status !== 'SCHEDULED') return;
      scheduledHearingDaysByCase.add(`${h.caseId}:${h.date.slice(0, 10)}`);

      const hearingTime = new Date(h.date).getTime();
      if (!Number.isFinite(hearingTime) || hearingTime < now || hearingTime > inThirtyDays) {
        return;
      }

      const twoHoursBefore = hearingTime - 2 * 60 * 60 * 1000;
      if (twoHoursBefore > now + 60_000) {
        candidates.push({
          triggerDate: new Date(twoHoursBefore),
          channelId: 'hearings',
          title: `Hearing Today: ${h.title}`,
          body: `${h.court}${h.courtroom ? `, ${h.courtroom}` : ''} · Starts in 2 hours`,
          route: `/calendar/${h.id}`,
        });
      }

      const eveBase = new Date(hearingTime - 24 * 60 * 60 * 1000);
      const eve = new Date(
        eveBase.getFullYear(),
        eveBase.getMonth(),
        eveBase.getDate(),
        20,
        0,
        0,
        0,
      );
      if (eve.getTime() > now + 60_000) {
        candidates.push({
          triggerDate: eve,
          channelId: 'hearings',
          title: `Tomorrow's Hearing: ${h.title}`,
          body: `${h.court} · ${formatDateDDMMYYYY(h.date)}`,
          route: `/calendar/${h.id}`,
        });
      }
    });

    // 2. Case nextHearingDate fallback when no linked hearing record exists for that date
    Object.values(db.cases).forEach((c) => {
      if (!c.nextHearingDate || (c.status !== 'ACTIVE' && c.status !== 'PENDING' && c.status !== 'APPEALED')) {
        return;
      }
      const key = `${c.id}:${c.nextHearingDate.slice(0, 10)}`;
      if (scheduledHearingDaysByCase.has(key)) return;

      const morning = atLocalHour(c.nextHearingDate, 8, 30);
      if (morning && morning.getTime() > now + 60_000 && morning.getTime() <= inThirtyDays) {
        candidates.push({
          triggerDate: morning,
          channelId: 'hearings',
          title: `Next Hearing Today: ${c.title}`,
          body: `${c.caseNumber} · ${c.court} (${formatDateDDMMYYYY(c.nextHearingDate)})`,
          route: `/cases/${c.id}`,
        });
      }
    });

    // 3. Tasks & Filing Deadlines (09:00 AM on due date)
    Object.values(db.tasks).forEach((t) => {
      if (!t.dueDate || t.status === 'COMPLETED' || t.status === 'CANCELLED') return;
      const dueMorning = atLocalHour(t.dueDate, 9, 0);
      if (dueMorning && dueMorning.getTime() > now + 60_000 && dueMorning.getTime() <= inThirtyDays) {
        candidates.push({
          triggerDate: dueMorning,
          channelId: 'deadlines',
          title: `Task Deadline: ${t.title}`,
          body: `Priority: ${t.priority} · Due ${formatDateDDMMYYYY(t.dueDate)}`,
          route: `/tasks/edit?id=${t.id}`,
        });
      }
    });

    // 4. Payments & Billing (10:00 AM on due date)
    Object.values(db.payments).forEach((p) => {
      if (!p.dueDate || p.status === 'PAID' || p.status === 'REFUNDED') return;
      const remaining = Math.max(p.amount - p.paidAmount, 0);
      if (remaining <= 0) return;

      const payMorning = atLocalHour(p.dueDate, 10, 0);
      if (payMorning && payMorning.getTime() > now + 60_000 && payMorning.getTime() <= inThirtyDays) {
        candidates.push({
          triggerDate: payMorning,
          channelId: 'payments',
          title: `Payment Due: ${p.invoiceNumber || 'Invoice'}`,
          body: `Remaining ${p.currency} ${remaining.toLocaleString('en-IN')} · Due ${formatDateDDMMYYYY(p.dueDate)}`,
          route: '/payments',
        });
      }
    });

    candidates.sort((a, b) => a.triggerDate.getTime() - b.triggerDate.getTime());
    const top = candidates.slice(0, MAX_SCHEDULED_ITEMS);

    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => null);

    let scheduledCount = 0;
    for (const item of top) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: item.title,
          body: item.body,
          sound: 'default',
          data: { route: item.route },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.triggerDate,
          channelId: Platform.OS === 'android' ? item.channelId : undefined,
        },
      }).catch(() => null);
      scheduledCount += 1;
    }

    return scheduledCount;
  } finally {
    isSyncingReminders = false;
  }
}

export async function sendTestReminderNotification(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const granted = await ensureNotificationPermissions();
  if (!granted) return false;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'KanoonDeck Reminders Active',
      body: 'You will receive alerts for upcoming court hearings, deadlines, and due payments.',
      sound: 'default',
      data: { route: '/notifications' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
      channelId: Platform.OS === 'android' ? 'hearings' : undefined,
    },
  });
  return true;
}
