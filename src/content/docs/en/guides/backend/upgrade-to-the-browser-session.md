---
title: Upgrade to the browser session
description: Move an installed project with identity to the browser session — variables, mobile application, catalyst upgrade, migrations, order of deployment and rollback.
---

## Goal

Bring a project with `identity`, or a satellite that used the retired `authorization-code` package, to the version where the web application holds no token.

## Before you start

- Read what changes in [Browser session](../../../concepts/backend/browser-session/).
- Check that the frontend and its own backend are same-site in every environment: the same registrable domain and scheme. If they are not, change the domains first, or nobody can use the application.
- Plan the moment: every user signs in again after the deployment.
- If you have a hub with satellites, upgrade the hub first. It then gives satellites the request budget they need to renew sessions.

## Steps

1. **Set the backend variables in every environment**, including the encrypted files of the deployments.

   | Variable | Value |
   | --- | --- |
   | `OAUTH_APPLICATION_CODE` | `aurora` in `local-provider` mode. A satellite keeps the code the hub gave it. |
   | `OAUTH_APPLICATION_SECRET` | In `local-provider` mode, a secret of your own for each environment, for example from `openssl rand -hex 32`. A satellite keeps the secret the hub gave it. |
   | `APP_CORS_ORIGIN` | The origin of the frontend |
   | `OAUTH_BROWSER_SESSION_COOKIE_SECURE` | `false` only for an environment served over plain HTTP. Otherwise leave it unset. |

   In `local-provider` mode the backend does not boot without the first two. Backends that share a database must use the same secret.

2. **If the project has a mobile application, move it to its own OAuth application.** Register a public application `aurora-mobile` as in [Run and configure the mobile application](../../mobile/run-and-configure-the-mobile-application/), set that code in `oAuth.applicationCode`, and publish that version before you deploy the backend. The application `aurora` becomes confidential, and the mobile application cannot hold a secret.

3. **If `aurora.lock.yaml` lists `authorization-code`, remove that line** on a clean `main` and commit. The CLI refuses to work until it is gone, because its code now arrives with `identity`. A satellite whose lockfile does not list `identity` must also install it, after the upgrade, with `catalyst add identity`.

4. **Upgrade the project.**

   ```bash
   catalyst upgrade
   ```

   If you had changed `authorization-code.module.ts`, the merge stops with a modify/delete conflict. Move your additions to `backend/src/@api/o-auth/o-auth.module.ts`, run `git rm` on the old file and commit.

5. **Generate the migration of the session table.**

   ```bash
   pnpm db:generate --name identity
   ```

6. **In `local-provider` mode, make `aurora` confidential.** First check that no satellite or integration uses `aurora` as a public client. Then create an empty migration:

   ```bash
   pnpm db:generate --name confidential-aurora --custom
   ```

   Write this in the file it creates:

   ```sql
   UPDATE "o_auth_application"
   SET "token_endpoint_auth_method" = 'CLIENT_SECRET_BASIC', "secret" = NULL, "updated_at" = now()
   WHERE "code" = 'aurora' AND "token_endpoint_auth_method" = 'NONE';
   ```

   The next boot stores the hash of `OAUTH_APPLICATION_SECRET`. It never replaces a secret that is already stored.

7. **Deploy the backend and the frontend together.** An old frontend cannot sign in against the new backend.

## Verify it worked

- Sign in. In the browser tools, the response of `POST …/auth/token` contains no token, and the application has a session cookie marked `HttpOnly`.
- The `localStorage` entries `credentials` and `originCredentials` are gone.
- Reload the page: you are still signed in.
- If you have a mobile application, sign in there too.

## Troubleshooting

- **The backend stops with `OAUTH_APPLICATION_SECRET is required when OAUTH_STRATEGY=local-provider`.** Set the variable in that environment. The same applies to `OAUTH_APPLICATION_CODE`.
- **Every web sign-in ends on `/callback-error`.** The migration of step 6 did not run, or the stored secret is not the one in `OAUTH_APPLICATION_SECRET`. A stored secret is never replaced at boot: change it in the application's record in the administration panel.
- **Sign-in seems to work and returns to the sign-in page.** The browser dropped the cookie. Over plain HTTP, set `OAUTH_BROWSER_SESSION_COOKIE_SECURE=false`. Over HTTPS, check that the frontend and the backend are same-site.
- **Requests answer `403`.** The origin of the frontend is not in `APP_CORS_ORIGIN`, or a client of your own uses the cookie without the header `X-Aurora-Session`.
- **You must go back.** Deploy the previous version of both halves and set `aurora` back to `NONE` with a null secret. The new table can stay. Every user signs in again.

## Related

- [Concept: Browser session](../../../concepts/backend/browser-session/)
- [Concept: Authentication strategies](../../../concepts/backend/authentication-strategies/)
- [How-to: Install and upgrade packages](../../workflow/install-and-upgrade-packages/)
- [How-to: Manage schema migrations with drizzle-kit](../manage-schema-migrations/)
