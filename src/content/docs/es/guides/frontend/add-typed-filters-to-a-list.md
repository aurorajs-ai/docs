---
title: Añadir filtros tipados a una lista
description: "Da a cada columna de una lista su filtro tipado: cómo una columna generada lo obtiene del tipo YAML y cómo declararlo, conectar las fuentes de relación y compilar el filtro en una lista escrita a mano."
---

## Objetivo

Conseguir que cada columna filtrable de una lista filtre según su tipo de dato (rangos, selectores, búsqueda sobre registros relacionados), con grupos AND/OR, y que una lista escrita a mano se comporte igual que una generada.

## Antes de empezar

- Las listas generadas no necesitan código: el tipo de filtro sale del tipo de la propiedad en el YAML del módulo. Basta con los pasos 1 y 2.
- Para una lista escrita a mano necesitas el estado de trabajo conectado como en [Conectar una lista escrita a mano al estado de trabajo en la URL](../wire-a-list-to-the-url-working-state/).

## Pasos

### Listas generadas

1. **Revisa el tipo de la propiedad en el YAML.** No hay una clave `filterable` ni `filter` que definir: decide el tipo de la propiedad. La tabla está en la [referencia](../../../reference/frontend/typed-table-filters/#del-tipo-yaml-al-tipo-de-filtro). Una propiedad `date` recibe un rango de fechas, un `enum` un multiselector, una relación muchos-a-uno una búsqueda sobre los registros relacionados, y `json` o `blob` ningún filtro.
2. **Regenera el módulo.**

   ```bash
   catalyst generate front module --name=<bounded-context>/<module> --force
   ```

   El archivo de columnas declara ahora `filterable: true` y `filter: { type: ... }` en cada columna filtrable, y el componente de lista declara un `useRelationFilterSource` por cada columna muchos-a-uno.

### Listas escritas a mano

3. **Declara `filter` en cada columna filtrable.** `filterable: true` sin `filter` hace fallar el comprobador de tipos.

   ```ts
   { id: 'invoiceDate', filterable: true, filter: { type: 'date' } },
   { id: 'status', filterable: true,
     filter: { type: 'enum', options: ['draft', 'posted'], i18nPrefix: 'bpp.purchaseInvoiceHeader.Status' } },
   { id: 'legalEntity.name', relation: { association: 'legalEntity' }, filterable: true,
     filter: { type: 'relation', field: 'legalEntityId' } },
   ```

   `i18nPrefix` es el prefijo de la celda de enum (`<bc>.<module>.<PropPascal>`), de modo que los chips y las opciones muestran las mismas etiquetas que la tabla.

4. **Crea una fuente de datos por cada columna de relación.** Llámala desde el contexto de inyección del componente, con la configuración de lista del módulo destino, sus columnas buscables y su plantilla de display field:

   ```ts
   protected readonly legalEntityFilterSource =
     useRelationFilterSource<BusinessPartnerPortalLegalEntity>({
       listConfig: LEGAL_ENTITY_LIST_CONFIG,
       searchColumns: getSearchableColumnIds(getLegalEntityStandaloneColumns({ translator: this.transloco })),
       displayFieldTemplate: '{name}',
     });

   protected readonly relationFilterSources = { 'legalEntity.name': this.legalEntityFilterSource };
   ```

   La clave es el id de la columna. Omite este paso si ninguna columna tiene `type: 'relation'`.

5. **Enlaza el componente de filtros.** Expón las columnas filtrables como función, para que las etiquetas sigan al idioma, y pasa las fuentes:

   ```ts
   protected readonly filterableColumns = () => getFilterableColumns(this.baseColumns);
   ```

   ```html
   <au-table-filters
     [columns]="filterableColumns()"
     [relationSources]="relationFilterSources"
     [value]="paginated.filters.value()"
     (filtersChange)="paginated.setFilters($event)"
   />
   ```

6. **Pasa las fuentes al enlace con la URL**, para que un filtro de relación guardado se busque antes de la primera petición:

   ```ts
   protected readonly urlState = useUrlWorkingState({
     // ...
     relationSources: this.relationFilterSources,
   });
   ```

   Muestra el estado de carga de la tabla mientras `urlState.pending()` sea true.

7. **Compila el árbol en el resolver de la ruta.** El filtro es un árbol, así que pásalo entero:

   ```ts
   const filterWhere = buildFilterWhere(state.filter, columns);
   ```

   `usePaginatedDataTable` ya hace lo mismo en las peticiones posteriores.

## Verifica que funcionó

1. Abre la lista y pulsa **Filtros**. Cada columna ofrece los controles y operadores de su tipo: un rango para fechas y números, un multiselector para enums, una búsqueda para columnas de relación.
2. Añade una condición y un subgrupo OR y aplica. El botón de la barra gana una segunda parte con el número de condiciones de primer nivel; su popover muestra un chip por nodo.
3. Recarga la página. Vuelven el mismo filtro, los mismos chips con nombres y las mismas filas tras una sola petición.
4. Borra un registro relacionado que use el filtro (o edita su id en la URL) y recarga. El filtro se descarta con un aviso y la tabla pide los datos una vez, sin filtrar.

## Solución de problemas

- **El comprobador de tipos rechaza una columna.** `filterable: true` necesita `filter`, y `filter` no se admite si la columna no es filtrable.
- **Un filtro de relación lanza «has no entry in relationSources».** El id de columna del mapa no coincide con la columna. Usa el id exacto, con la ruta con puntos incluida.
- **Un filtro de la URL se descarta siempre.** Su operador no pertenece al tipo de la columna (por ejemplo `contains` sobre un número o `greaterThan` sobre texto), un valor tiene una forma incorrecta o se anida a más de dos niveles. Consulta las [reglas de valor](../../../reference/frontend/typed-table-filters/#reglas-de-valor).
- **Falta en el panel una columna que esperabas filtrar.** El tipo de su propiedad no tiene filtro (`json`, `blob`, un array de ids), o una columna escrita a mano no declara `filterable`.
- **La lista no sale nunca del estado de carga al abrir un enlace con un filtro de relación.** La búsqueda por ids falló y el error no se silencia; revisa la consulta de lista del módulo destino y sus permisos.

## Relacionado

- [Concepto: Filtros tipados de tabla](../../../concepts/frontend/typed-table-filters/)
- [Referencia: Filtros tipados de tabla](../../../reference/frontend/typed-table-filters/)
- [Conectar una lista escrita a mano al estado de trabajo en la URL](../wire-a-list-to-the-url-working-state/)
