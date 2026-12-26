---
title: Auditoría de cambios de datos
description: Cómo una entidad auditada registra quién cambió qué, cuándo, antes y después, en la misma transacción que el cambio, qué se oculta del registro, cuánto tiempo se conserva y cómo lo desactiva un operador.
---

## Por qué existe

Algunas instalaciones tienen que poder responder «¿quién cambió esta fila, cuándo, y qué decía antes?». Una traza de auditoría que no responde con fiabilidad es peor que ninguna: un registro escrito después del cambio y fuera de su transacción puede sobrevivir a un rollback, o perderse en silencio si falla la segunda escritura.

Catalyst audita en el repositorio. Declaras en el YAML del módulo que una entidad está auditada, y desde ese momento cada escritura a través de su repositorio deja un registro por fila afectada, en la **misma transacción de base de datos** que la escritura: o se confirman las dos, o se deshacen las dos. Da igual quién escriba (una llamada a la API, un servicio interno, un job, un seeder), y ningún llamante decide en cada llamada si se audita.

Esto sustituye al antiguo flag `hasAuditing: true`, que prometía una traza y no escribía nada. Llegó como cambio incompatible en `@aurorajs.dev/core-back` 7.0.0 y en `catalyst-cli` 7.0.0.

## Cómo funciona

### El YAML es el único disparador

