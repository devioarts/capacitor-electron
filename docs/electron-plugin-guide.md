# Write a plugin inside your app

How to add main-process code to one app and call it like a Capacitor plugin. To add Electron support to a plugin published on npm, see [Adding Electron Support to a Capacitor Plugin](../ELECTRON_PLUGIN_GUIDE.md).

---

## Plugin structure

The plugin has two parts:

| File | Purpose |
|---|---|
| `electron/capacitor-plugins/user/main.ts` | Main process — registers IPC handlers |
| `electron/capacitor-plugins/user/preload.ts` | Preload — declares which methods and events the plugin exposes |

---

## Registering methods

### 1. Declare the plugin in `capacitor-plugins/user/preload.ts`

```typescript
export const pluginsUser = {
  MyPlugin: {
    methods: ['getData', 'setConfig'] as const,
  },
} satisfies Record<string, { methods: readonly string[]; events?: readonly string[] }>;
```

### 2. Implement handlers in `capacitor-plugins/user/main.ts`

```typescript
import { registerPlugin, type AnyRecord } from '@devioarts/capacitor-electron/main';

class MyPlugin {
  async getData(opts: { key: string }) {
    return { value: 'hello' };
  }

  async setConfig(opts: { enabled: boolean }) {
    return { success: true };
  }
}

registerPlugin('MyPlugin', new MyPlugin() as unknown as AnyRecord, ['getData', 'setConfig']);
```

### 3. Call from the renderer

```typescript
import { registerPlugin } from '@capacitor/core';

interface MyPlugin {
  getData(options: { key: string }): Promise<{ value: string }>;
  setConfig(options: { enabled: boolean }): Promise<{ success: boolean }>;
}

const MyPlugin = registerPlugin<MyPlugin>('MyPlugin');

const { value } = await MyPlugin.getData({ key: 'foo' });
```

The name must be the same in all three places. On the web and mobile the calls reject, unless you pass another implementation to `registerPlugin()`.

### Error behaviour

Plugin methods should throw normal `Error` objects when they fail:

```typescript
class MyPlugin {
  async getData(opts: { key?: string }) {
    if (!opts.key) throw new Error('key is required');
    return { value: 'hello' };
  }
}
```

The main-process registry catches thrown errors and records a structured payload
with `code`, `message`, `platform`, `method`, and `details`. The preload bridge
then converts that payload back into a rejected Promise. This extra internal
step keeps Capacitor-style metadata available while making renderer calls behave
like `window.Electron.*`: use `try/catch` or `.catch()` rather than checking for
`{ success: false }` in normal app code.

---

## Adding events

Events flow from the **main process → renderer**. Use them for hardware callbacks, file-system watches, timers, or anything else that originates outside a direct renderer call.

### 1. Declare events in `capacitor-plugins/user/preload.ts`

```typescript
export const pluginsUser = {
  MyPlugin: {
    methods: ['getData'] as const,
    events: ['dataReceived', 'statusChanged'] as const,
  },
};
```

This causes the preload to expose `addListener`, `removeListener`, and `removeAllListeners` on the plugin bridge automatically.

### 2. Emit events from `capacitor-plugins/user/main.ts`

```typescript
import { registerPlugin, emitPluginEvent, type AnyRecord } from '@devioarts/capacitor-electron/main';

class MyPlugin {
  async getData() { /* ... */ }
}

registerPlugin('MyPlugin', new MyPlugin() as unknown as AnyRecord, ['getData']);

// Emit whenever something happens — from anywhere in the main process:
setInterval(() => {
  emitPluginEvent('MyPlugin', 'dataReceived', { value: Date.now() });
}, 1000);
```

`emitPluginEvent` sends to all open, non-destroyed windows. It is safe to call even before a window exists (the call is a no-op in that case).

### 3. Listen in the renderer

```typescript
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface MyPlugin {
  addListener(
    eventName: 'dataReceived',
    callback: (data: { value: number }) => void,
  ): Promise<PluginListenerHandle>;
}

const MyPlugin = registerPlugin<MyPlugin>('MyPlugin');

const handle = await MyPlugin.addListener('dataReceived', (data) => console.log(data.value));

// Later:
await handle.remove();
```

---

## Lazy event sources (onAdd / onRemove hooks)

If starting the event source is expensive (hardware sensor, WebSocket, file watcher), use the `events` parameter of `registerPlugin` to start and stop it only when the renderer is actually listening.

```typescript
import { registerPlugin, emitPluginEvent, type AnyRecord } from '@devioarts/capacitor-electron/main';

class TemperatureSensor {
  async getUnit() { return { unit: 'celsius' }; }
}

let timer: ReturnType<typeof setInterval> | null = null;

registerPlugin(
  'TemperatureSensor',
  new TemperatureSensor() as unknown as AnyRecord,
  ['getUnit'],
  {
    temperatureChanged: {
      onAdd() {
        // First renderer listener attached — start the source
        timer = setInterval(() => {
          emitPluginEvent('TemperatureSensor', 'temperatureChanged', { temp: 22.5 });
        }, 500);
      },
      onRemove() {
        // Last renderer listener removed — stop the source
        if (timer) { clearInterval(timer); timer = null; }
      },
    },
  },
);
```

`onAdd` fires when the **first** listener for a given event type is added in the renderer.
`onRemove` fires when the **last** listener for that event type is removed.
Both hooks are optional — omit either if you don't need lifecycle control.

---

## IPC channel reference

The following naming convention is used internally. You do not need to use these directly — `registerPlugin` and `emitPluginEvent` handle them for you.

| Direction | Channel | When |
|---|---|---|
| Renderer → Main | `PluginName-methodName` | Method call via `invoke` |
| Renderer → Main | `event-add-PluginName` | First listener added for an event type |
| Renderer → Main | `event-remove-PluginName-eventType` | Last listener removed for an event type |
| Main → Renderer | `event-PluginName-eventType` | Plugin emits an event |
