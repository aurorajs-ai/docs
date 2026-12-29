---
title: "Generate"
---

`catalyst generate`
===================

Generate a module's source code from its YAML definition, or an agent's from its .agent file.

* [`catalyst generate SCOPE ELEMENT`](#catalyst-generate-scope-element)

## `catalyst generate SCOPE ELEMENT`

Generate a module's source code from its YAML definition, or an agent's from its .agent file.

```
USAGE
  $ catalyst generate SCOPE ELEMENT -n <value> [-f] [--no-review | --review] [-g] [-w] [--target <value>] [-t]
    [-v]

ARGUMENTS
  SCOPE    (back|front) Scope where the command will act.
  ELEMENT  (module|agent) Type of element to generate.

FLAGS
  -f, --force               Overwrite existing files.
  -g, --noGraphQLTypes      Skip GraphQL type generation.
  -n, --name=<value>        (required) Bounded context and module or agent (e.g. "iam/account").
  -t, --tests               Generate e2e test files.
  -v, --verbose             Report all steps on screen.
  -w, --overwriteInterface  Overwrite front-end interfaces.
      --no-review           Skip the interactive review of generated `.origin` files.
      --review              Force the interactive review of generated `.origin` files.
      --target=<value>      Output subdirectory (default: "backend" for back, "frontend" for front).

DESCRIPTION
  Generate a module's source code from its YAML definition, or an agent's from its .agent file.

EXAMPLES
  $ catalyst generate back module --name=iam/account

  $ catalyst generate front module --name=iam/account

  $ catalyst generate back module --name=iam/account --tests --force

  $ catalyst generate back module --name=iam/account --target=api

  $ catalyst generate back agent --name=tools/assistant
```

_See code: [src/commands/generate/index.ts](https://github.com/aurorajs-ai/catalyst/blob/main/packages/cli/src/commands/generate/index.ts)_
