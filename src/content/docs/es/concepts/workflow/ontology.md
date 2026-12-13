---
title: "Ontología: objetos, reglas, acciones y procesos"
description: Cómo los cuatro artefactos de un bounded context (el modelo de datos, las reglas de negocio, las acciones guiadas y los procesos) describen juntos una aplicación en términos de negocio, qué pregunta responde cada uno y dónde están hoy sus límites.
---

## Por qué existe

Cada bounded context se describe con cuatro artefactos. Cada uno tiene su propia página, y cada página explica su artefacto aislado. Lo que ninguna explica es cómo encajan.

Juntos forman una **ontología**: un vocabulario compartido que describe la aplicación en términos de negocio (qué objetos hay, qué debe cumplirse, qué puede hacer el usuario y para qué). Una persona que llega nueva a un bounded context, o un agente que trabaja en él, entiende la aplicación leyendo esas cuatro piezas, sin empezar por el código.

## Cómo funciona

### Cuatro capas

```
PROCESO   intención: un objetivo y el orden para llegar a él
   | ordena
ACCIÓN    lo que hace el usuario: abrir una pantalla o crear un registro
   | la gobiernan
REGLA     lo que debe cumplirse siempre, y por qué
   | sobre
OBJETO    los datos y sus relaciones
```

Cada capa usa la de abajo:

- Una regla habla de un objeto. Su campo «Trigger en» nombra el objeto y la operación que la disparan, por ejemplo «`equipment` (creación y actualización)».
- Una acción lleva al usuario a la pantalla de un objeto.
- Un proceso ordena las pantallas por las que pasa el usuario hacia un objetivo, y cita las reglas que lo limitan.

### Un artefacto por pregunta

| Capa | Pregunta | Artefacto | Quién lo lee |
| --- | --- | --- | --- |
| Objeto | ¿Qué datos hay y cómo se relacionan? | `blueprint/<bc>/<module>.module.yaml` | La CLI, al generar el código |
| Regla | ¿Qué debe cumplirse siempre, y por qué? | `blueprint/<bc>/business-rules/<aggregate>.md` | Las personas y los agentes que cambian el código |
| Acción | ¿Qué puede hacer el usuario, y en qué pantalla? | `blueprint/<bc>/actions.yaml` | El asistente y la paleta de comandos, en ejecución |
| Proceso | ¿Para qué objetivo trabaja el usuario, y en qué orden? | `blueprint/<bc>/processes.yaml` | La compilación del manual |

Solo las acciones se leen en ejecución. El asistente las recibe compiladas en el índice del manual y ofrece únicamente las que el usuario tiene permiso para abrir. Los otros tres artefactos se leen al generar, al compilar o al cambiar el código.

### Dónde se une una regla

Una regla se une sobre todo a lo que hace el usuario, porque su «Trigger en» nombra una operación sobre un objeto. Un proceso recibe esas reglas a través de sus pasos.

Un proceso cita una regla en `rules:` cuando la regla limita el camino que describe. El caso más claro es una regla que cruza varios pasos. Por ejemplo, unos acumulados de un lote y de su campaña que deben cuadrar a lo largo de todo el registro de producción, y no en una sola pantalla.

Un proceso cita reglas por id. Una regla nunca cita un proceso.

### Clasificar una frase

Cuando una frase de un requisito no tiene un sitio obvio, su forma lo decide:

| La frase… | Va a |
| --- | --- |
| nombra datos o una relación ("una factura tiene líneas") | El objeto |
| empieza por "si", "no puede", "solo cuando" o "como máximo" | Una regla |
| lleva al usuario a hacer algo ("crear un impuesto") | Una acción |
| nombra un estado de negocio alcanzado ("un proveedor queda dado de alta") | Un proceso |

## Compromisos y límites

- **Los objetos no tienen nombre de negocio.** El YAML del módulo lleva descripciones técnicas en inglés. Una persona de negocio no las lee, y no hay etiquetas por idioma para objetos y campos.
- **Una acción lleva, no ejecuta.** Abre una pantalla, puede abrir el formulario de alta con campos de opciones fijas ya elegidos y puede arrancar un recorrido guiado. Nunca guarda: el usuario confirma siempre.
- **Un paso de proceso nombra una pantalla, no una acción.** El paso `fiscal.tax` y la acción con `route: /fiscal/tax` señalan la misma pantalla con dos identificadores. El paso tampoco dice si el usuario crea o abre.
- **Las reglas son prosa.** El validador comprueba su estructura y la auditoría semántica busca contradicciones entre parejas de reglas. Ninguna comprobación formal demuestra que dos reglas no chocan.
- **El modelo no está disponible en ejecución.** Ni el YAML de los módulos ni el catálogo de reglas se cargan en la aplicación. El asistente conoce la aplicación por el manual y por las acciones, no por el modelo de datos.

## Relacionado

- [Referencia del YAML de módulo](../../../reference/module-yaml/)
- [Sistema de business rules](../business-rules-overview/)
- [Anatomía de una business rule](../business-rule-anatomy/)
- [Acciones guiadas y formularios asistidos](../../frontend/guided-actions/)
- [Catálogo de procesos](../process-catalog/)
- [El manual de usuario integrado](../../frontend/in-app-user-manual/)
