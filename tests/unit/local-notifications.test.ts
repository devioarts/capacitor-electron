// Tests for local-notifications-main.ts — scheduling, cancel, getPending,
// getDeliveredNotifications, removeDelivered.
// Uses fake timers to verify scheduled delivery without real delays.
import { vi, describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';

// Use the shared electron alias mock and spy on Notification prototype.
// local-notifications-main.ts imports 'electron' → resolves to the same alias.
import * as ElectronMock from '../../tests/__mocks__/electron.js';
import { setMainWindow } from '../../src/adapter/main/capacitor-plugin-ipc.js';

// ── Module import (dynamic because top-level registerPlugin + app.on) ──────────

let LocalNotifications: new () => InstanceType<typeof import('../../src/adapter/main/plugins/local-notifications-main.js')['LocalNotifications']>;
let resetNotificationsForTesting: () => void;

beforeAll(async () => {
  const mod = await import('../../src/adapter/main/plugins/local-notifications-main.js');
  LocalNotifications = mod.LocalNotifications;
  resetNotificationsForTesting = mod.resetNotificationsForTesting;
});

let showSpy: ReturnType<typeof vi.spyOn>;
let isSupportedSpy: ReturnType<typeof vi.spyOn>;
const MAX_TIMER_DELAY_MS = 2_147_483_647;

beforeEach(() => {
  resetNotificationsForTesting?.();
  // Spy on the Notification class used by local-notifications-main (via alias)
  showSpy = vi.spyOn(ElectronMock.Notification.prototype, 'show');
  isSupportedSpy = vi.spyOn(ElectronMock.Notification, 'isSupported').mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// ── checkPermissions / requestPermissions (always granted on Electron) ─────────

describe('permissions', () => {
  it('checkPermissions returns { display: "granted" }', async () => {
    expect(await new LocalNotifications().checkPermissions()).toEqual({ display: 'granted' });
  });

  it('requestPermissions returns { display: "granted" }', async () => {
    expect(await new LocalNotifications().requestPermissions()).toEqual({ display: 'granted' });
  });

  it('areEnabled reflects Notification.isSupported()', async () => {
    isSupportedSpy.mockReturnValue(true);
    expect(await new LocalNotifications().areEnabled()).toEqual({ value: true });
    isSupportedSpy.mockReturnValue(false);
    expect(await new LocalNotifications().areEnabled()).toEqual({ value: false });
  });
});

// ── Android-only stubs ─────────────────────────────────────────────────────────

describe('Android-only stubs', () => {
  it('createChannel resolves without error', async () => {
    await expect(new LocalNotifications().createChannel()).resolves.toBeUndefined();
  });

  it('listChannels returns empty array', async () => {
    expect(await new LocalNotifications().listChannels()).toEqual({ channels: [] });
  });
});

// ── schedule — immediate fire (no schedule) ───────────────────────────────────

describe('schedule — immediate (no schedule object)', () => {
  it('fires notification immediately when no schedule specified', async () => {
    const ln = new LocalNotifications();
    await ln.schedule({ notifications: [{ id: 1, title: 'Hello' }] });
    expect(showSpy).toHaveBeenCalledTimes(1);
  });

  it('returns the notifications in the response', async () => {
    const ln = new LocalNotifications();
    const result = await ln.schedule({ notifications: [{ id: 2, title: 'Test' }] });
    expect(result.notifications).toHaveLength(1);
    expect(result.notifications[0].title).toBe('Test');
  });

  it('does NOT fire when Notification.isSupported() is false', async () => {
    isSupportedSpy.mockReturnValue(false);
    const ln = new LocalNotifications();
    await ln.schedule({ notifications: [{ id: 3, title: 'Silent' }] });
    expect(showSpy).not.toHaveBeenCalled();
  });

  it('adds to delivered list after immediate fire', async () => {
    const ln = new LocalNotifications();
    await ln.schedule({ notifications: [{ id: 4, title: 'A' }] });
    const { notifications } = await ln.getDeliveredNotifications();
    expect(notifications.some((n) => n.id === 4)).toBe(true);
  });
});

// ── schedule — scheduled via "at" ─────────────────────────────────────────────

describe('schedule — scheduled via "at"', () => {
  it('does NOT fire immediately when schedule.at is in the future', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    const future = new Date(Date.now() + 5_000);
    await ln.schedule({ notifications: [{ id: 10, title: 'Later', schedule: { at: future } }] });
    expect(showSpy).not.toHaveBeenCalled();
  });

  it('fires after the scheduled delay', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    const future = new Date(Date.now() + 2_000);
    await ln.schedule({ notifications: [{ id: 11, title: 'Delayed', schedule: { at: future } }] });
    vi.advanceTimersByTime(2_100);
    expect(showSpy).toHaveBeenCalledTimes(1);
  });

  it('is returned in getPending before firing', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    const future = new Date(Date.now() + 60_000);
    await ln.schedule({ notifications: [{ id: 12, title: 'Pending', schedule: { at: future } }] });
    const { notifications } = await ln.getPending();
    expect(notifications.some((n) => n.id === 12)).toBe(true);
  });

  it('removed from getPending after firing', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    const future = new Date(Date.now() + 500);
    await ln.schedule({ notifications: [{ id: 13, title: 'Gone', schedule: { at: future } }] });
    vi.advanceTimersByTime(600);
    const { notifications } = await ln.getPending();
    expect(notifications.some((n) => n.id === 13)).toBe(false);
  });

  it('chains timers for schedule.at beyond the Node timer limit', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    const delay = MAX_TIMER_DELAY_MS + 5_000;
    const future = new Date(Date.now() + delay);

    await ln.schedule({ notifications: [{ id: 14, title: 'Far Future', schedule: { at: future } }] });

    vi.advanceTimersByTime(MAX_TIMER_DELAY_MS);
    expect(showSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(4_999);
    expect(showSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(showSpy).toHaveBeenCalledTimes(1);
  });
});

