---
title: Vistas guardadas de tabla
description: Cómo el bounded context tools guarda en el servidor las vistas de un listado (personales, compartidas por tenant y el puntero a la vista activa de la cuenta), quién las ve y quién las edita.
---

## Por qué existe

La configuración de un listado es más que sus filas: los filtros que el usuario compuso, el orden, las columnas que ocultó o fijó. Si solo vive en el navegador, se pierde al cambiar de dispositivo y no se puede pasar a un compañero. El `meta` de la cuenta tampoco sirve, porque solo lo lee su propietario y un elemento nunca se reemplaza, de modo que una vista compartida con un equipo no tendría dónde vivir.

La capacidad table-view del bounded context `tools` es la parte de servidor de esa necesidad. Una fila es una vista con nombre de un listado, identificado por su [`tableId`](../../frontend/data-table-working-state/).

## Cómo funciona

### Qué contiene una vista

Una fila `ToolsTableView` tiene un `tableId`, un `name`, una cuenta propietaria, un indicador `isShared`, un tenant (solo si es compartida), un indicador `isDefault`, un `activeViewId` y un `state`. El estado tiene exactamente tres claves opcionales, con la misma forma que usa la URL:

| Clave | Contiene |
| --- | --- |
| `filter` | el parámetro `filter` de la URL, el árbol de filtros en base64url |
| `sort` | el parámetro `sort` de la URL, `col` o `-col` |
| `columns` | la disposición de columnas: `columnPinning`, `columnVisibility`, `columnOrder` |

La búsqueda, la página y el tamaño nunca forman parte de una vista. Cualquier otra clave se rechaza con un `400`, igual que un estado de más de 16 KB. El servidor no valida los nombres de columna, porque no conoce las columnas de un listado: el cliente debe pasar el `filter` y el `sort` guardados por el parser del estado de trabajo antes de usarlos.

### Quién ve una vista

Una cuenta ve dos tipos de filas para un `tableId`:

- sus vistas **personales**;
- las vistas **compartidas** cuyo tenant es uno de sus tenants directos o un antecesor de alguno de ellos.

Una cuenta sin tenants no ve ninguna vista compartida, nunca todas. Los antecesores salen de `dAncestorTenants`, una lista de solo lectura en la cuenta (consulta [Alcance por tenant](../tenant-scope/)). El módulo declara `hasTenant: false` a propósito: el alcance de tenant generado cubre tenants directos y descendientes, que es la dirección contraria, así que esta regla de visibilidad se escribe a mano.

### Permisos

Toda operación exige el permiso de lectura del propio listado, derivado del `tableId`: `<bc>.<module>.<variant>` pasa a ser `<bc>.<module>.get`. El cliente nunca lo envía y `iam.sudo` no lo omite. Un listado cuyo permiso de lectura no siga ese nombre no puede guardar vistas.

Compartir requiere el permiso global `tools.tableView.share`, sembrado sin rol como todos los permisos, así que lo asignas a mano. Una vista compartida pertenece a un tenant directo de su propietario. Lo elige el propietario cuando hay varios y el servidor nunca decide.

### Quién edita una vista

Solo el propietario edita o elimina una vista. Una cuenta con `iam.sudo` también edita y elimina las vistas **compartidas** de otras cuentas, limitado a `name` y `state`, y nunca sus vistas personales, que siguen invisibles para ella. El propietario de una fila es siempre la cuenta del token: ningún payload lleva un propietario.

### La fila predeterminada y la vista activa

Cada cuenta tiene como máximo una fila **predeterminada** automática por `tableId`. No es una vista que el usuario vea: guarda solo `activeViewId`, el id de la vista que la cuenta eligió por última vez en ese listado, de modo que una sesión nueva parte de ella y la elección acompaña a la cuenta entre navegadores. Su `state` queda vacío. Su id se deriva de la cuenta y del `tableId`, y se escribe con un upsert, de modo que dos escrituras simultáneas convergen en una sola fila.

