---
title: Referencia del manifiesto de paquete
description: Todas las claves de blueprint/packages/<package>.yaml, sus reglas de validación, un ejemplo completo y el catálogo de paquetes que instala catalyst add.
---

Para saber por qué los paquetes funcionan así, consulta [Paquetes instalables y actualizaciones del scaffold](../../concepts/workflow/installable-packages/). Para los pasos, consulta [Instalar y actualizar paquetes](../../guides/workflow/install-and-upgrade-packages/).

## Ubicación y reglas

Un paquete tiene exactamente un manifiesto escrito a mano en `blueprint/packages/<package>.yaml` del monorepo de origen. `blueprint/packages/` no es un bounded context. El manifiesto declara solo datos: no admite hooks, scripts ni código, y un campo ajeno a esta referencia, un paquete desconocido en `requires` o una dependencia sin versión exacta falla la validación con un mensaje que nombra el manifiesto y el campo.

## Claves de primer nivel

| Clave | Tipo | Descripción |
| --- | --- | --- |
| `name` | string | Nombre del paquete, el que pasas a `catalyst add`. |
| `label` | string | Nombre legible. |
| `kind` | `framework` \| `framework-solution` | Obligatorio, nunca con valor por defecto. `framework` se distribuye en la CLI pública; `framework-solution` se distribuye desde su propio repositorio git. Un manifiesto sin `kind` falla la validación. Un manifiesto `framework` no puede requerir una `framework-solution`. |
| `repository` | string | URL git del repositorio del paquete. Obligatorio en `framework-solution`, rechazado en `framework`. |
| `requires` | lista de strings | Paquetes que se instalan junto con este. Solo nombres, nunca rangos de versión. Se resuelven de forma transitiva. |
| `env` | mapa | Claves `.env` que el paquete necesita, aplicadas tras la fusión. Un string es un valor por defecto de desarrollo, que se escribe cuando la clave no existe. `null` marca una clave obligatoria sin un valor por defecto válido: la CLI nunca la escribe y la informa cuando falta. |
| `backend` | mapa | La mitad de backend. Una mitad sin `paths` no se instala. |
| `frontend` | mapa | La mitad de frontend. |

## Claves de `backend`

| Clave | Descripción |
| --- | --- |
| `paths` | Rutas que se copian, relativas a `backend/`. |
| `dependencies` | Dependencias npm, cada una fijada a una versión exacta. Declara solo lo que el `package.json` del scaffold no incluye ya. |
| `modules` | Bounded contexts cuyo `<Pascal(bc)>Module` importa el módulo de la aplicación. |
| `aggregates` | Por bounded context, sus módulos, cada uno un nombre simple o `{ name, customFields: true }`. El nombre del agregado es `Pascal(bc) + Pascal(module)`. |
| `relations` | Por clave de esquema propietaria, por etiqueta de relación: `{ one, from, to }`, `{ many, from, to }` (unida por una columna del destino) o `{ many, from, to, through: { table, from, to } }` (a través de una tabla pivote). Nunca una expresión de código. |
| `bridges.imports` | Bounded contexts cuyos módulos importa el módulo de bridges. |
| `bridges.providers` | Cada uno `{ name, token: { name, from }, adapter?: { name, from } }`. `name` es el nombre base de `src/@bridges/providers/<name>.bridge.ts`. |
| `queues` | Nombres base de archivo bajo `src/@config/bullmq/` que exporta el barrel de colas. |

La validación falla, nombrando el manifiesto y el campo, cuando un bounded context de `modules` o `aggregates` no es propiedad del paquete, una clave de `relations` no es la clave de esquema de un agregado declarado, un bounded context de `bridges.imports` no es propiedad ni del paquete ni de sus `requires` transitivos, un archivo de provider o de cola no está entre los `paths`, o un `adapter.from` o `token.from` termina en el barrel equivocado.

## Claves de `frontend`

| Clave | Descripción |
| --- | --- |
| `paths` | Rutas que se copian, relativas a `frontend/`. |
| `dependencies` | Dependencias npm, fijadas a versiones exactas. |
| `routes` | Bounded contexts cuya ruta lazy registran las rutas de administración. |
| `navigation` | Por sección de la barra lateral, `navMain` o `projects`, los bounded contexts cuya navegación extiende esa sección. Cada uno debe estar también en `routes`. |
| `widgets` | Bounded contexts cuyos `<camel(bc)>WidgetProviders` agrega el agregador de providers de widgets. |
| `bindings` | Enlaces de puertos, cada uno `{ token: { name, from }, adapter: { name, from } }`. El `token.from` debe empezar por `@aurora`. Dos manifiestos de un mismo conjunto no pueden enlazar el mismo token. |

