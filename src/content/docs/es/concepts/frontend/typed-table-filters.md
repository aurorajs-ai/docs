---
title: "Filtros tipados de tabla"
description: "Por qué una columna de lista filtra según su tipo de dato, cómo se combinan las condiciones en grupos AND/OR, cómo se filtra una relación por registro y se restaura desde la URL antes de la primera petición, y qué deja fuera el diseño."
---

## Por qué existe

Un filtro de columna que ofrece texto libre para todo es incorrecto para la mayoría de las columnas. No puedes pedir las facturas entre dos fechas, los importes de 100 a 500, el estado «borrador o contabilizada» ni un proveedor elegido por nombre. Y un filtro de texto sobre el nombre de un registro relacionado es ambiguo: dos entidades legales pueden compartir nombre visible.

Los filtros tipados lo resuelven con dos ideas:

- Cada columna filtrable declara **un tipo de filtro**. El tipo fija el control que ve el usuario, los operadores que ofrece, los valores que acepta la URL y la consulta a la que se compila.
- Las condiciones forman un **árbol** de grupos AND/OR, no una lista plana unida por AND. El árbol es el mismo valor en la interfaz, en la URL y en la consulta.

## Cómo funciona

### Un tipo por columna, derivado del dato

El tipo de filtro sale del tipo de la propiedad en el YAML del módulo, así que el YAML no declara nada para ello. Una propiedad `date` recibe un rango de fechas, un `enum` un multiselector con sus opciones, un `boolean` un selector Sí / No, una relación muchos-a-uno una búsqueda sobre los registros relacionados. Los tipos sin un filtro con sentido (`json`, `blob`) simplemente no son filtrables. La correspondencia completa está en la [referencia](../../../reference/frontend/typed-table-filters/).

En la columna, el tipo es un dato plano. Una columna es `filterable` solo si además declara su `filter`, y el comprobador de tipos rechaza una sin la otra, de modo que una columna escrita a mano no puede caer en silencio a texto.

### El árbol de filtro

Un filtro es un árbol. Una **hoja** es una condición: una columna, un operador y un valor. Un **grupo** une a sus hijos con un operador, AND u OR. La raíz es siempre un grupo, y un grupo puede contener un nivel de subgrupos.

```text
status es uno de (draft, posted)
AND ( amount = 100 OR isPaid = No )
```

Dos reglas mantienen el significado predecible:

- **Un operador por grupo.** Para mezclar AND y OR añades un subgrupo; el constructor le da el operador contrario al de su padre, que es precisamente la razón de que exista un subgrupo.
- **Un rango es una sola hoja.** `between` lleva los dos extremos, y un extremo vacío queda abierto («desde ese día en adelante»). Dos hojas separadas, «desde» y «hasta», dentro de un grupo OR se leerían como «desde X O hasta Y».

El constructor se abre en un panel lateral y edita un **borrador**. Nada llega a la lista hasta que el usuario aplica, salvo Limpiar, que quita el filtro aplicado al instante. Cerrar el panel con X, Esc o un clic fuera conserva el borrador para la siguiente apertura; Cancelar lo descarta.

La barra muestra un botón dividido. La primera parte abre el panel. La segunda parte existe solo mientras hay un filtro aplicado, muestra cuántas condiciones de primer nivel hay y abre un popover con un chip por nodo de primer nivel y un botón Limpiar. Un subgrupo es un chip, y quitar un chip quita ese nodo entero, así que nunca convierte un OR en un AND. Los chips viven en el popover, no en la barra, por lo que la tabla no se desplaza cuando cambia un filtro.

### El mismo árbol en la URL

El árbol viaja en el parámetro `filter` de la URL descrito en [Identidad y estado de trabajo de la data-table](../data-table-working-state/). El parser valida cada hoja contra el tipo de su columna: el operador debe pertenecer al tipo y cada valor debe tener la forma correcta (un número, un día real del calendario, una de las opciones declaradas, un uuid). Cualquier dato inválido descarta el filtro entero con un aviso, como antes. El constructor habilita Aplicar solo cuando el parser aceptaría el borrador, de modo que la URL siempre puede restaurar lo que el usuario aplicó.

