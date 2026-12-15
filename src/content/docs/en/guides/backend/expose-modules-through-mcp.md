---
title: Expose modules to Claude through MCP
description: Activate the read-only MCP server in a project, from installing the mcp package to a working custom connector in Claude — environment variables, the hasMcp flag, the OAuth application for Claude, the mcp.access permission and the checks that prove it works.
---

## Goal

A user adds your deployment as a custom connector in Claude, signs in with their own Aurora account, and asks questions that Claude answers by reading the modules you chose, with that account's permissions and tenants.

## Before you start

- The backend issues its own tokens: `OAUTH_STRATEGY=local-provider`. The MCP server does not exist under `aurora-hub` or `none`, and declaring it there fails the boot.
- The `identity` package is installed (IAM and OAuth). `mcp` requires it, and `catalyst add mcp` adds it if it is missing.
- Your CLI ships the `mcp` package. Check that `mcp` appears in the list `catalyst add` offers with no argument.
- You can publish the backend over HTTPS at a public URL. Claude's servers call it, so `localhost` is not enough. For a local test, a tunnel to the backend port works.
- You know [how the MCP server works](../../../concepts/backend/mcp-server/): what the token can reach and why sign-in is always asked again.

## Steps

1. **Bring the project to the CLI that ships `mcp`.** `catalyst add` refuses to run while the CLI version differs from the one in `aurora.lock.yaml`, so upgrade first:

   ```bash
   catalyst upgrade
   ```

   Run the steps it prints. They include `pnpm db:generate --name identity`, because this release changes three o-auth columns: `OAuthApplication.code` grows to 255 characters, so an `https` URL fits, and the authorization code and the access token gain nullable `resource` and `audience` columns. Apply that migration as usual: see [Manage schema migrations](../manage-schema-migrations/).

2. **Install the package.**

   ```bash
   catalyst add mcp
   ```

   It installs the backend half only (`src/@api/mcp`, `src/@app/mcp`, `src/@config/mcp`), the `@modelcontextprotocol/sdk` dependency and the `McpModule` in the generated `AppModule`. The package has no tables, so it needs no migration of its own. At the end it reports `MCP_RESOURCE_URL` as a required key still missing: the next step sets it. The general procedure is in [Install and upgrade packages](../../workflow/install-and-upgrade-packages/).

   You do not edit `src/@config/mcp/`. It binds the two generated registries the server reads (field schemas and MCP module entries) and needs no change per module.

3. **Set the environment variables** in `backend/.env`:

   ```ini
   OAUTH_STRATEGY=local-provider
   MCP_RESOURCE_URL=https://erp.example.com/mcp
   OAUTH_CIMD_ALLOWED_HOSTS=claude.ai
   # OAUTH_CIMD_MAX_AUTH_AGE_SECONDS=60
   ```

   | Variable | Default | Meaning | If it is missing or wrong |
   | --- | --- | --- | --- |
   | `MCP_RESOURCE_URL` | none | Public URL of the MCP endpoint. It must be absolute and have a path (`/mcp`). Its path is the route of the endpoint, and its origin is the issuer the discovery documents announce. The access token's audience is compared with it character by character. | Undeclared: `/mcp` and both discovery documents answer `404`, and `/authorize` refuses any `resource`. Not a URL, or no path: the boot fails naming the value. |
   | `OAUTH_STRATEGY` | `none` | Must be `local-provider`. | Any other value while `MCP_RESOURCE_URL` is declared: the boot fails naming both settings. |
   | `OAUTH_CIMD_ALLOWED_HOSTS` | empty | Comma-separated hostnames, case-insensitive, whose client metadata document the backend may download. For Claude: `claude.ai`. | Empty or unset: no CIMD client can authorize (`400`). |
   | `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` | `60` | How recent the sign-in must be for a CIMD client to get a code. | A non-numeric value falls back to `60`. |
   | `OAUTH_SIGN_IN_FRONTEND_URL` | `http://localhost:4200` | Frontend where `/authorize` sends the user to sign in, with `OAUTH_SIGN_IN_PATH` (default `/auth/sign-in`). | The user's browser must open it: a wrong value means the sign-in page never appears. |
   | `APP_PORT` | `3000` | Port the backend listens on. `query_resource` calls `http://127.0.0.1:<APP_PORT>/graphql`. | A port that is not the listening one makes every query answer `The query could not be executed.` |

   The variables are read once at boot. Restart the backend after any change.

