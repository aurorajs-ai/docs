---
title: "Referencia del estado de trabajo de la data-table"
description: "Formato del tableId, parámetros de URL, el árbol de filtros, límites del parser, claves de almacenamiento y la API pública del estado de trabajo de una lista."
---

Esta página es la referencia de consulta rápida. Para el *porqué*, lee [Identidad y estado de trabajo de la data-table](../../../concepts/frontend/data-table-working-state/). Para los pasos, lee [Conectar una lista escrita a mano al estado de trabajo en la URL](../../../guides/frontend/wire-a-list-to-the-url-working-state/).

## `tableId`

Formato: `<bc>.<module>.<variant>[.<dataKey>]`, en camelCase.

| Segmento | Significado | Ejemplo |
| --- | --- | --- |
| `<bc>` | bounded context | `iam`, `businessPartnerPortal` |
| `<module>` | módulo | `tag`, `businessPartner` |
| `<variant>` | distingue las tablas de un módulo | `list`, `embed`, `viewer` |
| `<dataKey>` | opcional, sale de los datos, nunca de la URL | `reporting.report.viewer.<reportId>` |

- Las listas generadas emiten `<bc>.<module>.list`; una lista con soporte embed usa `<bc>.<module>.embed` mientras se ejecuta con `mode() === 'embed'`.
- Los dos primeros segmentos más `get` nombran el permiso de lectura del módulo (`iam.tag` → `iam.tag.get`). Es una regla de nomenclatura; ningún código lee el permiso a partir del id.
- `au-column-toggle` recibe `tableId` como input obligatorio.

## Parámetros de URL

| Parámetro | Valor |
| --- | --- |
| `search` | texto libre |
| `sort` | id de columna; `-col` significa descendente |
| `page` | entero no negativo, base cero |
| `size` | una de las opciones de tamaño de página de la tabla (`DEFAULT_PAGE_SIZE_OPTIONS`) |
| `filter` | base64url de un árbol JSON compacto |
| `view` | reservado: se lee y se conserva, nunca se aplica |

Solo la lista que posee su ruta enlaza la URL. Las listas embebidas, los gestores muchos-a-muchos y los diálogos mantienen su estado en memoria. Los valores por defecto se omiten de la URL; los demás query params se conservan.

## El árbol de `filter`

Un árbol de grupos y hojas. La raíz es siempre un grupo.

```json
{ "and": [ { "c": "name", "o": "contains", "v": "acme" } ] }
```

- Grupo: `{ "and": [...] }` o `{ "or": [...] }`, no vacío.
- Hoja: `{ "c": <columnId>, "o": <operador>, "v": <string | string[]> }`, sin claves adicionales. `v` es una lista para `in`, `notIn`, `overlap` y para el par `[desde, hasta]` de `between`.
- Operadores (`FILTER_OPERATORS`): `contains`, `equals`, `startsWith`, `endsWith`, `greaterThan`, `lessThan`, `between`, `in`, `notIn`, `overlap`.
- La columna de una hoja debe ser `filterable`, su operador debe estar permitido para el tipo de filtro de la columna y cada valor no vacío debe cumplir la regla de ese tipo. Los operadores y las reglas por tipo están en la [referencia de filtros tipados de tabla](../typed-table-filters/).

### Límites

| Límite | Valor |
| --- | --- |
| Longitud codificada | 2000 caracteres (`MAX_FILTER_PARAM_LENGTH`) |
| Nodos | 32 (`MAX_FILTER_NODES`) |
| Caracteres por valor | 256, no vacío (`MAX_FILTER_VALUE_LENGTH`); un extremo vacío de `between` queda abierto |
| Profundidad | 2 (`MAX_FILTER_DEPTH`) |
| Gramática por tabla | `groupOperators` (por defecto `['and', 'or']`) y `maxDepth` (por defecto `2`) en `buildWorkingStateMetadata` |

## Entrada inválida

| Caso | Resultado |
| --- | --- |
| Cualquier parte de `filter` inválida | se descarta el filtro entero, se muestra un aviso y se reescribe la URL |
| Una condición de relación contiene un id que ya no existe | se descarta el filtro entero, se muestra un aviso y la tabla pide los datos una vez sin él |
| `sort`, `page` o `size` inválido | ese parámetro vuelve a su valor por defecto y se muestra un aviso |

Los avisos los muestra el componente después de activarse la ruta, nunca el resolver.

## Claves de almacenamiento (`localStorage`)

| Clave | Contiene |
| --- | --- |
| `au-data-table-working-state:<tableId>` | la forma de URL del estado; se restaura al entrar en la lista sin parámetros de estado, a través del mismo parser |
| `au-data-table-state:<tableId>` | disposición de columnas: `columnPinning`, `columnVisibility`, `columnOrder` |

Las disposiciones guardadas bajo las claves anteriores, basadas en la URL del router, no se leen.

### Puerto `DataTableLayoutStore`

`au-column-toggle` guarda la disposición a través de este puerto abstracto, no directamente en `localStorage`. El scaffold enlaza `LocalStorageDataTableLayoutStore` (la clave de arriba); el paquete `tools` enlaza un adaptador que guarda la vista predeterminada en el servidor ([Vistas guardadas de tabla](../../../concepts/backend/table-views/)).

| Método | Contrato |
| --- | --- |
| `load(tableId)` | `Observable<ColumnLayout \| null>`; puede emitir tarde y el selector aplica la disposición cuando llega |
| `save(tableId, layout)` | guarda la disposición; un almacén que no puede escribir descarta la escritura |
| `clear(tableId)` | borra la disposición guardada (la usa `reset()`) |

Ningún método lanza: un almacén que no puede leer responde `null`. El filtro, el orden y la página no pertenecen al puerto: viven en la URL.

## API

```ts
// Resolver de ruta: parsea la entrada una sola vez.
resolveListWorkingState(route, { tableId, metadata })
// devuelve { state, issues, filter, skipFetch, ... }

buildWorkingStateMetadata(columns, {
  defaultPageSize,
  deferredColumnPrefixes?, // columnas de custom fields que cargan tarde
  deferSearch?,            // la búsqueda también cubre columnas tardías
  groupOperators?, maxDepth?, operators?,
})

// Componente: enlaza los atoms hidratados con la URL.
useUrlWorkingState({ tableId, paginated, metadata, resolved, enabled, deferredMetadata?, relationSources? })
// devuelve { pending: Signal<boolean> }

usePaginatedDataTable({ ..., initialState })
// expone además workingState y hydrate(state)
```

- `useUrlWorkingState` reescribe la URL a su forma canónica (reemplazando la entrada del historial), muestra los avisos, sigue los cambios externos del query y mantiene sincronizada la copia guardada.
- `enabled: () => false` deja a una tabla fuera de la URL (listas embebidas, gestores, diálogos).
- `relationSources` asocia el id de una columna de relación con su fuente de datos; un filtro de relación guardado se busca por ids a través de ella antes de la primera petición. Consulta la [referencia de filtros tipados de tabla](../typed-table-filters/#restauración-de-un-filtro-de-relación).
- Cuando aplica `deferredColumnPrefixes` o `deferSearch`, el resolver marca `skipFetch`, el componente pide los datos cuando `deferredMetadata()` devuelve los metadatos, y `pending()` es true mientras tanto.

Consulta también la [referencia de composables](../composables/).
