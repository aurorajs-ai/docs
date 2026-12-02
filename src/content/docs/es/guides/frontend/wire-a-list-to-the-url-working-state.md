---
title: Conectar una lista escrita a mano al estado de trabajo en la URL
description: "Da a una data-table escrita a mano un tableId estable y guarda su búsqueda, orden, página y filtros en la URL, como hacen las listas generadas."
---

## Objetivo

Conseguir que una lista escrita a mano, dueña de su ruta, guarde su estado de trabajo en la URL y lo recupere al recargar, y dar un `tableId` estable a cualquier tabla con selector de columnas.

## Antes de empezar

- Las listas generadas ya hacen todo esto: regenera el módulo desde su YAML en lugar de editar a mano. Esta guía es para listas que escribes tú (por ejemplo una pantalla de tools).
- La lista está paginada en servidor con `usePaginatedDataTable` y es dueña de su ruta.
- Sus columnas declaran `filterable` y `sortable` de forma explícita.

## Pasos

1. **Elige el `tableId`.** Usa `<bc>.<module>.<variant>`, en camelCase, por ejemplo `tools.procedure.list`. Añade un cuarto segmento de datos solo si las columnas dependen de un registro, como en `reporting.report.viewer.<reportId>`.
2. **Pásalo al selector de columnas.** `au-column-toggle` lo exige:

   ```html
   <au-column-toggle [table]="paginated.table" [columns]="columns" [tableId]="tableId" />
   ```

3. **Parsea la entrada en el resolver de la ruta.**

   ```ts
   const workingState = resolveListWorkingState(route, {
     tableId: 'tools.procedure.list',
     metadata: buildWorkingStateMetadata(columns, { defaultPageSize: DEFAULT_PAGE_SIZE }),
   });
   // pide la primera página con workingState.state, salvo que workingState.skipFetch
   // devuelve { pagination, workingState }
   ```

4. **Arranca la tabla ya hidratada.** Pasa el estado parseado al preset:

   ```ts
   protected readonly paginated = usePaginatedDataTable<Procedure>({
     // ...
     initialState: this.dataResolved?.workingState.state,
   });
   ```

5. **Enlaza la URL.** Solo en la lista dueña de la ruta:

   ```ts
   protected readonly urlState = useUrlWorkingState({
     tableId: this.tableId,
     paginated: this.paginated,
     metadata: buildWorkingStateMetadata(columns, { defaultPageSize: DEFAULT_PAGE_SIZE }),
     resolved: this.dataResolved?.workingState,
     enabled: () => true,
   });
   ```

6. **Gestiona las columnas de custom fields, si el módulo las tiene.** Pasa `deferredColumnPrefixes` y `deferSearch: true` a `buildWorkingStateMetadata` en el resolver y en el componente, dale a `useUrlWorkingState` un `deferredMetadata` que devuelva los metadatos con las columnas tardías (o `undefined` mientras cargan) y muestra el estado de carga mientras `urlState.pending()` sea true.

7. **Muestra el gestor de vistas guardadas, si la aplicación tiene `tools`.** Dale al selector de columnas una referencia de plantilla y monta el gestor junto a la búsqueda, solo en modo standalone:

   ```html
   <au-column-toggle #columnToggle [table]="paginated.table" [columns]="columns" [tableId]="tableId" />
   <au-data-table-views
     [tableId]="tableId"
     [workingState]="urlState"
     [columnToggle]="columnToggle"
     [columns]="filterableColumns()"
   />
   ```

   Enlaza el estado de carga de la tabla con `paginated.loading() || urlState.pending()`: una sesión nueva espera a la vista activa antes de su primera petición. Sin almacén de vistas, el gestor no pinta nada.

Para una tabla que no es dueña de la ruta (lista embebida, gestor, diálogo) solo aplican los pasos 1 y 2; si llama a `useUrlWorkingState`, usa `enabled: () => false`.

## Comprueba que funciona

1. Abre la lista y busca, ordena y filtra. El query string muestra `search`, `sort`, `page`, `size` y `filter`.
2. Recarga la página: vuelven el mismo estado y las mismas filas, con una única primera petición.
3. Sal de la lista y vuelve a entrar desde el menú lateral: se restaura el último estado.
4. Abre la lista con `?filter=!!!`: el filtro se descarta, aparece un aviso y la URL se reescribe sin él.
5. En el almacenamiento de sesión del navegador, la disposición de columnas está bajo `au-data-table-state:<tableId>`; no se escribe nada en el almacenamiento local.
6. Con `tools` instalado, elige una vista guardada: la URL añade `view=<id>` junto a su filtro y su orden, y la búsqueda y la página se conservan.

## Solución de problemas

- **Un filtro de la URL se descarta siempre.** Su columna no es `filterable`, su operador o su valor no encaja con el tipo de filtro de la columna, o supera la gramática que permiten `groupOperators` y `maxDepth` de los metadatos (por defecto: `and`/`or`, profundidad 2). Consulta [Añadir filtros tipados a una lista](../add-typed-filters-to-a-list/).
- **La tabla no muestra filas o muestra una página equivocada tras un enlace profundo en un módulo con custom fields.** Define `deferredColumnPrefixes` y `deferSearch` en resolver y componente; de lo contrario la primera petición se ejecuta antes de que existan las columnas de custom fields.
- **Dos tablas de una misma ruta comparten disposición de columnas.** Sus `tableId` son iguales. Dale a cada una su propia variante.

## Relacionado

- [Concepto: Identidad y estado de trabajo de la data-table](../../../concepts/frontend/data-table-working-state/)
- [Concepto: Gestor de vistas guardadas](../../../concepts/frontend/table-views-manager/)
- [Referencia: Estado de trabajo de la data-table](../../../reference/frontend/data-table-working-state/)
- [Añadir filtros tipados a una lista](../add-typed-filters-to-a-list/)
- [Configurar un módulo frontend](../configure-a-frontend-module/)
