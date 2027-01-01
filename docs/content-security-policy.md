# Content Security Policy (CSP)

Electron itself has no CSP. This package adds one to your app's pages through response headers, in development and in the packaged app. Other websites opened in a window keep their own policy.

For normal dev, file, and local-server responses, CSP is injected with `session.defaultSession.webRequest.onHeadersReceived`. For production `app.loadMode: 'protocol'`, the custom app protocol also writes the same `Content-Security-Policy` header directly onto every protocol response, including 404/405/500 responses. The direct protocol header is intentional: custom protocol responses are created by our handler, so their security headers should not depend only on Electron's `webRequest` observation of custom-scheme traffic.

---

## Default behaviour

If `security.csp` is not set in `electron.config.ts`, the default depends on the environment:

**Dev** (`app.isPackaged === false`):
```
default-src 'self' 'unsafe-inline' http://localhost:* ws://localhost:*;
script-src 'self' 'unsafe-eval' 'unsafe-inline' http://localhost:*
```

**Prod** (`app.isPackaged === true`):
```
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' data:;
font-src 'self' data:;
connect-src 'self'
```

---

## Configuration

Set `security.csp` in `electron.config.ts`.

### Disable CSP entirely

```typescript
// electron.config.ts
security: {
  csp: false,
},
```

> Not recommended for production.

### Custom CSP as a string

```typescript
// electron.config.ts
security: {
  csp: "default-src 'self'; script-src 'self'; connect-src 'self' https://api.example.com",
},
```

### Custom CSP as a directives object

```typescript
// electron.config.ts
security: {
  csp: {
    'default-src': "'self'",
    'script-src':  "'self'",
    'style-src':   ["'self'", "'unsafe-inline'"],
    'img-src':     ["'self'", 'data:', 'https://cdn.example.com'],
    'connect-src': ["'self'", 'https://api.example.com'],
    'font-src':    ["'self'", 'data:'],
  },
},
```

`string[]` values for a directive are joined with spaces.

---

## Common scenarios

### Web Workers

Capacitor web plugins may use Web Workers. If you see a console error about a blocked worker, add `worker-src`:

```typescript
csp: {
  'default-src': "'self'",
  'script-src':  "'self'",
  'worker-src':  ["'self'", 'blob:'],
},
```

### Loading images from an external CDN

```typescript
csp: {
  'default-src': "'self'",
  'script-src':  "'self'",
  'img-src':     ["'self'", 'data:', 'https://cdn.example.com'],
},
```

### Connecting to a REST API

```typescript
csp: {
  'default-src': "'self'",
  'script-src':  "'self'",
  'connect-src': ["'self'", 'https://api.example.com'],
},
```

### Google Fonts

```typescript
csp: {
  'default-src': "'self'",
  'script-src':  "'self'",
  'style-src':   ["'self'", 'https://fonts.googleapis.com'],
  'font-src':    ["'self'", 'https://fonts.gstatic.com'],
},
```

---

## Notes

- CSP is applied via HTTP response headers, not a `<meta>` tag — this works reliably even with dynamically loaded content.
- In `app.loadMode: 'protocol'`, CSP is added both by the general `defaultSession` hook and directly by the app protocol handler. If `security.csp` is `false`, neither path adds a CSP header.
- In dev mode the default CSP intentionally allows `unsafe-eval` and `unsafe-inline` because Vite HMR requires them.
- If you are unsure what to block, open DevTools (Console + Network) and watch for CSP violations — the browser logs them to the console.
- The policy is the same for every window with your app's pages.
- A custom policy replaces the default one completely, in development too. The dev server needs `'unsafe-inline'`, `'unsafe-eval'` and `ws://localhost:*`, so choose the policy with `process.env` or test the packaged app separately.
