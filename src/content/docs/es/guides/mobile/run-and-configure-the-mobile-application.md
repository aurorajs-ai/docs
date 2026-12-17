---
title: Ejecutar y configurar la aplicación móvil
description: Registra la aplicación OAuth, admite los orígenes del dispositivo, ejecuta la aplicación en el navegador, en Android y en iOS, y elige su paleta y su estilo.
---

## Objetivo

Iniciar sesión en la aplicación móvil contra tu propio backend, en el navegador, en el emulador de Android o en el simulador de iOS.

## Antes de empezar

- Un [proyecto creado con la aplicación móvil](../create-a-project-with-the-mobile-application/), o el repositorio `aurora-catalyst`, con un `pnpm dev` que funcione.
- Android: JDK 21 (`JAVA_HOME`) y el SDK de Android (`ANDROID_HOME`) con un emulador.
- iOS: Xcode con un simulador de iOS 17.4 o posterior.

## Pasos

1. **Comprueba la aplicación OAuth.** En un proyecto, `identity` crea la aplicación `aurora` si la base de datos está vacía, y el entorno local de `mobile/` ya la usa: ve al paso 2.

   En el repositorio `aurora-catalyst`, o en una base de datos que ya tenía otras aplicaciones, crea en el panel de administración un cliente y una aplicación vinculada a él:

   | Entidad | Campo | Valor |
   | --- | --- | --- |
   | Aplicación | Código | El valor de `oAuth.applicationCode` en el fichero de entorno: `aurora-mobile` en el repositorio, `aurora` en un proyecto |
   | Aplicación | Método de autenticación del endpoint de token | `NONE` |
   | Cliente | Tipo de concesión | `AUTHORIZATION_CODE` |
   | Cliente | Redirección | `http://localhost:8299/auth/callback` |
   | Cliente | Activo | Sí |

   El backend ignora el puerto de una redirección local, así que este único registro sirve para el navegador, Android e iOS.

2. **Admite los orígenes de la aplicación.** Añádelos a `APP_CORS_ORIGIN` en `backend/.env` y reinicia el backend:

   ```bash
   APP_CORS_ORIGIN=http://localhost:4200,http://localhost:8100,https://localhost,capacitor://localhost
   ```

   Son, en orden, la aplicación web, el servidor de desarrollo móvil, Android e iOS.

3. **Arranca los servidores**, cada uno en su terminal:

   ```bash
   pnpm dev          # backend y aplicación web, que contiene la página de inicio de sesión
   pnpm mobile:dev   # muestra la URL móvil y el backend que usa
   ```

4. **Abre la aplicación** donde la necesites. Antes de la primera ejecución nativa de un proyecto nuevo, ejecuta `pnpm mobile:build` y `pnpm --filter aurora-mobile cap sync`.

   - **Navegador:** abre la URL que muestra `pnpm mobile:dev`.
   - **Simulador de iOS:** comparte la red del Mac.

     ```bash
     pnpm --filter aurora-mobile cap run ios --url http://localhost:<puerto móvil>
     ```

   - **Emulador de Android:** redirige antes los tres puertos, para que `localhost` llegue a tu ordenador.

     ```bash
     adb reverse tcp:<puerto backend> tcp:<puerto backend>
     adb reverse tcp:<puerto web> tcp:<puerto web>
     adb reverse tcp:<puerto móvil> tcp:<puerto móvil>
     pnpm --filter aurora-mobile cap run android --url http://localhost:<puerto móvil> --forwardPorts <puerto móvil>:<puerto móvil>
     ```

5. **Elige el aspecto** en `mobile/src/environments/environment.<nombre>.ts`:

   ```ts
   appearance: { palette: 'sap', style: 'sharp' },
   ```

   Los dos valores están tipados: un nombre que no existe hace fallar el build. Para traer una paleta nueva desde la aplicación web, añádela allí y ejecuta `pnpm theme:mobile`.

### Configurar un entorno desplegado

1. **Registra otra aplicación OAuth** en ese backend, con la redirección `https://<dominio web>/mobile/auth/callback`. Allí, la aplicación que crea `identity` es la de la aplicación web, y un cliente guarda una sola redirección.
2. **Admite `https://localhost` y `capacitor://localhost`** en su `APP_CORS_ORIGIN`. Las aplicaciones empaquetadas usan esos orígenes en todos los entornos.
3. **Declara el entorno** con `defineEnvironment`: `production: true`, URLs absolutas de la API, el código de la nueva aplicación en `oAuth.applicationCode` y la misma dirección `https` en `oAuth.returnAddress`.
4. **Publica los ficheros de asociación** en el dominio web: `/.well-known/assetlinks.json` para Android y `/.well-known/apple-app-site-association` para iOS. En `mobile/README.md` están las dos plantillas y los ajustes de los builds nativos.

:::caution
El retorno por un dominio `https` asociado no se ha probado en un dispositivo. Compruébalo en las dos plataformas antes de distribuir la aplicación.
:::

## Comprueba que funcionó

Pulsa **Iniciar sesión** y escribe las credenciales que usas en la aplicación web. El navegador se cierra y la aplicación muestra el proceso de tu cuenta, o el menú si tiene varios. En un proyecto nuevo explica que no hay ningún proceso disponible.

En el repositorio `aurora-catalyst`, el proceso de referencia, que resuelve elementos con error, exige tres permisos: `fixture.statefulItem.get`, `fixture.statefulItem.update` y `automation.stateMachineState.get`. Para terminarlo, además, la transición manual de `ERROR` a `READY` de la máquina de estados debe tener asignado un rol de tu cuenta.

## Solución de problemas

- **La página de inicio de sesión se abre, pero la aplicación falla al volver.** Falta su origen en `APP_CORS_ORIGIN`, o no se reinició el backend.
- **El backend responde `400` al iniciar sesión.** El código de la aplicación o la redirección no coinciden con los registrados.
- **En iOS, el inicio de sesión no vuelve.** Otro programa usa el puerto `8299`. Debe estar libre mientras dura el inicio de sesión.
- **En Android, la página de inicio de sesión no carga.** Falta redirigir el puerto web con `adb reverse`.
- **Git muestra cambios en `AndroidManifest.xml` tras ejecutar la aplicación.** Los escribe `cap run --url` para la recarga en vivo. Reviértelos y ejecuta `pnpm --filter aurora-mobile cap sync` antes de hacer commit.

## Relacionado

- [Crear un proyecto con la aplicación móvil](../create-a-project-with-the-mobile-application/)
- [Concepto: Aplicación móvil](../../../concepts/mobile/mobile-application/)
- [Añadir un proceso a la aplicación móvil](../add-a-mobile-process/)
- [Gestionar themes](../../frontend/manage-theme-palettes/)
