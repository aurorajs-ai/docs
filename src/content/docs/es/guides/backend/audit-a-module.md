---
title: Audita un módulo
description: Declara el bloque auditing en un módulo o en un pivote, oculta sus columnas sensibles, regenera, concede el acceso de lectura y migra un proyecto que aún usa hasAuditing.
---

## Objetivo

Registrar cada escritura de una entidad en el log de cambios de datos, con las columnas sensibles ocultas, y migrar un módulo que aún declara `hasAuditing`.

## Antes de empezar

- Tu proyecto usa `@aurorajs.dev/core-back` 7.0.0 y `catalyst-cli` 7.0.0 o posterior, y tiene el paquete `tools`, que incluye el bounded context `auditing`.
- Lee [Auditoría de cambios de datos](../../../concepts/backend/data-change-auditing/) para saber qué guarda un registro y por qué la escritura y su registro comparten transacción.

## Pasos

1. **Declara el bloque en el YAML del módulo.** `isActive` es la única clave obligatoria.

   ```yaml
   # blueprint/clinic/patient.module.yaml
   auditing:
     isActive: true
     excludedFields: [diagnosis]   # nunca aparece en el registro
     maskedFields: [insuranceNumber] # aparece como "[masked]" cuando cambia
   ```

   Las propiedades de tipo `secret`, `password` o `encrypted` se enmascaran siempre: no las listes. Lista las columnas que guardan un secreto en un tipo simple, como `varchar`.

2. **Audita un enlace many-to-many cuando necesites su historial.** El pivote declara su propio bloque, y la declaración del módulo padre no dice nada sobre él:

   ```yaml
   aggregateProperties:
     - name: roles
       type: relationship
       relationship:
         type: many-to-many
         pivot:
           moduleName: patient-role
           auditing:
             isActive: true
   ```

   El repositorio padre registra entonces cada enlace que inserta o elimina como un registro `BULK_CREATED` o `BULK_DELETED` del agregado del pivote.

3. **Regenera el módulo.**

   ```bash
   catalyst generate back module --name=clinic/patient --force
   ```

   El repositorio ahora inyecta `AuditingWriter` y lleva las listas. Si un repositorio editado a mano produce un `.origin`, acepta los fragmentos sobre el writer y la declaración de auditoría y deja el resto. Consulta [Scaffolding de un módulo](../../../concepts/backend/module-scaffolding/#lockfile-y-archivos-origin).

4. **Abre un contexto en cada escritor de arranque.** Un seeder o un hook `onApplicationBootstrap` que escribe la entidad se ejecuta sin contexto de petición, así que envuélvelo:

   ```ts
   await RequestContext.run(
     { correlationId: randomUUID(), actor: { kind: 'system', id: 'clinic.seeder' }, impersonatedBy: null, tenants: [] },
     () => this.repository.insert(rows),
   );
   ```

   Las peticiones, los workers de colas y los métodos `@Cron` con `@WithSystemContext` no necesitan nada. Consulta [Lleva el contexto de petición al trabajo en segundo plano](../carry-the-request-context-into-background-work/).

5. **Concede el permiso de lectura.** Los registros se leen a través de `auditing/data-change` con el permiso `auditing.dataChange.get`, sembrado para los administradores. Dáselo a cualquier otro rol que deba ver el log.

### Migra un módulo que declara `hasAuditing`

1. **Actualiza** `@aurorajs.dev/core-back` y la CLI a la 7.0.0.
2. **Sustituye la clave.** `catalyst generate` ahora falla con `hasAuditing` y nombra el módulo y el reemplazo:

   | Antes | Después |
   | --- | --- |
   | `hasAuditing: true` | `auditing:` con `isActive: true` |
   | `hasAuditing: false` | elimina la clave |

   Haz lo mismo en cada bloque `pivot`. Añade `excludedFields` y `maskedFields` donde una columna no deba llegar al log.
3. **Regenera** cada módulo que hayas cambiado, como en el paso 3.
4. **Corrige los errores de compilación.** `@Auditing()`, `AuditingMeta`, `AuditingAccount`, `RepositoryOptions.auditing` y `AuditingRunner` ya no existen. Elimina cada `repositoryOptions: { auditing }` que pase tu código; el verificador de tipos los lista. Un enlace propio de `AuditingRunner` pasa a ser el enlace generado de `AuditingWriter`, y nada sustituye al antiguo no-op.
5. **Aplica la migración.** La versión añade la tabla `auditing_data_change`; asegúrate de aplicar la migración que la crea, como en [Gestionar migraciones de esquema](../manage-schema-migrations/).

## Comprueba que funciona

- Actualiza una fila auditada a través de la API y abre el listado de cambios de datos en la aplicación de administración: un registro `UPDATED`, con el valor anterior y el nuevo de las columnas cambiadas, tu cuenta como actor y el `correlationId` de la petición.
- Haz fallar la escritura después del update dentro de una transacción que controles: no existe ningún registro.
- Una columna de `maskedFields` muestra `[masked]`; una de `excludedFields` no aparece.

## Solución de problemas

**`declares the legacy "hasAuditing" key`.** Sustituye la clave como indica la tabla de migración.

**`lists "<name>" in "auditing.maskedFields", but ...`.** Cada nombre debe ser una propiedad de la misma definición que corresponda a una columna. Una relación, un nombre desconocido o un nombre en las dos listas detiene la generación antes de escribir ningún archivo.

**`RequestContextNotOpenError` al arrancar la app.** Un seeder o un hook de arranque escribe una entidad auditada sin contexto. Envuélvelo como en el paso 4.

**No se registra nada.** Busca en el log de arranque la línea que dice que la auditoría de cambios de datos está desactivada: `AUDITING_DATA_CHANGE_ENABLED=false` la apaga en todos los repositorios. Consulta la [referencia del manifiesto de paquete](../../../reference/package-manifest/#variables-de-entorno-que-escribe-un-paquete).

**El editor marca la clave `auditing`.** El bloque `auditing` pertenece a la gramática de módulo `aurora-3.0.json`. Hasta que se fusione la pull request de SchemaStore que la publica, los editores que leen el esquema de SchemaStore validan contra la versión anterior; la generación no depende de eso.

## Relacionado

- [Concepto: Auditoría de cambios de datos](../../../concepts/backend/data-change-auditing/)
- [Referencia: Claves del YAML de módulo](../../../reference/module-yaml/#el-bloque-auditing)
- [Guía: Lleva el contexto de petición al trabajo en segundo plano](../carry-the-request-context-into-background-work/)
