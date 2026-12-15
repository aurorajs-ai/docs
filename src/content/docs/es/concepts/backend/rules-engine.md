---
title: Motor de reglas
description: Cómo el paquete automation permite a los administradores redactar reglas de negocio como tablas de decisión sobre campos y acciones que un bounded context declara en código, y cómo se ejecuta una evaluación.
---

## Por qué existe

Algunos comportamientos del negocio cambian más rápido que las versiones: "cuando el proveedor es X y el canal está vacío, reenvía el documento a esta dirección y retenlo tres días". Fijar cada regla en el código supone un desarrollador y un despliegue por cada cambio.

El motor de reglas divide el problema. El bounded context consumidor declara en código qué se puede *comparar* (campos) y qué se puede *hacer* (acciones). Los administradores los combinan en reglas, en una tabla, sin desplegar. El motor no conoce ningún campo ni acción concretos: solo evalúa.

## Cómo funciona

### Qué declara el código y qué redacta el cliente

| Lo declara el consumidor al arrancar | Lo redacta el administrador |
| --- | --- |
| Una **entidad** (el agregado sobre el que versan las reglas) | **Tablas de decisión** y, a través de ellas, las reglas |
| Sus **campos**: código, etiqueta, tipo de valor, cómo leer el valor | Qué campos y operadores usa cada columna de condición |
| Sus **acciones**: código, etiqueta, parámetros tipados, el handler | Qué acciones ejecuta cada columna de acción |
| **Operadores** adicionales (los seis integrados vienen con el motor) | Valores de las filas, orden y activación |

El registro se ejecuta al arrancar, así que un cambio en una declaración surte efecto en el siguiente arranque. El registro **asegura** el catálogo: las filas se crean si faltan, nunca se borran, y las etiquetas que un administrador editó nunca se sobrescriben. Para un campo, una acción o un operador existentes solo resincroniza los metadatos que pertenecen al código (el tipo de valor y la marca de línea de un campo, los parámetros de una acción, el tipo y los tipos aceptados de un operador) cuando difieren. Un código que se elimina de la declaración permanece en el catálogo.

### El vocabulario tipado

Un campo declara un tipo de valor: `TEXT`, `NUMBER`, `OPTIONS`, `REFERENCE` o `BOOLEAN`. Los valores se guardan siempre como texto o como códigos, de modo que un campo `BOOLEAN` se compara como `'true'` o `'false'`. Los campos `OPTIONS` y `REFERENCE` declaran un resolvedor de opciones que responde pares `{ code, label }` para un texto de búsqueda o una lista de códigos, y nada más de lo que guarda el consumidor. El catálogo guarda solo los tipos, así que las pantallas de administración dibujan un control por campo sin leer código.

Un **campo de líneas** (`isLine`) se resuelve en la lista de posiciones de un documento, como las líneas de una factura. Una condición sobre él se cumple cuando *cualquier* posición la satisface.

Una acción declara parámetros tipados (`TEXT`, `MULTILINE_TEXT`, `NUMBER`, `OPTIONS`, `REFERENCE` o `EMAIL_LIST`, obligatorios o no). `BOOLEAN` es solo un tipo de campo.

Los operadores declaran cuántos operandos toman (`NONE`, `SINGLE` o `LIST`) y qué tipos de valor de campo aceptan. Los seis integrados son `EXISTS`, `NOT_EXISTS`, `EQUALS`, `NOT_EQUALS`, `IN` y `NOT_IN`. El guardado rechaza una columna de condición cuyo operador no acepta el tipo de su campo.

### Tablas de decisión

El cliente compone las reglas en una tabla, no una a una:

- Una **definición** pertenece a una entidad y tiene un nombre, una descripción opcional (solo documentación) y una posición entre las definiciones de la entidad.
- Sus **columnas** son de *condición* (un campo, un operador y una lista opcional de valores permitidos) o de *acción* (un tipo de acción).
- Cada **fila** tiene un indicador de activa, un indicador de *parar aquí* y un orden. Una celda es donde una fila se cruza con una columna: un valor para una condición, parámetros para una acción. Una celda ausente significa "cualquier valor" en una condición y "ninguna acción" en una acción.

