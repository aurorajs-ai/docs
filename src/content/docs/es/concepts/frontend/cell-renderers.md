---
title: "Renderers de celdas"
sidebar:
  order: 3
description: "Cómo la data-table dispatcha por tipo de property y renderiza cada celda con un componente dedicado en `cells/`, y cómo personalizar el renderizado por columna."
---

## Por qué existe

La data-table de Aurora se apoya en TanStack Table, y solo `@aurora` lo importa: el código generado y el escrito a mano lo alcanzan a través de los nombres `Aurora*` del facade del motor (consulta [La superficie de imports de @aurora](../aurora-import-surface/#el-motor-de-tablas-se-alcanza-solo-con-el-facade)). Para cada columna, el codegen decide qué renderizar en cada celda. El default es coerción a string: el valor que esté en la fila para esa key se stringifica y se imprime. Eso funciona para un `varchar` o un `text` — se queda corto para todo lo demás. Un boolean se muestra como el literal `true` / `false`. Una fecha se muestra como un timestamp ISO. Un enum se muestra como su key cruda. Ninguno es usable en una página de lista.

La solución son renderers por tipo. Cada uno coge el valor de la fila, sabe qué forma tiene y emite el tratamiento visual que encaja — un icono para los booleans, una fecha localizada para los timestamps, un badge coloreado para los enum. El codegen dispatcha por tipo de property para que el renderer correcto se cablee automáticamente; el desarrollador sobreescribe por columna cuando el default no encaja.

## Cómo funciona

### Dos tipos de componentes bajo la data-table

La librería frontend en `@aurora/components/data-table/` distingue dos roles:

- **`cells/`** — componentes renderizados con `auroraRenderComponent` cuyo único trabajo es **formatear un valor para mostrarlo**. Consumen el valor de la fila vía `injectAuroraRenderContext<AuroraCellContext<T, V>>()` (o `AuroraHeaderContext<T, V>` para celdas de header) y no tienen efectos secundarios sobre el estado de la tabla.
- **`components/`** — componentes que componen el toolbar o mutan el estado de la tabla. Toggles de selección, botones de sort, controles de paginación, visibilidad de columnas, UI de filtros. Dependen de la API de mutación de la tabla (`AuroraTable<T>`, `setColumnVisibility`, `toggleAllRowsSelected`, …).

Cualquier cosa que llame a un setter de `AuroraTable<T>` pertenece a `components/`, aunque se renderice con `auroraRenderComponent`. Cualquier cosa que solo lea un valor y lo renderice pertenece a `cells/`.

### Dispatch por tipo de property

El codegen de `<mod>.columns.ts` recorre cada property del agregado y elige el cell según el tipo. Hoy el dispatch cubre:

| Forma de la property                  | Celda                                                                                                                                                |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boolean`                             | `auroraRenderComponent(BooleanCell, { inputs: {} })`                                                                                                 |
| `id` + `relationship: many-to-one`    | `accessorKey: '<rel>.name'` con auto-include   |
| cualquier otra cosa                   | `(info) => \`${info.getValue<string>()}\`` — coerción simple a string                                                                                |

La familia `cells/` está pensada para crecer: los futuros renderers (`DateCell`, `BadgeCell`, `CurrencyCell`, `EnumCell`, …) irán reemplazando al fallback de string para sus tipos respectivos según vayan aterrizando.

### `BooleanCell` como implementación de referencia

`BooleanCell` es el ejemplo canónico del contrato:

- Vive en `@aurora/components/data-table/cells/boolean-cell.component.ts`. Selector `au-boolean-cell`. `ChangeDetectionStrategy.OnPush`. Genérico sobre `T`.
- Defaults: `lucideCheck` + `text-emerald-600` para `true`, `lucideMinus` + `text-muted-foreground/60` para `false`.
- Inputs de override: `trueIcon`, `falseIcon`, `trueClass`, `falseClass`. Todos con default.
- Accesibilidad: el `<ng-icon>` lleva `aria-label="true"` o `aria-label="false"`.

### Personalizar por columna

Para cambiar el renderizado de una columna, edita la factory `cell:` en el `<mod>.columns.ts` generado y pasa overrides vía `inputs:`:

```typescript
{
  accessorKey: 'isLocked',
  // ...
  cell: () => auroraRenderComponent(BooleanCell, {
    inputs: { trueIcon: 'lucideLock', trueClass: 'text-amber-600' },
  }),
}
```

Esa edición produce un fichero `.origin` en la siguiente regeneración — acepta el merge para conservar la personalización. Hoy no hay un campo en el YAML para overrides; el camino de override es TypeScript sobre el fichero de columnas generado.

### Escribir un renderer nuevo

Cuando añades `DateCell`, `BadgeCell` o cualquier otro, dos reglas:

1. **Ubícalo bajo `cells/` y re-expórtalo a través del barrel** (`cells/index.ts` → `data-table/index.ts` → `@aurora`). Cualquier cosa que mute estado de la tabla se queda en `components/`.

2. **Lee el valor con un getter, como hace `BooleanCell`.** Inyecta el contexto una sola vez con `injectAuroraRenderContext<AuroraCellContext<T, V>>()` y llama a `getValue()` desde un getter, de modo que la lectura se repite en cada pasada de detección de cambios.

   ```typescript
   private readonly context = injectAuroraRenderContext<AuroraCellContext<T, boolean>>();

   protected get value(): boolean {
     return this.context.getValue();
   }
   ```

## Cuándo aplica

- Una lista muestra el literal `true` / `false` para una columna boolean — eso es el fallback legacy de string. Regenera el módulo y la columna pasa a `BooleanCell`.
- Quieres un icono o color no-default en una columna boolean concreta (una cuenta "locked", un feature flag "deprecated") — edita la factory `cell:` generada y acepta el `.origin` review en la siguiente regeneración.
- Un SPEC futuro publica un renderer nuevo (`DateCell`, `EnumCell`, …). Regeneras y el tipo correspondiente lo recoge automáticamente.
- Estás aportando un renderer nuevo al framework. Va en `cells/`; si tiene cualquier mutación de `AuroraTable<T>`, va en `components/` en su lugar.

## Trade-offs y límites

- **Sin hook YAML para overrides.** No existe un campo `widget.cellIcon` ni `widget.cellColor`. Los overrides se aplican en TypeScript sobre el `<mod>.columns.ts` generado y se revisan vía `.origin` en el regen. Un hook YAML queda para un SPEC futuro.
- **Un renderer por tipo.** Los booleans siempre renderizan como `BooleanCell` salvo que sobreescribas por columna. No hay un hint YAML "render-as" por property — el dispatch es solo por tipo.
- **Los booleans pierden `searchable`.** La búsqueda de texto sobre el literal `true` / `false` no es útil, así que el codegen omite el flag en las columnas boolean.
- **El split se cumple por convención, no técnicamente.** Nada impide que alguien ponga un componente que muta estado bajo `cells/`. La convención está documentada; los reviewers la policían.

## Relacionado

- [Pasar al facade de TanStack Table 9](../../../guides/frontend/upgrade-the-table-engine/) — migra columnas y celdas escritas a mano a los nombres `Aurora*`.
- [Configurar un módulo frontend](../../../guides/frontend/configure-a-frontend-module/) — el flujo más amplio donde este concepto encaja.
