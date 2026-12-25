---
title: Crear un proyecto con la aplicación móvil
description: Elige el identificador y el nombre de la aplicación, crea el proyecto con catalyst new --mobile y prepara los proyectos nativos por primera vez.
---

## Objetivo

Crear un proyecto Aurora que incluya la aplicación móvil, con nombre e identificador propios, y mantenerla al día con `catalyst upgrade`.

## Antes de empezar

- La CLI está [instalada](../../../tutorials/getting-started/install-cli/) y `git` está en el `PATH`.
- El proyecto aún no existe: la opción pertenece a `catalyst new`.
- Ya has elegido el identificador de la aplicación. No podrás cambiarlo después de publicarla.

## Pasos

1. **Crea el proyecto.**

   ```bash
   catalyst new orion --mobile com.aurora.orion --mobile-name "Orion"
   ```

   | Opción | Valor |
   | --- | --- |
   | `--mobile` | El identificador de la aplicación en Android y en iOS. Dos o más segmentos separados por puntos; cada uno empieza por una letra y solo contiene letras y dígitos |
   | `--mobile-name` | El nombre que muestra el dispositivo. Cualquier texto de una línea. Por defecto, el nombre de la carpeta del proyecto |

   La CLI valida los dos valores antes de escribir nada.

2. **Prepara la base de datos** y los valores `DATABASE_*` de `backend/.env`, como en cualquier [proyecto nuevo](../../../tutorials/getting-started/install-aurora/).

3. **Admite los orígenes de la aplicación** en `backend/.env`:

   ```bash
   APP_CORS_ORIGIN=http://localhost:4200,http://localhost:8100,https://localhost,capacitor://localhost
   ```

   Son, en orden, la aplicación web, el servidor de desarrollo móvil, Android e iOS.

4. **Instala `identity`** y genera la primera migración:

   ```bash
   cd orion
   catalyst add identity
   pnpm db:generate --name init
   ```

   La aplicación móvil genera sus tipos de GraphQL a partir del backend del proyecto y necesita el esquema de este paquete. Sin él, `mobile/` no compila.

5. **Prepara los proyectos nativos**, si vas a ejecutar la aplicación en Android o en iOS:

   ```bash
   pnpm mobile:build
   pnpm --filter aurora-mobile cap sync
   ```

   `cap sync` escribe las rutas de las dependencias nativas que instaló tu proyecto.

## Comprueba que funcionó

Arranca los servidores, cada uno en su terminal, y abre la URL que muestra el segundo:

```bash
pnpm dev
pnpm mobile:dev
```

Inicia sesión con una cuenta del proyecto. La aplicación explica que no hay ningún proceso disponible, porque aún no has añadido ninguno. En desarrollo local no tienes que registrar ninguna aplicación OAuth: `identity` la crea si la base de datos está vacía.

`aurora.lock.yaml` guarda la elección:

```yaml
mobile:
  id: com.aurora.orion
  name: Orion
```

## Mantenla al día

`catalyst upgrade` fusiona en `mobile/` los cambios de la plantilla y conserva los tuyos. No quites el campo `mobile`: sin él, la siguiente actualización renderiza el proyecto sin la aplicación móvil, y la fusión borra los archivos que nunca cambiaste.

## Solución de problemas

- **`Invalid --mobile or --mobile-name`.** El identificador tiene un solo segmento, o alguno lleva un guion, un guion bajo o un dígito al principio. El comando no creó ninguna carpeta: corrige el valor y ejecútalo otra vez.
- **`mobile:build` no puede generar los tipos de GraphQL.** Falta `identity`. Ejecuta `catalyst add identity`.
- **El código de Android sigue diciendo `dev.aurorajs.mobile`.** Es correcto. El namespace y el paquete Java conservan ese valor; solo el identificador de la aplicación es del proyecto.

## Relacionado

- [Ejecutar y configurar la aplicación móvil](../run-and-configure-the-mobile-application/)
- [Añadir un proceso a la aplicación móvil](../add-a-mobile-process/)
- [Concepto: Aplicación móvil](../../../concepts/mobile/mobile-application/)
- [Referencia: `catalyst new`](../../../reference/cli-commands/new/)
