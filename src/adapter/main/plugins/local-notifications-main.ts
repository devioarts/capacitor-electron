// Electron implementation of @capacitor/local-notifications using native Notification objects.
import { Notification, app } from 'electron';
import { emitPluginEvent, getMainWindow, registerPlugin, type AnyRecord } from '../capacitor-plugin-ipc.js';

// ── Types ────────────────────────────────────────────────────────────────────

interface NotifSchema {
  id: number;
  title: string;
  body?: string;
  silent?: boolean;
  schedule?: {
    at?: Date | string;
    every?: 'year' | 'month' | 'two-weeks' | 'week' | 'day' | 'hour' | 'minute' | 'second';
    count?: number;
    repeats?: boolean;
    on?: unknown;
  };
  extra?: unknown;
  actionTypeId?: string;
}

interface Action {
  id: string;
  title: string;
  foreground?: boolean;
  input?: boolean;
  inputPlaceholder?: string;
}

type TimerHandle = { cancel: () => void };

// ── State ────────────────────────────────────────────────────────────────────

const timers    = new Map<number, TimerHandle>();
const pending   = new Map<number, NotifSchema>();
const delivered: NotifSchema[] = [];
const MAX_DELIVERED = 200;
const actionTypes = new Map<string, Action[]>();
// Electron holds Notification objects weakly: once collected, their clicks and buttons do nothing.
const shown = new Set<Notification>();
const MAX_TIMER_DELAY_MS = 2_147_483_647;

