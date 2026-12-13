---
title: Catálogo de procesos
description: Cómo cada bounded context declara sus procesos de negocio en processes.yaml como caminos ordenados sobre acciones guiadas, en qué se diferencia de las reglas, las especificaciones y el manual, y cómo se valida el catálogo.
---

## Por qué existe

Un PRD describe los flujos que un producto debería soportar, pero nadie lo mantiene una vez que el código se entrega. Una especificación describe una capacidad, mientras que un proceso de negocio cruza varias pantallas: para planificar una campaña, el usuario la crea en una pantalla y asigna sus líneas en otra. Las reglas de negocio enuncian leyes, y el manual explica los clics. Nada era dueño de la pregunta "qué objetivos permite alcanzar este bounded context a un usuario, sobre qué pantallas y en qué orden".

El catálogo de procesos es ese dueño. Es un archivo breve y validado por bounded context que nombra los objetivos y las acciones guiadas que conducen a ellos, y nada más.

## Cómo funciona

### Qué es un proceso

Un **proceso** es el conjunto ordenado de acciones que lleva al negocio a un estado con valor propio, por ejemplo dar acceso a una persona: opcionalmente preparar un rol, opcionalmente crear un tenant y, por último, crear la cuenta. Una **acción** es una operación del sistema y solo tiene valor como parte de un proceso.

Lo que separa un proceso de una acción es el fin de negocio, no el número de pantallas. Un estado es un fin de negocio cuando supera tres pruebas:

- Se lee como un estado alcanzado ("un proveedor queda dado de alta"), no como una actividad ("rellenar la ficha del proveedor").
- Alguien del negocio lo pide por su nombre, sin nombrar pantallas ni botones.
- El trabajo puede detenerse ahí: no hace falta ninguna acción más para recoger el valor. Un rol sin cuenta no pasa la prueba, porque solo sirve a la siguiente acción.

El trabajo que el sistema hace sin una persona no es un paso. Si tiene una parte humana (alguien lo configura, lo supervisa o recibe su resultado), entra por esa parte. Si solo cambia datos que el usuario ve, es una frase en un capítulo del manual. Si no tiene efecto visible, no está en el catálogo.

### El archivo

`blueprint/<bc>/processes.yaml` tiene una única clave de primer nivel, `processes`. Cada proceso tiene exactamente cinco claves, y cada paso tiene `action` y, opcionalmente, `optional: true`.

```yaml
processes:
  - id: grant-access
    goal: Una persona entra en la aplicación y solo ve lo que su rol permite.
    steps:
      - { action: create-role, optional: true }
      - { action: create-tenant, optional: true }
      - { action: create-account }
    rules: [BR-IAM-ROLE-004, BR-IAM-ACCOUNT-007]
    status: active
```

- `id` es kebab-case en inglés, único dentro del bounded context y citado desde fuera como `<bc>.<id>`. Nunca cambia, y el id de un proceso retirado no se reutiliza.
- `goal` es una frase en español, el idioma de las reglas de negocio. Los identificadores siguen en inglés y el contenido en español a propósito.
- `steps` es una lista ordenada no vacía. `action` es el id en kebab-case de una [acción guiada](../../frontend/guided-actions/) declarada en `blueprint/<bc>/actions.yaml` del mismo bounded context. Un paso no lleva verbo propio: que abra una pantalla o cree un registro lo dice el `kind` de esa acción, y su pantalla es la `route` de la acción. Un paso que aún no tiene acción se redacta declarando una acción `open` en `actions.yaml`, con una etiqueta para cada idioma del manual. Una acción de otro bounded context, donde se ve el resultado, se narra en el manual y nunca se declara como paso.
- `rules` lista los ids de las reglas de negocio que limitan el camino, posiblemente ninguna.
- `status` es `planned` (decidido en un PRD, sin entregar), `active` (entregado, narrado por el manual) o `retired` (ya no existe, se conserva para que su id no se reutilice).

### Un dueño por pregunta

| Pregunta | Dueño |
| --- | --- |
| Qué objetivos existen, mediante qué acciones, en qué orden | `processes.yaml` |
| Cómo lo hace el usuario: campos, botones, capturas | El manual |
| Una ley que lo limita: una condición, un límite, una cascada | Una regla de negocio |
| Por qué el código tiene esta forma | `CONTEXT.md`, solo prosa para desarrolladores |

Un proceso cita reglas por id, y una regla nunca cita un proceso, porque las referencias en ambos sentidos se desincronizan. Una frase que empieza por "si", "no puede", "solo cuando" o "como máximo" es una regla, nunca una rama del proceso.

### Validación

`pnpm processes:validate` comprueba el esquema, que los ids sean únicos, que cada paso de un proceso `active` nombre una acción declarada en `actions.yaml` y que cada id de regla citado exista en el índice de reglas de negocio. Un proceso `active` no puede citar una regla derogada. A un proceso `planned` o `retired` le basta con un id en kebab-case en cada paso, porque una acción exige que su pantalla exista y un proceso `planned` se adelanta a ella. Un paso que todavía usa `screen` falla con un error que nombra su sustituto.

El validador no comprueba la navegación. `pnpm manual:compile` comprueba la `route` de cada acción contra el árbol de navegación.

El manual cierra el círculo. Cada proceso `active` debe estar narrado por exactamente una sección del manual por idioma, marcada con `<!-- process: <id> -->`, y `pnpm manual:compile` falla si no es así. La sección va en el capítulo cuya ruta es la de la acción del primer paso obligatorio del proceso. Consulta [El manual de usuario integrado](../../frontend/in-app-user-manual/).

## Cuándo aplica

- Un diff añade o elimina una pantalla o una acción guiada que cruza un camino de usuario, cambia el orden en que se llega a sus acciones, o vuelve un paso opcional u obligatorio: el catálogo cambia.
- Un diff cambia una etiqueta, una columna, un mensaje de validación o el comportamiento dentro de una pantalla sin cambiar el camino: no cambia.
- Un PRD introduce un flujo: entra como proceso `planned` y pasa a `active` en la pull request que lo entrega.

## Compromisos y límites

- El catálogo contiene solo identificadores. Su narrativa vive en el manual, y la prosa para desarrolladores en `CONTEXT.md`.
- No existe un estado `proposed`: la aprobación es la pull request que cambia el archivo.
- El catálogo no es una entrada del asistente de ayuda, que lee el manual.
- No merece la pena listar un proceso antes de que exista, o esté decidido, un fin de negocio. No listes de antemano todos los flujos imaginables.

## Relacionado

- [Guía: Mantener el catálogo de procesos](../../../guides/workflow/maintain-processes/)
- [Sistema de business rules](../business-rules-overview/)
- [El manual de usuario integrado](../../frontend/in-app-user-manual/)
