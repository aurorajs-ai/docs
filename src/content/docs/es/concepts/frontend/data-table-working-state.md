---
title: "Identidad y estado de trabajo de la data-table"
sidebar:
  order: 2
description: "Por qué toda tabla que persiste algo tiene un tableId estable, por qué una lista guarda su búsqueda, orden, página y filtros en la URL, y cómo un parser estricto mantiene esa URL segura."
---

## Por qué existe

Una lista es más que sus filas. El usuario ha escrito una búsqueda, ha elegido un orden, ha avanzado a la página 3 y ha añadido dos filtros. Si ese estado vive solo en signals del componente, salir de la ruta o recargar la página lo pierde. Si la disposición de columnas se guarda bajo una clave que incluye la URL del router, la clave cambia con el query string y con `/:id`, y dos tablas en la misma ruta colisionan.

Dos ideas resuelven ambos problemas:

- Una tabla que persiste algo tiene una **identidad estable**, el `tableId`. Nombra a la tabla, nunca el lugar donde se pinta.
- El **estado de trabajo** de una lista (búsqueda, orden, página, tamaño de página, filtros) es serializable, vive en la URL y se valida antes de que la tabla lo use.

## Cómo funciona

### Identidad

El `tableId` tiene la forma `<bc>.<module>.<variant>[.<dataKey>]`, en camelCase como los nombres de permisos (`iam.tag.list`). La variante distingue las tablas de un mismo módulo (`list`, `embed`, `viewer`). La clave de datos opcional sale de los datos, nunca de la URL, y existe para una tabla cuyas columnas dependen de un registro: el visor de informes es `reporting.report.viewer.<reportId>`, de modo que dos informes conservan disposiciones de columnas separadas.

La disposición de columnas (pinning, visibilidad, orden) se guarda por `tableId`. La URL del router no forma parte de la clave. Dónde se guarda es un puerto, `DataTableLayoutStore`, y su único adaptador la mantiene en `sessionStorage`: la disposición dura lo que la sesión de la pestaña del navegador y nunca llega al servidor. Solo la vista activa de una lista cruza sesiones (consulta [Gestor de vistas guardadas](../table-views-manager/)).

### Estado de trabajo en la URL

Solo la lista que **posee su ruta** enlaza su estado con la URL. Su resolver parsea el query string una vez, pide la primera página con ese estado y el componente arranca con sus signals ya hidratados: no hay un parpadeo de página 0 seguido de una segunda petición. A partir de ahí el componente reescribe el query string cada vez que el estado cambia. Las escrituras reemplazan la entrada del historial, así que Atrás sale de la lista en lugar de recorrer cada clic de orden.

Cuando el usuario entra en la lista sin parámetros de estado (desde el menú lateral, por ejemplo), una copia por tabla en `sessionStorage` restaura el último estado de la sesión de esta pestaña. Esa copia se guarda en su forma de URL y pasa por el mismo parser que la URL.

Una sesión nueva no tiene copia, así que una búsqueda olvidada nunca reaparece días después. Una aplicación con el paquete `tools` arranca entonces la lista desde la vista activa de la cuenta: su filtro y su orden, y sus columnas. Sin vista activa arranca desde los valores por defecto y las columnas declaradas. Cualquier parámetro de estado en la URL, como un enlace compartido, gana a ambos.

### El parser es una lista de permitidos

La URL es entrada del usuario, así que un parser puro la valida contra los metadatos de la propia tabla antes de que nada llegue a la capa de datos: solo formas de nodo conocidas, solo columnas filtrables, solo operadores permitidos para esa columna, con longitud, profundidad y número de nodos acotados. El parámetro `filter` es todo o nada. Si alguna parte es inválida, se descarta el filtro entero, porque quitar una rama de un `or` cambiaría el resultado sin avisar. Los escalares inválidos (`sort`, `page`, `size`) vuelven a su valor por defecto. En ambos casos el usuario ve un aviso y la URL se reescribe a su forma limpia.

Este parser es una capa de experiencia de usuario, no una frontera de seguridad: cualquiera puede enviar GraphQL arbitrario. Su función es no enviar nunca al backend una consulta que la interfaz de la tabla no habría podido producir, y no romper la pantalla.

## Cuándo aplica

- Añades `au-column-toggle` a cualquier tabla: exige un `tableId`.
- Abres una lista con `?search=…&sort=-issuedAt&page=2` en la URL, o compartes ese enlace.
- Una lista muestra un aviso indicando que se descartó un filtro o algunos parámetros.
- Escribes una lista a mano y quieres que se comporte como las generadas.

## Compromisos y límites

- **Las disposiciones de columnas se reinician.** Las guardadas bajo las claves anteriores, basadas en la URL del router, o en `localStorage`, no se leen; cada usuario parte de la vista activa o de las columnas declaradas.
- **El estado es por pestaña.** Abrir una lista en una pestaña nueva parte de la vista activa, no de la búsqueda de otra pestaña.
- **Atrás no deshace un orden ni un filtro.** Las entradas del historial se reemplazan, no se añaden.
- **Los filtros admiten grupos AND/OR hasta profundidad 2.** La gramática por defecto admite grupos `and`/`or` y un nivel de subgrupos. Una tabla puede restringirla con `groupOperators` y `maxDepth`. Lo que puede contener una hoja depende del tipo de filtro de su columna: consulta [Filtros tipados de tabla](../typed-table-filters/).
- **Las tablas secundarias se quedan en memoria.** Las listas embebidas, los gestores muchos-a-muchos y los diálogos tienen un `tableId` para su disposición de columnas, pero nunca leen ni escriben la URL.
- **Los filtros de relación esperan una consulta.** Una lista cuyo filtro en la URL elige registros relacionados busca sus ids antes de la primera petición y descarta el filtro entero si algún id ya no existe.
- **Las columnas de custom fields llegan tarde.** Una lista cuyo filtro o búsqueda en la URL toca columnas de custom fields espera al catálogo de campos antes de su primera petición y muestra su estado de carga mientras tanto, en vez de una página equivocada.
- **`view` nombra la vista activa.** Es un parámetro propio solo si la aplicación tiene un almacén de vistas; sin él se acepta y se ignora. Por sí solo nunca aplica un estado: el filtro y el orden salen de sus propios parámetros.

## Relacionado

- [Guía: Conectar una lista escrita a mano al estado de trabajo en la URL](../../../guides/frontend/wire-a-list-to-the-url-working-state/) — los pasos prácticos.
- [Referencia: Estado de trabajo de la data-table](../../../reference/frontend/data-table-working-state/) — parámetros, límites, claves de almacenamiento y API.
- [Concepto: Filtros tipados de tabla](../typed-table-filters/) — qué contiene una hoja de filtro y cómo se restauran los filtros de relación.
- [Embed mode](../embed-mode/) — por qué una lista embebida mantiene su estado en memoria.
- [Concepto: Gestor de vistas guardadas](../table-views-manager/) — el selector junto a la búsqueda y cómo se aplica una vista.
- [Columnas pinned (TanStack)](../tanstack-column-pinning/) — qué contiene la disposición de columnas guardada.
