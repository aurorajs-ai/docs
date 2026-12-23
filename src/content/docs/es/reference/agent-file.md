---
title: El fichero .agent
description: Todas las claves del fichero .agent que declara un agente de IA, con sus tipos, comparadores, rutas de campo, ayudantes de la plantilla, la marca stored y el hash de forma.
---

Para saber qué es un agente, consulta [Agentes de IA y gestor de agentes](../../concepts/backend/ai-agents/). Para los pasos, consulta [Añadir un agente de IA](../../guides/backend/add-an-ai-agent/).

## Ubicación y generación

`blueprint/<bounded-context>/agents/<agente>.agent`, en YAML.

```bash
catalyst generate back agent --name=<bounded-context>/<agente>   # --force para actualizar un fichero existente
```

Genera `backend/src/@app/<bounded-context>/agents/<agente>.agent.ts` (tipo de entrada, tipo de salida y constante de la definición) y lo exporta desde `agents/index.ts`. Un fichero no válido no escribe nada y lista todos los problemas. Como con un módulo, un fichero existente no se toca sin `--force`, y con él una edición a mano produce un fichero `.origin`. No existe `generate front agent`.

## Claves raíz

Las cinco son obligatorias, y una clave desconocida en cualquier nivel es un error. Las anclas de YAML (`&nombre`, `*nombre`) sirven para repetir una forma.

| Clave | Valor |
| --- | --- |
| `code` | Texto en kebab-case (palabras en minúscula separadas por guiones), igual al nombre del fichero |
| `major` | Entero de 1 o más. Súbelo cuando cambie la forma. |
| `input` | Mapa con al menos un campo |
| `output` | Mapa con al menos un campo. Su orden es el orden en que responde el modelo. |
| `content` | Aquello con lo que se siembra la versión `<mayor>.0` |

Un nombre de campo es una letra seguida de letras, dígitos o `_`.

## `content`

Todas las claves son obligatorias y no tienen valor por defecto.

