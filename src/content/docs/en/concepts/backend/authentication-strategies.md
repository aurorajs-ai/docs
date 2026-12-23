---
title: Authentication strategies
description: The three OAUTH_STRATEGY modes — none, local-provider, aurora-hub — the BFF pattern, and how tokens flow between a hub and its satellites.
---

## Why this exists

Every Catalyst backend resolves one question at startup: **who is the identity authority?** The answer is the `OAUTH_STRATEGY` environment variable. It is read once at boot (`resolveAuthenticationMode`) and fixed for the lifetime of the process — there is no per-request switching. It has three values, and each one casts the backend in a different role.

A missing or empty value defaults to `none`, and an unrecognized value crashes the app at boot with a message listing the valid options. The default changed to `none` precisely so a fresh install boots without any identity infrastructure — but a prominent warning is logged until you choose a real provider.

## How it works

| `OAUTH_STRATEGY` | Role | What the backend does |
| --- | --- | --- |
| `none` | no authority | Every request arrives as an anonymous account with no permissions. Endpoints that declare no permission are public. A transient bootstrap state — not for production. |
| `local-provider` | **the** authority (a hub) | Issues its own tokens at `POST /api/o-auth/token` (Authorization Code, Refresh Token and Client Credentials grants) and publishes its public key at `GET /.well-known/jwks.json` so others can verify them. |
| `aurora-hub` | a consumer (a satellite) | Issues nothing. Validates incoming Bearer tokens against an external hub's JWKS and hydrates the account from the hub. Login is delegated entirely to the hub. |

A deployment with a central identity and several delegating apps is just one hub plus one or more satellites:

```
        ┌─────────────────────────────┐
        │  HUB   OAUTH_STRATEGY =      │   issues tokens, serves JWKS,
        │        local-provider        │   owns the login UI
        └──────────────┬──────────────┘
                       │ JWKS + iamMeAccount
        ┌──────────────┴──────────────┐
        │              │              │
   ┌────┴────┐    ┌────┴────┐    ┌────┴────┐
   │satellite│    │satellite│    │satellite│   OAUTH_STRATEGY = aurora-hub
   └─────────┘    └─────────┘    └─────────┘   (delegate login to the hub)
```

### Grants and client types

The token endpoint (`POST /api/o-auth/token`, form-encoded only) supports three grants. The Password grant no longer exists: a request for it is answered with `unsupported_grant_type`.

| Grant | Who uses it | Notes |
| --- | --- | --- |
| Authorization Code (with PKCE) | The backend of the web application (BFF), the mobile application, an MCP client | Single-use code, S256 challenge mandatory. |
| Refresh Token | The same apps | Rotation on every use. |
| Client Credentials | A machine caller | Confidential clients only. HTTP Basic client authentication. The token acts as the one active `SERVICE` account linked to the application's `CLIENT_CREDENTIALS` client, and no refresh token is issued. |

An application declares how it authenticates at the token endpoint with `tokenEndpointAuthMethod`:

- **`NONE`** is a **public client**, such as the mobile application or an MCP client. It is identified by its `client_id` (the application code) in the form body and proves possession with the PKCE verifier. It holds no secret.
- **`CLIENT_SECRET_BASIC`** is a **confidential client**, such as the backend of the web application, on a hub or on a satellite. It presents its secret with HTTP Basic, and the issuer stores only a bcrypt hash of it.

A new project seeds the `aurora` application as a confidential client, with the secret of `OAUTH_APPLICATION_SECRET` and one `AUTHORIZATION_CODE` client whose redirect is `<OAUTH_SIGN_IN_FRONTEND_URL>/auth/callback`. In `local-provider` mode the backend does not boot without `OAUTH_APPLICATION_CODE` and `OAUTH_APPLICATION_SECRET`. The mobile application cannot keep a secret, so it uses a separate public application, `aurora-mobile`. When a registered redirect is an `http` loopback address (`localhost`, `127.0.0.1`), the port is ignored, so a dev server on another port still matches; the scheme, host and path must still be equal.

The token endpoint limits requests per minute: 5 per IP for public clients, and 120 per `client_id` and IP for confidential ones, because a satellite renews the sessions of all its users from one address.

Impersonation tokens do not come from the token endpoint: see [Account impersonation](../account-impersonation/).

### The sign-in of the web application

The web application signs in with the OAuth 2.1 **Authorization Code flow with PKCE**, and its backend acts as a **Backend-for-Frontend (BFF)**: it is the confidential OAuth client, redeems the code and keeps the tokens. The client secret and the tokens never reach the browser. The flow is the same in both modes; only the issuer changes.

```
Browser ──GET /auth/login──▶ own backend ──302 /authorize?code_challenge,client_id=<app code>,state──▶ ISSUER
                             (keeps code_verifier by state)
ISSUER (no session) ──302──▶ sign-in page ──POST /api/o-auth/sign-in──▶ ISSUER (sets the hub_session cookie)
ISSUER ──302 <callback>?code=&state=──▶ Browser
Browser ──POST /auth/token {code,state}──▶ own backend ──POST /token (Basic, code, redirect_uri, verifier)──▶ ISSUER
ISSUER ──{ access_token, refresh_token }──▶ own backend (stores them encrypted) ──session cookie──▶ Browser
```

| Mode | Issuer | Callback |
| --- | --- | --- |
| `local-provider` | The same backend | `<OAUTH_SIGN_IN_FRONTEND_URL>/auth/callback` |
| `aurora-hub` | The hub | `OAUTH_REDIRECT_URI`, such as `https://app.example.com/callback` |

