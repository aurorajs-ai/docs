---
title: Instalar el CLI de Aurora Catalyst
description: Instala @aurorajs.dev/catalyst-cli de forma global para que el comando `catalyst` esté disponible antes de generar nada.
sidebar:
  order: 1
  hidden: true
---

Todo este recorrido se apoya en el **CLI de Aurora Catalyst** — el comando `catalyst` que genera proyectos, instala paquetes y genera código. Instálalo una sola vez, de forma global, antes que nada.

## 1. Instala el CLI de forma global

El CLI requiere **Node.js 24.15 o posterior dentro de la línea 24, o Node.js 26 o posterior**. Node.js 25 no es compatible. Comprueba primero tu versión:

```bash
node --version
```

Después, instala el CLI:

```bash
npm install -g @aurorajs.dev/catalyst-cli@latest
```

Esto descarga [`@aurorajs.dev/catalyst-cli`](https://www.npmjs.com/package/@aurorajs.dev/catalyst-cli) desde npm y deja un ejecutable `catalyst` en tu `PATH`, de modo que puedas usarlo desde cualquier directorio.

:::caution
No omitas `@latest`. Sin él, npm instala un CLI antiguo cuando tu Node.js no es compatible, y no te avisa: con Node.js 22 obtienes la versión 7.0.0. Con `@latest`, npm instala la versión actual y muestra un aviso `EBADENGINE`. Si ves ese aviso, actualiza Node.js antes de continuar.
:::

:::note
Si prefieres otro gestor de paquetes, los equivalentes de instalación global también funcionan — `pnpm add -g @aurorajs.dev/catalyst-cli@latest` o `yarn global add @aurorajs.dev/catalyst-cli@latest`.
:::

## 2. Verifica la instalación

```bash
catalyst --version
```

Esto imprime la versión instalada. Para ver todos los comandos disponibles, ejecuta:

```bash
catalyst --help
```

Para la lista completa, mira la [referencia de comandos del CLI](/docs/es/reference/cli-commands/).

## Siguiente

El CLI está listo. Ahora, [instala Aurora Catalyst](/docs/es/tutorials/getting-started/install-aurora/) para generar tu hub.