Guardar una definición genera **una regla por fila**, con sus condiciones y acciones, de forma atómica. Los módulos generados de reglas, condiciones y acciones son de solo lectura en la API: las únicas puertas de escritura son guardar, reordenar y eliminar una definición. El panel para ello está escrito a mano, no generado.

### Una evaluación

El consumidor llama a `evaluate(entityType, item, options, context)` cuando su propio proceso lo decide. `context` es obligatorio y lleva `accountId`: la cuenta que causó la evaluación, o `null` cuando actuó el sistema.

1. El motor lee las reglas activas de la entidad en cada llamada. No hay caché, así que una edición se aplica en la siguiente evaluación.
2. Una llamada es un **paso** con dos fases. **Recolección**: las reglas se evalúan una a una en **prioridad** ascendente, que se deriva de la posición de la definición y después de la fila (los empates se resuelven por orden de creación). Una regla se cumple cuando se cumplen todas sus condiciones; una regla sin condiciones se cumple siempre. En esta fase no se ejecuta ninguna acción, y todas las condiciones leen los mismos hechos memorizados.
3. Una regla cumplida con la marca *parar aquí* termina la recolección: se recoge, las reglas posteriores ni se evalúan ni aparecen en el resultado, y el resultado la nombra en `stoppedAtRuleId`. Las reglas recogidas antes y la propia regla marcada siguen aplicando sus acciones.
4. **Aplicación**: las acciones de las reglas recogidas se ejecutan en el orden de las reglas y después por el orden propio de cada acción, cada una en su propio punto de guardado.
5. Antes de aplicar, el motor descarta las acciones que una exclusión declarada elimina (ver más abajo).

La ejecución es de una sola pasada: ninguna regla se evalúa dos veces y ninguna acción inicia una evaluación nueva. Las reglas se acumulan: todas las que se cumplen actúan, salvo que intervenga una marca de parada.

**Ninguna condición ve una acción del mismo paso.** Una regla que deba cumplirse según lo que escribió la acción de otra pertenece a un *paso posterior*, y un paso posterior es otra llamada a `evaluate`, que lee los efectos persistidos de la primera. Por ejemplo, un consumidor puede evaluar una tabla de identificación y después una tabla de negocio que ve el proveedor que asoció la primera.

### Excluir acciones

Dos acciones recogidas en el mismo paso pueden ser incompatibles: aprobar una factura que otra regla retiene. La declaración de la acción puede listar en `excludes` los códigos de acción que la excluyen. Cuando se recoge en el mismo paso cualquier *otra* acción de uno de esos códigos, el motor no ejecuta la acción excluida y la informa con estado `excluded` y código de error `ACTION_EXCLUDED`, con el nombre de las acciones que la excluyen y de sus reglas.

- La decisión se toma sobre lo recogido, antes de ejecutar ninguna acción: no importa el desenlace de la acción excluyente (un `APPROVE` excluido sigue excluido aunque falle el `HOLD` que lo excluye) ni la prioridad.
- `excluded` no es `failed`: la acción nunca se ejecutó y no hubo nada que deshacer.
- La exclusión mutua elimina ambas acciones.
- **El motor no infiere ninguna exclusión.** Solo se aplica lo que lista la declaración; un consumidor que no declara ninguna no obtiene ninguna. En el arranque el registrador rechaza una entrada que nombre la propia acción o un código que la entidad no ofrece (`MOVE_TO_STATE` cuenta solo en una entidad con `stateMachines`).

**Aislamiento de fallos.** Cada acción se ejecuta en su propio punto de guardado (savepoint) de la transacción de la evaluación. Una acción que falla se deshace sola y se informa como fallida; las demás acciones se ejecutan igualmente. Un código de campo, operador o acción que el catálogo conserva pero que el código en ejecución ya no registra produce un error explícito en el resultado, nunca un salto silencioso.

### El registro de decisiones

Cada llamada a `evaluate` escribe exactamente una fila del módulo de solo lectura `automation/rules-engine-decision`, dentro de la transacción de la evaluación y después de aplicar las acciones. Se escribe siempre: el motor no infiere que un consumidor no quiera registro. Si el insert falla, la evaluación falla y la transacción del consumidor se revierte.

