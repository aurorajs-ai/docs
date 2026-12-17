---
title: Referencia de despliegue de aurora.yaml
description: Todas las claves de la configuración de despliegue de aurora.yaml que leen catalyst provision, deploy, env y backup para el proveedor Coolify, las variables de entorno que usan y los campos del destino de copias de seguridad.
---

Para saber qué hacen los comandos, consulta [Despliegue en Coolify](../../concepts/workflow/coolify-deployment/). Para el orden de los pasos, consulta [Desplegar un proyecto en Coolify](../../guides/workflow/deploy-to-coolify/).

## Ejemplo

```yaml
project:
  name: my-project
  repo: my-org/my-project

deployment:
  provider: coolify
  dns:
    provider: ionos
  host:
    automatic_reboot: "04:00"
    docker_address_pool: 172.30.0.0/16
  coolify:
    version: "4.4.6"
    admin:
      username: admin
      email: ops@my-domain.com
  backups:
    destination:
      type: sftp
      host: backups.example.com
      port: 22
      user: my-project
      host_key: "backups.example.com ssh-ed25519 AAAAC3Nz…"
      path: /copies
      encryption: true

server:
  host: 203.0.113.10
  ssh:
    user: root
    private_key: ~/.ssh/project.pem
    port: 22

environments:
  prod:
    source: main
    back:
      domain: api.my-domain.com
      dns_zone: my-domain.com
      dir: backend
      dot_env_enc: .env.prod.enc
      database: { type: postgresql, name: prod_db, user: prod_user }
      redis: true
    front:
      domain: app.my-domain.com
      dns_zone: my-domain.com
      env_configuration: prod
    backups:
      schedule: "*-*-* 03:00:00"
      retention_days: 30
```

Un recurso se crea solo cuando existe su declaración: la CLI nunca lee los paquetes instalados ni el remoto de Git para decidir. Todos los problemas se informan en un solo mensaje antes de cualquier acción remota.

## `project`

| Clave | Descripción |
| --- | --- |
| `name` | Nombre del proyecto de Coolify. Cumple `^[a-z][a-z0-9-]*$`. |
| `repo` | Repositorio de GitHub (`owner/name`). El workflow sube las imágenes a `ghcr.io/<owner>/<repo>/{backend,frontend}` (en minúsculas) y guarda allí los secretos de despliegue. |

## `deployment`

| Clave | Descripción |
| --- | --- |
| `provider` | `coolify`, el único proveedor. |
| `dns.provider` | Opcional. `ionos`. Sin él, la CLI nunca toca el DNS. Declarar un `dns_zone` sin él es un error. |
| `host.automatic_reboot` | `"HH:MM"` en hora del servidor, o `false`. El reinicio reinicia los contenedores (cerca de un minuto de indisponibilidad). |
| `host.docker_address_pool` | Rango de direcciones del que se toman las redes de Docker. Los puertos de contenedor son accesibles sin regla de cortafuegos solo desde este rango. |
| `coolify.version` | Versión exacta de Coolify, nunca `latest`. |
| `coolify.admin.username`, `coolify.admin.email` | La cuenta de administrador de Coolify. El dominio de su correo debe tener registros DNS. |
| `backups.destination` | Un destino de copias por proyecto. Ver más abajo. |

## `server`

| Clave | Descripción |
| --- | --- |
| `host` | Dirección del servidor. Es también a donde se conecta el trabajo de despliegue. Con `dns.provider` debe ser una dirección IPv4. |
| `ssh.user` | `root` o un usuario con sudo. |
| `ssh.private_key` | Ruta a una clave privada OpenSSH. Un archivo PuTTY `.ppk` se rechaza. Una clave con frase de paso debe cargarse antes en `ssh-agent`. |
| `ssh.port` | Opcional, por defecto `22`. |

Cada entorno puede sobrescribir `server:`. Los entornos que comparten host y puerto comparten un servidor.

## `environments.<name>`

Los nombres de entorno cumplen `^[a-z][a-z0-9-]*$`. `back` y `front` son obligatorios.

