---
title: Claves del YAML de módulo
description: Referencia de las claves de un *.module.yaml que deciden la escritura, el alcance por tenant, las restricciones de relaciones, las ayudas de formulario y los widgets de lista de strings, con los errores que la generación lanza ante combinaciones inválidas.
---

Esta página documenta las claves de `blueprint/<bounded-context>/<module>.module.yaml` que cambian lo que el generador emite para la escritura, el alcance por tenant, las relaciones y los widgets de formulario. No es la gramática completa. Para el razonamiento detrás de una clave, sigue el enlace de su fila.

El archivo se llama siempre `<module>.module.yaml`, uno por módulo, directamente dentro de la carpeta de un bounded context de `blueprint/`. Los editores que usan [SchemaStore](https://www.schemastore.org/) validan el archivo contra el JSON schema del módulo cuando su ruta coincide con `**/blueprint/*/*.module.yaml`.

## Claves de módulo

| Clave | Tipo | Efecto |
| --- | --- | --- |
| `hasOAuth` | booleano | Los endpoints generados exigen una cuenta autenticada. Lo exige `hasTenant`. |
| `hasTenant` | booleano | Las lecturas y escrituras generadas se acotan a los tenants del llamante. Consulta [Alcance por tenant](../../concepts/backend/tenant-scope/). |
| `hasCustomFields` | booleano | Activa en el agregado los campos personalizados en tiempo de ejecución. Consulta la [referencia de campos personalizados](../custom-fields/). |
| `excludedOperations` | lista | Operaciones que el generador no emite. Consulta [Excluir APIs](../../guides/backend/exclude-generated-apis/). |
| `auditing` | mapa | Registra cada escritura del agregado en el log de cambios de datos. Sustituye a `hasAuditing`. Consulta [El bloque `auditing`](#el-bloque-auditing). |
| `hasMcp` | booleano | Expone el módulo, en solo lectura, a través del servidor MCP del paquete `mcp`. El field schema generado lleva las descripciones de las propiedades y una entrada de módulo MCP, registrada en `project.composition.ts`. Sin él, el field schema no cambia. Consulta [Exponer módulos a Claude mediante MCP](../../guides/backend/expose-modules-through-mcp/). |

`hasMcp` tiene que ser un booleano literal, o la carga falla nombrando el módulo. Un módulo que declara `hasMcp: true` e incluye `paginate` en `excludedOperations` hace fallar la generación con `[mcp-requires-paginate ERROR]` antes de escribir ningún fichero. El flag solo afecta al módulo que lo declara, nunca a sus hijos.

## El bloque `auditing`

Se declara en el módulo y en el `pivot` de una relación many-to-many. Un bloque ausente significa que la entidad no está auditada, e `isActive: false` genera lo mismo que un bloque ausente. El razonamiento está en [Auditoría de cambios de datos](../../concepts/backend/data-change-auditing/) y el procedimiento en [Audita un módulo](../../guides/backend/audit-a-module/).

| Clave | Tipo | Por defecto | Significado |
| --- | --- | --- | --- |
| `isActive` | booleano | obligatoria | Con `true` se genera el repositorio con el puerto `AuditingWriter` y la declaración de abajo. Debe ser un booleano literal. |
| `excludedFields` | lista de nombres de propiedad | `[]` | La columna nunca aparece en el registro, ni siquiera como cambiada. |
| `maskedFields` | lista de nombres de propiedad | `[]` | La columna aparece como `"[masked]"` en los dos lados cuando cambió. |

```yaml
auditing:
  isActive: true
  excludedFields: [diagnosis]
  maskedFields: [cardNumber]
```

Las propiedades de tipo `secret`, `password` o `encrypted` se enmascaran siempre, estén listadas o no. Una columna que guarda un secreto en cualquier otro tipo (un token `varchar`, una columna `value` que almacena texto cifrado) debe figurar en `maskedFields`. Un pivote declara su propio bloque: la declaración del padre no le llega.

### Errores de generación

Cada mensaje nombra la ruta del YAML y el módulo, y no se escribe nada.

| Declaración | Por qué falla | Remedio |
| --- | --- | --- |
| `hasAuditing` (cualquier valor, en módulo o pivote) | La clave se eliminó. | Usa `auditing: { isActive: true }`, o quita la clave para `false`. |
| Una clave de `auditing` distinta de `isActive`, `excludedFields`, `maskedFields` | Clave desconocida. | Quítala. |
| `isActive` ausente o que no es booleano | Es obligatoria dentro del bloque. | Declara un `true` o `false` literal. |
| Una lista que no es una lista de nombres | Tipo incorrecto. | Escribe una lista YAML. |
| Una entrada que no es propiedad de la misma definición | Un error tipográfico no ocultaría nada en silencio. | Corrige el nombre. |
| Una entrada que es una propiedad `relationship` | Una relación no tiene columna. | Lista en su lugar la propiedad de la clave foránea. |
| El mismo nombre en las dos listas | No se puede adivinar cuál gana. | Deja una. |

### Versión de la gramática

El bloque `auditing` pertenece a la gramática de módulo `aurora-3.0.json`, una versión mayor nueva porque eliminar `hasAuditing` es un cambio incompatible. Las versiones anteriores siguen publicadas sin cambios. La pull request de SchemaStore que publica `aurora-3.0.json` está pendiente: hasta que se fusione, los editores que leen SchemaStore validan contra la versión anterior, y la generación no se ve afectada. `catalyst sheets push` y `pull` asignan `auditing.isActive` a la columna de auditoría de la hoja y conservan las dos listas que ya estén en el YAML.

## Flags de propiedad

Se declaran en una entrada de `aggregateProperties`. Todos deben ser booleanos literales: `yes`, `"true"` y cualquier otro valor hacen fallar la generación nombrando el agregado, la propiedad y el valor encontrado.

| Clave | Significado |
| --- | --- |
| `readOnly` | Ningún cliente escribe la propiedad. No aparece en ningún input de creación ni de actualización ni en el formulario. Se rechaza con `400` si un payload la incluye. |
| `createOnly` | El cliente la escribe solo al crear. No aparece en los inputs de actualización, se deshabilita en el formulario `edit` y se rechaza con `400` al actualizar. |
| `readonly` | Alias obsoleto de `readOnly`. Se normaliza a `readOnly` con un aviso por propiedad. |
| `hasAssistant` | `false` excluye la propiedad de los campos que el asistente puede rellenar, en un módulo con `hasAssistant: true`. Consulta [Activar el asistente en un módulo](../../guides/frontend/enable-the-assistant-on-a-module/). |

Una propiedad autoincremental se trata como `readOnly` en el field schema generado sin que lo declares.

El razonamiento, el comportamiento en ejecución y lo que hace cada flag en cada superficie están en [Escritura de propiedades](../../concepts/backend/property-writability/).

### Errores de generación por combinaciones de flags

Cada mensaje nombra el archivo y la propiedad, y no se escribe nada.

| Declaración | Por qué falla | Remedio |
| --- | --- | --- |
| `readOnly` y `createOnly` en una propiedad | No se puede adivinar un ganador sin cambiar el contrato. | Deja uno. |
| `readOnly` y `readonly` en una propiedad | Igual. | Deja `readOnly`. |
| `createOnly` en una propiedad `type: relationship` | Una propiedad many-to-many o de navegación no tiene una entrada escalar a la que enganchar el flag. | Quita el flag. Una clave foránea many-to-one (`type: id` con un bloque `relationship`) sí se permite. |
| `createOnly` en la clave primaria | El handler de actualización por id sigue leyendo la clave del payload. | Quita el flag. |
| `createOnly` en una propiedad `autoIncrement` | La propiedad ya es `readOnly`, así que el flag no haría nada. | Quita el flag. |
| `createOnly` mientras `upsert` no está excluido en todas las capas | El `upsert` generado recibe el input de actualización, que ya no lleva el campo. | Añade `upsert` a `excludedOperations`, o quita el flag. |
| `createOnly` e `isI18n` | La clave sigue en el contrato de actualización mientras el field schema la rechaza, de modo que cada edición fallaría. | Quita uno. |
| `readOnly` e `isI18n` con `i18nStrategy: embedded` | La misma forma de fallo. Se acepta con `i18nStrategy: table`. | Quita uno, o usa `table`. |

## Claves de relación

Se declaran en el bloque `relationship` de una propiedad.

| Clave | Tipo | Por defecto | Significado |
| --- | --- | --- | --- |
| `avoidConstraint` | booleano | | `true` no emite clave foránea en la base de datos. `false` emite una clave foránea real. |
| `onDelete` | acción | ninguna | Acción referencial cuando se borra la fila destino. |
| `onUpdate` | acción | ninguna | Acción referencial cuando se actualiza la clave destino. |
| `traversableInTenantScope` | booleano | `false` | En un módulo `hasTenant`, permite que una lectura acotada por tenant cruce esta relación, un salto. Consulta [Acotar un módulo por tenant](../../guides/backend/scope-a-module-by-tenant/). |

`onDelete` y `onUpdate` toman una de las grafías YAML de la tabla siguiente. Solo tienen efecto con `avoidConstraint: false`. Una acción que no declaras deja una clave foránea simple, y el generador nunca infiere una, tampoco en las tablas pivote many-to-many. Un valor desconocido detiene la generación y lista los válidos.

| YAML | Drizzle |
| --- | --- |
| `cascade` | `cascade` |
| `restrict` | `restrict` |
| `no-action` | `no action` |
| `set-null` | `set null` |
| `set-default` | `set default` |

Añadir o cambiar una acción cambia la restricción, así que necesita una migración. Consulta [Gestionar migraciones de esquema](../../guides/backend/manage-schema-migrations/#acciones-referenciales-en-una-relación).

```yaml
relationship:
  type: many-to-one
  aggregateName: ToolsMailbox
  modulePath: tools/mailbox
  key: id
  field: mailbox
  avoidConstraint: false
  onDelete: restrict
```

`modulePath` nombra un `blueprint/<bounded-context>/<module>.module.yaml` que debe existir en el proyecto. Un bounded context de un paquete cumple la condición cuando el paquete está instalado con la CLI 5.2.0 o posterior, porque el render escribe sus YAML en `blueprint/`. Un destino que ni el proyecto ni un paquete instalado aportan detiene la generación con `relationship.modulePath "<path>" does not name an existing schema`.

## Claves de widget

Se declaran en el bloque `widget` de una propiedad.

| Clave | Tipo | Significado |
| --- | --- | --- |
| `hint` | `{ text, example? }` | Añade un tooltip informativo junto a la etiqueta de un campo de formulario. Ambos valores siembran una sola vez las claves i18n `<Field>Hint` y `<Field>Example`, y después el JSON es el dueño. Una propiedad sin `hint` genera la misma salida que antes. |
| `type: dialog-string-list` | | Un `string[]` de texto libre que se edita en un diálogo, abierto desde un resumen de una línea. |
| `type: inline-string-list` | | La misma lista editada en un panel desplegable dentro del formulario. |

Ambos tipos de lista de strings solo son válidos en `type: array` con `arrayOptions.type: varchar`. Cualquier otra declaración detiene la generación y nombra la propiedad. El procedimiento para `hint` y la elección entre los dos widgets de lista están en [Configurar un módulo frontend](../../guides/frontend/configure-a-frontend-module/).

## Claves de front

Se declaran en el bloque `front` del módulo. Esta sección cubre `front.displayField`; las demás claves de `front` están en [Configurar un módulo frontend](../../guides/frontend/configure-a-frontend-module/).

`front.displayField` se declara en el módulo DESTINO y fija la etiqueta que los widgets selectores (`select`, `multiple-select` y la familia `search-select`) muestran para una de sus filas, tanto en la lista de opciones como en el disparador. `grid-select-element` también la lee, solo para la etiqueta del disparador: las columnas de su diálogo salen de las columnas estándar del destino. Admite dos formas:

| Forma | Ejemplo | Significado |
| --- | --- | --- |
| Nombre de campo | `name` | La etiqueta es ese campo. Sin declarar, vale `name`. |
| Plantilla | `'{code} - {name}'` | Cada `{campo}` se sustituye por el valor del campo. El texto fuera de las llaves se conserva tal cual. Un campo nulo se sustituye por una cadena vacía. |

### Placeholder con ruta de relación

Una plantilla puede leer un campo de una relación a-uno del destino con `{<relación>.<campo>}`:

```yaml
# blueprint/business-partner-portal/business-partner.module.yaml
front:
  displayField: '{tenant.name} ({tin})'
```

La ruta es la declaración. Todos los selectores de ese destino cargan la relación y no hay nada más que configurar: listas de opciones, páginas de búsqueda asíncrona y de «cargar más», y el filtro de relación de la lista. Un selector que etiqueta su valor seleccionado a partir del registro (`async-search-select`, `grid-select-element` y los muchos-a-muchos `multiple-search-select` y `async-multiple-search-select`) vuelve a cargar ese valor desde el destino por id al abrir el registro, con las mismas relaciones. Eso supone una petición extra por cada selector así. La recarga cambia etiquetas, nunca los ids enlazados. Una relación nula pinta un segmento vacío.

`catalyst generate` valida la plantilla al cargar el esquema, antes de escribir ningún fichero:

| Regla | Si no se cumple |
| --- | --- |
| Exactamente dos segmentos, `<relación>.<campo>`. | Una ruta más larga se queda como texto literal. |
| `<relación>` es una relación a-uno del destino: un `many-to-one` o un `one-to-one`. | Una relación a-muchos, o un nombre desconocido, detiene la generación. |
| La plantilla tiene al menos un placeholder plano. | La generación se detiene. |
| En un destino con `hasTenant: true`, la relación declara `traversableInTenantScope: true`. | La generación se detiene. El generador nunca añade la bandera. |

Los consumidores que necesitan un único campo (la columna de la clave foránea de una lista, el aviso de borrado, la columna de búsqueda de texto libre) usan el primer placeholder plano (`tin` arriba) y no cargan la relación. Una plantilla sin rutas de relación genera exactamente lo mismo que antes.

No se admite: buscar opciones por el campo relacionado, rutas de dos o más saltos, relaciones a-muchos en una etiqueta, ni que las columnas de la propia lista del destino muestren la etiqueta con puntos.

## Filtros de lista

No existe una clave `filterable` ni `filter`. El filtro de cada columna de una lista se deriva del tipo de la propiedad: un `date` recibe un rango, un `enum` un multiselector, una relación muchos-a-uno una búsqueda sobre los registros relacionados, y `json` o `blob` ninguno. La correspondencia está en la [referencia de filtros tipados de tabla](../frontend/typed-table-filters/#del-tipo-yaml-al-tipo-de-filtro).

## Relacionado

- [Escritura de propiedades](../../concepts/backend/property-writability/) — qué hacen `readOnly` y `createOnly`.
- [Alcance por tenant](../../concepts/backend/tenant-scope/) — qué hacen `hasTenant` y `traversableInTenantScope`.
- [Referencia de filtros tipados de tabla](../frontend/typed-table-filters/) — qué tipo de propiedad recibe qué filtro de lista.
- [Referencia de campos personalizados](../custom-fields/) — `hasCustomFields` y su superficie generada.
- [Auditoría de cambios de datos](../../concepts/backend/data-change-auditing/) — qué registra una escritura auditada y qué oculta.
