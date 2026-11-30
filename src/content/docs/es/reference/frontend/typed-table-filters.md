---
title: "Referencia de filtros tipados de tabla"
description: "El tipo de filtro de cada tipo YAML, los operadores y controles por tipo, cómo se compila cada hoja a una consulta, las reglas de valor y los tipos y helpers públicos."
---

Esta página es la referencia de consulta rápida. Para el *porqué*, lee [Filtros tipados de tabla](../../../concepts/frontend/typed-table-filters/). Para los pasos, lee [Añadir filtros tipados a una lista](../../../guides/frontend/add-typed-filters-to-a-list/). El formato de la URL está en la [referencia del estado de trabajo de la data-table](../data-table-working-state/).

## Del tipo YAML al tipo de filtro

El YAML no declara nada para los filtros: decide el tipo de la propiedad.

| Propiedad YAML | Tipo de filtro |
| --- | --- |
| `varchar`, `char`, `text` | `text` |
| `varchar` con i18n embebido (la columna `<field>I18nSearchText`) | `text` |
| `int`, `smallint`, `bigint`, `decimal`, `float` | `number` |
| `date` | `date` |
| `dateTime` | `dateTime` |
| `boolean` | `boolean` |
| `enum` | `enum` |
| `array` con `arrayOptions.type: enum` | `enumArray` |
| `array` con `arrayOptions.type: varchar` | `textArray` |
| muchos-a-uno, y uno-a-uno que posee la clave foránea (con `field`) | `relation`, siempre filtrable sea cual sea el display field del destino |
| navegación has-one y muchos-a-muchos | `text`, solo si el display field del destino es texto; si no, no filtrable |
| `json`, `jsonb`, `blob`, `timestamp` | no filtrable |
| `array` de cualquier cosa salvo `enum` o `varchar` (por ejemplo `id`) | no filtrable |
| `password`, `secret`, `encrypted`, `id` (que no sea clave foránea) | sin columna |

En una columna `relation`, `searchable` sigue dependiendo de que el display field del destino sea texto.

## Operadores, controles y compilación

| Tipo de filtro | Campos extra | Operadores | Control | Se compila a `where` |
| --- | --- | --- | --- | --- |
| `text` | ninguno | `contains`, `equals`, `startsWith`, `endsWith` | campo de texto | `{ iLike }` con comodines, o `{ eq }` |
| `number` | ninguno | `equals`, `between` | campo numérico, o par desde / hasta | `{ eq }` (un `Number`), o `{ gte, lte }` |
| `date` | ninguno | `between` | dos selectores de fecha | `{ gte, lte }` |
| `dateTime` | ninguno | `between` | dos selectores de fecha y hora | `{ gte, lte }` sobre los instantes exactos |
| `boolean` | ninguno | `equals` | selector: vacío, Sí, No | `{ eq: true }` o `{ eq: false }` |
| `enum` | `options`, `i18nPrefix` | `in`, `notIn` | multiselector | `{ in }`, `{ notIn }` |
| `enumArray` | `options`, `i18nPrefix` | `overlap` | multiselector | `{ overlap }` |
| `textArray` | ninguno | `contains` | campo de texto | `{ contains: [valor] }` |
| `relation` | `field` (la propiedad de clave foránea) | `in`, `notIn` | multiselector asíncrono | `{ <field>: { in } }`, `{ <field>: { notIn } }` |

- `between` es inclusivo. Un extremo vacío queda abierto; los dos vacíos no son válidos.
- Una condición `relation` filtra por la clave foránea, nunca anidada bajo el nombre de la relación. La columna conserva su id con ruta de puntos para ordenar y buscar.
- `greaterThan` y `lessThan` existen en el vocabulario pero no pertenecen a ningún tipo de filtro. Las columnas de custom fields conservan seis operadores de texto libre (`contains`, `equals`, `startsWith`, `endsWith`, `greaterThan`, `lessThan`) y su propia compilación.

## La hoja y el árbol

```ts
interface FilterLeaf { c: string; o: string; v: string | string[] }  // id de columna, operador, valor
type FilterGroup = { and: FilterNode[] } | { or: FilterNode[] };
type FilterNode = FilterGroup | FilterLeaf;
type FilterTree = FilterGroup;                                       // la raíz es siempre un grupo
```

| `v` | Para los operadores |
| --- | --- |
| un string no vacío | `contains`, `equals`, `startsWith`, `endsWith`, `greaterThan`, `lessThan` |
| lista no vacía de strings no vacíos | `in`, `notIn`, `overlap` |
| exactamente dos strings, al menos uno no vacío | `between` (`[desde, hasta]`) |

