---
title: Monitoriza una integración HTTP
description: Declara una integración, crea su cliente monitorizado, agrupa llamadas bajo una clave de negocio, concede el acceso de lectura y comprueba el registro de lo enviado y recibido.
---

## Objetivo

Conseguir que las llamadas salientes de una integración dejen un registro que puedas leer en la aplicación de administración, con los campos sensibles ocultos.

## Antes de empezar

- Tu proyecto tiene el paquete `tools`, que trae el bounded context `auditing` y enlaza `AUDITING_HTTP_MONITOR`. Sin un provider enlazado, un consumidor que inyecta el token falla al arrancar nombrándolo.
- `AUDITING_HTTP_COMMUNICATION_ENABLED` está ausente o vale `true`.
- El código que hace la llamada se ejecuta dentro de un [contexto de petición](../carry-the-request-context-into-background-work/): una petición HTTP, un worker o un cron con `@WithSystemContext`.

## Pasos

1. **Declara la integración** en un fichero `*.declaration.ts` junto a su consumidor.

   ```ts
   export const SAP_HTTP_MONITOR_DECLARATION: HttpMonitorDeclaration = {
     system: 'sap', // kebab-case, hasta 63 caracteres
     level: 'PAYLOAD', // 'METADATA' no guarda cabeceras ni cuerpos
     maskedBodyFields: ['access_token'], // claves de cuerpo exactas, sensibles a mayúsculas
   };
   ```

   Elige `METADATA` cuando el payload ya vive en otro sitio o cuando podría llevar datos personales que no necesitas. Lista en `maskedBodyFields` toda clave de cuerpo que pueda contener un secreto.

2. **Inyecta el monitor y crea el cliente una sola vez**, en el constructor. Los consumidores de un bounded context importan el token de `@bridges/auditing/http-communication/index.js`; el código del scaffold lo importa de `@aurora/modules`.

   ```ts
   constructor(@Inject(AUDITING_HTTP_MONITOR) monitor: HttpMonitor) {
     this.http = monitor.createHttpService(SAP_HTTP_MONITOR_DECLARATION);
   }
   ```

   Para un SDK o para código que usa el `fetch` global, pasa `monitor.createFetch(...)`:

   ```ts
   new Anthropic({ fetch: monitor.createFetch({ system: 'anthropic', level: 'METADATA' }) });
   ```

   Deja de inyectar `HttpService` para esa integración: una llamada hecha con cualquier otro cliente no se registra. Las opciones por petición, como `httpsAgent`, `auth` y `timeout`, siguen funcionando, y las credenciales que pasas con `auth` nunca se guardan.

3. **Agrupa las llamadas relacionadas bajo una clave de negocio** cuando quieras encontrarlas por un identificador de negocio, como un número de envío.

   ```ts
   await this.monitor.withBusinessKey(shipmentKey, () => this.push(shipment));
   ```

   La clave debe tener entre 1 y 255 caracteres o la llamada lanza un error. Toda llamada monitorizada hecha dentro del callback la lleva.

4. **No mutes la respuesta en el sitio.** Trata `response.data` de un `HttpService` monitorizado como de solo lectura: cópialo antes de cambiarlo.

5. **Concede el permiso de lectura.** Asigna `auditing.httpCommunication.get` a los roles que puedan leer el log. Asignarlo a los roles es manual, como el resto de permisos; viene sembrado solo para administradores.

## Comprueba que funcionó

Haz una llamada y espera unos segundos: los registros se vuelcan cada 2 segundos, o en cuanto hay 100 esperando. Abre el listado de comunicaciones HTTP en el área de auditoría de la aplicación de administración. Deberías ver una fila con tu `system`, el método, el estado, la duración y, si la usaste, la clave de negocio. Busca por clave de negocio o filtra por sistema. Abre el detalle: una llamada `PAYLOAD` muestra las cabeceras con valores `[masked]` y los cuerpos.

## Solución de problemas

- **No aparece ninguna fila y el log dice `HTTP call of system '<system>' not recorded: no request context open`.** Quien llama no tiene contexto de petición. Ábrelo en quien llama: `@WithSystemContext` en un cron, `RequestContext.runFromJob` en un worker.
- **El cuerpo muestra «no guardado».** El cuerpo supera 8 MiB, o la declaración lista campos y el cuerpo nombra uno sin poder enmascararse por clave. Haz que la integración envíe JSON o un formulario, o asume que ese cuerpo no se conserva.
- **La aplicación falla al arrancar nombrando `AUDITING_HTTP_MONITOR`.** El proyecto no enlaza el provider: el paquete `tools` no está instalado, o se añadió un consumidor sin él.
- **La aplicación falla al arrancar nombrando `AUDITING_HTTP_COMMUNICATION_ENABLED`.** El valor no es `true` ni `false`.
- **El registro muestra un valor que cambió tu código.** Mutaste `response.data` en el sitio; consulta el paso 4.

## Relacionado

- [Concepto: Monitorización de comunicaciones HTTP](../../../concepts/backend/http-communication-monitoring/)
- [Concepto: Ports entre bounded contexts](../../../concepts/backend/cross-bounded-context-ports/)
- [Referencia: Manifiesto de paquete, `AUDITING_HTTP_COMMUNICATION_ENABLED`](../../../reference/package-manifest/#variables-de-entorno-que-escribe-un-paquete)