`activeViewId` es un id simple, sin clave foránea, a propósito. Una vista puede dejar de ser visible sin haberse eliminado (su propietario deja de compartirla, por ejemplo), y una clave foránea cubriría solo el borrado. El cliente resuelve el puntero contra las vistas que la cuenta puede ver y vuelve a «Vista predeterminada» cuando no está entre ellas (consulta [Gestor de vistas guardadas](../../frontend/table-views-manager/)). `null` significa «Vista predeterminada», las columnas declaradas del propio listado, que nunca se guarda.

Los cambios de columnas hechos a mano (visibilidad, orden, pinning) no llegan al servidor: duran lo que la sesión de la pestaña del navegador. Solo viaja la vista activa.

### Operaciones

| Operación GraphQL | Finalidad |
| --- | --- |
| `toolsGetVisibleTableView(tableId)` | las vistas de un listado que la cuenta puede ver, la predeterminada primero |
| `toolsCreateOwnTableView` | crear una vista personal o compartida |
| `toolsUpdateOwnTableView` | cambiar nombre, estado o si se comparte |
| `toolsDeleteOwnTableView(id)` | eliminar una vista |
| `toolsSetActiveTableView(payload)` | registrar en su fila predeterminada la vista activa de la cuenta en un listado (`tableId`, `viewId` o `null`) |

Son las únicas escrituras. `set-active` solo toca la fila predeterminada de quien llama y exige el permiso de lectura del listado; no comprueba que `viewId` sea visible, porque el puntero nunca da acceso a la vista de otra cuenta. El módulo no tiene pantalla de administración ni API de lectura genérica: estas cinco operaciones son toda su superficie, así que ningún permiso permite saltarse las reglas de propiedad. Su único permiso es `tools.tableView.share`.

### Eliminar una cuenta

Al eliminar una cuenta se eliminan sus vistas personales, la predeterminada incluida, y sus vistas compartidas se quedan sin propietario. Solo el listener de `tools` reacciona al evento `iam.account.deleted`, sin importar nada de IAM.

## Cuándo aplica

- Un usuario quiere el mismo filtro, orden y columnas en todos sus navegadores, o una vista de listado que un compañero pueda abrir.
- Te preguntas por qué una vista compartida no aparece para una cuenta: revisa sus tenants directos, `dAncestorTenants` y el permiso de lectura del listado.

## Compromisos y límites

- **Las filas predeterminadas antiguas conservan un `state.columns` sin uso.** Se eliminó la vía de columnas en el servidor; nada lee esa clave y no se ejecuta ninguna limpieza. Las disposiciones de `localStorage` también se abandonan.
- **Los antecesores se refrescan al emitir el token.** Reasignar el padre de un tenant cambia qué vistas compartidas ve una cuenta en su siguiente inicio de sesión, nunca qué datos lee.
- **Pueden quedar filas huérfanas.** El listener de borrado no es transaccional. Si falla cuando la cuenta ya no existe, las vistas personales quedan invisibles y el error se registra.
- **Un hub no limpia vistas.** Un satélite nunca recibe el evento de borrado de una cuenta del hub.
- **El borrado de un compañero cambia tu próxima entrada.** Si tu vista activa es una vista compartida que su propietario elimina o deja de compartir, la próxima vez que abras el listado se limpian su filtro y su orden, con un aviso. Las columnas de tu sesión se conservan.

## Relacionado

- [Estado de trabajo de las tablas](../../frontend/data-table-working-state/): el `tableId`, la forma del estado en la URL y el parser.
- [Alcance por tenant](../tenant-scope/): `dTenants` como alcance de datos y `dAncestorTenants` solo como visibilidad.
- [Gestor de vistas guardadas](../../frontend/table-views-manager/): el selector, los diálogos y cómo se aplica una vista.
- [Referencia del estado de trabajo de las tablas](../../../reference/frontend/data-table-working-state/): los puertos de los almacenes y las claves de almacenamiento.