Un bounded context de `routes`, `navigation` o `widgets` debe tener su `src/app/domains/admin/apps/<bc>` entre los `paths` del frontend.

## Propiedad de las rutas

Un manifiesto declara rutas de copia solo dentro de los bounded contexts que posee, o dentro de zonas compartidas como `@config` y `assets`. Un paquete posee los bounded contexts nombrados por sus rutas `@api/<bc>` y `@app/<bc>`, y un bounded context pertenece como máximo a un manifiesto. Una ruta dentro del subárbol de otro bounded context se rechaza.

## Ejemplo

```yaml
# blueprint/packages/queue-manager.yaml
name: queue-manager
label: Queue Manager
backend:
  modules: [queue-manager]
  aggregates:
    queue-manager: [queue-load-snapshot]
  queues: [queue-manager-queue.constants]
  paths:
    - src/@api/queue-manager
    - src/@app/queue-manager
    - src/@config/bullmq/queue-manager-queue.constants.ts
    - test/acceptance/queue-manager
  dependencies:
    '@nestjs/bullmq': 12.0.0
    bullmq: 6.5.1
    '@bull-board/api': 9.9.0
    ioredis: 5.10.1
frontend:
  routes: [queue-manager]
  navigation: { navMain: [queue-manager] }
  widgets: [queue-manager]
  paths:
    - src/app/domains/admin/apps/queue-manager
    - public/i18n/queue-manager
```

## El lockfile

`aurora.lock.yaml`, en la raíz del proyecto, tiene dos claves obligatorias, `cliVersion` (la versión de la CLI que renderizó la punta de `aurora/scaffold`) y `packages` (los paquetes instalados, sin duplicados y ordenados), y dos opcionales: `mobile` (la [aplicación móvil](../../concepts/mobile/mobile-application/) del proyecto) y `pipeline` (el conjunto de pipeline de despliegue que instaló el proyecto, como `<plataforma-ci>/<plataforma-alojamiento>`, por ejemplo `github/coolify`). Cualquier otra clave es un error. Cada entrada de `packages` es un nombre simple (un paquete `framework` que incluye la CLI) o un objeto `{ name, source }` (una `framework-solution`, donde `source` es la URL de su repositorio):

```yaml
cliVersion: 3.2.0
packages:
  - identity
  - name: business-partner-portal
    source: <repository-url>
pipeline: github/coolify
mobile:
  id: com.aurora.orion
  name: Orion
```

`pipeline` no aparece cuando el proyecto no tiene un conjunto de pipeline, y la CLI nunca lo deduce de los archivos del proyecto. Lo escribe `catalyst pipeline`; `catalyst add` y `catalyst upgrade` renderizan los archivos del conjunto declarado. Un valor que no sean dos segmentos no vacíos separados por una barra es un error.

`mobile` solo aparece si el proyecto se creó con `catalyst new --mobile`. Sus dos claves son obligatorias:

- `id`: el identificador de la aplicación en Android y en iOS. Dos o más segmentos separados por puntos; cada uno empieza por una letra y solo contiene letras y dígitos.
- `name`: el nombre que muestra el dispositivo, en una sola línea.

`catalyst add`, `catalyst upgrade` y `catalyst pipeline` renderizan `mobile/` con estos valores. Sin el campo no renderizan ningún archivo móvil, y la CLI nunca lo deduce de los archivos del proyecto.

`catalyst add <package> --from <repository-url>` escribe la forma de objeto. `catalyst add` y `catalyst upgrade` descargan cada entrada `source` en la etiqueta igual a la versión de la CLI. Por cada una, el renderizado escribe además su manifiesto en `blueprint/packages/<package>.yaml` del proyecto: no lo edites.

## Catálogo de paquetes

Todos los paquetes son `framework` y se distribuyen en la CLI, salvo `business-partner-portal`, que es una `framework-solution`: instálala con `catalyst add business-partner-portal --from <repository-url>`.

