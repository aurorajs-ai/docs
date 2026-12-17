---
title: "Keys"
---

`catalyst keys`
===============

Generate RSA private key and public key (defaults to ./backend/.keys, or the pair of one deployment environment with --env)

* [`catalyst keys`](#catalyst-keys)

## `catalyst keys`

Generate RSA private key and public key (defaults to ./backend/.keys, or the pair of one deployment environment with --env)

```
USAGE
  $ catalyst keys [-c <value>] [--env <value> | -o <value>]

FLAGS
  -c, --config=<value>  [default: ./aurora.yaml] Path to aurora.yaml config file (read only with --env)
  -o, --out=<value>     Output directory for the key files (default: backend/.keys)
      --env=<value>     Generate the pair that provision uploads for this environment,
                        <back.dir>/.keys/oauth-{private,public}.<env>.key. Never overwrites a file. Only for an
                        environment that has no pair yet: provision uploads the new one over the pair in use.

DESCRIPTION
  Generate RSA private key and public key (defaults to ./backend/.keys, or the pair of one deployment environment with --env)

EXAMPLES
  $ catalyst keys

  $ catalyst keys --out ./keys

  $ catalyst keys --env quality
```

_See code: [src/commands/keys/index.ts](https://github.com/avvale/aurora-catalyst/blob/main/packages/cli/src/commands/keys/index.ts)_
