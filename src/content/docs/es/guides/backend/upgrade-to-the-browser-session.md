---
title: Actualizar a la sesión de navegador
description: Lleva un proyecto instalado con identity a la sesión de navegador — variables, aplicación móvil, catalyst upgrade, migraciones, orden de despliegue y vuelta atrás.
---

## Objetivo

Llevar un proyecto con `identity`, o un satélite que usaba el paquete retirado `authorization-code`, a la versión en la que la aplicación web no guarda ningún token.

## Antes de empezar

- Lee qué cambia en [Sesión de navegador](../../../concepts/backend/browser-session/).
- Comprueba que el frontend y su propio backend son *same-site* en todos los entornos: el mismo dominio registrable y el mismo esquema. Si no lo son, cambia antes los dominios, o nadie podrá usar la aplicación.
- Elige el momento: tras el despliegue, todos los usuarios vuelven a iniciar sesión.
- Si tienes un hub con satélites, actualiza primero el hub. Así concede a los satélites el límite de peticiones que necesitan para renovar sesiones.

## Pasos

1. **Define las variables del backend en todos los entornos**, incluidos los archivos cifrados de los despliegues.

   | Variable | Valor |
   | --- | --- |
   | `OAUTH_APPLICATION_CODE` | `aurora` en modo `local-provider`. Un satélite conserva el código que le dio el hub. |
   | `OAUTH_APPLICATION_SECRET` | En modo `local-provider`, un secreto propio de cada entorno, por ejemplo con `openssl rand -hex 32`. Un satélite conserva el secreto que le dio el hub. |
   | `APP_CORS_ORIGIN` | El origen del frontend |
   | `OAUTH_BROWSER_SESSION_COOKIE_SECURE` | `false` solo en un entorno servido por HTTP plano. En los demás, no la definas. |

   En modo `local-provider` el backend no arranca sin las dos primeras. Los backends que comparten una base de datos deben usar el mismo secreto.

2. **Si el proyecto tiene aplicación móvil, dale su propia aplicación OAuth.** Registra una aplicación pública `aurora-mobile` como explica [Ejecutar y configurar la aplicación móvil](../../mobile/run-and-configure-the-mobile-application/), pon ese código en `oAuth.applicationCode` y publica esa versión antes de desplegar el backend. La aplicación `aurora` pasa a ser confidencial, y la aplicación móvil no puede guardar un secreto.

3. **Si `aurora.lock.yaml` contiene `authorization-code`, quita esa línea** en un `main` limpio y haz commit. La CLI se niega a trabajar mientras siga ahí, porque su código llega ahora con `identity`. Un satélite cuyo lockfile no contiene `identity` también tiene que instalarlo, después de la actualización, con `catalyst add identity`.

4. **Actualiza el proyecto.**

   ```bash
   catalyst upgrade
   ```

   Si habías cambiado `authorization-code.module.ts`, la fusión se detiene con un conflicto de modificación y borrado. Lleva lo que añadiste a `backend/src/@api/o-auth/o-auth.module.ts`, ejecuta `git rm` sobre el archivo antiguo y haz commit.

5. **Genera la migración de la tabla de sesiones.**

   ```bash
   pnpm db:generate --name identity
   ```

6. **En modo `local-provider`, convierte `aurora` en confidencial.** Comprueba antes que ningún satélite ni integración usa `aurora` como cliente público. Después crea una migración vacía:

   ```bash
   pnpm db:generate --name confidential-aurora --custom
   ```

   Escribe esto en el archivo que crea:

   ```sql
   UPDATE "o_auth_application"
   SET "token_endpoint_auth_method" = 'CLIENT_SECRET_BASIC', "secret" = NULL, "updated_at" = now()
   WHERE "code" = 'aurora' AND "token_endpoint_auth_method" = 'NONE';
   ```

   El siguiente arranque guarda el hash de `OAUTH_APPLICATION_SECRET`. Nunca reemplaza un secreto ya guardado.

7. **Despliega el backend y el frontend a la vez.** Un frontend antiguo no puede iniciar sesión contra el backend nuevo.

## Verifica que funciona

- Inicia sesión. En las herramientas del navegador, la respuesta de `POST …/auth/token` no contiene ningún token y la aplicación tiene una cookie de sesión marcada como `HttpOnly`.
- Las entradas `credentials` y `originCredentials` de `localStorage` ya no existen.
- Recarga la página: sigues con la sesión iniciada.
- Si tienes aplicación móvil, inicia sesión también en ella.

## Solución de problemas

- **El backend se detiene con `OAUTH_APPLICATION_SECRET is required when OAUTH_STRATEGY=local-provider`.** Define la variable en ese entorno. Lo mismo vale para `OAUTH_APPLICATION_CODE`.
- **Todo inicio de sesión web termina en `/callback-error`.** La migración del paso 6 no se ejecutó, o el secreto guardado no es el de `OAUTH_APPLICATION_SECRET`. El arranque nunca reemplaza un secreto guardado: cámbialo en la ficha de la aplicación, en el panel de administración.
- **El inicio de sesión parece funcionar y vuelve a la página de inicio de sesión.** El navegador descartó la cookie. Con HTTP plano, define `OAUTH_BROWSER_SESSION_COOKIE_SECURE=false`. Con HTTPS, comprueba que el frontend y el backend son *same-site*.
- **Las peticiones responden `403`.** El origen del frontend no está en `APP_CORS_ORIGIN`, o un cliente tuyo usa la cookie sin la cabecera `X-Aurora-Session`.
- **Tienes que volver atrás.** Despliega la versión anterior de las dos mitades y devuelve `aurora` a `NONE` con el secreto a nulo. La tabla nueva puede quedarse. Todos los usuarios vuelven a iniciar sesión.

## Relacionado

- [Concepto: Sesión de navegador](../../../concepts/backend/browser-session/)
- [Concepto: Estrategias de autenticación](../../../concepts/backend/authentication-strategies/)
- [Guía: Instalar y actualizar paquetes](../../workflow/install-and-upgrade-packages/)
- [Guía: Gestionar migraciones de esquema con drizzle-kit](../manage-schema-migrations/)
