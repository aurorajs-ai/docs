---
title: Guías
description: Recetas orientadas a tareas para quienes ya conocen lo básico de Aurora Catalyst.
---

Las guías están **orientadas a tareas**: asumen que ya entendiste los fundamentos y sólo necesitas resolver un problema concreto.

Si Aurora es nuevo para ti, empieza con los [tutoriales](../tutorials/).

## Backend

- **[Añadir un port cross-BC](./backend/add-a-cross-bc-port/)** — conecta una nueva dependencia entre bounded contexts mediante `@bridges`.
- **[Añadir un agente de IA](./backend/add-an-ai-agent/)** — declara un agente en un fichero `.agent`, llámalo, trata sus errores y sube su versión mayor.
- **[Añadir campos personalizados a un módulo](./backend/add-custom-fields-to-a-module/)** — activa los campos personalizados en tiempo de ejecución en un módulo y define el primer grupo y campo.
- **[Adoptar la máquina de estados en un módulo](./backend/adopt-the-state-machine/)** — registra una máquina al arrancar, da entrada a los elementos en el estado inicial y muévelos mediante el puerto de transición.
- **[Decoradores de field-schema](./backend/apply-field-schema-decorators/)** — valida payloads y formatea valores de retorno con `@ApplySchema`, `@Format` y `@Sanitize`.
- **[Audita un módulo](./backend/audit-a-module/)** — declara el bloque `auditing` en un módulo o pivote, oculta las columnas sensibles, concede el acceso de lectura y migra desde `hasAuditing`.
- **[Crear un cubo de informes](./backend/author-a-report-cube/)** — declara dimensiones, medidas, joins y un informe curado, y regístralo.
- **[Monitoriza una integración HTTP](./backend/monitor-an-http-integration/)** — declara una integración, crea su cliente monitorizado, agrupa llamadas bajo una clave de negocio y lee el registro.
- **[Llevar el contexto de petición al trabajo en segundo plano](./backend/carry-the-request-context-into-background-work/)** — abre o hereda el contexto en workers, productores, schedulers, crons y sockets, y léelo desde cualquier capa.
- **[Configurar la seguridad de la cuenta](./backend/configure-account-security/)** — configura el restablecimiento de contraseña y la autenticación en dos pasos TOTP de un despliegue.
- **[Declarar las colas de un bounded context](./backend/declare-bc-queues/)** — declara las colas BullMQ que posee un BC con `QueueDeclarationModule.forFeature`.
- **[Excluir APIs](./backend/exclude-generated-apis/)** — omite operaciones o archivos al regenerar un módulo.
- **[Actualizar a la sesión de navegador](./backend/upgrade-to-the-browser-session/)** — lleva un proyecto instalado a la versión en la que la aplicación web no guarda ningún token.
- **[Gestionar migraciones de esquema con drizzle-kit](./backend/manage-schema-migrations/)** — edita el YAML, genera la migración, revísala y aplícala.
- **[Componer un QueryStatement](./backend/query-with-querystatement/)** — construye cláusulas `where`, `relations` y `order` y carga relaciones de forma segura.
- **[Registrar una entidad en el motor de reglas](./backend/register-an-entity-with-the-rules-engine/)** — declara campos y acciones al arrancar y evalúa un elemento contra reglas redactadas por administradores.
- **[Registrar handlers por clave](./backend/register-and-resolve-handlers/)** — despacha a todos los handlers registrados para una clave en tiempo de ejecución.
- **[Acotar un módulo por tenant](./backend/scope-a-module-by-tenant/)** — declara `hasTenant`, elige las relaciones recorribles y verifica el aislamiento.

## Frontend

- **[Añadir filtros tipados a una lista](./frontend/add-typed-filters-to-a-list/)** — cómo una columna obtiene su filtro del tipo YAML y cómo conectar una lista escrita a mano.
- **[Configurar un módulo frontend](./frontend/configure-a-frontend-module/)** — elige el shell de detalle, los widgets, el layout del formulario y regenera.
- **[Activar el asistente en un módulo](./frontend/enable-the-assistant-on-a-module/)** — deja que el asistente de ayuda rellene el formulario de alta de un módulo.
- **[Activar la voz en el asistente](./frontend/enable-voice-in-the-assistant/)** — activa los modos de escucha y elige el perfil de voz de ElevenLabs o el local.
- **[Implementar un widget grid-elements-manager](./frontend/implement-grid-elements-manager/)** — embebe el CRUD de un módulo hijo dentro del detalle de su padre.
- **[Gestionar themes](./frontend/manage-theme-palettes/)** — usa el selector de paletas y añade una paleta desde una exportación de tweakcn.
- **[Publicar el contexto de una pantalla al asistente](./frontend/publish-screen-context-to-the-assistant/)** — haz que el asistente responda sobre el registro abierto en una pantalla escrita a mano.
- **[Pasar al facade de TanStack Table 9](./frontend/upgrade-the-table-engine/)** — regenera los módulos y mueve los imports de TanStack escritos a mano a los nombres de `@aurora`.
- **[Conectar una lista escrita a mano al estado de trabajo en la URL](./frontend/wire-a-list-to-the-url-working-state/)** — da a una tabla escrita a mano un `tableId` y guarda su búsqueda, orden, página y filtros en la URL.
- **[Escribir un capítulo del manual](./frontend/write-a-manual-chapter/)** — crea el capítulo de una pantalla, marca sus procesos, añade un recorrido y compila el manual.

## Móvil

- **[Añadir un proceso a la aplicación móvil](./mobile/add-a-mobile-process/)** — descriptor, rutas, páginas, acceso a datos y permisos de un proceso guiado.
- **[Crear un proyecto con la aplicación móvil](./mobile/create-a-project-with-the-mobile-application/)** — identificador, nombre, `catalyst new --mobile` y el primer build nativo.
- **[Ejecutar y configurar la aplicación móvil](./mobile/run-and-configure-the-mobile-application/)** — aplicación OAuth, orígenes admitidos, navegador, Android, iOS y el aspecto.

## Workflow

- **[Desplegar un proyecto en Coolify](./workflow/deploy-to-coolify/)** — desde `catalyst new` hasta un frontend y un backend en marcha en un servidor Coolify.
- **[Instalar y actualizar paquetes](./workflow/install-and-upgrade-packages/)** — `catalyst add` y `catalyst upgrade`, conflictos, migraciones y la rama de proveedor.
- **[Mantener el catálogo de business rules](./workflow/maintain-business-rules/)** — los tres flujos de autoría, los comandos y el hook de pre-commit.
- **[Mantener el catálogo de procesos](./workflow/maintain-processes/)** — inicia, edita y valida `processes.yaml` y sus marcadores del manual.
- **[Guardar una decisión del proyecto](./workflow/record-a-project-decision/)** — propón, acepta y sustituye un acuerdo que vale para más de una tarea.
- **[Incorporar a un desarrollador](./workflow/onboard-developer/)** — entrada en el roster, clave SOPS, entorno local, daemon del despachador y primera tarea, en un proyecto nuevo o existente.
