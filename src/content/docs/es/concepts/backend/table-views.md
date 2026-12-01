---
title: Vistas guardadas de tabla
description: Cómo el bounded context tools guarda en el servidor las vistas de un listado (personales, compartidas por tenant y la predeterminada automática), quién las ve, quién las edita y cómo la disposición de columnas acompaña a la cuenta.
---

## Por qué existe

La configuración de un listado es más que sus filas: los filtros que el usuario compuso, el orden, las columnas que ocultó o fijó. Si solo vive en el navegador, se pierde al cambiar de dispositivo y no se puede pasar a un compañero. El `meta` de la cuenta tampoco sirve, porque solo lo lee su propietario y un elemento nunca se reemplaza, de modo que una vista compartida con un equipo no tendría dónde vivir.

La capacidad table-view del bounded context `tools` es la parte de servidor de esa necesidad. Una fila es una vista con nombre de un listado, identificado por su [`tableId`](../../frontend/data-table-working-state/).

## Cómo funciona

### Qué contiene una vista

Una fila `ToolsTableView` tiene un `tableId`, un `name`, una cuenta propietaria, un indicador `isShared`, un tenant (solo si es compartida), un indicador `isDefault` y un `state`. El estado tiene exactamente tres claves opcionales, con la misma forma que usa la URL:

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

### La vista predeterminada y la disposición de columnas

Cada cuenta tiene como máximo una vista personal **predeterminada** automática por `tableId`. Guarda solo columnas y es el lugar en el servidor de la disposición de columnas. Su id se deriva de la cuenta y del `tableId`, y se escribe con un upsert, de modo que dos guardados simultáneos convergen en una sola fila.

El selector de columnas no escribe directamente en `localStorage`. Pasa por el puerto `DataTableLayoutStore`, con tres operaciones: `load`, `save` y `clear`. El scaffold enlaza un adaptador que guarda la disposición en `localStorage` (clave `au-data-table-state:<tableId>`). Con el paquete `tools` instalado, se enlaza un adaptador que carga la vista predeterminada, agrupa los guardados con una espera de 500 ms y los envía al servidor, de modo que la disposición acompaña a la cuenta entre navegadores. Un guardado fallido no muestra ningún mensaje bloqueante y se reintenta en el siguiente cambio.

### Operaciones

| Operación GraphQL | Finalidad |
| --- | --- |
| `toolsGetVisibleTableView(tableId)` | las vistas de un listado que la cuenta puede ver, la predeterminada primero |
| `toolsCreateOwnTableView` | crear una vista personal o compartida |
| `toolsUpdateOwnTableView` | cambiar nombre, estado o si se comparte |
| `toolsDeleteOwnTableView(id)` | eliminar una vista |
| `toolsSaveDefaultColumnsTableView` | crear o reemplazar las columnas de la vista predeterminada |

Son las únicas escrituras. La pantalla de administración generada del módulo es de solo lectura, así que un administrador no puede saltarse las reglas de propiedad.

### Eliminar una cuenta

Al eliminar una cuenta se eliminan sus vistas personales, la predeterminada incluida, y sus vistas compartidas se quedan sin propietario. Solo el listener de `tools` reacciona al evento `iam.account.deleted`, sin importar nada de IAM.

## Cuándo aplica

- Un usuario quiere las mismas columnas en todos sus navegadores, o una vista de listado que un compañero pueda abrir.
- Te preguntas por qué una vista compartida no aparece para una cuenta: revisa sus tenants directos, `dAncestorTenants` y el permiso de lectura del listado.
- Enlazas tu propio almacenamiento de disposiciones de columnas implementando `DataTableLayoutStore`.

## Compromisos y límites

- **Las disposiciones de `localStorage` no se migran.** Con `tools` instalado, cada usuario parte de la disposición por defecto.
- **Los antecesores se refrescan al emitir el token.** Reasignar el padre de un tenant cambia qué vistas compartidas ve una cuenta en su siguiente inicio de sesión, nunca qué datos lee.
- **Pueden quedar filas huérfanas.** El listener de borrado no es transaccional. Si falla cuando la cuenta ya no existe, las vistas personales quedan invisibles y el error se registra.
- **Un hub no limpia vistas.** Un satélite nunca recibe el evento de borrado de una cuenta del hub.
- **La disposición llega después del primer render.** El selector aplica la del servidor cuando llega, así que puede verse un parpadeo.

## Relacionado

- [Estado de trabajo de las tablas](../../frontend/data-table-working-state/): el `tableId`, la forma del estado en la URL y el parser.
- [Alcance por tenant](../tenant-scope/): `dTenants` como alcance de datos y `dAncestorTenants` solo como visibilidad.
- [Referencia del estado de trabajo de las tablas](../../../reference/frontend/data-table-working-state/): el puerto del almacén de disposición y las claves de almacenamiento.
