---
title: MCP server
description: How the read-only MCP server lets a Claude custom connector query a deployment's data — discovery, OAuth with Client ID Metadata Documents, a token confined to one resource, queries that run as the caller, and the mcp.access permission.
---

## Why this exists

A business user wants to ask Claude about their own Aurora data: "which orders are still open for this customer?". Claude connects to outside systems through the Model Context Protocol (MCP), and a custom connector needs four things from the other side: an MCP endpoint, discovery documents that say where to sign in, a way to identify Claude as an OAuth client, and tokens issued for that endpoint. Aurora had none of them.

The `mcp` package adds them, read-only. The rule that shapes everything else: whatever a user reads through the connector, they could already read through GraphQL with the same account. The connector adds a channel, never authority.

## How it works

### Discovery

The deployment declares one URL, `MCP_RESOURCE_URL`, for example `https://erp.example.com/mcp`. From it the backend serves three public routes outside the `/api` prefix:

- the MCP endpoint at the URL's path (`/mcp`);
- the protected-resource metadata (RFC 9728) at `/.well-known/oauth-protected-resource/mcp`, which names the resource and its authorization server;
- the authorization-server metadata (RFC 8414) at `/.well-known/oauth-authorization-server`, whose issuer is the URL's origin and whose endpoints are the existing `/api/o-auth/authorize`, `/token` and `/revoke`.

A request to `/mcp` without a token gets `401` with `WWW-Authenticate: Bearer resource_metadata="…"`. Claude follows that header to the metadata and from there to the sign-in. With the URL undeclared, the three routes answer `404`: the feature does not exist.

### Claude as an OAuth client: CIMD

Claude does not register itself dynamically. It identifies itself with a Client ID Metadata Document (CIMD): its `client_id` is an `https` URL, and that URL serves a JSON document listing, among other things, its redirect addresses.

Aurora accepts such a `client_id` only when an administrator registered it beforehand, as an ordinary public application (method `NONE`) whose code is the URL, with one active Authorization Code client. At `/authorize` the backend then:

1. finds the registered application, or answers `400` and logs the rejected `client_id`;
2. checks the URL's host against `OAUTH_CIMD_ALLOWED_HOSTS` before any download;
3. downloads the document over `https`, without following redirects, within 5 seconds and 5 KB;
4. requires the document's `client_id` to equal the URL, and its `redirect_uris` to contain the presented `redirect_uri`;
5. requires that `redirect_uri` to match the registered client too.

All of it runs before the session is checked, so a bad request never reaches the sign-in page. Because the client row exists, the token, refresh and revocation flows are the same ones every other client uses.

### A fresh sign-in, every time

For a CIMD client, a session that already exists is not enough: only a session created within `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` (60 by default) authorizes the code. The threat it closes is consent phishing. An attacker creates a connector in their own Claude pointing at your deployment and sends you the authorize link. If your live panel session issued the code silently, it would land in the attacker's connector. With the rule, you see an unexpected sign-in instead.

That sign-in page shows "Access requested by" and the host read from the `client_id` (`claude.ai`), never the `client_name` the document asserts about itself.

### A token confined to one resource

Claude asks for the token with `resource` equal to `MCP_RESOURCE_URL` (RFC 8707 resource indicator), and a CIMD client must ask for it. The token's audience (`aud`) is then that URL instead of the application code, and a refresh keeps it.

The audience works in both directions:

- `/mcp` accepts only a token whose audience equals `MCP_RESOURCE_URL` exactly. A token of the panel is refused.
- A token with that audience is refused with `401` everywhere else: GraphQL, REST, the WebSocket handshake and impersonation. It is a credential a third party holds, so it gets the least privilege that does the job.

The one exception is the internal call that `query_resource` makes, described next.

### Queries run as the caller

The server exposes exactly three tools, all marked `readOnlyHint: true`:

| Tool | What it returns |
| --- | --- |
| `list_resources` | The modules flagged `hasMcp: true` that the account can read (`<bc>.<module>.get`), with their identifier `<bc>/<module>` and description. |
| `describe_resource` | Each property's name, type, description, nullability and enum options, and each relation's name, target and cardinality. `password` and `encrypted` properties are omitted. |
| `query_resource` | `total`, `count` and `rows` of the module's paginate query, with an Aurora Query DSL `where` and `order`. `limit` defaults to 25 and is capped at 100, a budget for the model's context. |

`query_resource` does not call the handler directly. It posts the module's generated paginate query to `http://127.0.0.1:<APP_PORT>/graphql`, on the same process, with the caller's own `Authorization` header. So the permission guard, the tenant constraint, the DSL validation and the masking of `@Format` run exactly as for any GraphQL client. That loopback call carries a random secret generated at each boot, which is the only thing that lets the confined token through `/graphql`. The token never leaves the host, which is why this is not the token passthrough the MCP specification forbids.

An unreadable module and an unknown one get the same answer, so the connector reveals nothing about modules the account cannot see.

The descriptions come from the YAML. Generation copies them into the field schema of flagged modules only, together with an entry naming the module, its read permission and its paginate operation. The server reads both registries at runtime and never reads `blueprint/`.

### Who may use it: `mcp.access`

The audience decides which token reaches `/mcp`. The permission `mcp.access` decides which account may use it at all. An organization may let someone read data on screen and still forbid exporting it to an AI client. Without the permission the answer is `403`, never `401`: the token is valid, and a `401` would make Claude restart the sign-in in a loop. The package declares the permission and grants it to no role. Only the bootstrap Administrator receives it, like every permission.

## When it applies

- A user wants to query the deployment's data from Claude, on claude.ai or Claude Desktop.
- You see `hasMcp: true` in a `*.module.yaml`, or `description` keys in a generated `*.field-schema.ts`.
- `/mcp` answers `401` with `resource_metadata`, `403` with `forbidden`, or `404`.
- The backend log shows `Rejected unregistered CIMD client_id`.
- A token has an `aud` that is a URL instead of an application code.

## Trade-offs and limits

- **Read-only.** No tool creates, updates or deletes. A future write tool must reuse the same guard and audience model.
- **`local-provider` only.** The backend must issue its own tokens. Declaring the URL under `aurora-hub` or `none` fails the boot.
- **No dynamic client registration and no automatic clients.** An administrator registers each CIMD client by hand. Trusting a client because it showed up at `/authorize` would be the framework guessing.
- **An allow-list in front of every download.** Only hosts in `OAUTH_CIMD_ALLOWED_HOSTS` are fetched, which limits what an attacker can make the backend request.
- **A 60-second window.** A user who signed in less than `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` earlier is not asked again. It is the standard `max_age` trade-off.
- **One HTTP hop per query.** Running each query through the full GraphQL pipeline costs an internal request. Executing in-process would be a later optimization.
- **No `offset`, relations or aggregations in `query_resource`.** Only `where`, `order` and `limit`.
- **Two issuers.** The metadata's `issuer` is the URL's origin, while the JWT `iss` stays `Aurora Catalyst`. RFC 9068 expects them equal, but this backend is the only verifier of its tokens, and changing `iss` would break every satellite.
- **Exposure is per module and explicit.** A flag on a parent module does not reach its children.

## Related

- [Expose modules to Claude through MCP](../../../guides/backend/expose-modules-through-mcp/): the activation steps, verification and troubleshooting.
- [Authentication strategies](../authentication-strategies/): `local-provider`, applications, clients and tokens.
- [Tenant scope](../tenant-scope/): the constraint every query inherits.
- [Module YAML keys](../../../reference/module-yaml/#module-keys): the `hasMcp` flag.