// ── schedule — repeating ──────────────────────────────────────────────────────

describe('schedule — repeating every "second"', () => {
  it('fires once per interval tick', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    await ln.schedule({
      notifications: [{ id: 20, title: 'Tick', schedule: { every: 'second' } }],
    });
    vi.advanceTimersByTime(3_100);
    expect(showSpy).toHaveBeenCalledTimes(3);
  });

  it('stops after schedule.count firings', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    await ln.schedule({
      notifications: [{ id: 21, title: 'Limited', schedule: { every: 'second', count: 2 } }],
    });
    vi.advanceTimersByTime(5_000);
    expect(showSpy).toHaveBeenCalledTimes(2);
  });

  it('chains long repeating schedules instead of firing immediately', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    const monthMs = 2_592_000_000;

    await ln.schedule({
      notifications: [{ id: 22, title: 'Monthly', schedule: { every: 'month', count: 2 } }],
    });

    vi.advanceTimersByTime(1);
    expect(showSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(monthMs - 1);
    expect(showSpy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(monthMs);
    expect(showSpy).toHaveBeenCalledTimes(2);
  });
});

// ── cancel ─────────────────────────────────────────────────────────────────────

it('schedule rejects schedule.on without showing or scheduling anything', async () => {
  const ln = new LocalNotifications();
  await expect(ln.schedule({
    notifications: [{ id: 1, title: 'Now' }, { id: 2, title: 'Monday', schedule: { on: { weekday: 2 } } }],
  })).rejects.toThrow('schedule.on');
  expect(showSpy).not.toHaveBeenCalled();
  expect((await ln.getPending()).notifications).toEqual([]);
});

