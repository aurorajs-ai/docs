---
title: Aplicación móvil
description: Cómo la aplicación con Ionic y Capacitor organiza el trabajo por procesos, inicia la sesión en el navegador del sistema, la guarda en el dispositivo y toma su aspecto de la configuración.
---

## Por qué existe

Un conductor que confirma una entrega o un operario que resuelve una incidencia no necesita el panel de administración. Necesita unas pocas pantallas, en el teléfono, que lleven una tarea de principio a fin. Sin una base común, cada solución con usuarios de campo tendría que construir desde cero el inicio de sesión, la navegación, el tema y el acceso a la cámara.

`mobile/` es esa base: una aplicación para Android e iOS hecha con Ionic 9, Capacitor 9 y Angular 22. Sigue la arquitectura de la aplicación web, pero no usa sus componentes. Ambas comparten solo el código sin interfaz, en `@aurorajs.dev/core-front`.

:::note[Disponibilidad]
Un proyecto incluye `mobile/` solo si se creó con `catalyst new --mobile`. Ningún comando la añade a un proyecto que ya existe, y la CLI no genera pantallas móviles.
:::

## Cómo funciona

### Una elección explícita del proyecto

[`catalyst new --mobile <identificador>`](../../../guides/mobile/create-a-project-with-the-mobile-application/) añade el workspace móvil, sus scripts de la raíz y la skill `catalyst-mobile`. Sin la opción, el proyecto no contiene ningún rastro de ellos.

La elección se guarda en `aurora.lock.yaml`, con el identificador y el nombre de la aplicación. Se guardan los dos porque ninguno se puede volver a deducir: el identificador es permanente una vez publicada la aplicación, y cambiar el nombre de la carpeta no debe cambiar el de la aplicación. `catalyst upgrade` lee ahí la elección y fusiona en `mobile/` los cambios de la plantilla, igual que con el resto del [scaffold](../../workflow/installable-packages/). Nunca la deduce de los archivos que encuentra.

Una aplicación nueva no tiene procesos. Permite iniciar sesión, explica que no hay ningún proceso disponible y ofrece cerrar sesión.

### Procesos, no entidades

La aplicación web se organiza por bounded context y módulo. La móvil se organiza por perfil de usuario y proceso: `src/app/processes/<perfil>/<proceso>/`. Un proceso suele cruzar varios bounded contexts; si la estructura los copiara, una sola tarea quedaría repartida en muchas carpetas.

Cada proceso exporta un **descriptor** con su ruta, su título, su icono y los permisos que exige. La lista de descriptores alimenta el menú y el guard de la ruta, así que no pueden contradecirse. Un solo fichero, `src/app/processes/project-processes.ts`, nombra los procesos del proyecto; una actualización conserva lo que registraste en él. Tras iniciar sesión, la primera pantalla depende de cuántos procesos puede usar la cuenta:

| Procesos disponibles | Qué ve el usuario |
| --- | --- |
| Uno | Ese proceso, sin pasar por un menú |
| Varios | Un menú |
| Ninguno | Una explicación y la opción de cerrar sesión |

Los permisos vienen de la cuenta en el servidor, nunca de los scopes de OAuth. Ocultar un proceso es una comodidad: el servidor vuelve a comprobar cada operación.

### Inicio de sesión en el navegador del sistema

La aplicación nunca ve la contraseña. Abre la página de inicio de sesión de la aplicación web en el navegador del sistema operativo, con el flujo de código de autorización y PKCE (una prueba de un solo uso: solo la aplicación que empezó el inicio de sesión puede canjear su código). Es un cliente OAuth público con su propia aplicación, `aurora-mobile`, así que el paquete instalable no contiene ningún secreto. La aplicación `aurora` es la de la web y es confidencial.

```mermaid
sequenceDiagram
  participant App as Aplicación móvil
  participant Browser as Navegador del sistema
  participant API as Backend
  App->>Browser: abre /authorize (reto PKCE, state)
  Browser->>API: inicia sesión en la página web
  API-->>Browser: redirige a la dirección de retorno (code, state)
  Browser-->>App: el sistema operativo entrega la dirección
  App->>API: canjea el código con el verificador PKCE
  API-->>App: token de acceso y token de refresco
```

La dirección de retorno depende del entorno. En desarrollo local es `http://localhost`, así que no hacen falta ni un dominio ni un equipo de desarrollo de Apple. Un entorno desplegado vuelve a una dirección `https` de un dominio asociado a la aplicación. No se usa un esquema de URL propio, porque cualquier aplicación puede apropiárselo. Un build de producción que declara una dirección local no compila.

### La sesión en el dispositivo

Los tokens se guardan en el Keychain en iOS y, en Android, cifrados con una clave del Keystore. Nunca pasan al almacenamiento web ni a un log. Solo un rechazo del servidor OAuth termina la sesión; si se pierde la conexión, se conserva, y un conductor que entra en un túnel no se queda fuera.

Al cerrar sesión también se cierra la del navegador, porque es habitual compartir los dispositivos. Si el usuario cancela ese paso o no tiene conexión, la aplicación lo recuerda y lo completa antes del siguiente inicio de sesión.

### Pantallas que siguen vivas

Ionic conserva en memoria las páginas anteriores para que volver atrás sea inmediato. Por eso, una página que leyera sus datos una sola vez mostraría datos antiguos. Cada página vuelve a leer cuando se hace visible y asocia su estado al registro de su ruta.

### Las diferencias de plataforma, detrás de ports

La cámara, el almacenamiento seguro y el navegador del sistema son ports, con un adapter por plataforma y otro para el navegador de escritorio. Puedes construir y probar un proceso sin un dispositivo.

### Paleta y estilo

El aspecto son dos decisiones independientes en el fichero de entorno. La **paleta** fija los colores y la fuente, y se genera a partir de las paletas de la aplicación web: una sola definición de marca sirve para las dos. El **estilo** fija la forma: radio, altura de los controles, borde y sombra. `soft` es redondeado y con sombra; `sharp` es recto y con borde. Cualquier paleta funciona con cualquier estilo, y el modo oscuro sigue el ajuste del dispositivo.

## Cuándo se aplica

- Una solución tiene usuarios que trabajan lejos de un escritorio y siguen una secuencia fija de pasos.
- Editas algo dentro de `mobile/`.
- Un inicio de sesión falla con un error de redirección o de CORS desde el origen `https://localhost` o `capacitor://localhost`.

## Compromisos y límites

- **El retorno por `https` no se ha probado en un dispositivo.** El retorno local funciona en el emulador de Android y en el simulador de iOS. El dominio asociado necesita un entorno desplegado y, en iOS, un equipo de Apple: compruébalo en tu primer despliegue.
- **Solo con conexión.** Si una petición falla, se conserva lo que el usuario escribió y se ofrece reintentar. Nada queda en cola para más tarde.
- **Sin notificaciones push, GPS ni escáner.**
- **Una aplicación OAuth por entorno**, porque un cliente OAuth guarda una sola dirección de retorno.
- **Versiones mínimas:** Android 8 (API 26) e iOS 17.4, la primera versión cuyo inicio de sesión del sistema acepta una dirección de retorno `https`.

## Relacionado

- [Crear un proyecto con la aplicación móvil](../../../guides/mobile/create-a-project-with-the-mobile-application/)
- [Ejecutar y configurar la aplicación móvil](../../../guides/mobile/run-and-configure-the-mobile-application/)
- [Añadir un proceso a la aplicación móvil](../../../guides/mobile/add-a-mobile-process/)
- [Estrategias de autenticación](../../backend/authentication-strategies/)
- [Paletas de theme](../../frontend/theme-palettes/)