const EVERY_MS: Record<string, number> = {
  second:       1_000,
  minute:      60_000,
  hour:     3_600_000,
  day:     86_400_000,
  week:   604_800_000,
  'two-weeks': 1_209_600_000,
  month:  2_592_000_000,
  year:  31_536_000_000,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function focusMainWindow(): void {
  const win = getMainWindow();
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function fire(n: NotifSchema): void {
  if (!Notification.isSupported()) return;
  const actions = actionTypes.get(n.actionTypeId ?? '') ?? [];
  // Electron has one reply field per notification, and none on Linux.
  const reply = process.platform === 'linux' ? undefined : actions.find((a) => a.input);
  const buttons = actions.filter((a) => !a.input);
  const notif = new Notification({
    title: n.title,
    body: n.body ?? '',
    silent: n.silent ?? false,
    hasReply: !!reply,
    replyPlaceholder: reply?.inputPlaceholder ?? '',
    actions: buttons.map((a) => ({ type: 'button', text: a.title })),
  });
  let answered = false;
  const performed = (action: Action, inputValue?: string): void => {
    // Electron 45 on Windows can report one press through both WinRT and its COM activator.
    // Windows removes the notification after a press, so a second one is never the user's.
    if (process.platform === 'win32') {
      if (answered) return;
      answered = true;
    }
    if (action.foreground) focusMainWindow();
    emitPluginEvent('LocalNotifications', 'localNotificationActionPerformed', {
      notification: n,
      actionId: action.id,
      inputValue,
    });
  };
  shown.add(notif);
  const [oldest] = shown;
  if (oldest && shown.size > MAX_DELIVERED) shown.delete(oldest);
  notif.on('show', () => {
    delivered.push(n);
    if (delivered.length > MAX_DELIVERED) delivered.splice(0, delivered.length - MAX_DELIVERED);
    emitPluginEvent('LocalNotifications', 'localNotificationReceived', n);
  });
  notif.on('failed', (_e, err) => {
    // On macOS (Electron 42+) unsigned apps cannot show notifications via UNNotification.
    console.warn('[LocalNotifications] show failed:', err);
  });
  notif.on('click', () => {
    focusMainWindow();
    emitPluginEvent('LocalNotifications', 'localNotificationActionPerformed', {
      notification: n,
      actionId: 'tap',
      inputValue: undefined,
    });
  });
  notif.on('action', ({ actionIndex }) => {
    const action = buttons[actionIndex];
    if (action) performed(action);
  });
  notif.on('reply', (event) => {
    if (reply) performed(reply, event.reply);
  });
  notif.show();
}

function cancelById(id: number): void {
  const h = timers.get(id);
  if (!h) return;
  h.cancel();
  timers.delete(id);
  pending.delete(id);
}

function scheduleLongTimeout(cb: () => void, delayMs: number): { cancel: () => void } {
  const safeDelay = Number.isFinite(delayMs) ? Math.max(0, delayMs) : 0;
  const targetTime = Date.now() + safeDelay;
  let ref: ReturnType<typeof setTimeout> | null = null;
  let cancelled = false;

  const arm = (): void => {
    if (cancelled) return;
    const remaining = targetTime - Date.now();
    const delay = remaining <= 0 ? 0 : Math.min(remaining, MAX_TIMER_DELAY_MS);
    ref = setTimeout(() => {
      if (cancelled) return;
      if (Date.now() >= targetTime) cb();
      else arm();
    }, delay);
  };

  arm();
  return {
    cancel: () => {
      cancelled = true;
      if (ref) clearTimeout(ref);
    },
  };
}

// ── Plugin class ─────────────────────────────────────────────────────────────

/**
 * Electron implementation of the Capacitor LocalNotifications plugin.
 *
 * Scheduling is handled entirely in-process via cancellable `setTimeout` chains.
 * All state (pending timers, delivered list) is in-memory and resets on restart.
 *
 * Limitations:
 * - `schedule.on` (calendar-style scheduling) is rejected — Electron has no
 *   OS-level notification scheduler.
 * - Custom notification sounds are not supported.
 * - One text-input action per notification, and none on Linux; the system
 *   labels its button. Action types are in-memory, so register them at startup.
 * - `schedule.every: 'month'` and `'year'` use fixed millisecond approximations
 *   (30 days and 365 days respectively) rather than calendar-aware intervals.
 * - Android-only methods (`createChannel`, `deleteChannel`, `listChannels`) are
 *   stubbed as no-ops.
 */
export function resetNotificationsForTesting(): void {
  for (const id of [...timers.keys()]) cancelById(id);
  pending.clear();
  delivered.splice(0);
  actionTypes.clear();
  shown.clear();
}

export class LocalNotifications {

  async schedule(opts: Record<string, unknown>): Promise<{ notifications: NotifSchema[] }> {
    const notifications = (opts['notifications'] as NotifSchema[] | undefined) ?? [];
    // Before anything is scheduled: these used to be shown immediately.
    if (notifications.some((n) => n.schedule?.on)) {
      throw new Error('schedule.on is not supported on Electron. Use schedule.at or schedule.every.');
    }
    for (const n of notifications) {
      cancelById(n.id);
      const sched = n.schedule;
      if (!sched || (!sched.at && !sched.every)) {
        fire(n);
        continue;
      }
      if (sched.at) {
        const ts = sched.at instanceof Date ? sched.at.getTime() : new Date(sched.at).getTime();
        const delay = Math.max(0, ts - Date.now());
        const handle = scheduleLongTimeout(() => { fire(n); timers.delete(n.id); pending.delete(n.id); }, delay);
        timers.set(n.id, handle);
        pending.set(n.id, n);
        continue;
      }
      if (sched.every) {
        const ms = EVERY_MS[sched.every] ?? 60_000;
        const max = sched.count ?? Infinity;
        let fired = 0;
        const finish = (): void => {
          timers.delete(n.id);
          pending.delete(n.id);
        };
        const tick = (): boolean => {
          fire(n);
          fired++;
          return fired >= max || sched.repeats === false;
        };
        if (sched.repeats === false) {
          const handle = scheduleLongTimeout(() => {
            tick();
            finish();
          }, ms);
          timers.set(n.id, handle);
        } else {
          const scheduleNext = (): void => {
            const handle = scheduleLongTimeout(() => {
              if (tick()) finish();
              else scheduleNext();
            }, ms);
            timers.set(n.id, handle);
          };
          scheduleNext();
        }
        pending.set(n.id, n);
      }
    }
    return { notifications };
  }

  async cancel(opts: Record<string, unknown>): Promise<void> {
    for (const { id } of (opts['notifications'] as { id: number }[] | undefined) ?? []) {
      cancelById(id);
    }
  }

  async cancelAll(): Promise<void> {
    for (const id of [...timers.keys()]) cancelById(id);
  }

  async update(opts: Record<string, unknown>): Promise<{ notifications: { id: number }[] }> {
    const notifications = ((opts['notifications'] as NotifSchema[] | undefined) ?? []).filter((n) => pending.has(n.id));
    await this.schedule({ notifications });
    return { notifications: notifications.map(({ id }) => ({ id })) };
  }

  async getPending(): Promise<{ notifications: NotifSchema[] }> {
    return { notifications: [...pending.values()] };
  }

  async getDeliveredNotifications(): Promise<{ notifications: NotifSchema[] }> {
    return { notifications: [...delivered] };
  }

  async removeDeliveredNotifications(opts: Record<string, unknown>): Promise<void> {
    const ids = new Set(((opts['notifications'] as { id: number }[] | undefined) ?? []).map((n) => n.id));
    delivered.splice(0, delivered.length, ...delivered.filter((n) => !ids.has(n.id)));
  }

  async removeDeliveredNotificationsById(opts: Record<string, unknown>): Promise<void> {
    const ids = (opts['ids'] as number[] | undefined) ?? [];
    await this.removeDeliveredNotifications({ notifications: ids.map((id) => ({ id })) });
  }

  async getAll(opts?: Record<string, unknown>): Promise<{ notifications: NotifSchema[] }> {
    const state = opts?.['state'];
    return {
      notifications: [
        ...(state === 'TRIGGERED' ? [] : pending.values()),
        ...(state === 'SCHEDULED' ? [] : delivered),
      ],
    };
  }

  async getByIds(opts: Record<string, unknown>): Promise<{ notifications: NotifSchema[] }> {
    const ids = new Set((opts['ids'] as number[] | undefined) ?? []);
    const { notifications } = await this.getAll();
    return { notifications: notifications.filter((n) => ids.has(n.id)) };
  }

  async removeAllDeliveredNotifications(): Promise<void> {
    delivered.splice(0);
  }

  async registerActionTypes(opts: Record<string, unknown>): Promise<void> {
    for (const type of (opts['types'] as { id: string; actions?: Action[] }[] | undefined) ?? []) {
      actionTypes.set(type.id, type.actions ?? []);
    }
  }

  async checkPermissions(): Promise<{ display: string }> {
    return { display: 'granted' };
  }

  async requestPermissions(): Promise<{ display: string }> {
    return { display: 'granted' };
  }

  async checkExactNotificationSetting(): Promise<{ exact_alarm: string }> {
    return { exact_alarm: 'granted' };
  }

  async changeExactNotificationSetting(): Promise<{ exact_alarm: string }> {
    return { exact_alarm: 'granted' };
  }

  async areEnabled(): Promise<{ value: boolean }> {
    return { value: Notification.isSupported() };
  }

  // Android-only stubs — no-op on Electron
  async createChannel(): Promise<void> {}
  async deleteChannel(): Promise<void> {}
  async listChannels(): Promise<{ channels: [] }> { return { channels: [] }; }
}

// ── Registration ─────────────────────────────────────────────────────────────

app.on('will-quit', () => {
  for (const id of [...timers.keys()]) cancelById(id);
});

registerPlugin(
  'LocalNotifications',
  new LocalNotifications() as unknown as AnyRecord,
  [
    'schedule',
    'update',
    'cancel',
    'cancelAll',
    'getPending',
    'getByIds',
    'getAll',
    'getDeliveredNotifications',
    'removeDeliveredNotifications',
    'removeDeliveredNotificationsById',
    'removeAllDeliveredNotifications',
    'registerActionTypes',
    'checkPermissions',
    'requestPermissions',
    'checkExactNotificationSetting',
    'changeExactNotificationSetting',
    'areEnabled',
    'createChannel',
    'deleteChannel',
    'listChannels',
  ],
);