describe('cancel', () => {
  it('cancels a pending notification so it never fires', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    const future = new Date(Date.now() + 10_000);
    await ln.schedule({ notifications: [{ id: 30, title: 'Cancelled', schedule: { at: future } }] });
    await ln.cancel({ notifications: [{ id: 30 }] });
    vi.advanceTimersByTime(15_000);
    expect(showSpy).not.toHaveBeenCalled();
  });

  it('removes the notification from getPending', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    const future = new Date(Date.now() + 10_000);
    await ln.schedule({ notifications: [{ id: 31, title: 'Remove', schedule: { at: future } }] });
    await ln.cancel({ notifications: [{ id: 31 }] });
    const { notifications } = await ln.getPending();
    expect(notifications.some((n) => n.id === 31)).toBe(false);
  });

  it('is idempotent (cancelling unknown id does not throw)', async () => {
    const ln = new LocalNotifications();
    await expect(ln.cancel({ notifications: [{ id: 9999 }] })).resolves.toBeUndefined();
  });
});

// ── @capacitor/local-notifications 8.3+ methods ───────────────────────────────

describe('update, cancelAll, getAll, getByIds, removeDeliveredNotificationsById', () => {
  const later = (id: number, title: string, ms = 10_000) => ({ id, title, schedule: { at: new Date(Date.now() + ms) } });

  it('update reschedules pending notifications and ignores unknown ids', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    await ln.schedule({ notifications: [later(70, 'Old')] });
    expect(await ln.update({ notifications: [later(70, 'New', 20_000), later(71, 'Unknown')] }))
      .toEqual({ notifications: [{ id: 70 }] });
    expect((await ln.getPending()).notifications.map((n) => n.title)).toEqual(['New']);
    vi.advanceTimersByTime(15_000);
    expect(showSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5_000);
    expect(showSpy).toHaveBeenCalledTimes(1);
  });

  it('cancelAll stops everything pending', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    await ln.schedule({ notifications: [later(72, 'A'), later(73, 'B')] });
    await ln.cancelAll();
    vi.advanceTimersByTime(20_000);
    expect(showSpy).not.toHaveBeenCalled();
    expect((await ln.getPending()).notifications).toEqual([]);
  });

  it('getAll filters by state, getByIds spans both, removal by id touches only delivered', async () => {
    vi.useFakeTimers();
    const ln = new LocalNotifications();
    await ln.schedule({ notifications: [later(74, 'Pending'), { id: 75, title: 'Shown' }] });
    const ids = (r: { notifications: { id: number }[] }) => r.notifications.map((n) => n.id);
    expect(ids(await ln.getAll())).toEqual([74, 75]);
    expect(ids(await ln.getAll({ state: 'SCHEDULED' }))).toEqual([74]);
    expect(ids(await ln.getAll({ state: 'TRIGGERED' }))).toEqual([75]);
    expect(ids(await ln.getByIds({ ids: [75, 999] }))).toEqual([75]);
    await ln.removeDeliveredNotificationsById({ ids: [74, 75] });
    expect(ids(await ln.getAll())).toEqual([74]);
  });
});

// ── getDeliveredNotifications / removeDelivered ────────────────────────────────

describe('getDeliveredNotifications + removeDeliveredNotifications', () => {
  it('delivered list grows after immediate schedule', async () => {
    const ln = new LocalNotifications();
    await ln.schedule({ notifications: [{ id: 40, title: 'A' }, { id: 41, title: 'B' }] });
    const { notifications } = await ln.getDeliveredNotifications();
    expect(notifications.length).toBeGreaterThanOrEqual(2);
  });

  it('removeDeliveredNotifications removes only the specified ids', async () => {
    const ln = new LocalNotifications();
    await ln.schedule({ notifications: [{ id: 50, title: 'Keep' }, { id: 51, title: 'Remove' }] });
    await ln.removeDeliveredNotifications({ notifications: [{ id: 51 }] });
    const { notifications } = await ln.getDeliveredNotifications();
    expect(notifications.some((n) => n.id === 50)).toBe(true);
    expect(notifications.some((n) => n.id === 51)).toBe(false);
  });

  it('removeAllDeliveredNotifications clears the list', async () => {
    const ln = new LocalNotifications();
    await ln.schedule({ notifications: [{ id: 60, title: 'One' }, { id: 61, title: 'Two' }] });
    await ln.removeAllDeliveredNotifications();
    const { notifications } = await ln.getDeliveredNotifications();
    expect(notifications).toHaveLength(0);
  });
});

