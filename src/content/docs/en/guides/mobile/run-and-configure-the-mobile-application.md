---
title: Run and configure the mobile application
description: Register the OAuth application, allow the origins of the device, run the application in a browser, on Android and on iOS, and choose its palette and style.
---

## Goal

Sign in to the mobile application against your own backend, in a browser, on the Android emulator or on the iOS simulator.

## Before you start

- A [project created with the mobile application](../create-a-project-with-the-mobile-application/), or the `aurora-catalyst` repository, with a working `pnpm dev`.
- Android: JDK 21 (`JAVA_HOME`) and the Android SDK (`ANDROID_HOME`) with an emulator.
- iOS: Xcode with a simulator of iOS 17.4 or later.

## Steps

1. **Check the OAuth application.** In a project, `identity` creates the application `aurora` on an empty database, and the local environment of `mobile/` already uses it: go to step 2.

   In the `aurora-catalyst` repository, or on a database that already held other applications, create a client and an application linked to it in the administration panel:

   | Entity | Field | Value |
   | --- | --- | --- |
   | Application | Code | The value of `oAuth.applicationCode` in the environment file: `aurora-mobile` in the repository, `aurora` in a project |
   | Application | Token endpoint auth method | `NONE` |
   | Client | Grant type | `AUTHORIZATION_CODE` |
   | Client | Redirect | `http://localhost:8299/auth/callback` |
   | Client | Active | Yes |

   The backend ignores the port of a loopback redirect, so this one registration serves the browser, Android and iOS.

2. **Allow the origins of the application.** Append them to `APP_CORS_ORIGIN` in `backend/.env` and restart the backend:

   ```bash
   APP_CORS_ORIGIN=http://localhost:4200,http://localhost:8100,https://localhost,capacitor://localhost
   ```

   They are, in order, the web application, the mobile dev server, Android and iOS.

3. **Start the servers**, each in its own terminal:

   ```bash
   pnpm dev          # backend and web application, which holds the sign-in page
   pnpm mobile:dev   # prints the mobile URL and the backend it talks to
   ```

4. **Open the application** where you need it. Before the first native run of a new project, run `pnpm mobile:build` and `pnpm --filter aurora-mobile cap sync`.

   - **Browser:** open the URL that `pnpm mobile:dev` prints.
   - **iOS simulator:** it shares the network of the Mac.

     ```bash
     pnpm --filter aurora-mobile cap run ios --url http://localhost:<mobile port>
     ```

   - **Android emulator:** forward the three ports first, so that `localhost` reaches your computer.

     ```bash
     adb reverse tcp:<backend port> tcp:<backend port>
     adb reverse tcp:<web port> tcp:<web port>
     adb reverse tcp:<mobile port> tcp:<mobile port>
     pnpm --filter aurora-mobile cap run android --url http://localhost:<mobile port> --forwardPorts <mobile port>:<mobile port>
     ```

5. **Choose the look** in `mobile/src/environments/environment.<name>.ts`:

   ```ts
   appearance: { palette: 'sap', style: 'sharp' },
   ```

   Both values are typed, so a name that does not exist fails the build. To bring a new palette from the web application, add it there and run `pnpm theme:mobile`.

### Configure a deployed environment

1. **Register another OAuth application** in that backend, with the redirect `https://<web domain>/mobile/auth/callback`. The application that `identity` creates belongs to the web application there, and a client holds one redirect.
2. **Allow `https://localhost` and `capacitor://localhost`** in its `APP_CORS_ORIGIN`. Bundled applications use these origins in every environment.
3. **Declare the environment** with `defineEnvironment`: `production: true`, absolute API URLs, the code of the new application in `oAuth.applicationCode` and the same `https` address in `oAuth.returnAddress`.
4. **Publish the association files** on the web domain: `/.well-known/assetlinks.json` for Android and `/.well-known/apple-app-site-association` for iOS. `mobile/README.md` has both templates and the native build settings.

:::caution
The return through an associated `https` domain has not been tested on a device. Verify it on both platforms before you distribute the application.
:::

## Verify it worked

Tap **Sign in** and enter the credentials you use in the web application. The browser closes and the application shows the process of your account, or the menu if it has several. In a new project it explains that no process is available.

In the `aurora-catalyst` repository, the reference process, *Resolve items*, needs three permissions: `fixture.statefulItem.get`, `fixture.statefulItem.update` and `automation.stateMachineState.get`. To finish it, a role of your account must also be assigned to the manual transition from `ERROR` to `READY` in the state machine.

## Troubleshooting

- **The sign-in page opens, but the application fails on return.** The origin of the application is missing from `APP_CORS_ORIGIN`, or the backend was not restarted.
- **The backend answers `400` to the sign-in.** The application code or the redirect does not match the registered ones.
- **On iOS, the sign-in does not return.** Another program uses port `8299`. It must be free while a sign-in is open.
- **On Android, the sign-in page does not load.** The web port is not forwarded with `adb reverse`.
- **Git shows changes in `AndroidManifest.xml` after a run.** `cap run --url` writes them for live reload. Revert them and run `pnpm --filter aurora-mobile cap sync` before you commit.

## Related

- [Create a project with the mobile application](../create-a-project-with-the-mobile-application/)
- [Concept: Mobile application](../../../concepts/mobile/mobile-application/)
- [Add a process to the mobile application](../add-a-mobile-process/)
- [Manage theme palettes](../../frontend/manage-theme-palettes/)
