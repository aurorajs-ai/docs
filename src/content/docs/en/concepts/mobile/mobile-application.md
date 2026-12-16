---
title: Mobile application
description: How the Ionic and Capacitor application organizes work by process, signs users in through the system browser, keeps the session on the device and takes its look from configuration.
---

## Why this exists

A driver confirming a delivery or an operator resolving an incident does not need the administration panel. They need a short sequence of screens, on a phone, that takes one job from start to end. Without a shared base, every solution with field users would build sign-in, navigation, theming and camera access from zero.

`mobile/` is that base: an application for Android and iOS built with Ionic 9, Capacitor 9 and Angular 22. It follows the architecture of the web application, not its components. The two share only the code that has no user interface, in `@aurorajs.dev/core-front`.

:::note[Availability]
`mobile/` lives in the `aurora-catalyst` monorepo. `catalyst new` does not copy it into a generated project, and the CLI generates no mobile screens.
:::

## How it works

### Processes, not entities

The web application is organized by bounded context and module. The mobile one is organized by user profile and process: `src/app/processes/<profile>/<process>/`. A process often crosses several bounded contexts, so mirroring them would scatter one job over many folders.

Each process exports a **descriptor** with its route, title, icon and required permissions. The list of descriptors feeds both the menu and the route guard, so the two cannot disagree. After the sign-in, the number of processes the account may use decides the first screen:

| Available processes | What the user sees |
| --- | --- |
| One | That process, with no menu in between |
| Several | A menu |
| None | An explanation and a way to sign out |

The permissions come from the account on the server, never from OAuth scopes. Hiding a process is a convenience: the server checks every operation again.

### Sign-in through the system browser

The application never sees the password. It opens the sign-in page of the web application in the browser of the operating system, with the authorization code flow and PKCE (a one-time proof that only the application that started the sign-in can redeem its code). It is a public OAuth client, so the installable package contains no secret.

```mermaid
sequenceDiagram
  participant App as Mobile application
  participant Browser as System browser
  participant API as Backend
  App->>Browser: open /authorize (PKCE challenge, state)
  Browser->>API: sign in on the web page
  API-->>Browser: redirect to the return address (code, state)
  Browser-->>App: the operating system hands over the address
  App->>API: redeem the code with the PKCE verifier
  API-->>App: access token and refresh token
```

The return address depends on the environment. Local development returns to `http://localhost`, so it needs no domain and no Apple developer team. A deployed environment returns to an `https` address on a domain associated with the application. A custom URL scheme is not an option, because any application can claim one. A production build that declares a loopback address does not compile.

### The session on the device

Tokens live in the Keychain on iOS and are encrypted with a Keystore key on Android. They never go to web storage or to a log. Only a refusal from the OAuth server ends the session; a lost connection keeps it, so a driver in a tunnel is not signed out.

Signing out also ends the session of the browser, because devices are often shared. If the user cancels that step or has no connection, the application remembers it and completes it before the next sign-in.

### Screens that stay alive

Ionic keeps the previous pages in memory so that going back is instant. A page that reads its data once would therefore show old data. Every page reads again when it becomes visible, and ties its state to the record in its route.

### Platform differences behind ports

The camera, the secure storage and the system browser are ports, each with an adapter per platform and one for the desktop browser. A process can be built and tested without a device.

### Palette and style

The look is two independent choices in the environment file. The **palette** sets colours and font, and is generated from the palettes of the web application: one brand definition serves both. The **style** sets the shape: radius, control height, border and shadow. `soft` is round with a shadow; `sharp` is square with a border. Any palette works with any style, and dark mode follows the setting of the device.

## When it applies

- A solution has users who work away from a desk and follow a fixed sequence of steps.
- You edit anything under `mobile/`.
- A sign-in fails with a redirect or CORS error from the origin `https://localhost` or `capacitor://localhost`.

## Trade-offs and limits

- **The `https` return has not been tested on a device.** The loopback return works on the Android emulator and the iOS simulator. The associated domain needs a deployed environment and, for iOS, an Apple team: verify it in your first deployment.
- **Online only.** A failed request keeps what the user typed and offers a retry. Nothing is queued for later.
- **No push notifications, GPS or scanner.**
- **One OAuth application per environment**, because an OAuth client holds a single redirect address.
- **Minimum versions:** Android 8 (API 26) and iOS 17.4, the first version whose system sign-in accepts an `https` return address.

## Related

- [Run and configure the mobile application](../../../guides/mobile/run-and-configure-the-mobile-application/)
- [Add a process to the mobile application](../../../guides/mobile/add-a-mobile-process/)
- [Authentication strategies](../../backend/authentication-strategies/)
- [Theme palettes](../../frontend/theme-palettes/)
