# Local notifications

Built-in Electron implementation of `@capacitor/local-notifications`. No extra configuration required — install the Capacitor plugin and it works on Electron out of the box.

Official reference: [Capacitor Local Notifications API](https://capacitorjs.com/docs/apis/local-notifications).

---

## Setup

Install `@capacitor/local-notifications` in your Capacitor project:

```bash
npm install @capacitor/local-notifications
```

Run sync so the Capacitor config is updated:

```bash
npx cap-electron sync
```

That is all. The Electron implementation is bundled with `@devioarts/capacitor-electron` and registered automatically at startup. No `plugin-settings.js`, no manual IPC wiring.

---

## Basic usage

```typescript
import { LocalNotifications } from '@capacitor/local-notifications';

// Show a notification immediately
await LocalNotifications.schedule({
  notifications: [
    {
      id: 1,
      title: 'Hello',
      body: 'This is a native desktop notification.',
    },
  ],
});
```

Clicking the notification focuses the main window and fires the `localNotificationActionPerformed` event.

---

## Scheduling

### Show at a specific time

```typescript
await LocalNotifications.schedule({
  notifications: [
    {
      id: 2,
      title: 'Reminder',
      body: 'Time to take a break.',
      schedule: { at: new Date(Date.now() + 5 * 60_000) }, // 5 minutes from now
    },
  ],
});
```

### Repeat on an interval

```typescript
await LocalNotifications.schedule({
  notifications: [
    {
      id: 3,
      title: 'Hourly reminder',
      body: 'Still here.',
      schedule: {
        every: 'hour',
        repeats: true,  // keep repeating (default)
        count: 8,       // stop after 8 fires (omit for infinite)
      },
    },
  ],
});
```

`every` accepts: `'second'`, `'minute'`, `'hour'`, `'day'`, `'week'`, `'two-weeks'`, `'month'`, `'year'`.

### Silent notification

```typescript
await LocalNotifications.schedule({
  notifications: [
    {
      id: 4,
      title: 'Silent update',
      body: 'No sound.',
      silent: true,
    },
  ],
});
```

---

## Cancelling

```typescript
// Cancel one or more by id
await LocalNotifications.cancel({
  notifications: [{ id: 2 }, { id: 3 }],
});
```

Cancelling a pending notification removes it from the timer queue. Notifications that have already been shown cannot be dismissed from the OS notification centre programmatically.

---

## Action buttons and text replies

Register the buttons once at startup, then reference them with `actionTypeId`:

```typescript
await LocalNotifications.registerActionTypes({
  types: [
    {
      id: 'chat',
      actions: [
        { id: 'reply', title: 'Reply', input: true, inputPlaceholder: 'Message' },
        { id: 'read', title: 'Mark as read' },
        { id: 'open', title: 'Open', foreground: true },
      ],
    },
  ],
});

await LocalNotifications.schedule({
  notifications: [{ id: 5, title: 'Jana', body: 'Lunch?', actionTypeId: 'chat' }],
});
```

Pressing a button fires `localNotificationActionPerformed` with that action's `id`; a text reply also carries `inputValue`. The window comes to the front only for actions with `foreground: true`, as on iOS.

| | macOS | Windows | Linux |
|---|---|---|---|
| Buttons | Signed apps only | ✓ | Only if the desktop's notification server supports the `actions` capability; otherwise the notification shows without them |
| Text reply (`input: true`) | ✓ | ✓ | Not supported by Electron; the action is left out |
| `inputPlaceholder` | ✓ | ✓ | - |
| Label of the reply button | "Reply", translated by the system | Always "Reply" | - |

- On macOS, Electron also requires the alert style. Add it to `electron-builder.config.ts`: `mac: { extendInfo: { NSUserNotificationAlertStyle: 'alert' } }`. The user can still change the style in System Settings.
- A notification has one reply field: the first action with `input: true` is used and any others are left out. Its `title` and `inputButtonTitle` are not shown, because Electron does not let apps name that button.
- Buttons and a text reply can be combined on macOS with Electron 45, although Electron's documentation calls them incompatible.
- `destructive`, `requiresAuthentication` and the `ios*` options have no effect, so dismissing a notification does not fire an event.
- Registered types are kept in memory. Buttons work while the app is running; pressing one on a notification left over from a previous run does not fire the event.

---

## Events

### `localNotificationReceived`

Fires when a notification is displayed.

```typescript
await LocalNotifications.addListener('localNotificationReceived', (notification) => {
  console.log('Shown:', notification.title);
});
```

### `localNotificationActionPerformed`

Fires when the user clicks a notification, presses one of its buttons, or sends a text reply. A click on the notification itself focuses the main window before this event fires.

```typescript
await LocalNotifications.addListener('localNotificationActionPerformed', ({ notification, actionId, inputValue }) => {
  // actionId is 'tap' for a click on the notification itself, otherwise the id of the action
  console.log('Notification:', notification.id, actionId, inputValue);
});
```

---

## Full API reference

| Method | Electron | Notes |
|---|---|---|
| `schedule()` | ✓ | Supports immediate, `at`, `every` + `count` + `repeats`. Rejects `on`, without scheduling anything |
| `cancel()` | ✓ | Cancels pending timers by id |
| `cancelAll()` | ✓ | Cancels all pending timers |
| `update()` | ✓ | Reschedules pending notifications by id; unknown ids are ignored |
| `getByIds()` / `getAll()` | ✓ | Pending and delivered; `getAll()` accepts the `state` filter |
| `getPending()` | ✓ | In-memory list — resets on restart |
| `getDeliveredNotifications()` | ✓ | In-memory list — resets on restart |
| `removeDeliveredNotifications()` | ✓ | Removes from in-memory list only |
| `removeDeliveredNotificationsById()` | ✓ | Removes from in-memory list only |
| `removeAllDeliveredNotifications()` | ✓ | Clears in-memory list |
| `registerActionTypes()` | ✓ | Buttons and text reply, see [Action buttons and text replies](#action-buttons-and-text-replies) |
| `checkPermissions()` | ✓ | Always returns `granted` |
| `requestPermissions()` | ✓ | Always returns `granted` |
| `checkExactNotificationSetting()` | stub | Android-only — returns `granted` |
| `changeExactNotificationSetting()` | stub | Android-only — no-op |
| `areEnabled()` | ✓ | Reflects `Notification.isSupported()` |
| `createChannel()` | stub | Android-only — no-op |
| `deleteChannel()` | stub | Android-only — no-op |
| `listChannels()` | stub | Returns `{ channels: [] }` |

---

## Platform behaviour

Notification methods are available on macOS, Windows, and Linux, but delivery depends on the OS notification service and Electron `Notification` support. See [platform-support.md](platform-support.md).

### Windows

Windows Action Center requires a Start Menu shortcut with an **App User Model ID**. The Electron template reads `appId` from `electron.config.ts` and calls `app.setAppUserModelId(appId)` before `app.whenReady()`. The Windows installer also uses the same `appId` and creates a Start Menu shortcut whose display name comes from `appName`.

In **development**, and when launching an unpacked build directly from `dist-electron/win-unpacked`, notifications may still be attributed to `electron.exe` and show `Electron` as the app name. For production verification, install the generated NSIS installer and launch the installed app from its Start Menu shortcut.

If Windows still shows `Electron` after installing, uninstall older builds, remove stale Start Menu shortcuts for the app, rebuild after `cap-electron sync`, then reinstall. Windows caches notification attribution by AUMID, so stale shortcuts can keep the old display name.

### macOS

Notifications work without any extra setup. The app icon is always used — the notification `icon` field has no effect on macOS.

### Linux

Works. Icon is not supported.

---

## Limitations

| Feature | Status | Reason |
|---|---|---|
| `schedule.on` (calendar scheduling) | Not supported | Requires OS-level scheduler; no Electron equivalent |
| Persistent pending / delivered lists | Not supported | State is in-memory and is lost on restart |
| Custom notification sound | Not supported | Electron exposes only `silent: true/false`, not a sound file path |
| Notification icon override | Not supported on macOS | macOS always shows the app icon |
| Text reply on Linux | Not supported | Electron offers it only on macOS and Windows |
| Attachments | Not supported | iOS-only feature |
| `channelId` / channels | No-op | Android-only concept |
| `smallIcon`, `iconColor`, `largeIcon` | No-op | Android-only fields |
| `threadIdentifier`, `summaryArgument` | No-op | iOS-only fields |

---

## Persistence model

Scheduled notifications are stored only in the Electron main process as
cancellable timer chains. That means pending notifications work while the app
process is alive, but they are not handed off to an operating-system scheduler.
When the app quits, crashes, updates, or the machine restarts, those timers are
gone.

If your app needs notifications to survive restart, store your own schedule in
durable app data (for example Preferences, a local database, or your own file)
and call `LocalNotifications.schedule()` again during app startup. This keeps the
Electron implementation honest: it does not pretend to provide OS-level delivery
that Electron itself does not guarantee across macOS, Windows, and Linux.

---

## Notes

- The `@capacitor/local-notifications` **config block** in `capacitor.config.ts` (`smallIcon`, `iconColor`, `sound`, `presentationOptions`) has no effect on Electron — all of those options are Android- or iOS-specific.
- Pending timers are automatically cleared on `will-quit`.
- Notifications that were scheduled and are pending but have not yet fired will disappear when the user quits the app. Persist and restore the schedule in app code if restart-safe delivery is required.