| Clave | Descripción |
| --- | --- |
| `source` | Rama que `catalyst deploy` sube a `environments/<name>`. Por defecto `main`. |
| `back.domain`, `front.domain` | Opcionales. Si faltan, Coolify genera un dominio, servido solo por HTTP. |
| `back.dns_zone`, `front.dns_zone` | Zona DNS del dominio. Solo con `deployment.dns.provider`, una por dominio. |
| `back.dir` | Directorio del backend. Por defecto `backend`. |
| `back.dot_env_enc` | Archivo de variables cifrado, relativo a `back.dir`. Por defecto `.env.<name>.enc`. |
| `back.database` | `{ type: postgresql, name, user }`. Si falta, no se crea base de datos y las variables `DATABASE_*` son tuyas. `type` debe ser `postgresql`. |
| `back.redis` | `true` crea Redis. Si falta, no hay. |
| `front.env_configuration` | Configuración de Angular que se compila. Por defecto, el nombre del entorno. |
| `runner` | Booleano opcional, por defecto `false`. Con `true`, `provision` instala un runner propio de GitHub Actions en el servidor del entorno y el trabajo de despliegue se ejecuta allí. Cualquier otro valor es un error. Consulta [Runner](#runner). |
| `backups.schedule` | Una expresión de calendario de systemd en hora del servidor, en una línea. Sin el bloque `backups`, el entorno no tiene copias. |
| `backups.retention_days` | Entero de al menos 1. |

## Runner

```yaml
environments:
  prod:
    runner: true
```

Con `runner: true`, `catalyst provision` para ese entorno:

- instala la versión oficial de `actions/runner` (una versión que la CLI fija y verifica por suma de comprobación) como servicio de systemd que arranca con el sistema, con su propia cuenta (contraseña bloqueada, sin sudo, fuera del grupo `docker`);
- lo registra en `project.repo` con el nombre y la etiqueta `<project>-<env>`;
- fija la variable del repositorio `<ENV>_DEPLOY_RUNNER` a `["self-hosted","<project>-<env>"]`.

Sin él, o con `false`, `provision` detiene y elimina el runner del entorno, lo da de baja en GitHub y borra la variable. La API de runners solo se llama cuando esa variable existe, así que un proyecto que nunca usó un runner no necesita más que permiso de escritura.

| Requisito | Detalle |
| --- | --- |
| HTTPS saliente desde el servidor | `github.com`, `api.github.com`, `*.actions.githubusercontent.com`, `results-receiver.actions.githubusercontent.com`, `*.blob.core.windows.net`, `objects.githubusercontent.com`, `objects-origin.githubusercontent.com`, `github-releases.githubusercontent.com`, `github-registry-files.githubusercontent.com`, `release-assets.githubusercontent.com`, `ghcr.io` y `pkg-containers.githubusercontent.com`. Ningún puerto de entrada. |
| Acceso a GitHub | `gh` con permisos de administrador sobre `project.repo`, al declarar `runner: true` y al retirar uno. |
| Token de registro | La CLI lo pide a `gh` (válido una hora) para cada servidor. No defines ninguna variable. |

El runner se actualiza solo desde GitHub. `catalyst provision audit` informa de un runner declarado que no está instalado o cuyo servicio no está en marcha, y de un runner no declarado que sigue en el servidor.

## Destino de las copias de seguridad

`deployment.backups.destination` recibe un `type` y los campos de ese tipo. Todos los campos listados son obligatorios. `encryption` (booleano, por defecto `false`) es opcional en cualquier tipo.

| `type` | Campos | Secretos (variables de entorno de `catalyst provision`) |
| --- | --- | --- |
| `s3` | `endpoint`, `bucket`, `region`, `path` | `CATALYST_BACKUP_S3_ACCESS_KEY`, `CATALYST_BACKUP_S3_SECRET_KEY` |
| `azure` | `account`, `container`, `path` | `CATALYST_BACKUP_AZURE_KEY` |
| `gcs` | `bucket`, `path` | `CATALYST_BACKUP_GCS_CREDENTIALS_FILE`, la ruta a un JSON de cuenta de servicio |
| `sftp` | `host`, `port`, `user`, `host_key`, `path` | exactamente una de `CATALYST_BACKUP_SFTP_PASSWORD` o `CATALYST_BACKUP_SFTP_KEY_FILE` |
| `ftps` | `host`, `port`, `user`, `path` | `CATALYST_BACKUP_FTPS_PASSWORD` |

Con `encryption: true`, también se exige `CATALYST_BACKUP_ENCRYPTION_PASSWORD`. `port` es un entero de 1 a 65535. En `s3`, `azure` y `gcs`, `path` es un prefijo dentro del bucket o del contenedor. El `host_key` de SFTP es la línea única que imprime `ssh-keyscan` para el destino: `<host> <tipo de clave> <clave en base64>`, con `[<host>]:<port>` en lugar de `<host>` cuando el puerto no es 22. Solo se leen las variables del tipo declarado, y solo cuando un entorno seleccionado declara `backups`.

Una copia contiene la base de datos (cuando se declara `back.database`) y los volúmenes de subidas, y toda copia es completa. `schedule` se valida en el servidor con `systemd-analyze calendar` antes de escribir cualquier temporizador.

## Variables de entorno que lee la CLI

| Variable | Se necesita cuando |
| --- | --- |
| `CATALYST_GHCR_TOKEN` | El servidor aún no tiene credencial de `ghcr.io` (siempre en un servidor nuevo). Un token clásico con `read:packages`. |
| `SOPS_AGE_KEY_FILE` | Tu clave age no está en `<back.dir>/.keys/age.txt`. |
| `IONOS_API_KEY` | Se declara `deployment.dns.provider: ionos` y al menos un `domain`. |
| `CATALYST_SUDO_PASSWORD` | El usuario SSH no es root y su sudo pide contraseña. |
| `CATALYST_COOLIFY_ADMIN_PASSWORD` | La cuenta de administrador de Coolify aún no existe. |
| `CATALYST_BACKUP_*` | El tipo de destino de copias declara secretos (tabla anterior). |

Nunca se escriben en `aurora.yaml`, en un archivo ni en un registro.

## Variables que deriva `provision`

`provision` guarda las variables de `<back.dir>/<dot_env_enc>` en la aplicación del backend, junto con `OAUTH_PRIVATE_KEY` y `OAUTH_PUBLIC_KEY` (leídas de `<back.dir>/.keys/oauth-private.<env>.key` y `oauth-public.<env>.key`; consulta [Claves OAuth](#claves-oauth)), `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_USER`, `DATABASE_PASSWORD` y `DATABASE_SCHEMA` cuando se declara `back.database`, y `REDIS_HOST`, `REDIS_PORT` y `REDIS_PASSWORD` cuando `back.redis` es `true`. Declarar una de ellas en el archivo cifrado de ese entorno es un error que nombra la clave y el archivo.

### Claves OAuth

Cada entorno tiene su propio par en `<back.dir>/.keys/`, junto a la clave age: `oauth-private.<env>.key` y `oauth-public.<env>.key`. El par firma los tokens y cifra todos los secretos que guarda el backend (contraseñas de buzones, credenciales de almacenamiento de archivos). Si lo sustituyes, se cierran todas las sesiones y esos secretos dejan de poder descifrarse.

`provision` nunca usa el par de otro entorno, aunque los dos compartan `back.dir`, ni archivos que no lleven el entorno en el nombre (`oauth-private.key` y `oauth-public.key` de `.keys/` son el par de tu backend local), ni un par que esté fuera de `.keys/`:

| Archivos del entorno | El entorno ya tiene `OAUTH_PRIVATE_KEY` | `provision` |
| --- | --- | --- |
| Existen los dos | Sí o no | Los sube |
| Falta uno o faltan los dos | Sí | Se detiene antes de escribir ningún archivo o variable e indica qué archivos faltan |
| Faltan los dos | No | Genera un par, lo escribe en esos archivos y lo sube |
| Falta solo uno | No | Se detiene y no genera nada |

Cuando `provision` se detiene porque el entorno ya tiene un par, ejecútalo desde el checkout que tiene esos archivos, o cópialos desde allí. Nunca copies el par de otro entorno.

[`catalyst keys --env <env>`](../cli-commands/keys/) crea el par de un entorno nuevo antes de su primer `provision` y nunca sobrescribe un archivo. No lo ejecutes para un entorno que ya usa un par: el siguiente `provision` subiría el nuevo encima.

Git ignora estos archivos (`backend/.gitignore`), así que un clon nuevo o un worktree de git no los tiene. En un worktree, `pnpm dev` (mediante `scripts/worktree-link.sh`) enlaza `backend/.keys` desde el checkout principal, y con ella los pares de todos los entornos.

Si tu proyecto todavía tiene `<back.dir>/oauth-private.key` y `oauth-public.key` fuera de `.keys/`, consulta [Da a cada entorno sus propios archivos de claves OAuth](../../guides/workflow/deploy-to-coolify/#da-a-cada-entorno-sus-propios-archivos-de-claves-oauth).

## Secretos y variables de GitHub

Los nombres usan el nombre del entorno en mayúsculas con `-` sustituido por `_` (el entorno `pre-prod` da `PRE_PROD_...`):

| Nombre | Tipo |
| --- | --- |
| `<ENV>_DEPLOY_SSH_KEY` | Secreto |
| `<ENV>_DEPLOY_SSH_HOST`, `<ENV>_DEPLOY_SSH_PORT`, `<ENV>_DEPLOY_SSH_KNOWN_HOSTS`, `<ENV>_DEPLOY_SSH_KEY_FINGERPRINT`, `<ENV>_FRONT_ENV_CONFIGURATION` | Variables |
| `<ENV>_DEPLOY_RUNNER` | Variable, solo con `runner: true`. La lista JSON de etiquetas en las que corren los trabajos de despliegue. Si no existe, se usa `ubuntu-latest`. |

Para rotar la clave de despliegue, borra el secreto `<ENV>_DEPLOY_SSH_KEY` y ejecuta `catalyst provision`: la entrada del servidor se reemplaza y la clave antigua deja de funcionar de inmediato.

## Relacionado

- [Concepto: Despliegue en Coolify](../../concepts/workflow/coolify-deployment/)
- [Guía: Desplegar un proyecto en Coolify](../../guides/workflow/deploy-to-coolify/)
- [Referencia de la CLI: provision](../cli-commands/provision/), [backup](../cli-commands/backup/)