| Clave | Valor |
| --- | --- |
| `provider` | Nombre de un adaptador de proveedor: `anthropic` u `openai-compatible`. Hasta 64 caracteres. |
| `model` | Id del modelo en ese proveedor. Hasta 128 caracteres. |
| `effort` | `low`, `medium`, `high`, `xhigh` o `max` con `anthropic` (cada modelo admite su propio subconjunto); `none` con `openai-compatible` |
| `maxTokens` | Entero de 1 o más |
| `systemPrompt` | Texto no vacío |
| `messageTemplate` | Texto no vacío, consulta [Plantilla del mensaje](#plantilla-del-mensaje) |

El generador comprueba que estén presentes y que la plantilla encaje con la entrada. No comprueba el proveedor, el modelo ni el esfuerzo: lo hace el gestor de agentes, al comprobar y ejecutar la versión. No escribas nunca credenciales ni datos de negocio en el fichero.

## Campos de entrada

| `type` | TypeScript | Claves adicionales |
| --- | --- | --- |
| `text` | `string`, o la unión de su `enum` | `enum` |
| `number` | `number` | |
| `boolean` | `boolean` | |
| `date` | `string` (`YYYY-MM-DD`, un día que exista) | |
| `object` | objeto | `fields` |
| `list` | array | `items` |
| `document` (solo en el primer nivel) | `ToolsAgentDocument` (`mediaType`, `content` y `reference` opcional) | |
| `conversation` (solo en el primer nivel) | `ToolsAgentMessage[]` (`role`: `user` o `assistant`, `content`) | |

| Clave | Valores | Por defecto |
| --- | --- | --- |
| `type` | Uno de los anteriores | obligatoria |
| `required` | `true`, `false` | `true` |
| `nullable` | `true`, `false` | `false` |
| `stored` | `true`, `false`. Con `false` el valor queda fuera de todos los registros. | `true` |
| `enum` | Textos distintos y no vacíos, solo en `text` | ninguno |

Los elementos de una lista no admiten `required` ni `stored`. Un `conversation` llega al modelo como mensajes anteriores, y un `document` se adjunta a la petición. El proveedor `anthropic` lee documentos PDF, PNG, JPEG, WebP y GIF.

## Campos de salida

Todos los campos de salida se responden siempre, así que no existe `required`.

| Clave | Valores | Por defecto |
| --- | --- | --- |
| `type` | `text`, `number`, `integer`, `boolean`, `object` o `list`, o un array de tipos | exactamente una entre `type` y `anyOf` |
| `anyOf` | Dos o más alternativas: escalares, listas de escalares y `'null'` | |
| `nullable` | `true`, `false`. No junto a `anyOf` ni a un array de tipos. | `false` |
| `enum` | Textos distintos y no vacíos, solo en `text` | ninguno |
| `fields` | Campos de un `object` | |
| `items` | Elemento de una `list`: un escalar o un objeto | |
| `description` | Texto no vacío que recibe el modelo | ninguno |
| `compare` | Consulta [Comparadores](#comparadores) | obligatoria en cada hoja |
| `tolerance` | Número de 0 o más, solo con `compare: number` | obligatoria con `number` |
| `key` | Campos escalares de los elementos, solo en una lista de objetos | emparejamiento por posición |
| `stored` | `true`, `false` | `true` |

Los elementos de una lista no declaran `compare` ni `stored`; los campos de un elemento objeto sí.

Las tres formas de decir "o bien otra cosa" producen un JSON Schema distinto y son una misma forma:

| Escrito como | JSON Schema |
| --- | --- |
| `nullable: true` | `anyOf: [<esquema>, { type: 'null' }]` |
| `type: [number, 'null']` | `type: ['number', 'null']` (solo escalares) |
| `anyOf: [...]` | `anyOf` |

Entrecomilla `'null'`. `text` es `string` en JSON Schema, y todos los objetos son cerrados (`additionalProperties: false`) con todos sus campos obligatorios.

## Comparadores

Una **hoja** es un valor que se compara entero: un escalar, una unión o una lista de escalares. Cada hoja declara `compare`. Un objeto y una lista de objetos no declaran ninguno: lo hacen sus hojas.

| `compare` | Se aplica a | Significado |
| --- | --- | --- |
| `exact` | cualquier hoja | El mismo valor; en una lista, los mismos elementos en orden |
| `number` | `number`, `integer` | Dentro de `tolerance` |
| `date` | `text` | El mismo día, escrito con el año delante o con el día delante |
| `text` | `text` | El mismo texto, sin distinguir mayúsculas ni espacios sobrantes |
| `containsAll` | lista de escalares | Están todos los elementos esperados, en cualquier orden |
| `none` | cualquier hoja | No se compara |

Usa `none` para la redacción libre: con cualquier otro comparador, cada ejecución se convertiría en una corrección.

Una lista de objetos se empareja por posición, o por `key: [<campos>]` cuando el orden puede variar. Las claves se emparejan por su texto exacto, sea cual sea el comparador del campo clave, así que elige un código o un enumerado.

## Rutas

Las descripciones, los comparadores, las claves de lista y los campos que no se guardan se listan por ruta: `category`, `header.total`, `matches[].value`. Los elementos de una lista son `matches[]`. Verás estas rutas en la definición generada y en las versiones exportadas.

## Plantilla del mensaje

Un subconjunto cerrado de Handlebars. Los valores se escriben tal cual, sin escapar HTML, y un valor nunca se evalúa como plantilla.

| Permitido | Notas |
| --- | --- |
| `{{campo}}`, `{{objeto.campo}}` | Solo campos de entrada declarados |
| `{{#if x}}`, `{{#unless x}}`, `{{#each lista}}` | `each` recibe una lista. Dentro funcionan `this`, `../`, los parámetros de bloque, `@index`, `@first` y `@last`. |
| `(eq a b)` | Comparación, para `if` y `unless` |
| `{{join lista ", "}}` | El separador es opcional y por defecto es `, ` |
| `{{json valor}}` | El valor como JSON |

Los parciales, los decoradores, otros ayudantes y los campos desconocidos son errores. Un `document` o un `conversation`, o un objeto que contenga uno, no se puede imprimir. La misma comprobación se ejecuta en el generador y al guardar un borrador.

## `stored: false`

El valor se envía al modelo y se deja fuera de los registros de ejecución, las correcciones y los casos de prueba. No es cifrado. Cubre solo esa ruta.

En una **entrada**, además implica que una ejecución revisada de esa versión mayor no puede convertirse en caso de prueba, y que un caso de prueba tiene que dar datos de partida en lugar de esa entrada.

Para valores que ninguna ruta fija puede nombrar, el consumidor registra `removeSecrets`; consulta [Añadir un agente de IA](../../guides/backend/add-an-ai-agent/).

## Hash de forma

Un SHA-256 de la forma de la entrada y de la salida. El backend lo compara al arrancar con el registrado.

| Forma parte de la forma (exige un `major` nuevo) | No forma parte de la forma |
| --- | --- |
| Nombres y tipos de los campos | `description` |
| `required` y `nullable` | `compare`, `tolerance`, `key` |
| Uniones y valores de `enum` | `stored` |
| | `content` |
| | Orden de declaración |

En una mayor ya registrada, el arranque actualiza `compare`, `tolerance`, `key`, `stored` y el orden de los campos de salida. `content` y `description` solo se usan para sembrar una mayor nueva.

## Fichero de una versión exportada

El gestor de agentes exporta una versión como un fichero que también termina en `.agent`, llamado `<code>-<mayor>.<menor>.agent`. No es un fichero fuente: contiene `code`, `boundedContext`, `version` (entrecomillada, como `"1.4"`), `shapeHash` y `content`, donde `content` tiene las seis claves anteriores más `descriptions` por ruta. No tiene `input` ni `output`. Al importarlo en otro entorno se crea un borrador con ese número; se rechaza si la versión ya existe, o si allí no se conoce el agente, la versión mayor o la forma.

## Ejemplo

```yaml
code: ticket-triage
major: 1
input:
  subject: { type: text }
  body: { type: text, stored: false }
  openedOn: { type: date }
  attachment: { type: document, required: false }
  labels:
    type: list
    items:
      type: object
      fields:
        code: { type: text }
        hint: { type: text, nullable: true }
output:
  category:
    type: text
    enum: [INCIDENT, QUESTION]
    compare: exact
    description: The kind of ticket
  dueDate: { type: text, nullable: true, compare: date, description: YYYY-MM-DD }
  summary: { type: text, compare: none, stored: false }
  effortHours: { type: [number, 'null'], compare: number, tolerance: 0.5 }
  matches:
    type: list
    description: One entry per label that applies
    key: [code]
    items:
      type: object
      fields:
        code: { type: text, compare: exact }
        value:
          anyOf:
            - { type: text }
            - { type: list, items: { type: text } }
            - { type: 'null' }
          compare: exact
  keywords: { type: list, items: { type: text }, compare: containsAll }
content:
  provider: anthropic
  model: claude-sonnet-5-5
  effort: low
  maxTokens: 2000
  systemPrompt: |
    You triage support tickets. Answer only with the requested JSON.
  messageTemplate: |
    Subject: {{subject}}
    Opened on: {{openedOn}}
    {{body}}
    {{#each labels}}
    - {{code}}{{#if hint}}: {{hint}}{{/if}}
    {{/each}}
```
