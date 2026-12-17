---
title: Lleva el contexto de petición al trabajo en segundo plano
description: Da a un worker y a un productor de BullMQ, a un scheduler de jobs, a un cron, a un listener de eventos y a un turno de WebSocket el contexto de petición que necesitan, y léelo desde cualquier capa.
---

## Objetivo

Conseguir que cada punto de entrada de tu código abra o herede un contexto de petición, para que cualquier capa pueda leer quién actúa, los tenants y el id de correlación.

## Antes de empezar

- Tu backend usa `@aurorajs.dev/core-back` 6.4.0 o posterior.
- HTTP no requiere nada de tu parte: `CoreModule.forRoot` registra el middleware y el guard de autenticación rellena el actor. Un módulo de test que compone sus propios módulos, sin `CoreModule`, importa `RequestContextModule` por su cuenta.
- Lee [Contexto de petición](../../../concepts/backend/request-context/) para saber qué contiene el contexto.

## Pasos

1. **Lee el contexto.** Desde cualquier capa, dentro de un contexto abierto:

   ```ts
   import { RequestContext } from '@aurorajs.dev/core-back';

   const actor = RequestContext.actor; // { kind, id } | null
   const impersonatedBy = RequestContext.impersonatedBy; // string | null
   const tenants = RequestContext.tenants; // readonly string[]
   const correlationId = RequestContext.correlationId; // string
   ```

2. **Envuelve los datos de cada job que encoles.** El productor debe ejecutarse dentro de un contexto.

   ```ts
   await this.queue.add('my-job', RequestContext.toJobData({ id }), options);
   ```

3. **Ejecuta el cuerpo del worker dentro del contexto del job.**

   ```ts
   async process(job: Job<MyJobData>): Promise<void> {
     return RequestContext.runFromJob(job.data, () => this.service.handle(job.data));
   }
   ```

4. **Declara un actor de sistema en un scheduler de jobs.** Usa `toScheduledJobData` en la plantilla, nunca `toJobData`.

   ```ts
   await queue.upsertJobScheduler(id, repeat, {
     name: 'pull',
     data: RequestContext.toScheduledJobData({}, 'sap-integration.sap-pull'),
   });
   ```

5. **Declara un actor de sistema en cada método `@Cron` y `@Interval`.** El id es `<bounded-context>.<job>`. El orden de los decoradores no importa.

   ```ts
   @Cron(CronExpression.EVERY_HOUR)
   @WithSystemContext('o-auth.token-retention')
   async purge(): Promise<void> { … }
   ```

6. **En un gateway de WebSocket, abre un contexto por turno** con `RequestContext.run(seed, fn)` una vez autenticada la cuenta, con un id de correlación nuevo en cada turno. El seed es `{ correlationId, actor, impersonatedBy, tenants }`.

7. **No toques los listeners de eventos.** Un listener de `@OnEvent` hereda el contexto del emisor.

8. **Envuelve las escrituras de un hook `@OnWorkerEvent('failed')`.** El hook se ejecuta fuera de `process()`, así que no tiene contexto. Restaura el del propio job con `runFromJob`:

   ```ts
   @OnWorkerEvent('failed')
   async onFailed(job: Job<MyJobData>, error: Error): Promise<void> {
     this.logger.error(error.message); // solo log: no necesita contexto
     await RequestContext.runFromJob(job.data, () => this.service.markDead(job.data.id));
   }
   ```

9. **Si actualizas los datos de un job, conserva el sobre.** `updateData` sustituye todo el objeto de datos: incluye la clave `__requestContext`, por ejemplo extendiendo el `job.data` anterior, o el siguiente intento falla.

## Verifica que funciona

- Una petición responde con la cabecera `x-correlation-id`. Envía la tuya, como `x-correlation-id: order-2026_000123`, y la respuesta la devuelve.
- Registra `RequestContext.correlationId` en un worker: coincide con el id de la petición que encoló el job.
- Una ejecución de un cron lee `RequestContext.actor` como `{ kind: 'system', id: '<bounded-context>.<job>' }`.

## Solución de problemas

**`RequestContextNotOpenError`.** El código se ejecuta fuera de cualquier contexto: un seeder, el REPL, un hook `onApplicationBootstrap`, o un productor llamado desde un punto de entrada que no es ninguno de los anteriores. Abre uno ahí con `RequestContext.run`, o mueve la llamada a un punto de entrada cubierto. Un hook `@OnWorkerEvent('failed')` que escribe lo cubre el paso 8: envuelve sus escrituras en `RequestContext.runFromJob(job.data, fn)`.

Importa sobre todo cuando la escritura está auditada: un repositorio [auditado](../../../concepts/backend/data-change-auditing/) lanza este error antes de escribir nada, así que un seeder de arranque de una entidad auditada debe abrir antes un contexto de sistema.

**`RequestContextEnvelopeMissingError`.** Los datos del job no tienen un `__requestContext` válido. Envuélvelos con `toJobData` o `toScheduledJobData` en el productor, o conserva la clave al llamar a `updateData`. Un job encolado antes de que existiera el sobre también falla: vacía las colas antes de desplegar.

**Un cron deja de ejecutarse tras añadir `@WithSystemContext`.** No debería pasar: el decorador copia los metadatos que lee `@nestjs/schedule`. Comprueba que el método sigue teniendo `@Cron` o `@Interval`.

## Relacionado

- [Concepto: Contexto de petición](../../../concepts/backend/request-context/)
- [Guía: Declarar las colas de un bounded context](../declare-bc-queues/)
- [Concepto: Auditoría de cambios de datos](../../../concepts/backend/data-change-auditing/)