The sign-in step may take two requests: a user with two-factor authentication enabled gets a challenge first and only receives the `hub_session` cookie after the code. See [Account self-service](../account-self-service/).

What happens after the sign-in — the cookie, renewal, expiry, sign-out — is in [Browser session](../browser-session/).

Two decisions keep this safe:

- **PKCE S256 is mandatory.** The BFF generates a `code_verifier`, sends only its SHA-256 `code_challenge` to the hub, and keeps the verifier server-side keyed by `state`. The verifier never touches the browser; the hub rejects a missing or `plain` challenge.
- **The hub session is a cookie, not a token in a URL.** After login the hub sets an `httpOnly` RS256 JWT cookie (`hub_session`) so the user is not re-prompted on the next `/authorize`. The credentials are POSTed to establish it — never placed in a query string. Each cookie names a revocable `o_auth_session` row (see below), and a sign-in is accepted only from an allowed `Origin`.

### How a satellite reads identity

In `aurora-hub` mode the satellite issues nothing. On each request it takes the access token from the browser session, or from the `Authorization` header of any other client, and validates it against the hub's `/.well-known/jwks.json` (RS256) and hydrates the account by calling the hub's `iamMeAccount` GraphQL query with the user's token. It checks the header `typ`, the issuer, and that the audience equals its own `OAUTH_APPLICATION_CODE`, so a token minted for another application is refused. Authorization is then resolved from `dPermissions` — the OAuth `scope` is a cosmetic passthrough and grants nothing in this first-party model.

### Tokens, revocation and sessions

The access token is a JWT with exactly these claims: `sub` (the account), `jti` (the id of its `o_auth_access_token` row), `client_id` and `aud` (the application code), `iss`, `iat` and `exp`. Its header is `typ: at+jwt` with a `kid` (RFC 9068). It carries no permissions, roles or tenants: those come from the account, not from the token. An impersonation token adds an `act` claim. A token requested with `resource` equal to `MCP_RESOURCE_URL` has that URL as its `aud` instead, and it is accepted only by the [MCP server](../mcp-server/).

On a hub, the guard loads the token's row on **every** request and rejects it when the row is missing, revoked or expired, or when the account is missing or inactive. A token is therefore revocable at once, and a `hub_session` cookie, which shares the signing key but has `typ: hub-session+jwt`, is rejected as a Bearer.

- **Refresh tokens** are random strings, stored only as a SHA-256 hash. Each use rotates the token atomically. Presenting a token that was already rotated or revoked is read as a leak: the whole family of refresh tokens and the access tokens paired with them are revoked.
- **Deactivating an account, changing its password or deleting its user** revokes every access token, refresh token, hub session and browser session of that account in the same request, and invalidates its authorization codes not exchanged yet.
- **Deleting an account takes two steps when it has a user**: first the user (`iamDeleteUserById`, permission `iam.user.delete`), then the account. Until then, deleting the account answers `409`. Between the two steps the account keeps its state, roles and tenants.
- **The hub session** is a server-side row. Revoking the row ends the session, and the next `/authorize` treats the cookie as unauthenticated.
- **The browser session** is another server-side row, in the backend of each web application, and it holds that application's tokens. See [Browser session](../browser-session/).
- **Login is rate-limited per user**: after `OAUTH_LOGIN_MAX_ATTEMPTS` failures the account locks for `OAUTH_LOGIN_LOCK_SECONDS`.

A satellite cannot read the hub's rows, so it caches the account by `jti` for five minutes. That cache is the real revocation lag, and it exists only on satellites.

## When it applies

- You see the boot warning that `OAUTH_STRATEGY=none` and need to pick a real provider.
- You are wiring a new app to delegate login to an existing hub — see [Connect a satellite to an Aurora Hub](/aurora-catalyst-docs/en/tutorials/getting-started/install-satellite/).
- You are debugging a `401 invalid_client` or `400 invalid_request` during the Authorization Code round-trip.

## Trade-offs and limits

- **`none` is bootstrap-only.** It exists so a clean install boots; ship it to production and every endpoint without a declared permission is open.
- **Only `local-provider` signs with the key pair.** A hub does not start without its private key, see [`catalyst keys`](/aurora-catalyst-docs/en/reference/cli-commands/keys/). A satellite signs nothing and validates with the hub's JWKS, but it still needs its own pair: the pair encrypts the tokens of its browser sessions.
- **One redirect URI per client.** `OAuthClient.redirect` is a single string and is matched exactly; a client serves one satellite callback.
- **The PKCE verifier store is in-memory.** With several instances, a verifier kept on one is invisible to another, so the start and the callback of one sign-in must reach the same instance.
- **Revocation lags on satellites, not on the hub.** The hub checks the token row on every request. A satellite caches the validated account per token for five minutes, so a revocation or a permission change reaches it after that window.

## Related

- [Browser session](../browser-session/) — how the web application works without holding a token.
- [Account impersonation](../account-impersonation/) — act as another account without sharing a password.
- [Account self-service](../account-self-service/) — password reset, change of password and two-factor sign-in.
- [MCP server](../mcp-server/) — a Claude custom connector signs in as a CIMD client and gets a token confined to `/mcp`.
- [Connect a satellite to an Aurora Hub](/aurora-catalyst-docs/en/tutorials/getting-started/install-satellite/) — the practical recipe.
- [`catalyst keys`](/aurora-catalyst-docs/en/reference/cli-commands/keys/) — generate the RSA key pair.
