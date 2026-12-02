---
title: "Gestor de vistas guardadas"
sidebar:
  order: 3
description: "Por qué toda lista generada tiene un selector de vistas junto a su búsqueda, cómo se aplica y se mantiene activa una vista, y por qué el estado de trabajo y la disposición de columnas duran solo la sesión de la pestaña."
---

## Por qué existe

Un usuario compone un filtro, un orden y una disposición de columnas, y quiere volver a ellos o pasárselos al equipo. Las vistas guardadas en el servidor ([Vistas guardadas de tabla](../../backend/table-views/)) lo almacenan, pero el usuario necesita una pantalla para usarlas.

Había un segundo problema. La copia del estado de trabajo en `localStorage` devolvía una búsqueda olvidada días después, y la lista vacía resultante se leía como datos que faltaban. El gestor resuelve ambos: una vista guardada es lo estable, y todo lo transitorio dura solo la sesión.

## Cómo funciona

### El selector

Junto al cuadro de búsqueda de toda lista que posee su ruta hay un selector con dos grupos: «Mis vistas» (las tuyas, con «Vista predeterminada» la primera) y «Del equipo» (compartidas). La vista activa aparece marcada y muestra una marca de modificada cuando el filtro, el orden o las columnas actuales difieren de ella. Las listas embebidas, los gestores muchos-a-muchos y los diálogos no lo tienen, ni tampoco una aplicación sin el paquete `tools`.

«Vista predeterminada» es virtual: las columnas declaradas de la lista, sin filtro y con el orden por defecto. Nunca se guarda, ni se renombra, ni se comparte, ni se elimina.

### Guardar, editar y eliminar

«Guardar vista actual…» abre un diálogo que pide el nombre y resume lo que se guardará: el filtro, el orden y el número de columnas visibles. Una vista nunca guarda la búsqueda, la página ni el tamaño de página. La vista nueva pasa a ser la activa.

«Compartir con el equipo» aparece solo para una cuenta con `tools.tableView.share` y al menos un tenant directo. El selector de tenant aparece solo cuando tiene más de uno. Editar y eliminar aparecen solo para el propietario, o para `iam.sudo` sobre una vista compartida de otra cuenta. El servidor aplica las mismas reglas; la interfaz solo oculta lo que se rechazaría. Eliminar una vista compartida avisa de que otros usuarios dejarán de verla.

### Aplicar una vista

Elegir una vista aplica su filtro y su orden al estado de trabajo a través del mismo parser estricto que usa una URL, y sus columnas al selector de columnas. La búsqueda, la página y el tamaño actuales se conservan. Un filtro inválido se descarta entero, con un aviso que habla de la vista y no de «el enlace». Los ids de columna que la lista ya no tiene se descartan, con otro aviso.

La vista activa viaja en el parámetro `view` de la URL y, además, la vista activa de la cuenta en cada lista se registra en el servidor, de modo que acompaña a la cuenta entre sesiones y dispositivos.

### Qué dura cuánto

| Estado | Dura |
| --- | --- |
| Vista activa | entre sesiones y dispositivos (servidor) |
| Búsqueda, página, filtro y orden manuales | la sesión de la pestaña del navegador (`sessionStorage`) |
| Visibilidad, orden y pinning de columnas cambiados a mano | la sesión de la pestaña del navegador (`sessionStorage`) |
| Cualquier cosa en la URL | la URL: un enlace compartido gana a todo lo guardado |

Una sesión nueva no tiene copia, así que la lista arranca desde la vista activa tal como está: su filtro, su orden y sus columnas. Con «Vista predeterminada» o sin vista activa, arranca desde las columnas declaradas. La primera petición espera a la vista activa, así que la lista muestra su estado de carga y luego pide los datos una sola vez.

### Cuando una vista deja de estar disponible

Si la vista activa de la cuenta se elimina o se deja de compartir, la siguiente entrada limpia el filtro y el orden, deja «Vista predeterminada» como activa y muestra un aviso. Las columnas se conservan: la disposición de columnas de la sesión es del usuario hasta que este elige una vista. Un enlace que lleva un `view` que el destinatario no puede ver conserva su filtro y su orden, quita el parámetro `view` y no muestra aviso, de modo que no se revela nada de esa vista.

## Cuándo aplica

- Abres cualquier lista generada en una aplicación con `tools`.
- Ves que una lista arranca filtrada porque tu vista activa tiene un filtro.
- Una vista compartida de un compañero desaparece de tu selector.
- Escribes una lista a mano y quieres el gestor (consulta la [guía](../../../guides/frontend/wire-a-list-to-the-url-working-state/)).

## Compromisos y límites

- **Los cambios de columnas no persisten.** Una sesión nueva olvida las columnas ocultadas o movidas, salvo que se guardaran en una vista. Es deliberado: solo viaja la vista activa.
- **El estado es por pestaña.** Una pestaña nueva parte de la vista activa.
- **Las copias antiguas se abandonan.** Las copias en `localStorage` del estado de trabajo y de la disposición de columnas nunca se leen ni se migran.
- **No se limpian las filas predeterminadas antiguas.** Las filas de la antigua disposición de columnas en el servidor conservan un `state.columns` sin uso.
- **Las vistas se validan tarde.** El servidor no conoce las columnas de una lista, así que el parser del cliente comprueba el filtro guardado cada vez que se aplica.

## Relacionado

- [Concepto: Vistas guardadas de tabla](../../backend/table-views/): la parte de servidor, con filas, visibilidad y permisos.
- [Concepto: Identidad y estado de trabajo de la data-table](../data-table-working-state/): el `tableId`, la forma de URL y el parser.
- [Guía: Conectar una lista escrita a mano al estado de trabajo en la URL](../../../guides/frontend/wire-a-list-to-the-url-working-state/)
- [Referencia: Estado de trabajo de la data-table](../../../reference/frontend/data-table-working-state/): el puerto `DataTableViewsStore` y los inputs del componente.
