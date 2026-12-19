---
title: Add a process to the mobile application
description: Create the descriptor, routes, pages and data access of a guided process, and restrict it to the accounts that hold its permissions.
---

## Goal

Add a guided process that appears only for the accounts allowed to use it.

## Before you start

- The mobile application [runs and you can sign in](../run-and-configure-the-mobile-application/).
- The backend operations of the process exist. Nothing here is generated: you write the process by hand.
- The reference process, `mobile/src/app/processes/operator/item-resolution/`, shows the complete layout. It exists only in the `aurora-catalyst` repository: a new project has no process.

The examples add `driver/delivery-confirmation`.

## Steps

1. **Create the folder** `mobile/src/app/processes/driver/delivery-confirmation/`:

   ```
   delivery-confirmation.process.ts   descriptor
   delivery-confirmation.routes.ts    lazy pages
   data-access/                       API port, its Apollo adapter and an in-memory one
   features/<page>/                   one folder per page
   ```

2. **Write the descriptor.** List the permission of every operation the process calls, lookups included. All of them are required.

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

3. **Write the pages.** Two rules keep the data current:

   - Read in `ionViewWillEnter`, never once when the page is created: Ionic keeps the page alive.
   - Tie the state to the id of the route, because the same page can be shown for another record.

   ```ts
   @Component({
     host: { '(ionViewWillEnter)': 'show()' },
     // …
   })
   ```

4. **Protect the forms.** Add `unsavedChangesGuard` to the route of each page with a form:

   ```ts
   {
     path: ':id/confirm',
     canDeactivate: [unsavedChangesGuard],
     loadComponent: () =>
       import('./features/confirm/confirm.page').then((module) => module.ConfirmPage),
   },
   ```

   The page implements `HasUnsavedChanges` and calls `disableSwipeBackWhileUnsaved` in its constructor. Without that call, the iOS back gesture leaves the previous page on screen while the route is still the form.

5. **Add the data access.** Declare an abstract class with the operations of the process, and implement it with Apollo. Write the GraphQL documents in `data-access/*.graphql.ts` and generate their types:

   ```bash
   pnpm --filter aurora-mobile graphql:types
   ```

   The command reads the schema files of the repository, so no backend has to be running. Every document must be valid GraphQL: if one does not parse, the command fails and names the file. To reuse a selection, declare a real fragment (`fragment ProjectFields on Project { ... }`), spread it with `...ProjectFields` and interpolate the fragment document after the operation (`${projectFieldsFragment}`). Do not interpolate a plain text string inside a selection set.

6. **Register the process** in `mobile/src/app/processes/project-processes.ts`: its descriptor, its route and the binding of its API. This is the only file that names the processes, and `catalyst upgrade` keeps your changes in it.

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

7. **Translate it.** Add the same keys to `mobile/src/i18n/en.json` and `mobile/src/i18n/es.json`.

8. **Grant access on the server.** Give the permissions to a role of the account. If the process moves a record through the state machine by hand, assign a role to that transition too: without one, nobody can run it.

## Verify it worked

```bash
pnpm mobile:test
pnpm mobile:build
```

Then sign in with two accounts. The one with all the permissions sees the process. The other one does not, and typing the address of the process does not open it either.

## Troubleshooting

- **The process does not appear.** The account lacks one of the permissions, or the descriptor is missing from `projectProcesses`.
- **A page shows old data after going back.** It reads in the constructor instead of in `ionViewWillEnter`.
- **The server refuses an upload.** A mutation with a file needs the header `Apollo-Require-Preflight: true`. Copy the `context` of the reference process.
- **`graphql:types` fails with a syntax error.** A document interpolates plain text inside a selection set, so it is not valid GraphQL. Move that text into a fragment, as in step 5.
- **The translation test fails.** A key exists in one catalog only, or its value is empty.

## Related

- [Concept: Mobile application](../../../concepts/mobile/mobile-application/)
- [Adopt the state machine in a module](../../backend/adopt-the-state-machine/)
- [Compose a QueryStatement](../../backend/query-with-querystatement/)
