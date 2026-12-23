---
title: Agentes de IA y gestor de agentes
description: Por qué en Aurora un agente de IA tiene versiones, qué se declara en el código y qué se edita en la aplicación, cómo llega una versión a ejecutarse y qué registra la plataforma.
---

## Por qué existe

Una llamada a un modelo de lenguaje parece una función más hasta que alguien quiere cambiarla. El prompt, el modelo y el nivel de esfuerzo deciden la calidad de la respuesta, y se ajustan probando, muchas veces por alguien que no despliega. Si viven en el código, cada intento cuesta una entrega, dos intentos no se pueden comparar con un mismo método y nadie puede decir qué prompt produjo una respuesta concreta.

En Aurora un **agente** es una llamada a un modelo con una entrada tipada y una respuesta estructurada: por ejemplo, un agente que lee una incidencia de soporte y devuelve su categoría, su fecha límite y un resumen de una línea. El gestor de agentes, parte del bounded context `tools`, guarda sus versiones, decide cuál se ejecuta y registra cada llamada. El código que necesita la respuesta pide el agente a través de un **puerto** (una interfaz que ofrece el framework) y nunca llama al SDK de un proveedor.

## Cómo funciona

### Un agente por tarea

La versión activa, la forma de la salida, el límite mensual, los casos de prueba y las cifras de uso son del agente. Por eso una variante de una tarea que pide otra salida tiene su propio agente. Una parte opcional dentro de un único esquema de salida obliga a todas las llamadas a cargar con ella, y el proveedor rechaza un esquema que crece demasiado.

Un agente es una sola llamada. No se admiten el uso de herramientas, varios pasos ni agentes que llaman a otros agentes.

### La forma en el fichero, el contenido en la aplicación

Un agente nace en un [fichero `.agent`](../../../reference/agent-file/) del repositorio. Ese fichero tiene dos cosas distintas:

| | Qué es | Quién lo cambia |
| --- | --- | --- |
| **Forma** | Campos de entrada y de salida, sus tipos y los valores de sus enumerados | Un desarrollador, en el fichero |
| **Contenido** | Prompt de sistema, plantilla del mensaje, proveedor, modelo, esfuerzo, máximo de tokens y descripciones de los campos de salida | Una persona en la aplicación, con versiones nuevas |

El reparto sigue aquello de lo que depende el código. La forma es contra lo que compila el consumidor, así que cambia con el código. El contenido puede cambiar sin que el consumidor lo note, así que cambia sin desplegar. El fichero también lleva contenido, pero solo para **sembrar** (dar el valor inicial a) la primera versión de una forma: editarlo después no cambia nada en una instalación que ya registró esa forma.

El fichero declara además cómo se compara cada campo de salida y qué campos no se guardan nunca. Ninguna de las dos cosas forma parte de la forma, y ambas se actualizan en el siguiente arranque.

### Versiones mayores y menores

Un número de versión se lee `<mayor>.<menor>`.

- Una **versión mayor** es una forma de entrada y de salida. El fichero declara su número. Si el código declara una forma distinta para un número ya registrado, el backend no arranca y el error dice qué número declarar.
- Una **versión menor** es un contenido para esa forma. Se crea en el gestor de agentes a partir de cualquier versión de la misma mayor.

Una versión mayor nueva se siembra desde el fichero y queda activa al momento, sin batería. Su contenido no sale de las versiones de la mayor anterior.

### Borrador, activa, retirada

Una versión menor está en `DRAFT` (borrador), `ACTIVE` o `RETIRED`, y cada versión mayor tiene como mucho una activa. Solo un borrador se puede editar o borrar. Activar una versión retira la anterior en la misma operación, y volver a activar una retirada es una vuelta atrás (rollback). Cada activación deja un registro que no se puede editar: quién, cuándo, qué versión estaba activa antes, la batería que la respalda y el motivo.

**Retirada solo significa que ya no es la activa.** Sigue en la base de datos, no se puede editar ni borrar, y un consumidor que la **fija** (pide desde el código esa versión menor concreta) la sigue ejecutando. Ninguna pantalla muestra qué versiones están fijadas en el código, así que retirar una versión no te asegura que nadie la use.

### Qué se ejecuta

En cada llamada se lee la versión activa de la versión mayor que espera el código, de modo que una activación vale para la llamada siguiente. Un consumidor que fija una versión menor obtiene esa, activa o retirada, nunca un borrador. Una llamada diferida (se envía ahora y se recoge más tarde) se recoge con la versión con la que se envió.

### La batería y el motivo para activar

Una **batería** ejecuta todos los casos de prueba de la versión mayor con una versión candidata y con la activa, sobre la misma entrada preparada, y compara las respuestas campo a campo con el comparador que declara cada campo. Un caso se puede repetir 3 o 5 veces para absorber la variación del modelo; cuenta la mayoría. El resultado muestra los aciertos de cada versión por campo, así que se ve una candidata que mejora en total y empeora en un campo.

La batería no bloquea una activación. Lo que decide es si tienes que escribir un motivo. Activas sin él solo cuando la última batería terminada de esa versión frente a la activa actual, iniciada después del último cambio de la versión, comparó al menos un caso, no tuvo errores y ningún campo perdió más casos que el **umbral** del agente (un número de casos, no un porcentaje). En los demás casos la activación se acepta con un motivo escrito. Siempre tiene que pasar la comprobación del proveedor de esa versión.