```json
{ "and": [
  { "c": "status", "o": "in", "v": ["draft", "posted"] },
  { "or": [
    { "c": "amount", "o": "equals", "v": "100" },
    { "c": "isPaid", "o": "equals", "v": "false" }
  ] }
] }
```

- Un operador por grupo; los grupos no pueden estar vacíos; los subgrupos solo bajo la raíz (profundidad 2).
- Al compilar, un grupo con un solo hijo se desenvuelve y un grupo vacío desaparece.

## Reglas de valor

Cada valor no vacío debe cumplir la regla de su tipo de filtro, o se descarta el filtro entero.

| Tipo de filtro | Regla |
| --- | --- |
| `number` | `-?\d+(\.\d+)?` |
| `date` | `YYYY-MM-DD` y un día real del calendario |
| `dateTime` | instante ISO `YYYY-MM-DDTHH:mm:ss(.sss)Z` |
| `boolean` | `true` o `false` |
| `enum`, `enumArray` | una de las `options` declaradas |
| `relation` | un uuid; tras la búsqueda, un id que existe |
| `text`, `textArray` | cualquier string |

Ejemplos rechazados: `greaterThan` o `lessThan` sobre una columna de texto, `contains` sobre una columna de relación, `contains` o `greaterThan` sobre una columna numérica o de fecha. `equals` sobre un número y los operadores de texto sobre una columna de texto siguen siendo válidos.

## Restauración de un filtro de relación

| Paso | Comportamiento |
| --- | --- |
| Parseo | Una hoja de relación válida deja el resultado como `deferred` y lista los ids a buscar por columna; el resolver se salta la primera petición |
| Búsqueda | `useUrlWorkingState` llama a `findByIds` por cada columna de relación |
| Todos los ids existen | se aplica el filtro; la tabla pide los datos una vez |
| Falta algún id | se descarta el filtro entero con un aviso; la tabla pide los datos una vez sin él |

`urlState.pending()` es true mientras tanto. Una hoja de relación cuya columna no tiene entrada en `relationSources` lanza un error.

## Comportamiento del panel de filtros

| Elemento | Comportamiento |
| --- | --- |
| Botón Filtros (primera parte) | abre el panel lateral con el constructor |
| Parte del contador (segunda parte) | solo mientras hay un filtro aplicado; muestra el número de nodos de primer nivel; abre el popover de chips |
| Popover de chips | un chip por nodo de primer nivel y un botón Limpiar; quitar un chip quita el nodo entero |
| Aplicar | habilitado solo si el parser de la URL aceptaría el borrador; emite el borrador, o `null` si está vacío |
| Limpiar (panel) | vacía el borrador y quita el filtro aplicado al instante; el panel sigue abierto |
| Cancelar | descarta el borrador y muestra el filtro aplicado |
| X, Esc, clic fuera | cierra el panel y conserva el borrador para la siguiente apertura |

## API

```ts
// Declaración de la columna
type ColumnFilterSpec =
  | { type: 'text' | 'number' | 'date' | 'dateTime' | 'boolean' | 'textArray' }
  | { type: 'enum' | 'enumArray'; options: readonly string[]; i18nPrefix: string }
  | { type: 'relation'; field: string };
// filterable: true exige filter; filterable false o ausente lo prohíbe.

getFilterableColumns(columns)          // FilterableColumn[]: etiqueta, filter y operadores permitidos
filterOperatorsOf(column)              // los operadores que acepta una columna

// Fuente de datos de relación (contexto de inyección)
useRelationFilterSource<T>({ listConfig, searchColumns, displayFieldTemplate })
// devuelve RelationFilterSource: options, loading, labels, onSearch, onLoadMore, findByIds

// Compilación
buildFilterWhere(tree | null, columns, resolveFilter?)  // WhereClause | undefined

// Entradas y salida del componente
// au-table-filters: [columns], [relationSources], [value] -> (filtersChange): FilterTree | null
// useUrlWorkingState({ ..., relationSources })
```

- `buildFilterWhere` lanza un error ante una hoja con una columna desconocida, un operador que su tipo no tiene o un valor con forma incorrecta: solo el constructor y el parser producen hojas, así que eso es un fallo de cableado.
- `ServerTableState.filter` y el atom de filtros guardan un `FilterTree | null`. La antigua lista plana `ColumnFilter` queda solo como entrada del `resolveFilter` de un custom field.
