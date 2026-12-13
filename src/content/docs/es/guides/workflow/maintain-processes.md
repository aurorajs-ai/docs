---
title: Mantener el catálogo de procesos
description: Inicia el catálogo de procesos de un bounded context, añade o cambia un proceso, márcalo en el manual y valida el resultado con los comandos y scripts que incluye el proyecto.
---

## Objetivo

Mantener `blueprint/<bc>/processes.yaml` fiel a lo que el bounded context permite hacer a un usuario, y lograr que el manual narre todos los procesos activos.

## Antes de empezar

- Sabes qué es un proceso y en qué se diferencia de una regla y de un capítulo del manual. Lee primero [Catálogo de procesos](../../../concepts/workflow/process-catalog/).
- Cada paso del proceso tiene una acción guiada en `blueprint/<bc>/actions.yaml` del bounded context (consulta [Acciones guiadas](../../../concepts/frontend/guided-actions/)). A un proceso `planned` solo le hacen falta los ids.
- Las reglas de negocio que cita un proceso existen en el índice de reglas. Un proceso nunca cita una regla derogada.

## Pasos

1. **Inicia un bounded context que no tiene catálogo.** En Claude Code, ejecuta `/processes:document <bc>`. Lee el árbol de navegación, las acciones guiadas, los capítulos del manual, los PRD del dossier, `CONTEXT.md` y las reglas de negocio, redacta el catálogo y migra la prosa de flujos de `CONTEXT.md`. Una ejecución por bounded context, una pull request por bounded context.

2. **Añade o cambia un proceso a mano.** Edita `blueprint/<bc>/processes.yaml`:

   ```yaml
   processes:
     - id: grant-access
       goal: Una persona entra en la aplicación y solo ve lo que su rol permite.
       steps:
         - { action: create-role, optional: true }
         - { action: create-account }
       rules: [BR-IAM-ROLE-004]
       status: planned
   ```

   Usa un `id` en inglés con kebab-case, un `goal` de una frase en español, pasos ordenados, cada uno con el id en kebab-case de una acción del mismo bounded context, y solo los ids de reglas que limitan el camino. Una condición o una rama va en una regla, nunca en un paso. Si un paso aún no tiene acción, declara una acción `open` para su pantalla en `blueprint/<bc>/actions.yaml`, con una `label` para cada idioma del manual:

   ```yaml
   - id: open-tax
     route: /fiscal/tax
     kind: open
     label: { es: Abrir los impuestos, en: Open the taxes }
   ```

3. **Pasa un proceso a `active` cuando se entregue.** En la pull request que lo entrega, cambia `status` a `active` y añade el marcador al manual, en el mismo cambio:

   ```markdown
   ## Dar acceso a una persona

   <!-- process: grant-access -->
   ```

   El marcador va en el H2 del capítulo cuya ruta es la de la acción del primer paso obligatorio del proceso, en cada idioma que documente el bounded context. Consulta [Escribir un capítulo del manual](../../frontend/write-a-manual-chapter/).

4. **Retira un proceso en lugar de borrarlo.** Establece `status: retired` y conserva la entrada para que su id no se reutilice. Un proceso retirado no debe tener marcador en el manual.

5. **Valida.** Desde la raíz del proyecto:

   ```bash
   pnpm processes:validate
   pnpm manual:compile
   ```

6. **Comprueba un cambio contra el catálogo.** En Claude Code, `/processes:check` valida el árbol de trabajo, `/processes:check --branch <name>` una rama contra `main` y `/processes:check --pr <number>` una pull request. Informa `sin cambios` o los ids que actualizó.

## Verifica que funciona

- `pnpm processes:validate` y `pnpm manual:compile` pasan los dos.
- Cada proceso `active` tiene exactamente un marcador por idioma de su bounded context.
- Un bounded context con procesos activos y sin carpeta de manual solo produce un aviso, que lista esos procesos.

## Solución de problemas

- **Se informa de un paso desconocido.** Cada paso de un proceso `active` debe nombrar una acción declarada en `actions.yaml` del mismo bounded context. Corrige el id, declara la acción o mantén el proceso en `planned`.
- **Se rechaza un paso porque usa `screen`.** Un paso es `{ action: <id> }`. Sustituye `screen: <bc>.<module>` por el id de una acción de esa pantalla (declara una acción `open` si no existe ninguna) y vuelve a ejecutar `pnpm processes:validate`.
- **Se informa de un id de regla desconocido o derogado.** El id debe existir en el índice de reglas de negocio, y un proceso `active` no puede citar una regla derogada.
- **La compilación informa de un marcador ausente o sobrante.** Cada proceso `active` necesita un marcador por idioma, y un marcador solo puede nombrar un proceso `active` del catálogo.
- **Se rechaza una clave.** El esquema solo admite `id`, `goal`, `steps`, `rules` y `status`, y `action` y `optional` en un paso.

## Relacionado

- [Concepto: Catálogo de procesos](../../../concepts/workflow/process-catalog/)
- [Guía: Mantener el catálogo de business rules](../maintain-business-rules/)
