---
title: Create a project with the mobile application
description: Choose the identifier and the name of the application, create the project with catalyst new --mobile, and build the native projects for the first time.
---

## Goal

Create an Aurora project that includes the mobile application, with its own name and identifier, and keep it up to date with `catalyst upgrade`.

## Before you start

- The CLI is [installed](../../../tutorials/getting-started/install-cli/), and `git` is on the `PATH`.
- The project does not exist yet: the option belongs to `catalyst new`.
- You have chosen the application identifier. You cannot change it after you publish the application.

## Steps

1. **Create the project.**

   ```bash
   catalyst new orion --mobile com.aurora.orion --mobile-name "Orion"
   ```

   | Option | Value |
   | --- | --- |
   | `--mobile` | The Android application id and the iOS bundle identifier. Two or more segments separated by dots; each one starts with a letter and holds only letters and digits |
   | `--mobile-name` | The name the device shows. Any text on one line. Default: the name of the project folder |

   The CLI validates both before it writes anything.

2. **Prepare the database** and the `DATABASE_*` values of `backend/.env`, as in any [new project](../../../tutorials/getting-started/install-aurora/).

3. **Allow the origins of the application** in `backend/.env`:

   ```bash
   APP_CORS_ORIGIN=http://localhost:4200,http://localhost:8100,https://localhost,capacitor://localhost
   ```

   They are, in order, the web application, the mobile dev server, Android and iOS.

4. **Install `identity`** and generate the first migration:

   ```bash
   cd orion
   catalyst add identity
   pnpm db:generate --name init
   ```

   The mobile application generates its GraphQL types from the backend of the project, and needs the schema of this package. Without it, `mobile/` does not build.

5. **Prepare the native projects**, if you will run the application on Android or iOS:

   ```bash
   pnpm mobile:build
   pnpm --filter aurora-mobile cap sync
   ```

   `cap sync` writes the paths of the native dependencies that your project installed.

## Verify it worked

Start the servers, each in its own terminal, and open the URL that the second one prints:

```bash
pnpm dev
pnpm mobile:dev
```

Sign in with an account of the project. The application explains that no process is available, because you have not added one yet. You do not register any OAuth application for local development: `identity` creates it on an empty database.

`aurora.lock.yaml` records the choice:

```yaml
mobile:
  id: com.aurora.orion
  name: Orion
```

## Keep it up to date

`catalyst upgrade` merges the changes of the template into `mobile/` and keeps your edits. Do not remove the `mobile` field: without it, the next upgrade renders the project without the mobile application, and the merge deletes the files you never changed.

## Troubleshooting

- **`Invalid --mobile or --mobile-name`.** The identifier has a single segment, or a segment with a hyphen, an underscore or a leading digit. The command created no folder: fix the value and run it again.
- **`mobile:build` cannot generate the GraphQL types.** `identity` is not installed. Run `catalyst add identity`.
- **The Android code still says `dev.aurorajs.mobile`.** This is correct. The namespace and the Java package keep that value; only the application id belongs to the project.

## Related

- [Run and configure the mobile application](../run-and-configure-the-mobile-application/)
- [Add a process to the mobile application](../add-a-mobile-process/)
- [Concept: Mobile application](../../../concepts/mobile/mobile-application/)
- [Reference: `catalyst new`](../../../reference/cli-commands/new/)
