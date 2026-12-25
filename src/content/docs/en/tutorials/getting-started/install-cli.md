---
title: Install the Aurora Catalyst CLI
description: Install @aurorajs.dev/catalyst-cli globally so the `catalyst` command is available before you scaffold anything.
sidebar:
  order: 1
  hidden: true
---

Everything in this walkthrough runs through the **Aurora Catalyst CLI** — the `catalyst` command that scaffolds projects, installs packages, and generates code. Install it once, globally, before anything else.

## 1. Install the CLI globally

The CLI requires **Node.js 24.15 or later in the 24 line, or Node.js 26 or later**. Node.js 25 is not supported. Check your version first:

```bash
node --version
```

Then install the CLI:

```bash
npm install -g @aurorajs.dev/catalyst-cli@latest
```

This pulls [`@aurorajs.dev/catalyst-cli`](https://www.npmjs.com/package/@aurorajs.dev/catalyst-cli) from npm and puts a `catalyst` executable on your `PATH`, so you can run it from any directory.

:::caution
Keep the `@latest`. Without it, npm on an unsupported Node.js installs an older CLI and does not warn you: on Node.js 22 you get version 7.0.0. With `@latest`, npm installs the current version and prints an `EBADENGINE` warning. If you see that warning, upgrade Node.js before you continue.
:::

:::note
If you prefer another package manager, the global-install equivalents work too — `pnpm add -g @aurorajs.dev/catalyst-cli@latest` or `yarn global add @aurorajs.dev/catalyst-cli@latest`.
:::

## 2. Verify the install

```bash
catalyst --version
```

This prints the installed version. To see every available command, run:

```bash
catalyst --help
```

For the full list, see the [CLI commands reference](/docs/en/reference/cli-commands/).

## Next

The CLI is ready. Next, [install Aurora Catalyst](/docs/en/tutorials/getting-started/install-aurora/) to scaffold your hub.
