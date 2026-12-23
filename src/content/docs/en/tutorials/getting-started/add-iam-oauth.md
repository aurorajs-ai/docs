---
title: Add IAM + OAuth to the hub
description: Install the Identity package, generate the first migration, run the hub, and log in as the seeded admin.
sidebar:
  order: 3
---

Now turn the bare project from the previous step into an **Aurora Hub**: a Catalyst instance that owns identity and signs its own OAuth tokens.

## 1. Add the Identity package

```bash
catalyst add identity
```

This installs the `iam` and `o-auth` bounded contexts into the backend and the matching login UI and IAM screens into the frontend, along with the `tools` package that Identity requires. A package installs every half it declares, so there is no separate backend and frontend step. The command prints the plan before it changes anything. See [`catalyst add`](../../../reference/cli-commands/add/).

When it finishes, it prints what is left to do. Keep that list for the next steps: the `pnpm db:generate` commands to run, and the required keys that `backend/.env` still lacks.

## 2. Set the keys the command listed

The Identity package declares required keys that have no default. `catalyst add` does not write them: if they are missing or empty in `backend/.env`, it lists them under *Set these required keys in backend/.env*. Give them a value.

**The secret of the web application.** The hub's backend signs in at its own token endpoint as the OAuth application `aurora`, and needs a secret of your own. Generate one with `openssl rand -hex 32`:

```dotenv
OAUTH_APPLICATION_SECRET = <the value you generated>
```

**The frontend's origin.** The hub accepts the sign-in and the session only from the origins in this list:

```dotenv
APP_CORS_ORIGIN = http://localhost:4200
```

**The mailer.** For local development a mail sink such as Mailpit is enough: it accepts every message and delivers none.

```dotenv
MAILER_ENABLED = true
MAILER_HOST = localhost
MAILER_PORT = 1025
MAILER_SECURE = false
MAILER_IGNORE_TLS = true
```

Use `MAILER_SECURE = true` for port 465. Any other `MAILER_*` key the command lists (user, password, sender) can stay as it is for a sink.

## 3. Check the hub strategy

Identity declares `OAUTH_STRATEGY = local-provider`, and `catalyst add` writes it to `backend/.env` when the key is missing. Open the file and confirm the value, because this setting is what makes the app a hub. Confirm the application code too:

```dotenv
OAUTH_STRATEGY = local-provider
OAUTH_APPLICATION_CODE = aurora
```

If the file already had another value, change it yourself: the command never overwrites an existing key. The default when the key is unset is `none`, and `none` refuses every sign-in.

You do not need `catalyst keys`: `catalyst new` already wrote `oauth-private.key` and `oauth-public.key` under `backend/.keys/`. A hub signs its own tokens, so it **reads the private key at boot and will not start without it**.

## 4. Generate the first migration

The scaffold has no tables yet. `catalyst add` printed one `pnpm db:generate --name <package>` command for each package it changed (Identity requires `tools`, so expect both). Run each printed command from the project root, for example:

```bash
pnpm db:generate --name tools
pnpm db:generate --name identity
```

`--name` is mandatory. This step is offline: it opens no database connection. Review the generated `.sql` under `backend/src/database/migrations/drizzle/` and commit it with the rest.

## 5. Run the hub

```bash
pnpm dev
```

On first boot the backend applies the migration, and then the bootstrap seeder populates the tables: the default admin account, the roles, and the `aurora` OAuth application with its Authorization Code client. The `aurora` application is a **confidential client**: the backend redeems the sign-in with the secret of step 2 and keeps the tokens. The browser only gets a session cookie. See [Browser session](../../../concepts/backend/browser-session/).

If the boot stops with `OAUTH_APPLICATION_SECRET is required when OAUTH_STRATEGY=local-provider`, go back to step 2.

## 6. Wire the frontend to the hub

The frontend holds no OAuth setting that you must align: it sends the user to its own backend, and the backend knows the application code and the secret. Check only two things:

- In `frontend/src/environments/environment.ts` (and `.local.ts`, `.dev.ts`, `.qa.ts`, `.prod.ts`), `authStrategy` is `'local'`, the scaffold default, and `api` points at the hub's backend.
- `APP_CORS_ORIGIN` in `backend/.env` is the real origin of the frontend. If the frontend runs on another port, change the value and restart the backend: a request from any other origin is refused.

## 7. Log in

Open the frontend at [http://localhost:4200](http://localhost:4200) and sign in with the seeded admin:

| Field | Value |
| --- | --- |
| Email | `admin@aurora.dev` |
| Password | `admin1234` |

The seeded password is public: change it through the application, or set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` before the first boot.

## 8. Know which origins the hub allows

If you plan to add satellite apps (the next step), the allowlist you set in step 2 does not change. A satellite sends its users to the hub's own frontend to sign in, so the origin the hub sees on the sign-in request is the hub frontend's. The satellite's backend talks to the hub server to server, with no browser `Origin` involved. Extend the list only if another frontend serves the hub's sign-in page.

## Next

The hub is running and owns identity. Next, [install an Aurora satellite](/aurora-catalyst-docs/en/tutorials/getting-started/install-satellite/) that delegates its login here.
