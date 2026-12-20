---
title: Pasar al facade de TanStack Table 9
description: Lleva una aplicación Aurora a TanStack Table 9 regenerando sus módulos frontend y sustituyendo los imports de TanStack escritos a mano por los nombres Aurora que exporta @aurora.
---

## Objetivo

Llevar una aplicación existente a la versión de Aurora que usa `@tanstack/angular-table` 9 detrás del facade de `@aurora`, de modo que ningún código de la aplicación importe el motor de tablas directamente.

## Antes de empezar

- La aplicación se creó con `catalyst new` y sus ficheros versionados están confirmados: `catalyst upgrade` rechaza un árbol con cambios. Consulta [Instalar y actualizar paquetes](../../workflow/install-and-upgrade-packages/).
- Sabes qué ficheros escritos a mano importan `@tanstack/angular-table`. Los módulos generados no necesitan edición manual: se arreglan al regenerarlos (paso 2).

## Pasos

1. **Actualiza el scaffold.** El merge trae el código nuevo del framework y la dependencia `@tanstack/angular-table` 9.

   ```bash
   catalyst upgrade
   pnpm install
   ```

2. **Regenera todos los módulos frontend.** La lista, las columnas y las celdas generadas importan `auroraRenderComponent` desde `@aurora` en lugar de TanStack. Repite el comando por cada módulo y acepta la revisión de los `.origin` para conservar tus personalizaciones.

   ```bash
   catalyst generate front module --name=<bounded-context>/<module>
   ```

3. **Sustituye cada import de TanStack escrito a mano** por el nombre de `@aurora`:

   | Import de TanStack 8         | Nombre en `@aurora`           |
   | ---------------------------- | ----------------------------- |
   | `flexRenderComponent`        | `auroraRenderComponent`       |
   | `injectFlexRenderContext`    | `injectAuroraRenderContext`   |
   | `FlexRender` (en `imports:`) | `AuroraRender`                |
   | `CellContext<T, V>`          | `AuroraCellContext<T, V>`     |
   | `HeaderContext<T, V>`        | `AuroraHeaderContext<T, V>`   |
   | `ColumnDef<T, V>`            | `AuroraColumnDef<T, V>`       |
   | `Table<T>`                   | `AuroraTable<T>`              |
   | `Row<T>`                     | `AuroraRow<T>`                |
   | `Column<T, V>`               | `AuroraColumn<T, V>`          |

   Los alias de Aurora fijan el nuevo primer parámetro de tipo del motor (el conjunto de features), así que escribes los mismos genéricos que antes.

4. **Renombra las zonas de pinning en las llamadas al motor escritas a mano.** `left` y `right` pasan a ser `start` y `end` (`setColumnPinning({ start, end })`, `column.pin('start')`). Los layouts de columnas guardados y las vistas guardadas conservan su forma `{ left, right }`: `@aurora` los convierte, así que no migras ningún dato.

5. **Revisa el checkbox de selección.** En TanStack 9, `getIsSomeRowsSelected()` cambió de significado. Un checkbox de «seleccionar todo» que fija `indeterminate` debe calcularlo como `table.getIsSomeRowsSelected() && !table.getIsAllRowsSelected()`.

6. **Llama a los presets de tabla desde un contexto de inyección.** `useDataTable` y los presets construidos sobre él ahora llaman a `injectTable` e inyectan `TranslocoService`. Llámalos en el constructor o en el inicializador de un campo de un componente, y asegúrate de que `TranslocoService` está provisto.

## Comprueba que funcionó

- Ningún fichero fuera de `frontend/src/@aurora` importa el motor:

  ```bash
  grep -rn "@tanstack/angular-table" frontend/src --include='*.ts' --exclude-dir=@aurora
  ```

  El comando no imprime nada.
- El frontend compila sin errores de tipos y las listas se muestran, ordenan y paginan en el navegador.

## Solución de problemas

- **Un símbolo que importas de TanStack no tiene alias `Aurora*`.** El facade expone solo los nombres de la tabla anterior. Revisa `@aurora/components/data-table/lib/table-engine.ts` antes de importar el motor desde código de la aplicación.
- **`TS2307` en un `@aurora/<ruta>`.** La subruta no es una superficie declarada. Importa desde `@aurora`, como en [La superficie de imports de @aurora](../../../concepts/frontend/aurora-import-surface/).
- **Las columnas pinned no se reordenan.** Reordenar escribe a la vez `setColumnPinning` y `setColumnOrder`; consulta [Columnas pinned](../../../concepts/frontend/tanstack-column-pinning/).

## Relacionado

- [Concepto: La superficie de imports de @aurora](../../../concepts/frontend/aurora-import-surface/#el-motor-de-tablas-se-alcanza-solo-con-el-facade)
- [Concepto: Renderers de celdas](../../../concepts/frontend/cell-renderers/)
- [Concepto: Columnas pinned (TanStack)](../../../concepts/frontend/tanstack-column-pinning/)
