---
title: Despliegue en Coolify
description: Cómo catalyst provision, pipeline, deploy y backup llevan un proyecto desde aurora.yaml hasta un servidor Coolify endurecido que ejecuta el frontend y el backend, y por qué el servidor y la aplicación se declaran por separado del despliegue.
---

## Por qué existe

Llevar un proyecto generado a un servidor significaba servidores montados a mano, workflows copiados y secretos pegados en paneles, nada de ello reproducible. Dos proyectos en un mismo servidor se pisaban la configuración, y nadie podía saber si un servidor seguía coincidiendo con lo que el equipo creía.

Ahora la CLI trata el despliegue como una declaración. `aurora.yaml` establece cómo deben ser el servidor, los entornos y las copias de seguridad. `catalyst provision` hace que el servidor coincida con ella, `catalyst pipeline` instala los archivos de CI y `catalyst deploy` dispara una publicación. Hoy solo existe el proveedor `coolify`. Un servidor accesible únicamente a través de una VPN también se puede desplegar: un entorno puede declarar un runner propio que `provision` instala en ese servidor.

## Cómo funciona

### Tres capas, tres comandos

| Capa | Qué contiene | Quién la escribe |
| --- | --- | --- |
| **Servidor** | Un host Ubuntu endurecido con Docker y un Coolify fijado | `catalyst provision` |
| **Aplicación** | Por entorno: un proyecto de Coolify, PostgreSQL, Redis opcional, una aplicación de backend y otra de frontend, un volumen para subidas, variables y el disparador de despliegue | `catalyst provision` |
| **Publicación** | Las imágenes y el propio despliegue | El workflow de CI de `catalyst pipeline`, iniciado por `catalyst deploy` |

**La capa de servidor** deja un host con las actualizaciones de seguridad aplicadas y las actualizaciones desatendidas activas, una ventana opcional de reinicio automático, SSH solo con clave, `fail2ban`, un cortafuegos que solo deja pasar el puerto SSH y los puertos 80 y 443 (también para los puertos publicados por Docker), redes de Docker tomadas de un rango de direcciones declarado, Docker y Coolify en una versión exacta con la actualización automática de Coolify desactivada, y la API de Coolify accesible solo desde el propio servidor. El panel de Coolify no se expone: provision imprime el comando de túnel SSH que lo alcanza desde tu portátil.

**La capa de aplicación** crea únicamente lo que `aurora.yaml` declara para cada entorno. La CLI nunca lee los paquetes instalados ni el remoto de Git para decidir: existe una base de datos porque se declara `back.database`, y Redis porque se declara `back.redis: true`. Las variables de ejecución del backend salen de un archivo cifrado del repositorio (`.env.<env>.enc`, SOPS con una clave age) que `provision` descifra en memoria en tu portátil, más las que deriva la propia CLI (el par de claves OAuth y los valores de conexión a la base de datos y a Redis). La aplicación contiene exactamente esa unión: una variable añadida a mano en el panel se elimina en la siguiente ejecución.

**La capa de publicación** se construye en GitHub Actions. El workflow generado construye las imágenes de la mitad que cambió, las sube a GitHub Container Registry como `<image>:<sha>` y, en un trabajo aparte, se conecta al servidor por SSH para iniciar el despliegue de Coolify de esa aplicación. Cuando el commit anterior al push ya no está en el checkout, como tras un push forzado, el workflow no puede compararse con él y construye y despliega las dos mitades. La imagen del backend se ejecuta bajo PM2. `catalyst deploy` solo sube la rama de origen del entorno a `environments/<env>`, que es el disparador del workflow.

### Cómo se permite a CI desplegar

`provision` crea en el servidor una cuenta `catalyst-deploy`: contraseña bloqueada, sin sudo y sin acceso a Docker. Guarda una clave restringida por proyecto y entorno, y cada conexión ejecuta un único comando forzado que acepta exactamente `backend` o `frontend`, inicia el despliegue de esa aplicación y espera el resultado. El token de Coolify que usa vive en el servidor y nunca en GitHub. Dos proyectos en un mismo servidor no colisionan, porque cada entrada se identifica por `<project>.<env>`.

### Trabajos de construcción y trabajos de despliegue

Cada mitad del workflow (backend, frontend) son dos trabajos (*jobs*). El **trabajo de construcción** descarga el código, instala las dependencias, ejecuta las pruebas, construye la imagen y la sube. Siempre se ejecuta en un runner alojado por GitHub (`ubuntu-latest`). El **trabajo de despliegue** depende del de construcción y tiene un único paso: la llamada `ssh` a la cuenta `catalyst-deploy`. No pide ningún permiso sobre el repositorio (`permissions: {}`) y no necesita nada de lo que produjo la construcción, porque Coolify descarga la imagen del registro por su cuenta.