### Las columnas de relación filtran por registro, no por texto

Una columna muchos-a-uno (por ejemplo `legalEntity.name`) se filtra eligiendo registros por nombre en un selector con búsqueda asíncrona. La condición guarda sus **ids**, y la consulta filtra por la clave foránea (`legalEntityId`), no por el texto visible. La columna sigue mostrando nombres, y la búsqueda parcial por nombre queda en el cuadro de búsqueda global.

Los nombres nunca se guardan en el árbol ni en la URL, solo los ids. La lista es la dueña de la fuente de datos que convierte ids en nombres, porque la configuración de lista del módulo destino llega como dato y la capa del framework no sabe nada de ningún bounded context.

### Restaurar un filtro de relación antes de la primera petición

Una URL guardada puede contener ids que se han borrado desde entonces. Para no mostrar una página que luego cambia, la lista no pide datos primero:

1. El resolver de la ruta parsea la URL y encuentra una condición de relación. Marca el filtro como *diferido* (aún no se puede decidir) y se salta la primera petición.
2. El componente arranca con su estado de carga y busca los ids en el módulo destino.
3. Si todos los ids existen, se aplica el filtro y la tabla pide los datos una vez, con los nombres ya en los chips.
4. Si falta algún id, se descarta el filtro **entero** con un aviso, y la tabla pide los datos una vez sin él.

Esto reutiliza el mecanismo de diferido que ya usan las columnas de custom fields.

## Cuándo aplica

- Una lista generada muestra un botón de filtros con controles tipados: rangos, selectores, búsqueda sobre registros relacionados.
- Abres o compartes un enlace cuyo parámetro `filter` contiene `between`, `in` u `or`.
- Una lista muestra un aviso de que se descartó un filtro porque se borró un registro relacionado.
- Escribes una lista a mano y quieres el mismo comportamiento de filtros que una generada.

## Compromisos y límites

- **Solo dos niveles.** Un grupo raíz y un nivel de subgrupos. El parser rechaza árboles más profundos; la URL se mantiene acotada y el constructor legible.
- **Se descarta el filtro entero.** Un registro relacionado ausente o una hoja inválida descartan todo el filtro. Quitar una sola rama de un OR cambiaría el resultado en silencio.
- **`notIn` sigue la semántica de SQL.** «Es ninguno de» excluye las filas cuya clave foránea o valor de enum está vacío (`NULL`). No hay opción «o está vacío».
- **Una consulta antes de la primera petición.** Una lista abierta con un filtro de relación espera un viaje de ida y vuelta y muestra su estado de carga mientras tanto.
- **Precisión numérica.** Los valores numéricos se compilan con `Number`, así que un `bigint` por encima de 2^53 pierde precisión.
- **Las columnas de custom fields siguen con texto libre.** Conservan los seis operadores de texto que tenían; los filtros tipados para ellas no forman parte de este cambio.
- **Sin filtro en rutas profundas escritas a mano.** Una columna que lee un campo relacionado a través de una ruta sin clave foránea propia (por ejemplo `businessPartner.tenant.name`) no se convierte en filtro de relación.
- **Las URL guardadas con el formato anterior fallan una vez.** `greaterThan` o `lessThan` sobre una columna de texto, u operadores de texto libre sobre una columna de relación, ya no son válidos. El filtro se descarta con un aviso.
- **Superficie de las capas flotantes en el tema oscuro neutro.** `--popover` ahora es igual a `--card`, de modo que los toggles y los bordes dentro del panel de filtros, los diálogos y los menús se ven en modo oscuro.

## Relacionado

- [Guía: Añadir filtros tipados a una lista](../../../guides/frontend/add-typed-filters-to-a-list/) — cómo una columna obtiene su filtro y cómo conectar una lista escrita a mano.
- [Referencia: Filtros tipados de tabla](../../../reference/frontend/typed-table-filters/) — tipos, operadores, reglas de valor y forma de la hoja.
- [Identidad y estado de trabajo de la data-table](../data-table-working-state/) — el parámetro de la URL, el parser y el mecanismo de diferido.
- [Paletas de theme](../theme-palettes/) — cómo la paleta activa define las superficies.