Una batería llama al proveedor y cuesta dinero. No escribe datos de negocio.

### Correcciones que se convierten en casos

Muchas veces una persona revisa la respuesta del modelo antes de que cuente. Cuando el consumidor devuelve los valores que la persona dio por buenos, el gestor los compara con la respuesta y deja una diferencia pendiente por campo. Una diferencia no entra sola en la batería, porque un valor cambiado puede ser una decisión de negocio y no un fallo. Una persona marca cada una como **fallo del agente** o la descarta. Cuando no queda ninguna pendiente y al menos una es un fallo, la ejecución se convierte en un caso de prueba, sin los campos descartados.

Los casos también llegan desde un fichero, desde el código y, en el asistente de ayuda (`tools/assistant`), desde un turno de conversación guardado.

### El estado de un agente

Cada versión mayor muestra si su versión activa está `READY` o en `ERROR`, con la causa: falta una variable de entorno, el proveedor rechaza la credencial, el modelo no existe o no admite algo que el agente necesita. También muestra la fecha de retirada del modelo cuando el proveedor la informa. El estado se comprueba después de cada arranque, después de cada activación y cuando lo pides, sin generar ninguna respuesta, y lo actualizan las llamadas de la versión activa.

El estado es información para personas. Ningún código lo lee para decidir si ejecuta, y una credencial ausente no impide el arranque.

### El límite mensual

Un agente puede tener un límite mensual de tokens, que se cambia en la aplicación sin crear versiones. Suma los tokens de entrada y de salida de todas las ejecuciones del agente en el mes natural (UTC), sea cual sea la versión. Una vez alcanzado, las llamadas nuevas fallan antes de llegar al proveedor y no dejan ejecución. Un límite de 0 lo rechaza todo, y sin valor no hay límite. Las llamadas simultáneas pueden acabar por encima. Recoger una respuesta diferida nunca se rechaza, y las baterías ni cuentan ni se frenan.

### Qué se guarda y qué no se guarda nunca

Cada llamada que llega a un proveedor deja una **ejecución**: versión, modelo que respondió, entrada, respuesta, tokens, duración y error. Las ejecuciones, las correcciones, los casos y los resultados de las baterías contienen datos de negocio, así que cada uno tiene su propio permiso de lectura.

Esto no se escribe nunca:

- Un campo marcado con `stored: false`. Está pensado para datos privados, como una pregunta, una conversación o lo que hay en pantalla. No cifra el valor ni lo oculta al proveedor: el valor se envía al modelo y se deja fuera del registro. Cubre solo ese campo, así que el mismo texto repetido por el modelo en su respuesta se guarda, salvo que marques también ese campo de salida.
- El contenido de un documento. La ejecución guarda su tipo MIME y la referencia que dio el consumidor.
- Los valores que quita la función `removeSecrets` de un consumidor. Es un mecanismo distinto de `stored`: una función y no una marca, para valores que ninguna ruta fija de campo puede nombrar, como los campos personalizados cifrados dentro de una lista de pares nombre y valor. Se aplica a las respuestas, no a las entradas.
- Las credenciales de los proveedores, que son variables de entorno de la instalación.

## Cuándo aplica

- Una funcionalidad necesita que un modelo lea, clasifique, extraiga, resuma o conteste algo. Una regla o un cálculo que el código puede expresar no necesita un agente.
- El arranque falla porque la forma de una versión mayor ha cambiado.
- Una llamada falla con `MONTHLY_LIMIT_REACHED` o un agente aparece en `ERROR`.
- Activas una versión y se te pide un motivo.

## Compromisos y límites

- **Hay dos sitios donde mirar.** El prompt que se ejecuta está en la base de datos, no en el repositorio. Una versión viaja entre entornos como un fichero exportado, que lleva el contenido y nunca la forma.
- **Una versión mayor empieza de cero.** No tiene casos de prueba, y las llamadas diferidas pendientes y las ejecuciones de la mayor anterior ya no se pueden recoger ni corregir con la definición nueva.
- **Una versión fijada no se ve en la aplicación.** Además es un número de la base de datos de una instalación, así que la versión fijada tiene que existir y estar activa o retirada en cada instalación que ejecute ese código.
- **Una batería no lo demuestra todo.** Mide los campos que se comparan, sobre los casos que tengas. Un campo con `compare: none`, como un texto libre, no se juzga.
- **Las baterías se ejecutan dentro del proceso del backend**, de una en una, para no exigir una cola. Tras un reinicio, las que no habían terminado aparecen como fallidas y no se reanudan.
- **No hay purga programada de ejecuciones.** El consumidor borra el contenido de las ejecuciones que leyeron un documento cuando borra ese documento.
- **Vienen dos proveedores.** `anthropic` admite documentos, streaming (respuesta por fragmentos) y llamadas diferidas. `openai-compatible` (un servidor que habla la API de OpenAI) solo admite texto y streaming.

## Relacionado

- [Cómo hacerlo: añadir un agente de IA](../../../guides/backend/add-an-ai-agent/)
- [Referencia: el fichero `.agent`](../../../reference/agent-file/)
- [Monitorización de comunicaciones HTTP](../http-communication-monitoring/): las llamadas a los proveedores se registran en el nivel `METADATA`.