Esta separación permite que el despliegue se ejecute en otro sitio sin mover la construcción. Su `runs-on` lee la variable de GitHub `<ENV>_DEPLOY_RUNNER`: si no existe, el trabajo corre en `ubuntu-latest`; si contiene una lista de etiquetas, corre en el runner que tenga esa etiqueta. Todos los proyectos reciben la misma forma de workflow, con runner propio o sin él.

### Un servidor detrás de una VPN

Un runner alojado por GitHub se conecta al puerto SSH del servidor desde internet, así que no puede alcanzar un servidor accesible solo a través de una VPN. Con `environments.<env>.runner: true`, `catalyst provision` instala en ese servidor un runner propio de GitHub Actions, lo registra en el repositorio con la etiqueta `<project>-<env>` y fija `<ENV>_DEPLOY_RUNNER` con esa etiqueta. El runner consulta a GitHub por HTTPS saliente y no abre ningún puerto de entrada: el servidor solo necesita salida hacia GitHub y el registro de imágenes.

Allí se ejecuta únicamente el trabajo de despliegue, y es deliberado. La descarga del código, `pnpm install` (código de terceros con scripts de instalación), las pruebas y la construcción de imágenes se quedan en runners alojados, de modo que el servidor de producción nunca ejecuta código que la CLI no haya escrito. El runner ejecuta un solo paso, la misma llamada `ssh` con la misma clave de despliegue y el mismo comando forzado que en un runner alojado, así que no gana ningún privilegio sobre Coolify. Su cuenta es una por proyecto y entorno, con contraseña bloqueada, sin sudo y fuera del grupo `docker` (controlar el demonio de Docker equivale a ser root), y no puede leer los archivos de Coolify ni las variables de las aplicaciones.

Si vuelves a poner `runner` en `false` y ejecutas `provision`, se elimina el runner del servidor, se da de baja en GitHub y se borra la variable: el trabajo de despliegue vuelve a `ubuntu-latest`. El runner se actualiza solo desde GitHub, así que la versión que fija la CLI es únicamente la de instalación.

### Idempotente y auditable

Ejecutar `provision` de nuevo sobre una declaración sin cambios no informa de ningún cambio. `catalyst provision audit` compara el servidor con las declaraciones y no cambia nada: informa de la deriva (una regla de cortafuegos añadida a mano, un temporizador editado, una clave de más, un runner declarado cuyo servicio no está en marcha), sondea los puertos desde fuera y termina con código distinto de cero cuando el servidor se desvió. El siguiente `provision` elimina la deriva.

### Copias de seguridad

Un entorno puede declarar copias de seguridad programadas, fuera del servidor, de su base de datos y de sus archivos subidos. Un temporizador del servidor toma cada copia, la sube a un destino (S3, Azure, GCS, SFTP o FTPS), la verifica y borra las copias más antiguas que la retención. `catalyst backup list`, `run` y `restore` operan sobre ellas. La [referencia de despliegue](../../../reference/aurora-yaml-deployment/) lista los campos del destino.

## Cuándo aplica

- Despliegas en un servidor que controlas un proyecto creado con `catalyst new`.
- Quieres un segundo entorno, o un segundo proyecto en el mismo servidor.
- Necesitas saber si un servidor sigue coincidiendo con lo que declaró el equipo.
- El servidor solo es accesible a través de una VPN.

## Compromisos y límites

- Sin `runner: true`, el trabajo de despliegue corre en un runner alojado por GitHub, así que GitHub debe alcanzar el servidor por SSH desde internet.
- El runner está registrado en el repositorio, por lo que un workflow de cualquier rama puede apuntar a su etiqueta: quien tenga permiso de escritura en el repositorio puede ejecutar un trabajo dentro de la VPN. La protección de ramas sobre `environments/**` controla quién despliega, no quién llega al runner. Da permiso de escritura solo a quien le darías una shell en el servidor.
- La propia guía de GitHub advierte de que un runner propio puede quedar comprometido de forma persistente por código no confiable de un workflow. Por eso solo ejecuta el paso de despliegue.
- Coolify escribe las variables descifradas en claro en sus propios archivos del servidor en cada despliegue, legibles solo por root y Coolify, y `docker inspect` las muestra.
- Sin un dominio declarado, Coolify genera una dirección `http://` que se sirve solo por HTTP. Usa un dominio declarado para tener HTTPS.
- Un cambio en una aplicación ya desplegada se aplica en su siguiente despliegue: `provision` nunca despliega.
- `restore` reemplaza datos sin pedir confirmación, y la importación de bases de datos de Coolify rechaza volcados de más de 10 GiB.
- Perder la contraseña de cifrado de las copias supone perder todas las copias cifradas.

## Relacionado

- [Guía: Desplegar en Coolify](../../../guides/workflow/deploy-to-coolify/)
- [Referencia: claves de despliegue de aurora.yaml](../../../reference/aurora-yaml-deployment/)
- [Referencia de la CLI: provision](../../../reference/cli-commands/provision/), [pipeline](../../../reference/cli-commands/pipeline/), [deploy](../../../reference/cli-commands/deploy/), [backup](../../../reference/cli-commands/backup/)
