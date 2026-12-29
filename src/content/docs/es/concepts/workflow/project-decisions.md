---
title: Decisiones del proyecto
description: Cómo guarda un proyecto Catalyst un acuerdo que vale para más de una tarea, cómo lo usa el asistente antes de preguntarte y en qué se diferencia una decisión de una regla de negocio y de una regla de harness.
---

## Por qué existe

Al preparar una tarea, el equipo acuerda algo: los importes se guardan en la divisa del documento, porque el proveedor reclama en ella. Dos semanas después, otra tarea necesita la misma respuesta. Si el acuerdo se quedó en una conversación, el asistente vuelve a preguntar, y otra persona puede responderle algo distinto.

Una **decisión del proyecto** es ese acuerdo, escrito una vez y con su porqué. El asistente lee las decisiones aceptadas antes de preguntarte nada sobre una tarea, así que lo que el equipo ya resolvió no se vuelve a discutir.

## Cómo funciona

**Dónde vive.** Cada decisión es un fichero de `.backlog/decisions/` y se gestiona con el comando `backlog`. Tiene un título, un contexto con el porqué, la decisión en sí y un estado.

**Consulta.** Antes de preguntarte por una tarea, el asistente lee los títulos de todas las decisiones aceptadas, abre las relacionadas, las aplica y te dice cuál aplicó. Elige por el significado, no porque coincidan las palabras: una decisión sobre la «divisa» también sirve para una petición sobre la «moneda». Al crear una tarea enlaza las decisiones que le afectan, y quien la trabaja las lee antes de diseñar.

**Aceptación.** Si una respuesta tuya sirve para otras tareas, el asistente te propone guardarla como decisión. Solo queda aceptada cuando dices que sí a esa decisión. Una decisión propuesta no resuelve nada: el asistente sigue preguntando. Un worker, la sesión que el despachador ejecuta sin nadie delante, nunca crea una. Solo puede sugerir un título en su pregunta.

**Reparto.** La sincronización del tablero sube las decisiones junto con las tareas, y los demás clones las reciben en su siguiente pasada.

## Decisión, regla de negocio o regla de harness

| | Decisión del proyecto | Regla de negocio | Regla de harness |
| --- | --- | --- | --- |
| **Responde a** | ¿Qué acordamos y por qué? | ¿Qué cumple siempre el sistema para el negocio? | ¿Cómo se construye el código de este proyecto? |
| **Momento** | Antes de construir | Después: el código ya la cumple | Mientras se escribe cualquier código |
| **Ejemplo** | «Los importes se guardan en la divisa del documento, porque el proveedor reclama en ella» | «Una factura en otra divisa guarda el importe original y el cambio aplicado» | «El código entre bounded contexts vive en `@bridges/`» |
| **Cómo cambia** | Una persona la acepta o la sustituye por otra | Se deroga y se crea otra | Igual, en un cambio propio |
| **Dónde vive** | `.backlog/decisions/` | `blueprint/<bc>/business-rules/` | `blueprint/harness-rules/` y `blueprint/<bc>/harness-rules/` |

Para elegir, responde en este orden:

1. ¿Solo afecta a una tarea? Es una pregunta de esa tarea, con su respuesta.
2. ¿El código ya lo cumple y una persona del negocio lo reconocería? Es una regla de negocio.
3. ¿Limita cómo se escribe el código, sea cual sea la función? Es una regla de harness.
4. ¿Es un acuerdo, con su porqué, que guía trabajo futuro? Es una decisión.

Un mismo acuerdo puede dar primero una decisión y después una regla. La decisión guarda el porqué. Cuando el código ya la cumple, la regla de negocio guarda el invariante y sus casos, y nombra la decisión en su campo `Origen` en lugar de copiarla.

## Cuándo te afecta

- Respondes algo que la siguiente tarea volvería a preguntar.
- El asistente te dice que aplicó una decisión, o que tu petición contradice una.
- Quieres saber por qué existe una regla de negocio y su `Origen` nombra una decisión.

## Contrapartidas y límites

- **Aceptar una decisión no cambia una regla.** Si contradice una regla de negocio activa, la regla sigue en vigor hasta que la sustituye la tarea que aplica la decisión en el código. Una regla de harness se deroga antes, en un cambio de arquitectura propio.
- **Leer las decisiones es una instrucción para el asistente.** Ninguna comprobación del código lo exige.
- **Lo primero que se lee es el título.** Si no recoge el acuerdo completo, la decisión puede pasar desapercibida.
- **Dos clones pueden crear el mismo identificador** si cada uno guarda una decisión antes de recibir la del otro.

## Relacionado

- [Guía: Guardar una decisión del proyecto](../../../guides/workflow/record-a-project-decision/)
- [Sistema de business rules](../business-rules-overview/)
- [Los cuatro artefactos de gobernanza](../governance-artifacts/)
- [El tablero con varios desarrolladores](../multi-developer-board/)