| Columna | Qué guarda |
| --- | --- |
| `entityId`, `itemId` | La entidad y el elemento evaluados. `itemId` es una referencia blanda, sin clave foránea: el motor no conoce la tabla del consumidor. |
| `accountId` | La cuenta que causó la evaluación, tomada de `context`. |
| `contentHash` | SHA-256 de una serialización canónica de las reglas activas cargadas en la llamada. Identifica el contenido de la tabla que se usó; es la única referencia a la tabla hasta que existan las versiones. |
| `stoppedAtRuleId` | La regla en la que se cortó la recolección, si la hubo. Sin clave foránea: la regla puede borrarse más adelante. |
| `facts` | Todos los hechos resueltos en el paso, por código de campo, incluidos los que solo leyó una acción. Un hecho que se resolvió a nada se guarda como `null`; uno que falló al resolverse no aparece. |
| `rules` | Una instantánea de cada regla evaluada, se cumpliera o no: sus condiciones (operandos y desenlace) y, si se cumplió, sus acciones (parámetros, estado, salida, error). |

`facts` y `rules` son instantáneas congeladas a propósito: si un administrador edita la tabla después, la decisión conserva lo que se ejecutó. Las filas nunca se editan ni se borran, tampoco cuando el elemento se elimina después. La API generada solo expone consultas. El consumidor lee las decisiones por `entityId` e `itemId`; no necesita una traza propia.

El `contentHash` cubre lo que determina el comportamiento: los ids de las reglas, el orden de evaluación, la marca de parada y cada condición y acción. Ignora los nombres de las reglas y los ids de condiciones y acciones, que guardar una definición regenera.

### Mover elementos por una máquina de estados

Una entidad que declara `stateMachines` se adhiere a la acción integrada `MOVE_TO_STATE`. Cada enlace nombra un `field` de estado, cómo leer el id del estado almacenado y cómo escribirlo. La acción tiene un parámetro `OPTIONS` obligatorio, `stateCode`, cuyo valor es `field:code`, de modo que una entidad con dos máquinas pueda apuntar a cualquiera. Consulta la [máquina de estados](../state-machine/).

## Cuándo aplica

- Los administradores necesitan cambiar condiciones y consecuencias sin esperar a una versión.
- La misma decisión se toma a partir de varios atributos de un elemento (proveedor, importe, canal) y las combinaciones se multiplican.
- Quieres que toda decisión automática sea explicable: el resultado lista cada regla, el desenlace de cada condición y el estado de cada acción, y el motor conserva esa explicación junto con los hechos que la produjeron.

## Compromisos y límites

- Los hechos están congelados dentro de un paso. Un campo que una acción puede cambiar debería resolverse desde el estado persistido, usando las `options` que pasa el motor (llevan la transacción de la ejecución), no desde el elemento en memoria, que el motor nunca muta: eso es lo que lee un paso posterior.
- Un efecto externo irreversible (un correo, una llamada a otro sistema) no debe ejecutarse dentro de una acción: un savepoint no puede deshacerlo y la transacción del consumidor aún puede revertirse. Emítelo como evento después de confirmar la transacción. Las acciones que cambian estado siguen siendo síncronas.
- Las decisiones nunca se purgan ni se archivan. En `automation` hay una pantalla de solo lectura que las lista, con filtro por entidad y por elemento, y que abre cada decisión con sus hechos, las reglas evaluadas, sus condiciones y sus acciones. La entrada del menú exige `automation.rulesEngineDecision.access` y los datos exigen `automation.rulesEngineDecision.get`. Un consumidor también puede consultarlas por `entityId` e `itemId`.
- No hay encadenamiento dentro de un paso ni segunda pasada: una regla no puede reaccionar a una acción de la misma evaluación.
- El paquete requiere `identity` y se instala con `catalyst add automation`.

## Relacionado

- [Guía: Registrar una entidad en el motor de reglas](../../../guides/backend/register-an-entity-with-the-rules-engine/)
- [Máquina de estados configurable](../state-machine/)
- [Ports entre bounded contexts](../cross-bounded-context-ports/)