Un módulo, o un pivote many-to-many, se activa con un bloque `auditing`. La clave está en [Claves del YAML de módulo](../../../reference/module-yaml/#el-bloque-auditing). El repositorio generado lleva esa declaración e inyecta el puerto `AuditingWriter` solo cuando `isActive` vale `true`. Nada de lo que el llamante pase en las opciones de escritura activa o desactiva la auditoría, y el decorador de parámetro `@Auditing()` ya no existe.

### Una transacción para la escritura y su registro

Una escritura auditada pasa por un helper de la clase base del repositorio:

- Si el llamante ya pasó una transacción, el helper se une a ella. Un fallo de auditoría aborta entonces toda la unidad, porque el llamante no puede tragárselo.
- Si no, el helper abre una que envuelve la lectura previa, la escritura, las escrituras de enlaces many-to-many y la inserción del registro.

Un repositorio que no está auditado conserva su camino anterior, sin transacción añadida. Una escritura auditada cuesta una inserción más (todos los registros de una escritura masiva van en una sola sentencia) y la lectura previa que necesita un update o un delete para conocer los valores anteriores.

El puerto es `AuditingWriter`, una clase abstracta de `@aurorajs.dev/core-back`. El agente construye los registros (delta, exclusiones, enmascarado, identidad) y el writer solo los inserta, de modo que una segunda implementación del puerto no puede saltarse el enmascarado. El proyecto enlaza el writer en `@bridges/auditing`; un proyecto que instala un módulo auditado sin el bounded context `auditing` falla al arrancar nombrando el provider que falta.

### Quién hizo el cambio

El actor, el suplantador, los tenants y el id de correlación salen del [contexto de petición](../request-context/), nunca de las opciones de escritura:

| Columna del registro | Origen |
| --- | --- |
| `actorKind` (`ACCOUNT`, `SYSTEM`, `ANONYMOUS`) y `actorId` | `RequestContext.actor`. Ambas son null cuando el contexto no tiene actor. |
| `impersonatedBy` | `RequestContext.impersonatedBy`: durante una [suplantación](../account-impersonation/), el operador que hay detrás del actor. |
| `tenantIds` | `RequestContext.tenants`; una lista vacía, nunca null, para un actor de sistema. |
| `correlationId` | `RequestContext.correlationId`: une el registro con el log de la petición o del job. |

Una escritura de una entidad auditada **fuera de un contexto abierto falla** con `RequestContextNotOpenError` antes de escribir nada. Las peticiones HTTP, los workers de colas y los métodos programados ya se ejecutan dentro de un contexto. Los seeders y los escritores de `onApplicationBootstrap` de entidades auditadas abren antes un contexto de sistema; consulta [Lleva el contexto de petición al trabajo en segundo plano](../../../guides/backend/carry-the-request-context-into-background-work/).

### Qué guarda un registro

Un registro por fila afectada. `auditableId` es el `id` de la fila, y solo es null en un pivote de clave compuesta, cuyas claves aparecen en los valores.

| Evento | `oldValue` | `newValue` |
| --- | --- | --- |
| `CREATED`, `BULK_CREATED` | null | la fila completa |
| `UPDATED`, `BULK_UPDATED` | las columnas que cambiaron | las columnas que cambiaron |
| `DELETED`, `BULK_DELETED` | la fila completa | null |
| `UPSERTED` | null (un upsert no hace lectura previa) | la fila resultante |

El delta es por columna: una columna cuyo valor difiere aparece **entera** en los dos lados, porque un fragmento de una columna `jsonb` ni se puede enmascarar por columna ni lo puede leer una persona. Un update cuyo delta queda vacío tras las exclusiones no escribe nada. Una inserción masiva o un upsert con objetivo de conflicto registra solo las filas que de verdad insertó o cambió, así que repetir el mismo seed en cada arranque no escribe registros.

El registro no guarda cuerpo de la petición, ip, user agent, params, query ni método. El mecanismo anterior los capturaba; este no.

### Qué se oculta

Las dos listas viven en el bloque `auditing` y nombran propiedades de la misma entidad:

- `excludedFields`: la columna nunca aparece en el registro, ni siquiera como cambiada.
- `maskedFields`: la columna aparece, como `"[masked]"` en los dos lados, cuando cambió. Una que no cambió no aparece.
- Las propiedades de tipo `secret`, `password` o `encrypted` se enmascaran **siempre**, digan lo que digan las listas.

El enmascarado es total. Una propiedad que guarda un secreto en un tipo simple, como la columna `value` de key-value, que contiene el texto cifrado de una fila `SECRET`, debe figurar en `maskedFields`: el framework no lo infiere.

### Leer el log

El registro vive en el agregado de solo lectura `auditing/data-change`, que sustituye al módulo `side-effect`, que nunca se usó. Sus APIs REST y GraphQL exponen solo operaciones de lectura; no existe crear, actualizar ni borrar en ninguna capa, y la aplicación de administración muestra un listado (filtrable por modelo, id de fila, evento, actor y fecha) y un detalle con los valores anterior y posterior. Leer exige el permiso `auditing.dataChange.get`, concedido solo a los administradores. Las lecturas **no** se acotan por tenant: el log es una herramienta administrativa, y una escritura de sistema no tiene tenant por el que acotar.

Un índice sobre `(modelName, auditableId, createdAt)` mantiene barato leer el historial de una fila. El bounded context `auditing` viaja dentro del paquete `tools`, así que todo proyecto con `tools` lo tiene.

### Retención

La clave de key-value `auditing.retentionDays` (`NUMBER`, sembrada con `365`) fija cuánto tiempo se conserva un registro. Un servicio programado se ejecuta una vez al día y borra definitivamente los registros caducados, en lotes de 5000 seleccionados y borrados dentro de la base de datos, una transacción por lote, bajo un advisory lock para que dos instancias nunca purguen a la vez. Un valor ausente, inactivo, no numérico o menor que 1 no borra nada y registra un aviso que nombra la clave. Un reinicio no sobrescribe el valor que un operador haya cambiado.

### El interruptor global

`AUDITING_DATA_CHANGE_ENABLED` es una variable de entorno, `true` por defecto, que se lee una sola vez al arrancar. Con `false` se enlaza un writer que no guarda nada y se escribe una línea de log que avisa de que la auditoría está apagada; cualquier valor distinto de `true` o `false` hace fallar el arranque nombrando la variable. No cambia ninguna declaración `auditing`, y la purga de retención sigue ejecutándose.

A propósito no existe un interruptor en key-value. Un administrador con permiso sobre key-value podría apagar la auditoría, cambiar datos y volver a encenderla sin dejar rastro, así que apagarla exige acceso al servidor.

## Cuándo aplica

- Un cliente necesita el historial de cambios de una entidad, con actor y valores.
- Añades una entidad con columnas sensibles y tienes que decidir qué puede mostrar el log.
- Ves `RequestContextNotOpenError` en un seeder o en un hook de arranque que escribe una entidad auditada.
- Actualizas un proyecto que usaba `hasAuditing` y `catalyst generate` rechaza la clave antigua.

## Compromisos y límites

- **Las escrituras que no pasan por el repositorio no se auditan.** El SQL en crudo, `db.execute` y los triggers de la base de datos lo esquivan; auditarlos es responsabilidad del desarrollador.
- **Toda escritura auditada abre o se une a una transacción.** El coste es un viaje a la base de datos y una fila. Con `AUDITING_DATA_CHANGE_ENABLED=false` los repositorios siguen abriéndola y haciendo la lectura previa; solo desaparece la inserción.
- **No hay rollback de cambios registrados.** La función antigua que reproducía un registro hacia atrás no forma parte de esta.
- **No hay enmascarado parcial.** Una columna se muestra o aparece como `[masked]`; no existe «últimos cuatro dígitos». La forma de lista deja sitio para añadirlo.
- **El registro es inmutable.** Ninguna API lo actualiza ni lo borra; solo la purga de retención elimina registros.
- **La actualización es incompatible.** `AuditingRunner` pasó a ser `AuditingWriter`, se eliminaron `@Auditing()`, `AuditingMeta` y `RepositoryOptions.auditing`, y la generación rechaza `hasAuditing`. Para la migración, consulta [Audita un módulo](../../../guides/backend/audit-a-module/).
- **La comunicación HTTP es un registro hermano**, que no se cubre aquí: el agregado `auditing/http-communication` guarda las llamadas salientes de las integraciones declaradas, con su propia clave de retención y su propio interruptor. Consulta [Monitorización de comunicaciones HTTP](../http-communication-monitoring/).

## Relacionado

- [Guía: Audita un módulo](../../../guides/backend/audit-a-module/)
- [Referencia: Claves del YAML de módulo](../../../reference/module-yaml/#el-bloque-auditing)
- [Referencia: Manifiesto de paquete, `AUDITING_DATA_CHANGE_ENABLED`](../../../reference/package-manifest/#variables-de-entorno-que-escribe-un-paquete)
- [Concepto: Contexto de petición](../request-context/)
- [Concepto: Scaffolding de un módulo](../module-scaffolding/)