| Paquete | Etiqueta | Tipo | Requiere |
| --- | --- | --- | --- |
| `automation` | Automation | `framework` | `identity` |
| `business-partner-portal` | Business Partner Portal | `framework-solution` | `identity`, `queue-manager`, `common`, `storage-account`, `automation`, `fiscal`, `sap-integration` |
| `common` | Common | `framework` | `identity` |
| `dashboard` | Dashboard | `framework` | `identity` |
| `fiscal` | Fiscal | `framework` | `identity`, `common` |
| `hub` | Hub | `framework` | `identity` |
| `identity` | Identity (IAM + OAuth) | `framework` | `tools` |
| `queue-manager` | Queue Manager | `framework` | ninguno |
| `reporting` | Reporting | `framework` | `identity` |
| `sap-integration` | SAP Integration | `framework` | `identity`, `queue-manager` |
| `storage-account` | Storage Account | `framework` | `identity` |
| `tools` | Tools | `framework` | ninguno |

## Variables de entorno que escribe un paquete

La clave `env` de un manifiesto escribe cada variable en `backend/.env` con `catalyst add`, solo cuando la clave no existe. Esta tabla recoge las variables cuyo comportamiento se describe en este sitio; los ajustes del mailer de `identity` están en [Configurar la seguridad de la cuenta](../../guides/backend/configure-account-security/).

| Paquete | Variable | Por defecto | Efecto |
| --- | --- | --- | --- |
| `identity` | `OAUTH_STRATEGY` | `local-provider` | Quién emite los tokens: consulta [Estrategias de autenticación](../../concepts/backend/authentication-strategies/). |
| `identity` | `OAUTH_APPLICATION_CODE` | `aurora` | Código con el que el backend se identifica ante el emisor. |
| `identity` | `OAUTH_APPLICATION_SECRET` | ninguno (`null`) | Secreto de esa aplicación. En modo `local-provider`, el arranque falla sin él. |
| `identity` | `APP_CORS_ORIGIN` | ninguno (`null`) | Orígenes, separados por comas, que pueden iniciar sesión y usar la [sesión de navegador](../../concepts/backend/browser-session/). |
| `tools` | `AUDITING_DATA_CHANGE_ENABLED` | `'true'` | Interruptor global de la [auditoría de cambios de datos](../../concepts/backend/data-change-auditing/), que se lee una sola vez al arrancar. Con `false`, ningún repositorio escribe registros de auditoría y se escribe una línea de log al arrancar. Cualquier valor distinto de `true` o `false` hace fallar el arranque. No cambia ninguna declaración `auditing` y la purga de retención sigue ejecutándose. La auditoría solo se apaga con acceso al servidor: no hay ajuste en tiempo de ejecución. |
| `tools` | `AUDITING_HTTP_COMMUNICATION_ENABLED` | `'true'` | Interruptor global de la [monitorización de comunicaciones HTTP](../../concepts/backend/http-communication-monitoring/), que se lee una sola vez al arrancar. Ausente o `true` registra las llamadas de las integraciones declaradas. Con `false` se enlaza un monitor que hace la llamada real y no registra nada, y se escribe un aviso en el log al arrancar. Cualquier otro valor aborta el arranque nombrando la variable. No afecta a `AUDITING_DATA_CHANGE_ENABLED` y la purga de retención sigue ejecutándose. |
| `tools` | `ANTHROPIC_API_KEY` | ninguno (`null`) | Credencial del proveedor `anthropic` de los [agentes de IA](../../concepts/backend/ai-agents/), que se lee en cada llamada. Sin ella la aplicación arranca, los agentes que usan el proveedor aparecen en `ERROR` y sus llamadas fallan. |
| `tools` | `TOOLS_ASSISTANT_LOCAL_MODEL_URL` | ninguno (`null`) | URL del servidor del proveedor `openai-compatible`, que usan todos los agentes cuya versión lo nombra. Se lee en cada llamada. |

:::caution[Variables de auditoría renombradas]
`AUDITING_ENABLED` ahora es `AUDITING_DATA_CHANGE_ENABLED`, y `HTTP_MONITORING_ENABLED` ahora es `AUDITING_HTTP_COMMUNICATION_ENABLED`. El backend no lee los nombres antiguos, así que una clave antigua con `false` no tiene efecto: su registro vuelve a escribirse, sin ningún error. Renombra las dos claves, con su valor, en el `.env` de cada entorno, en el mismo despliegue que la versión nueva. En el `.env` local, renómbralas antes de `catalyst upgrade`, que escribe una clave ausente con su valor por defecto.
:::

## Relacionado

- [Concepto: Paquetes instalables y actualizaciones del scaffold](../../concepts/workflow/installable-packages/)
- [Guía: Instalar y actualizar paquetes](../../guides/workflow/install-and-upgrade-packages/)