// ── registerActionTypes ───────────────────────────────────────────────────────

describe('registerActionTypes', () => {
  const platform = process.platform;
  const setPlatform = (value: string): void => { Object.defineProperty(process, 'platform', { value }); };
  const send = vi.fn();
  const win = {
    isDestroyed: () => false, isMinimized: () => false, show: vi.fn(), focus: vi.fn(), webContents: { send },
  };

  beforeEach(() => {
    setPlatform('darwin');
    send.mockClear();
    win.focus.mockClear();
    // Electron lists the newest window first; clicks must still go to the main one.
    const newer = { ...win, focus: vi.fn(), webContents: { send: vi.fn() } };
    vi.spyOn(ElectronMock.BrowserWindow, 'getAllWindows').mockReturnValue([newer, win] as never);
    setMainWindow(win as never);
  });
  afterEach(() => { setPlatform(platform); setMainWindow(null); });

  const showChat = async (): Promise<ElectronMock.Notification> => {
    const ln = new LocalNotifications();
    await ln.registerActionTypes({
      types: [{
        id: 'chat',
        actions: [
          { id: 'read', title: 'Mark as read' },
          { id: 'reply', title: 'Reply', input: true, inputPlaceholder: 'Message' },
          { id: 'open', title: 'Open', foreground: true },
        ],
      }],
    });
    await ln.schedule({ notifications: [{ id: 7, title: 'Hi', actionTypeId: 'chat' }] });
    return showSpy.mock.contexts.at(-1) as ElectronMock.Notification;
  };
  const performed = () => send.mock.calls
    .filter(([channel]) => channel === 'event-LocalNotifications-localNotificationActionPerformed')
    .map(([, data]) => data);

  it('shows buttons and the reply field, and reports each by its action id', async () => {
    const notif = await showChat();
    expect(notif.opts).toMatchObject({
      hasReply: true,
      replyPlaceholder: 'Message',
      actions: [{ type: 'button', text: 'Mark as read' }, { type: 'button', text: 'Open' }],
    });

    notif.emit('action', { actionIndex: 0 });
    expect(win.focus).not.toHaveBeenCalled();
    notif.emit('reply', { reply: 'On my way' });
    expect(win.focus).not.toHaveBeenCalled();
    notif.emit('action', { actionIndex: 1 });
    expect(win.focus).toHaveBeenCalledTimes(1);

    const notification = expect.objectContaining({ id: 7 });
    expect(performed()).toEqual([
      { notification, actionId: 'read', inputValue: undefined },
      { notification, actionId: 'reply', inputValue: 'On my way' },
      { notification, actionId: 'open', inputValue: undefined },
    ]);
  });

  it('reports a press once on Windows, where Electron can send it twice', async () => {
    setPlatform('win32');
    const first = await showChat();
    first.emit('reply', { reply: 'Hi' });
    first.emit('reply', { reply: 'Hi' });
    // The same id shown again is a new notification with its own press.
    const second = await showChat();
    second.emit('action', { actionIndex: 0 });
    second.emit('action', { actionIndex: 0 });
    expect((performed() as Array<{ actionId: string }>).map((e) => e.actionId)).toEqual(['reply', 'read']);

    setPlatform('darwin');
    const mac = await showChat();
    mac.emit('action', { actionIndex: 0 });
    mac.emit('action', { actionIndex: 0 });
    expect(performed()).toHaveLength(4);
  });

  it('leaves the text input action out on Linux', async () => {
    setPlatform('linux');
    const { opts } = await showChat();
    expect(opts.hasReply).toBe(false);
    expect(opts.actions).toHaveLength(2);
  });

  it('shows no buttons for an unknown action type', async () => {
    await new LocalNotifications().schedule({ notifications: [{ id: 8, title: 'Hi', actionTypeId: 'nope' }] });
    const { opts } = showSpy.mock.contexts.at(-1) as ElectronMock.Notification;
    expect(opts).toMatchObject({ hasReply: false, actions: [] });
  });
});
