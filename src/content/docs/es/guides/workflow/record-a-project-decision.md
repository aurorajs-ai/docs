---
title: Guardar una decisión del proyecto
description: Convierte una respuesta o un acuerdo en una decisión del proyecto, acéptala y sustitúyela cuando el acuerdo cambie.
---

## Objetivo

Dejar un acuerdo guardado y aceptado, para que el asistente lo aplique en las siguientes tareas sin volver a preguntarte.

## Antes de empezar

- Sabes que necesitas una decisión, y no una regla de negocio o de harness. Consulta [Decisiones del proyecto](../../../concepts/workflow/project-decisions/).
- Estás en el checkout principal. Una decisión escrita en un worktree se queda en esa rama.

En una sesión puedes pedirle estos pasos al asistente: te propone la decisión y espera tu sí. Los comandos siguientes hacen lo mismo a mano.

## Pasos

1. **Lee lo que ya está aceptado.** Con `--json` aparecen todas las decisiones; la lista normal se detiene en 50.

   ```bash
   backlog decision list -s accepted --json
   ```

2. **Propón la decisión.** Escribe el acuerdo completo en el título, en una frase, y el porqué en el contexto.

   ```bash
   backlog decision create "Los importes se guardan en la divisa del documento" \
     --context "El proveedor reclama en la divisa de su documento" \
     --decision "Guardar el importe y su divisa tal como aparecen en el documento" \
     -s proposed
   ```

   Si el acuerdo es la respuesta a una pregunta de una tarea, promociona esa respuesta con el número de la pregunta. La decisión queda enlazada a la respuesta. Después añade el porqué, ya que el contexto empieza vacío:

   ```bash
   backlog task promote-answer T-42 1 --title "Los importes se guardan en la divisa del documento"
   backlog decision edit decision-7 --context "El proveedor reclama en la divisa de su documento"
   ```

3. **Acéptala.** Usa el identificador que mostró el comando anterior.

   ```bash
   backlog decision accept decision-7
   ```

4. **Sustitúyela cuando el acuerdo cambie.** No reescribas una decisión aceptada: las tareas que la enlazan perderían el acuerdo que siguieron. Este comando crea la nueva y marca la anterior como sustituida.

   ```bash
   backlog decision supersede decision-7 "Los importes se guardan en euros" \
     --context "Contabilidad cierra el mes en una sola divisa" \
     --decision "Convertir cada importe a euros al guardar el documento"
   ```

## Comprueba que funcionó

- `backlog decision list -s accepted --json` muestra el título de la decisión.
- Tras la siguiente pasada del despachador, el mismo comando la muestra en el clon de otra persona del equipo.

## Problemas frecuentes

- **El asistente pregunta algo ya decidido.** Comprueba que la decisión está aceptada, no solo propuesta, y que su título recoge el acuerdo completo.
- **La decisión contradice una regla de negocio.** Aceptarla no cambia la regla. Sustituye la regla en la tarea que aplica la decisión en el código. Consulta [Mantener el catálogo de business rules](../maintain-business-rules/).

## Relacionado

- [Concepto: Decisiones del proyecto](../../../concepts/workflow/project-decisions/)
- [Concepto: El tablero con varios desarrolladores](../../../concepts/workflow/multi-developer-board/)