4. **Publish the backend at the origin of `MCP_RESOURCE_URL`.** That origin must route to the backend, at its root, because the authorization-server metadata derives every endpoint from it:

   - `<origin>/mcp` (the path you declared): the MCP endpoint, called by Claude;
   - `<origin>/.well-known/oauth-protected-resource/mcp` and `<origin>/.well-known/oauth-authorization-server`: the discovery documents, called by Claude;
   - `<origin>/api/o-auth/authorize`: opened in the user's browser;
   - `<origin>/api/o-auth/token`: called by Claude.

   The backend also needs outbound HTTPS to `claude.ai`: it downloads Claude's client metadata document during authorization, with a 5-second limit.

   For a local test, point a tunnel at the backend port and use the tunnel's HTTPS address as the origin of `MCP_RESOURCE_URL`. Restart the backend if you change it.

5. **Choose the modules Claude may read.** Add `hasMcp: true` at module level in each `blueprint/<bc>/<module>.module.yaml`:

   ```yaml
   boundedContextName: library
   moduleName: book
   hasOAuth: true
   hasMcp: true
   description: |
     Books of the catalog, with their author and publication date.
   ```

   Claude sees the module description and each property description, so write them for a reader who does not know the domain. The flag must be a literal boolean, and it reaches only the module that declares it, never its children. A module that lists `paginate` in `excludedOperations` cannot declare it: the server reads through that query. See [Module YAML keys](../../../reference/module-yaml/#module-keys).

6. **Regenerate each flagged module.**

   ```bash
   catalyst generate back module --name=library/book --force
   ```

   The generated `*.field-schema.ts` now carries the property descriptions and exports the module's MCP entry: identifier `library/book`, description, read permission `library.book.get` and paginate operation. The generator registers the entry in `project.composition.ts`. Nothing changes in the database or the frontend. Dropping the flag and regenerating removes the entry.

7. **Restart the backend and check the boot.** It must start without errors. At boot, IAM also collects the `mcp.access` permission that the package declares.

8. **Register Claude as an OAuth application.** Claude identifies itself with a Client ID Metadata Document (CIMD): an `https` URL that is its `client_id` and that publishes its redirect addresses. The backend never registers a client on its own, so an administrator creates two records in the panel.

   On the **Applications** screen of OAuth, create the application:

   | Field | Value |
   | --- | --- |
   | **Code** | `https://claude.ai/oauth/mcp-oauth-client-metadata` |
   | **Name** | `Claude` |
   | **Token endpoint auth method** | **None (public client)** |

   On the **Clients** screen, create the client:

   | Field | Value |
   | --- | --- |
   | **Grant Type** | **Authorization Code** |
   | **Applications** | the application above |
   | **Name** | `Claude` |
   | **Redirect** | `https://claude.ai/api/mcp/auth_callback` |
   | **IsActive** | on |

   The code must be exactly the URL Claude sends, and the redirect must be exactly one of the `redirect_uris` its document lists. Both values were measured against claude.ai on 2026-12-13. If Claude changes them, the backend log names the new `client_id` on the first rejected attempt (see [Troubleshooting](#troubleshooting)). The application needs only this client: a refresh is bound to the client that issued the token.

9. **Grant access to the people who may use the connector.** Two permissions decide what a user reaches:

   - `mcp.access`, to use the connector at all. Without it the endpoint answers `403`. The package grants it to no role. The bootstrap Administrator role receives it like every permission when the bootstrap seeder runs (outside production, or with `BOOTSTRAP_SEED=true`). On a cold first boot the permission may arrive after the seeder: restart once. Any other role gets it by manual assignment in IAM.
   - `<bc>.<module>.get` for each flagged module the user may read, which they probably already hold for the panel.

   The account's permissions are cached for up to five minutes, so a new grant may take that long to be seen.

10. **Add the connector in Claude.** Create a custom connector and give it only the URL, exactly as declared in `MCP_RESOURCE_URL` (`https://erp.example.com/mcp`). Claude discovers everything else. When you connect it, Claude opens your sign-in page in the browser with the notice **Access requested by claude.ai**. Sign in with the Aurora account, including the second factor if it has one. The browser returns to Claude and the connector shows three tools: **List readable resources**, **Describe a resource** and **Query a resource**.

    The sign-in is asked again even if you are already signed in to the panel. That is on purpose: only a session created within the last `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` authorizes Claude.

## Verify it worked

Replace the origin with yours.

1. **Without a token, `/mcp` points to the metadata.**

   ```bash
   curl -si -X POST https://erp.example.com/mcp \
     -H 'content-type: application/json' \
     -d '{"jsonrpc":"2.0","id":1,"method":"initialize"}' | head -5
   ```

   Expect `HTTP/1.1 401` and `WWW-Authenticate: Bearer resource_metadata="https://erp.example.com/.well-known/oauth-protected-resource/mcp"`. A `404` means `MCP_RESOURCE_URL` is not declared, or the package is not installed.

2. **The protected-resource metadata names the resource.**

   ```bash
   curl -s https://erp.example.com/.well-known/oauth-protected-resource/mcp
   ```

   Expect `"resource": "https://erp.example.com/mcp"`, `"authorization_servers": ["https://erp.example.com"]` and `"bearer_methods_supported": ["header"]`.

3. **The authorization-server metadata announces CIMD.**

   ```bash
   curl -s https://erp.example.com/.well-known/oauth-authorization-server
   ```

   Expect `"issuer": "https://erp.example.com"`, `"authorization_endpoint": "https://erp.example.com/api/o-auth/authorize"`, `"client_id_metadata_document_supported": true` and `"code_challenge_methods_supported": ["S256"]`.

4. **Claude reads data.** In a conversation with the connector on, ask which resources it can read. The answer lists the flagged modules the account may read, by `<bc>/<module>` and description. Then ask for a few rows of one: Claude calls `query_resource` and receives at most 25 rows unless it asks for more, never more than 100.

## Troubleshooting

**`/mcp` answers `404`.** `MCP_RESOURCE_URL` is not declared, or the `mcp` package is not installed. With the variable declared, check that its path matches the URL you call.

**The boot fails with `MCP_RESOURCE_URL is declared but OAUTH_STRATEGY is "…"`.** The MCP server works only under `local-provider`. Set `OAUTH_STRATEGY=local-provider`, or remove `MCP_RESOURCE_URL`.

**The boot fails with `MCP_RESOURCE_URL="…" is not an absolute URL` or `has no path`.** Use the full URL with its path, for example `https://erp.example.com/mcp`.

**The boot fails with `MCP module entry "<bc>/<module>" names the aggregate …, which has no field schema in the registry`.** The composition is out of step with the generated files. Regenerate that module.

**Connecting shows a `400` page instead of the sign-in, and the log reads `Rejected unregistered CIMD client_id "https://…"`.** No application has that URL as its code. Create it with the code exactly as logged (step 8).

**`400`, and the log reads `CIMD document of "https://…" refused: <reason>`.** The backend could not use Claude's document:

- `host not allowed`: add the host to `OAUTH_CIMD_ALLOWED_HOSTS` and restart.
- `HTTP <status>`, `body over 5 KB`, `body is not JSON` or a network message: the backend cannot download the document. Check its outbound HTTPS access to that host.

**`400` with neither log line.** The application is not declared **None (public client)**, it has no active **Authorization Code** client, the client's **Redirect** differs from the one Claude presents, or the document does not list that redirect. Check the two records of step 8 character by character. An `invalid_target` error means Claude sent no `resource`, or one that is not `MCP_RESOURCE_URL` exactly.

**The sign-in page appears even though you were signed in.** Expected: a CIMD client always needs a fresh sign-in. If it keeps coming back after signing in, the return to `/authorize` came more than `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` after the sign-in.

**The connector stops working with `401` and `error="invalid_token"`.** The token was not issued for this resource. This happens when `MCP_RESOURCE_URL` changed after the connector signed in, because the audience is compared exactly. Disconnect and connect again. A revoked or expired token gives the same answer, and Claude restarts the sign-in.

**`403` with `error: "forbidden"` and `The account lacks the mcp.access permission.`** Grant `mcp.access` to one of the account's roles (step 9), and allow up to five minutes for the cache.

**A module is missing from `list_resources`, or a tool answers `Unknown module "<bc>/<module>"`.** The module does not declare `hasMcp: true` (or was not regenerated), or the account lacks `<bc>.<module>.get`. Both cases give the same answer on purpose.

**`query_resource` answers `The query could not be executed.`** The internal call to `/graphql` failed. Check that `APP_PORT` is the port the backend listens on.

## Related

- [MCP server](../../../concepts/backend/mcp-server/): how the flow, the token confinement and the permission work, and what is out of scope.
- [Module YAML keys](../../../reference/module-yaml/): `hasMcp` and its generation errors.
- [Authentication strategies](../../../concepts/backend/authentication-strategies/): `local-provider`, applications, clients and tokens.
- [Install and upgrade packages](../../workflow/install-and-upgrade-packages/): `catalyst add` and `catalyst upgrade`.
