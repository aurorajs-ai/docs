---
title: Browser session
description: Why the web application holds no OAuth token — the backend keeps the tokens, the browser holds one HttpOnly cookie, and how renewal, impersonation, expiry and sign-out work.
---

## Why this exists

A single-page app that receives its tokens has to store them where its own JavaScript can read them. Any script that runs on the page can then read them too: one injected script or one compromised dependency can copy a refresh token and use it from another machine, long after the user closed the tab.

The browser session removes the thing worth stealing. The backend of the application is the OAuth client: it asks for the tokens, keeps them and uses them. The browser holds one cookie that no script can read. This is the **Backend-for-Frontend (BFF)** pattern, and it works the same in `local-provider` and in `aurora-hub` mode.

Only the web application uses it. The mobile application, MCP clients and integrations still send `Authorization: Bearer`.

## How it works

```mermaid
sequenceDiagram
  participant Browser
  participant API as Own backend (BFF)
  participant Issuer
  Browser->>API: GET /auth/login
  API-->>Browser: 302 to /authorize (PKCE challenge, state) and login cookie
  Browser->>Issuer: sign in
  Issuer-->>Browser: 302 to the callback (code, state)
  Browser->>API: POST /auth/token (code, state)
  API->>Issuer: redeem the code (client secret, PKCE verifier)
  Issuer-->>API: access token and refresh token
  API-->>Browser: session cookie and session state, no token
```

In `local-provider` mode the issuer is the same backend. In `aurora-hub` mode it is the hub. A login cookie that lives five minutes ties the `state` to the browser that started the sign-in, so a code obtained in another browser is refused.

### What each side holds

| Where | What |
| --- | --- |
| Browser | One cookie with a random identifier of 256 bits, and in memory the session state: account, actor, identity key and expiry |
| Table `o_auth_browser_session` | The SHA-256 of the identifier, and the tokens encrypted with the key pair of the application |

The cookie is `HttpOnly`, `Secure` and `SameSite=Strict`, has no `Domain`, and is named `__Host-Http-aurora-session-<application code>`. With `OAUTH_BROWSER_SESSION_COOKIE_SECURE=false`, meant for plain HTTP, it loses `Secure` and the prefix. `pnpm dev` sets that value for you.

### What protects a request

The browser attaches a cookie on its own, so the cookie alone is not enough. A request that uses the session must also carry the header `X-Aurora-Session` with the current **identity key**, a random value that says under which identity the screen is working. If the request has an `Origin`, it must be listed in `APP_CORS_ORIGIN`.

| Answer | Meaning | What the web application does |
| --- | --- | --- |
| `401 invalid_token` | The session ended | Shows one notice and goes to sign-in |
| `403` | The header is missing or the origin is not allowed | Treats it as an ordinary error: the configuration or the client is wrong |
| `409 session_identity_changed` | The identity changed in another tab, or an impersonation expired | Loads the new identity and does not repeat the operation |
| `503 session_unavailable` | The issuer does not answer and the token needs renewal | Shows one notice and keeps the session |

A request with an `Authorization` header never uses the cookie, whether that header is valid or not.

### The endpoints

| Endpoint | What it does |
| --- | --- |
| `GET /auth/login` | Starts the sign-in: redirects to the issuer |
| `POST /auth/token` | Redeems the code, sets the cookie and returns the session state |
| `GET /auth/session` | Returns the session state |
| `POST /auth/impersonation`, `DELETE /auth/impersonation` | Start and end an [impersonation](../account-impersonation/) |
| `POST /auth/logout` | Ends the session and revokes its refresh token |
| `GET /auth/logout` | Ends the session of the issuer, by redirect |

None of them returns a token.

### Renewal and lifetime

The backend renews the access token when 30 seconds or less remain, before it runs the operation, so the client never repeats a request. When several requests arrive at once, one renews and the others wait, also across several instances. If the issuer rejects the refresh token, the session ends.

A session lasts `OAUTH_BROWSER_SESSION_TTL_SECONDS` from the sign-in, 12 hours by default. It is an absolute maximum: activity, renewal and impersonation do not extend it. There is no idle timeout. A daily job deletes the expired rows.

### What ends a session early

Deactivating the account, changing its password or deleting its user ends its browser sessions in the same request. A session that is impersonating the affected account returns to its operator instead. A satellite cannot see the change on the hub: its session ends when the hub refuses the next renewal.

### In the frontend

`SessionStore` holds the state, in memory. `AuthenticationService` holds the actions: `signIn`, `signOut`, `check`, `impersonate`, `stopImpersonation` and the password flows. A component that needs both injects both. If a sign-out cannot reach the backend, the session may still be alive, so the page says so and offers a retry.

## When it applies

- You see the cookie `__Host-Http-aurora-session-…` or the header `X-Aurora-Session` in the browser tools.
- A request answers `403`, `409 session_identity_changed` or `503 session_unavailable`.
- You write a client that calls the API: from the web application it uses the session, from anywhere else it sends Bearer.
- You upgrade a project whose frontend stored tokens: see [Upgrade to the browser session](../../../guides/backend/upgrade-to-the-browser-session/).

## Trade-offs and limits

- **It stops the theft of credentials, not every attack.** A malicious script can still act as the user while the page is open. It cannot take the session away with it.
- **The frontend and its own backend must be same-site**: the same registrable domain and scheme. `app.example.com` and `api.example.com` work; two unrelated domains do not. The hub can be on any site.
- **The key pair also encrypts the sessions, in satellites too.** If you change it, every session ends.
- **Each request reads the session row and decrypts a token.** That is the price of a session you can revoke.
- **A hub that is down does not end satellite sessions.** They work until the access token needs renewal, and then answer `503`.
- **The PKCE verifier is in memory.** With several instances, the start and the callback of one sign-in must reach the same instance. The session itself is in the database and has no such limit.

## Related

- [Authentication strategies](../authentication-strategies/) — who issues the tokens and how they are revoked.
- [Account impersonation](../account-impersonation/) — how a session changes identity and comes back.
- [Upgrade to the browser session](../../../guides/backend/upgrade-to-the-browser-session/) — the steps for an installed project.
