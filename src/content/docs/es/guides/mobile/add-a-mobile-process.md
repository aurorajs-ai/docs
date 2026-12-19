---
title: Añadir un proceso a la aplicación móvil
description: Crea el descriptor, las rutas, las páginas y el acceso a datos de un proceso guiado, y limítalo a las cuentas que tienen sus permisos.
---

## Objetivo

Añadir un proceso guiado que solo vean las cuentas que pueden usarlo.

## Antes de empezar

- La aplicación móvil [funciona y puedes iniciar sesión](../run-and-configure-the-mobile-application/).
- Las operaciones de backend del proceso ya existen. Aquí no se genera nada: el proceso se escribe a mano.
- El proceso de referencia, `mobile/src/app/processes/operator/item-resolution/`, muestra la estructura completa. Solo existe en el repositorio `aurora-catalyst`: un proyecto nuevo no tiene procesos.

Los ejemplos añaden `driver/delivery-confirmation`.

## Pasos

1. **Crea la carpeta** `mobile/src/app/processes/driver/delivery-confirmation/`:

   ```
   delivery-confirmation.process.ts   descriptor
   delivery-confirmation.routes.ts    páginas con carga diferida
   data-access/                       port de la API, su adapter de Apollo y otro en memoria
   features/<página>/                 una carpeta por página
   ```

2. **Escribe el descriptor.** Incluye el permiso de cada operación que llama el proceso, también los de las consultas auxiliares. Se exigen todos.

   ```ts
   import { ProcessDescriptor } from '@aurora/modules/processes';
   import { cubeOutline } from 'ionicons/icons';

   export const DELIVERY_CONFIRMATION_PATH = 'driver/delivery-confirmation';

   export const deliveryConfirmationProcess: ProcessDescriptor = {
     id: 'driver/delivery-confirmation',
     route: `/${DELIVERY_CONFIRMATION_PATH}`,
     titleKey: 'logistics.deliveryConfirmation.Title',
     icon: cubeOutline,
     permissions: ['logistics.delivery.get', 'logistics.delivery.update'],
   };
   ```

3. **Escribe las páginas.** Dos normas mantienen los datos al día:

   - Lee en `ionViewWillEnter`, nunca una sola vez al crear la página: Ionic la conserva viva.
   - Asocia el estado al id de la ruta, porque la misma página puede mostrarse para otro registro.

   ```ts
   @Component({
     host: { '(ionViewWillEnter)': 'show()' },
     // …
   })
   ```

4. **Protege los formularios.** Añade `unsavedChangesGuard` a la ruta de cada página con formulario:

   ```ts
   {
     path: ':id/confirm',
     canDeactivate: [unsavedChangesGuard],
     loadComponent: () =>
       import('./features/confirm/confirm.page').then((module) => module.ConfirmPage),
   },
   ```

   La página implementa `HasUnsavedChanges` y llama a `disableSwipeBackWhileUnsaved` en su constructor. Sin esa llamada, el gesto de volver de iOS deja en pantalla la página anterior mientras la ruta sigue siendo la del formulario.

5. **Añade el acceso a datos.** Declara una clase abstracta con las operaciones del proceso e impleméntala con Apollo. Escribe los documentos GraphQL en `data-access/*.graphql.ts` y genera sus tipos:

   ```bash
   pnpm --filter aurora-mobile graphql:types
   ```

   El comando lee los ficheros de esquema del repositorio, así que no hace falta un backend en marcha. Todo documento debe ser GraphQL válido: si alguno no se puede analizar, el comando falla y nombra el fichero. Para reutilizar una selección, declara un fragmento real (`fragment ProjectFields on Project { ... }`), úsalo con `...ProjectFields` e interpola el documento del fragmento después de la operación (`${projectFieldsFragment}`). No interpoles una cadena de texto suelta dentro de una selección.

6. **Registra el proceso** en `mobile/src/app/processes/project-processes.ts`: su descriptor, su ruta y el enlace de su API. Es el único fichero que nombra los procesos, y `catalyst upgrade` conserva tus cambios en él.

   ```ts
   export const projectProcesses: readonly ProcessDescriptor[] = [deliveryConfirmationProcess];

   export const projectRoutes: Routes = [
     {
       path: DELIVERY_CONFIRMATION_PATH,
       canActivate: [processGuard(deliveryConfirmationProcess)],
       loadChildren: () =>
         import('./driver/delivery-confirmation/delivery-confirmation.routes').then(
           (module) => module.deliveryConfirmationRoutes,
         ),
     },
   ];

   export const projectProviders: Provider[] = [
     { provide: DeliveryConfirmationApi, useClass: ApolloDeliveryConfirmationApi },
   ];
   ```

7. **Tradúcelo.** Añade las mismas claves a `mobile/src/i18n/en.json` y `mobile/src/i18n/es.json`.

8. **Da acceso en el servidor.** Asigna los permisos a un rol de la cuenta. Si el proceso mueve un registro a mano por la máquina de estados, asigna también un rol a esa transición: sin ninguno, nadie puede ejecutarla.

## Comprueba que funcionó

```bash
pnpm mobile:test
pnpm mobile:build
```

Después inicia sesión con dos cuentas. La que tiene todos los permisos ve el proceso. La otra no lo ve, y tampoco puede abrirlo si escribe su dirección.

## Solución de problemas

- **El proceso no aparece.** A la cuenta le falta alguno de los permisos, o el descriptor no está en `projectProcesses`.
- **Una página muestra datos antiguos al volver.** Lee en el constructor en lugar de en `ionViewWillEnter`.
- **El servidor rechaza una subida.** Una mutación con fichero necesita la cabecera `Apollo-Require-Preflight: true`. Copia el `context` del proceso de referencia.
- **`graphql:types` falla con un error de sintaxis.** Un documento interpola texto suelto dentro de una selección y por eso no es GraphQL válido. Mueve ese texto a un fragmento, como en el paso 5.
- **Falla el test de traducciones.** Una clave existe en un solo catálogo o tiene el valor vacío.

## Relacionado

- [Concepto: Aplicación móvil](../../../concepts/mobile/mobile-application/)
- [Adoptar la máquina de estados en un módulo](../../backend/adopt-the-state-machine/)
- [Componer un QueryStatement](../../backend/query-with-querystatement/)
