---
title: Desplegar un proyecto en Coolify
description: Lleva un proyecto desde catalyst new y catalyst add identity hasta un frontend y un backend en marcha en un servidor Coolify, con el archivo de entorno cifrado y los comandos pipeline, provision y deploy en orden.
---

## Objetivo

Ejecutar el frontend y el backend de un proyecto generado en un servidor Coolify que prepara `catalyst provision`, y publicarlo con `catalyst deploy`.

## Antes de empezar

- **Un proyecto** creado con `catalyst new` y `catalyst add identity`, con su primera migración generada (`pnpm db:generate --name init`) y confirmada en Git.
- **Un servidor**: Ubuntu 22.04, 24.04 o 26.04 LTS con al menos 2 CPU, 2 GB de RAM y 10 GB de disco libre, accesible por SSH con una clave OpenSSH. SSH debe ser accesible también desde los runners alojados por GitHub, salvo que el servidor esté detrás de una VPN (consulta [Un servidor detrás de una VPN](#un-servidor-detrás-de-una-vpn)).
- **Un repositorio de GitHub** para el proyecto, el que declaras como `project.repo`.
- **En tu portátil**: `gh` (con la sesión iniciada), `sops`, `age` y el cliente OpenSSH.
- **Un token de registro**: un token de acceso personal *clásico* con `read:packages`, exportado como `CATALYST_GHCR_TOKEN`. GHCR no acepta tokens de grano fino. El servidor guarda una única sesión de `ghcr.io` para todos los proyectos que aloja, así que los proyectos que comparten servidor necesitan un token que pueda leer todos sus paquetes.
- **Una clave age y `.sops.yaml`.** El scaffold no incluye ninguno:

  ```bash
  mkdir -p backend/.keys
  age-keygen -o backend/.keys/age.txt     # imprime la clave pública (age1...)
  ```

  Crea `backend/.sops.yaml` con esa clave pública como destinataria, y guarda una copia de la clave privada fuera del repositorio. `backend/.keys/` está en `.gitignore`, y sin la clave nadie puede descifrar el archivo.

## Pasos

1. **Declara `aurora.yaml`.** Crea `aurora.yaml` en la raíz del proyecto con el proyecto, el servidor y los entornos. Todas las claves, con un ejemplo completo, están en la [referencia de despliegue](../../../reference/aurora-yaml-deployment/).

2. **Escribe las variables del backend.** Crea `backend/.env.prod` con al menos:

   | Variable | Valor |
   | --- | --- |
   | `APP_CORS_ORIGIN` | La URL pública del frontend. La sesión de la aplicación web solo se acepta desde ella. |
   | `OAUTH_APPLICATION_CODE` | `aurora`. El backend no arranca sin ella. |
   | `OAUTH_APPLICATION_SECRET` | Un secreto de este entorno, por ejemplo con `openssl rand -hex 32`. El backend no arranca sin él. |
   | `OAUTH_SIGN_IN_FRONTEND_URL` | La URL pública del frontend. Por defecto es `http://localhost:4200`. |
   | `TRUST_PROXY` | `1` |
   | `DATABASE_MIGRATE_ON_BOOT` | `true` |
   | `NODE_ENV` | `production` |
   | `MAILER_ENABLED` y el resto de ajustes `MAILER_*` | `identity` no arranca sin un mailer que funcione (`MAILER_SECURE=true` para el puerto 465) |
   | `OAUTH_STRATEGY` | `local-provider` para un proyecto con `identity` |
   | `OAUTH_SESSION_COOKIE_SECURE` | `true` cuando se sirve por HTTPS |
   | `BOOTSTRAP_SEED`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | `true` para el primer despliegue, y las credenciales del primer usuario |
   | `LOGGER_ERROR_LOG_PATH`, `LOGGER_CONSOLE_LOG_PATH` | `/app/backend/logs/error.log` y `/app/backend/logs/console.log` |
   | `APP_TIMEZONE` | Tu zona horaria |

   No declares las variables que la CLI deriva para el entorno (`OAUTH_PRIVATE_KEY`, `OAUTH_PUBLIC_KEY`, y `DATABASE_*` o `REDIS_*` cuando el entorno los declara): es un error. Define `BOOTSTRAP_ADMIN_PASSWORD` antes del primer despliegue, porque después no se puede cambiar desde las variables.

3. **Define la URL del backend en el frontend.** En `frontend/src/environments/environment.<config>.ts`, `api` contiene dos URL absolutas fijadas en el build: la URL pública del backend más `/graphql`, y más `/api`.

4. **Instala el pipeline.** Haz commit de tu trabajo y ejecuta `catalyst pipeline`. Solo pregunta por la plataforma de alojamiento (elige `coolify`), registra `pipeline: github/coolify` en `aurora.lock.yaml` y fusiona en tu rama, a través de `aurora/scaffold`, `.github/workflows/deploy.yml`, los dos Dockerfile y sus archivos de exclusión, con un commit de fusión. Los archivos son tuyos para editarlos: los `catalyst upgrade` posteriores fusionan en ellos las correcciones de la plantilla y conservan tus cambios. El comando se niega a ejecutarse si falta el lockfile o registra otra versión de la CLI (ejecuta antes `catalyst upgrade`).

5. **Cifra las variables.** Desde `backend/`:

   ```bash
   catalyst env encrypt --env prod --config ../aurora.yaml
   ```

   Haz commit de `.env.prod.enc`, nunca de `.env.prod`.

6. **Haz commit, añade el remoto y sube.**

   ```bash
   git add -A && git commit -m "ci: add the Coolify pipeline"
   git remote add origin git@github.com:my-org/my-project.git
   git push -u origin main
   ```

7. **Provisiona.**

   ```bash
   export CATALYST_GHCR_TOKEN=ghp_...
   catalyst provision --env prod
   ```

   Ejecútalo de nuevo tras cualquier cambio en `aurora.yaml` o en el archivo cifrado. Es idempotente. Si el usuario SSH no es root y su sudo pide contraseña, exporta `CATALYST_SUDO_PASSWORD`. Si la cuenta de administrador de Coolify aún no existe, exporta `CATALYST_COOLIFY_ADMIN_PASSWORD`. Con `deployment.dns.provider: ionos`, exporta `IONOS_API_KEY`.

8. **Despliega.**

   ```bash
   catalyst deploy --env prod
   ```

   Sube la rama `source` del entorno a `environments/prod`, lo que inicia el workflow.

### Sin dominio declarado

Si `back.domain` y `front.domain` no están, las URL públicas solo existen cuando existen las aplicaciones, así que ejecuta `provision` dos veces:

1. `catalyst provision --env prod`, que imprime la URL pública de cada aplicación.
2. Escribe la URL del backend en `environment.api` y la URL del frontend en `APP_CORS_ORIGIN`, ambas `http://`.
3. `catalyst env encrypt`, y después commit y push.
4. `catalyst provision --env prod` otra vez, que aplica la variable.
5. `catalyst deploy --env prod`.

En este caso deja `OAUTH_SESSION_COOKIE_SECURE` en `false` y define `OAUTH_BROWSER_SESSION_COOKIE_SECURE=false`: un navegador descarta una cookie `Secure` recibida por HTTP plano. En el paso 2, escribe la URL del frontend también en `OAUTH_SIGN_IN_FRONTEND_URL`.

### Un servidor detrás de una VPN

Un runner alojado por GitHub no puede alcanzar un servidor que solo es accesible a través de una VPN. Declara un runner propio para ese entorno y el paso de despliegue se ejecuta en el propio servidor.

1. **Comprueba la red.** El servidor necesita HTTPS saliente hacia `github.com`, `api.github.com`, `*.actions.githubusercontent.com`, `results-receiver.actions.githubusercontent.com`, `*.blob.core.windows.net`, `objects.githubusercontent.com`, `objects-origin.githubusercontent.com`, `github-releases.githubusercontent.com`, `github-registry-files.githubusercontent.com`, `release-assets.githubusercontent.com`, `ghcr.io` y `pkg-containers.githubusercontent.com`. No necesita ningún puerto de entrada aparte del SSH que ya usas. GitHub puede cambiar esta lista: consulta los [dominios accesibles según GitHub](https://docs.github.com/en/actions/reference/runners/self-hosted-runners).
2. **Comprueba tu acceso a GitHub.** El `gh` con el que ejecutas `provision` necesita permisos de administrador sobre `project.repo`: GitHub solo deja gestionar runners propios a los administradores del repositorio.
3. **Declara el runner** en el entorno, junto a `source`:

   ```yaml
   environments:
     prod:
       runner: true
   ```

4. **Ejecuta provision y actualiza el workflow.**

   ```bash
   catalyst provision --env prod
   catalyst upgrade               # solo si el workflow es anterior a los trabajos de construcción y despliegue
   ```

   `catalyst upgrade` renderiza el conjunto de pipeline declarado en `aurora.lock.yaml` y fusiona en el tuyo el workflow actual de la plantilla. `provision` instala y registra el runner y fija la variable del repositorio `<ENV>_DEPLOY_RUNNER`. No exportas ninguna variable para ello: la CLI pide a `gh` un token de registro de una hora para cada servidor.
5. **Despliega** con `catalyst deploy --env prod`. Los trabajos de construcción corren en runners alojados por GitHub y el de despliegue corre en el servidor.

Para volver a un runner alojado, quita `runner` (o ponlo en `false`) y ejecuta de nuevo `catalyst provision --env prod`: el runner se elimina del servidor y de GitHub, y se borra la variable.

### Copias de seguridad de un entorno

Declara `deployment.backups.destination` y un bloque `backups` en el entorno, exporta los secretos del tipo de destino y después:

```bash
catalyst provision --env prod       # temporizadores y configuración del destino
catalyst backup run --env prod      # la primera copia, ahora
catalyst backup list --env prod
```

`catalyst backup restore --env prod --copy <id>` reemplaza la base de datos y las subidas con esa copia, sin pedir confirmación.

### Adopta un proyecto que ya tiene los archivos del pipeline

1. Ejecuta antes `catalyst upgrade` si el lockfile registra una versión anterior de la CLI.
2. Ejecuta `catalyst pipeline` una vez y elige el mismo conjunto. `aurora/scaffold` aún no tiene base para esos archivos, así que git los fusiona como dos adiciones de la misma ruta: los archivos idénticos al conjunto se fusionan sin conflicto y los que difieren dan conflicto una sola vez.
3. Resuelve los conflictos y haz `git add` y `git commit`.
4. Sube `aurora/scaffold` junto con tu rama: desde entonces cada actualización es una fusión a tres bandas real.

Para restaurar un archivo del pipeline a su renderizado original, ejecuta `git checkout aurora/scaffold -- <ruta>`. No existe un indicador para sobrescribir. Para deshacer una ejecución con conflictos, `git merge --abort`; para deshacer una terminada, `git reset --hard ORIG_HEAD`.

### Da a cada entorno sus propios archivos de claves OAuth

Sigue estos pasos si el proyecto se aprovisionó con `backend/oauth-private.key` y `backend/oauth-public.key`. `provision` solo lee los [archivos que llevan el nombre del entorno](../../../reference/aurora-yaml-deployment/#claves-oauth) y se detiene hasta que existan. No adivines a qué entorno pertenece un par: compara su `kid`, el identificador de la clave.

1. **Lee el `kid` que usa ahora el entorno.** Necesita `OAUTH_STRATEGY=local-provider`; con cualquier otro valor la lista de claves está vacía.

   ```bash
   curl -s https://<backend-domain>/.well-known/jwks.json
   ```

2. **Calcula el `kid` del par que tienes en tu portátil**, a partir de su clave pública:

   ```bash
   node -e 'const c=require("node:crypto"),f=require("node:fs");console.log(c.createHash("sha256").update(c.createPublicKey(f.readFileSync(process.argv[1])).export({format:"pem",type:"spki"})).digest("hex").slice(0,16))' backend/oauth-public.key
   ```

3. **Si los dos coinciden, copia el par a los nombres nuevos.** Sustituye `<env>` por el nombre del entorno en `aurora.yaml`:

   ```bash
   cp -p backend/oauth-private.key backend/.keys/oauth-private.<env>.key
   cp -p backend/oauth-public.key backend/.keys/oauth-public.<env>.key
   ```

4. **Repite los pasos con cada entorno.** Si dos entornos devuelven el mismo `kid`, comparten el par: cópialo a los nombres de ambos.
5. **Borra `backend/oauth-private.key` y `backend/oauth-public.key`** cuando todos los entornos tengan su par. Conserva los archivos con el mismo nombre de `backend/.keys/`: son el par de tu backend local.

Si no coincide ningún par de ningún portátil, el contenedor del backend en marcha todavía lo tiene, en `/app/backend/.keys/` salvo que el archivo cifrado cambie las rutas. Cópialo desde allí **antes del siguiente despliegue**, que sustituye el contenedor.

## Verifica que funciona

- `catalyst provision --env prod` ejecutado por segunda vez no informa de cambios.
- `catalyst provision audit --env prod` termina con código cero.
- La ejecución del workflow en GitHub termina, y la URL del frontend carga y permite iniciar sesión con el primer usuario.
- Con runner, la página *Settings > Actions > Runners* del repositorio lista `<project>-<env>`, y el trabajo de despliegue de la ejecución lo muestra como su runner.

## Solución de problemas

- **El workflow no puede conectar.** Sin runner propio, el puerto SSH del servidor debe ser accesible desde los runners alojados por GitHub. Si el servidor está detrás de una VPN o de una restricción de direcciones, declara `runner: true`.
- **El trabajo de despliegue espera y ningún runner lo recoge.** El runner está desconectado. Comprueba que el servidor tiene HTTPS saliente hacia los hosts de la lista anterior y ejecuta `catalyst provision audit --env prod`, que informa de un servicio del runner que no está en marcha.
- **`provision` se detiene e indica que faltan archivos `oauth-*.<env>.key`.** El entorno ya tiene un par que no está en este checkout. Copia los archivos desde el checkout que los tiene, o [cambia el nombre del par antiguo](#da-a-cada-entorno-sus-propios-archivos-de-claves-oauth). No los crees con `catalyst keys --env`.
- **`provision` falla al pedir el token de registro o al listar runners.** La cuenta de `gh` no tiene permisos de administrador sobre `project.repo`.
- **Una variable cambió en `provision` pero la aplicación no cambió.** Una aplicación ya desplegada aplica el cambio en su siguiente despliegue: sube un cambio a su carpeta, o redespliega desde el panel de Coolify.
- **El backend no arranca tras el primer despliegue.** Comprueba que están presentes los ajustes del mailer, `OAUTH_APPLICATION_CODE` y `OAUTH_APPLICATION_SECRET`, y que `OAUTH_STRATEGY` es `local-provider`. Con `none` o sin definir, se rechaza todo inicio de sesión.
- **El inicio de sesión vuelve a la página de inicio de sesión.** El navegador descartó la cookie de sesión. El frontend y el backend deben ser [*same-site*](../../../concepts/backend/browser-session/#concesiones-y-límites): dos subdominios de un mismo dominio funcionan, dos dominios distintos no. Con HTTP plano, define `OAUTH_BROWSER_SESSION_COOKIE_SECURE=false`.
- **`provision` falla por el registro.** El token debe ser clásico con `read:packages`. El token de un proyecto posterior reemplaza la sesión del servidor para todos sus proyectos.
- **Necesitas el panel de Coolify.** `provision` imprime un comando de túnel SSH; el puerto del panel permanece cerrado en el cortafuegos.

## Relacionado

- [Concepto: Despliegue en Coolify](../../../concepts/workflow/coolify-deployment/)
- [Referencia: claves de despliegue de aurora.yaml](../../../reference/aurora-yaml-deployment/)
- [Referencia de la CLI: provision](../../../reference/cli-commands/provision/), [env](../../../reference/cli-commands/env/), [deploy](../../../reference/cli-commands/deploy/), [backup](../../../reference/cli-commands/backup/)
