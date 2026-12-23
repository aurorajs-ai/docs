---
title: Deploy a project to Coolify
description: Take a project from catalyst new and catalyst add identity to a frontend and backend running on a Coolify server, with the encrypted environment file, the pipeline, provision and deploy commands in order.
---

## Goal

Run the frontend and backend of a scaffolded project on a Coolify server that `catalyst provision` prepares, and release it with `catalyst deploy`.

## Before you start

- **A project** created with `catalyst new` and `catalyst add identity`, with its first migration generated (`pnpm db:generate --name init`) and committed.
- **A server**: Ubuntu 22.04, 24.04 or 26.04 LTS with at least 2 CPU, 2 GB RAM and 10 GB free disk, reachable over SSH with an OpenSSH key. SSH must also be reachable from GitHub-hosted runners, unless the server is behind a VPN (see [A server behind a VPN](#a-server-behind-a-vpn)).
- **A GitHub repository** for the project, the one you declare as `project.repo`.
- **On your laptop**: `gh` (logged in), `sops`, `age` and the OpenSSH client.
- **A registry token**: a *classic* personal access token with `read:packages`, exported as `CATALYST_GHCR_TOKEN`. Fine-grained tokens are not accepted by GHCR. The server keeps one `ghcr.io` login for every project on it, so projects that share a server need a token that can read all their packages.
- **An age key and `.sops.yaml`.** The scaffold ships neither:

  ```bash
  mkdir -p backend/.keys
  age-keygen -o backend/.keys/age.txt     # prints the public key (age1...)
  ```

  Create `backend/.sops.yaml` with that public key as recipient, and keep a copy of the private key outside the repository. `backend/.keys/` is gitignored, and without the key nobody can decrypt the file.

## Steps

1. **Declare `aurora.yaml`.** Create `aurora.yaml` at the project root with the project, server and environments. Every key, with a complete example, is in the [deployment reference](../../../reference/aurora-yaml-deployment/).

2. **Write the backend variables.** Create `backend/.env.prod` with at least:

   | Variable | Value |
   | --- | --- |
   | `APP_CORS_ORIGIN` | The frontend's public URL. The session of the web application is accepted only from it. |
   | `OAUTH_APPLICATION_CODE` | `aurora`. The backend does not boot without it. |
   | `OAUTH_APPLICATION_SECRET` | A secret of this environment, for example from `openssl rand -hex 32`. The backend does not boot without it. |
   | `OAUTH_SIGN_IN_FRONTEND_URL` | The frontend's public URL. It defaults to `http://localhost:4200`. |
   | `TRUST_PROXY` | `1` |
   | `DATABASE_MIGRATE_ON_BOOT` | `true` |
   | `NODE_ENV` | `production` |
   | `MAILER_ENABLED` and the other `MAILER_*` settings | `identity` does not boot without a working mailer (`MAILER_SECURE=true` for port 465) |
   | `OAUTH_STRATEGY` | `local-provider` for a project with `identity` |
   | `OAUTH_SESSION_COOKIE_SECURE` | `true` when served over HTTPS |
   | `BOOTSTRAP_SEED`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | `true` for the first deployment, and the first user's credentials |
   | `LOGGER_ERROR_LOG_PATH`, `LOGGER_CONSOLE_LOG_PATH` | `/app/backend/logs/error.log` and `/app/backend/logs/console.log` |
   | `APP_TIMEZONE` | Your time zone |

   Do not declare variables the CLI derives for the environment (`OAUTH_PRIVATE_KEY`, `OAUTH_PUBLIC_KEY`, and `DATABASE_*` or `REDIS_*` when the environment declares them): that is an error. Set `BOOTSTRAP_ADMIN_PASSWORD` before the first deploy, because it cannot be changed from the variables afterwards.

3. **Set the frontend's backend URL.** In `frontend/src/environments/environment.<config>.ts`, `api` holds two absolute URLs fixed at build time: the backend's public URL plus `/graphql`, and plus `/api`.

4. **Install the pipeline.** Commit your work first, then run `catalyst pipeline`. It asks only for the hosting platform (choose `coolify`), records `pipeline: github/coolify` in `aurora.lock.yaml` and merges `.github/workflows/deploy.yml`, both Dockerfiles and their ignore files into your branch through `aurora/scaffold`, with a merge commit. The files are yours to edit: later `catalyst upgrade` runs merge template fixes into them and keep your changes. The command refuses to run when the lockfile is missing or records another CLI version (run `catalyst upgrade` first).

5. **Encrypt the variables.** From `backend/`:

   ```bash
   catalyst env encrypt --env prod --config ../aurora.yaml
   ```

   Commit `.env.prod.enc`, never `.env.prod`.

6. **Commit, add the remote and push.**

   ```bash
   git add -A && git commit -m "ci: add the Coolify pipeline"
   git remote add origin git@github.com:my-org/my-project.git
   git push -u origin main
   ```

7. **Provision.**

   ```bash
   export CATALYST_GHCR_TOKEN=ghp_...
   catalyst provision --env prod
   ```

   Run it again after any change to `aurora.yaml` or the encrypted file. It is idempotent. If the SSH user is not root and its sudo asks for a password, export `CATALYST_SUDO_PASSWORD`. If the Coolify admin account does not exist yet, export `CATALYST_COOLIFY_ADMIN_PASSWORD`. With `deployment.dns.provider: ionos`, export `IONOS_API_KEY`.

8. **Deploy.**

   ```bash
   catalyst deploy --env prod
   ```

   It pushes the environment's `source` branch to `environments/prod`, which starts the workflow.

### With no declared domain

If `back.domain` and `front.domain` are absent, the public URLs exist only after the applications do, so run `provision` twice:

1. `catalyst provision --env prod`, which prints each application's public URL.
2. Write the backend URL into `environment.api` and the frontend URL into `APP_CORS_ORIGIN`, both `http://`.
3. `catalyst env encrypt`, then commit and push.
4. `catalyst provision --env prod` again, which applies the variable.
5. `catalyst deploy --env prod`.

In this case leave `OAUTH_SESSION_COOKIE_SECURE` at `false` and set `OAUTH_BROWSER_SESSION_COOKIE_SECURE=false`: a browser drops a `Secure` cookie received over plain HTTP. In step 2, write the frontend URL into `OAUTH_SIGN_IN_FRONTEND_URL` too.

### A server behind a VPN

A GitHub-hosted runner cannot reach a server that is only reachable through a VPN. Declare a self-hosted runner for that environment and the deploy step runs on the server itself.

1. **Check the network.** The server needs outbound HTTPS to `github.com`, `api.github.com`, `*.actions.githubusercontent.com`, `results-receiver.actions.githubusercontent.com`, `*.blob.core.windows.net`, `objects.githubusercontent.com`, `objects-origin.githubusercontent.com`, `github-releases.githubusercontent.com`, `github-registry-files.githubusercontent.com`, `release-assets.githubusercontent.com`, `ghcr.io` and `pkg-containers.githubusercontent.com`. It needs no inbound port besides the SSH port you already use. GitHub may change this list: see [GitHub's accessible domains](https://docs.github.com/en/actions/reference/runners/self-hosted-runners).
2. **Check your GitHub access.** The `gh` you run `provision` with needs admin rights on `project.repo`: GitHub lets only repository administrators manage self-hosted runners.
3. **Declare the runner** on the environment, beside `source`:

   ```yaml
   environments:
     prod:
       runner: true
   ```

4. **Provision and update the workflow.**

   ```bash
   catalyst provision --env prod
   catalyst upgrade               # only if the workflow predates the build and deploy jobs
   ```

   `catalyst upgrade` renders the pipeline set declared in `aurora.lock.yaml` and merges the template's current workflow into yours. `provision` installs and registers the runner and sets the repository variable `<ENV>_DEPLOY_RUNNER`. You export no variable for it: the CLI asks `gh` for a one-hour registration token for each server.
5. **Deploy** with `catalyst deploy --env prod`. The build jobs run on GitHub-hosted runners and the deploy job runs on the server.

To go back to a hosted runner, remove `runner` (or set it to `false`) and run `catalyst provision --env prod` again: the runner is removed from the server and from GitHub, and the variable is deleted.

### Back up an environment

Declare `deployment.backups.destination` and an environment's `backups` block, export the secrets of the destination type, then:

```bash
catalyst provision --env prod       # timers and destination configuration
catalyst backup run --env prod      # the first copy, now
catalyst backup list --env prod
```

`catalyst backup restore --env prod --copy <id>` replaces the database and the uploads with that copy, with no confirmation prompt.

### Adopt a project that already holds the pipeline files

1. Run `catalyst upgrade` first if the lockfile records an older CLI version.
2. Run `catalyst pipeline` once and choose the same set. `aurora/scaffold` has no base for those files yet, so git merges them as two additions of the same path: files identical to the set merge cleanly and files that differ conflict once.
3. Resolve the conflicts, then `git add` and `git commit`.
4. Push `aurora/scaffold` together with your branch: from then on every upgrade is a true three-way merge.

To restore one pipeline file to its pristine rendering, run `git checkout aurora/scaffold -- <path>`. There is no overwrite flag. To undo a conflicted run, `git merge --abort`; to undo a completed one, `git reset --hard ORIG_HEAD`.

### Give each environment its own OAuth key files

Follow these steps if the project was provisioned with `backend/oauth-private.key` and `backend/oauth-public.key`. `provision` reads only the [files named after the environment](../../../reference/aurora-yaml-deployment/#oauth-keys), and stops until they exist. Do not guess which environment a pair belongs to: compare its `kid`, the identifier of the key.

1. **Read the `kid` the environment uses now.** It needs `OAUTH_STRATEGY=local-provider`; with any other value the list of keys is empty.

   ```bash
   curl -s https://<backend-domain>/.well-known/jwks.json
   ```

2. **Compute the `kid` of the pair on your laptop**, from its public key:

   ```bash
   node -e 'const c=require("node:crypto"),f=require("node:fs");console.log(c.createHash("sha256").update(c.createPublicKey(f.readFileSync(process.argv[1])).export({format:"pem",type:"spki"})).digest("hex").slice(0,16))' backend/oauth-public.key
   ```

3. **If both are equal, copy the pair to the new names.** Replace `<env>` with the name of the environment in `aurora.yaml`:

   ```bash
   cp -p backend/oauth-private.key backend/.keys/oauth-private.<env>.key
   cp -p backend/oauth-public.key backend/.keys/oauth-public.<env>.key
   ```

4. **Repeat for every environment.** Two environments that return the same `kid` share the pair: copy it to the names of both.
5. **Delete `backend/oauth-private.key` and `backend/oauth-public.key`** when every environment has its pair. Keep the files of the same names in `backend/.keys/`: they are the pair of your local backend.

If no pair on any laptop matches, the running backend container still holds it, in `/app/backend/.keys/` unless the encrypted file overrides the paths. Copy it from there **before the next deployment**, which replaces the container.

## Verify it worked

- `catalyst provision --env prod` run a second time reports no changes.
- `catalyst provision audit --env prod` exits zero.
- The workflow run on GitHub finishes, and the frontend URL loads and signs in with the first user.
- With a runner, the repository's *Settings > Actions > Runners* page lists `<project>-<env>`, and the deploy job of the run shows it as its runner.

## Troubleshooting

- **The workflow cannot connect.** Without a runner, the server's SSH port must be reachable from GitHub-hosted runners. If the server is behind a VPN or an address restriction, declare `runner: true`.
- **The deploy job waits and no runner picks it up.** The runner is offline. Check that the server has outbound HTTPS to the hosts listed above, and run `catalyst provision audit --env prod`, which reports a runner service that is not running.
- **`provision` fails when it requests the registration token or lists runners.** The `gh` account lacks admin rights on `project.repo`.
- **A variable changed in `provision` but the application did not change.** An application that was already deployed applies the change at its next deployment: push a change to its folder, or redeploy from the Coolify dashboard.
- **The backend does not boot after the first deploy.** Check that the mailer settings, `OAUTH_APPLICATION_CODE` and `OAUTH_APPLICATION_SECRET` are present and that `OAUTH_STRATEGY` is `local-provider`. With `none` or unset, every sign-in is refused.
- **Sign-in returns to the sign-in page.** The browser dropped the session cookie. The frontend and the backend must be [same-site](../../../concepts/backend/browser-session/#trade-offs-and-limits): two subdomains of one domain work, two different domains do not. Over plain HTTP, set `OAUTH_BROWSER_SESSION_COOKIE_SECURE=false`.
- **`provision` stops and names missing `oauth-*.<env>.key` files.** The environment already holds a pair that this checkout does not have. Copy the files from the checkout that has them, or [rename the old pair](#give-each-environment-its-own-oauth-key-files). Do not create them with `catalyst keys --env`.
- **`provision` fails for the registry.** The token must be a classic token with `read:packages`. A later project's token replaces the server's login for every project on it.
- **You need the Coolify dashboard.** `provision` prints an SSH tunnel command; the dashboard port stays closed in the firewall.

## Related

- [Concept: Deploying to Coolify](../../../concepts/workflow/coolify-deployment/)
- [Reference: aurora.yaml deployment keys](../../../reference/aurora-yaml-deployment/)
- [CLI reference: provision](../../../reference/cli-commands/provision/), [env](../../../reference/cli-commands/env/), [deploy](../../../reference/cli-commands/deploy/), [backup](../../../reference/cli-commands/backup/)
