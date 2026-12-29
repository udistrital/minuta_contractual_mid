# Minuta Contractual MID

API MID para generación de Minuta

## Especificaciones Técnicas

### Tecnologías Implementadas y Versiones
* NodeJS 24.x
* NestJS 11.x
* [Docker](https://docs.docker.com/engine/install/)
* [Docker Compose](https://docs.docker.com/compose/)

### Variables de Entorno
```shell
GESTION_CONTRACTUAL_CRUD
GESTION_CONTRACTUAL_MID
CLAUSULAS_PARAGRAFOS_CRUD
PLANTILLAS_MID
PARAMETROS_CRUD
PROVEEDORES_MID
ORDENADORES_SUPERVISORES_CONTRATACION_MID
PRESUPUESTO_CONTRACTUAL_MID
PLANTILLA_ACTA_POLIZA_ID: [id de la plantilla del acta de aprobación de póliza en el serverless de plantillas]
ACTA_INICIO_MOCK: [true para probar el acta de inicio con datos simulados]
PORT: [Puerto de ejecución API]
```
Nota: En caso de no asignar el puerto en las variables de entorno, se asignará el puerto por defecto.
Nota: Las peticiones a estos servicios están centralizadas en `src/services`. Cada servicio es una clase que extiende `ServicioHttpBase` y define su variable y su versión; todas responden `{ status, data, error }`. La URL se arma con la variable y el endpoint mediante `src/utils/url.utils.ts`, con una sola `/` entre las partes.

**Despliegue:** cada variable trae la URL del servicio, por ejemplo `https://<host>/gestion_contractual_crud`. La versión la agrega el código. Recomendado: dejar las variables sin versión ni `/` final. Si una variable todavía trae la versión (`/v1`, `/v1/` o `/V1`), no se duplica; si trae una versión distinta de la que requiere el servicio, se usa tal cual y se registra un aviso en el log. Si una variable no está definida o no es una URL `http`/`https`, la petición no se hace y el servicio responde que no está configurado.

| Variable | API | Versión que agrega el código |
| --- | --- | --- |
| `GESTION_CONTRACTUAL_CRUD` | gestion_contractual_crud | `v1` |
| `PARAMETROS_CRUD` | parametros_crud | `v1` |
| `PLANTILLAS_MID` | plantillas_mid | `v1` |
| `ORDENADORES_SUPERVISORES_CONTRATACION_MID` | ordenador_supervisor_mid | `v1` |
| `GESTION_CONTRACTUAL_MID` | gestion_contractual_mid | ninguna |
| `PROVEEDORES_MID` | proveedores_mid | `v1` |
| `CLAUSULAS_PARAGRAFOS_CRUD` | clausulas_paragrafos_crud | ninguna |
| `PRESUPUESTO_CONTRACTUAL_MID` | presupuesto_contractual_mid | `v1` |

Valor en pruebas de `PRESUPUESTO_CONTRACTUAL_MID`: `https://pruebasapi.intranetoas.udistrital.edu.co/presupuesto_contractual_mid`. Es la única variable que no impide generar la minuta: si falta o el servicio falla, `rubro_cdp` va vacío y se registra un aviso en el log.

Las versiones salen del Swagger de cada API: `basePath: /v1` en las de Beego; las de NestJS exponen sus rutas en la raíz. Los servicios sin versión usan la variable tal cual (si trae una versión, se respeta).

### Minuta

Genera la minuta del contrato en PDF (base64) con la plantilla de su unidad ejecutora y tipo de contrato.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/minutas/contratos/:id` | Minuta del contrato general `id`. |

La respuesta tiene el sobre `{ "Success", "Status", "Message", "Data" }` y el código HTTP es igual a `Status`. `Data` solo viene con el PDF:

| HTTP y Status | Success | Cuándo | Data |
| --- | --- | --- | --- |
| `200` | `true` | Minuta generada. Si el contrato aún no tiene número, se muestra `XXXXXXX`. | PDF en base64 |
| `400` | `false` | El id no es un entero positivo. | — |
| `404` | `false` | El contrato no existe o no hay plantilla configurada para su unidad ejecutora y tipo de contrato. | — |
| `422` | `false` | Falta un dato obligatorio: contratista, ordenador, vigencia o cláusulas. `Message`: `Faltan datos: <lista>`. | — |
| `502` | `false` | Un servicio no respondió o respondió con error. `Message`: `Servicio no disponible: <servicio>`; en el renderizador indica el paso (1: HTML, 2: PDF). | — |
| `500` | `false` | Error inesperado. | — |

Servicios que consume: `GESTION_CONTRACTUAL_MID` (contrato con `?ids=true`), `GESTION_CONTRACTUAL_CRUD` (`ordenadores/`, `especificaciones-tecnicas/` y `disponibilidades-presupuestales/`), `PARAMETROS_CRUD` (año de la vigencia y unidad del plazo), `PROVEEDORES_MID` (contratista y representante), `ORDENADORES_SUPERVISORES_CONTRATACION_MID` (ordenador), `CLAUSULAS_PARAGRAFOS_CRUD` (cláusulas del contrato), `PRESUPUESTO_CONTRACTUAL_MID` (`cdps`, rubro de cada CDP) y `PLANTILLAS_MID` (renderizado a HTML y luego a PDF).

#### Campos de las cláusulas

Las cláusulas guardadas conservan sus marcadores (`{{objeto}}`, `{{valorPesos}}`…), que se resuelven en la segunda pasada del renderizado con los datos del contrato al generar la minuta. La cláusula guardada no se reescribe.

| Variable | Origen | Ejemplo |
| --- | --- | --- |
| `objeto` | `objeto` del contrato | `Compra de equipos` |
| `actividades` | `actividades` del contrato | `Entrega e instalación` |
| `plazo_ejecucion` | `plazo_ejecucion` del contrato y el nombre de su unidad (`unidad_ejecucion_id` en `PARAMETROS_CRUD`) | `6 MESES` |
| `valorPesos` | `valor_pesos` con formato colombiano, sin símbolo; con centavos solo si los hay | `1.500.000` / `1.500.000,50` |
| `valorTexto` | `valor_pesos` en letras, en mayúsculas y sin centavos (igual que el paso de cláusulas del MF) | `UN MILLÓN QUINIENTOS MIL PESOS M/CTE` |
| `numero_cdp_id` | Números de los CDP activos del contrato, unidos con `, ` en el orden del CRUD | `321, 654` |
| `vigencia_cdp` | Vigencias de esos CDP, sin repetir, unidas con `, ` | `2026, 2025` |
| `rubro_cdp` | `descripcion` de cada CDP en `PRESUPUESTO_CONTRACTUAL_MID` (`GET cdps?vigencia&numero_disponibilidad&unidad_ejecutora`), en el orden de `numero_cdp_id`, sin repetir, unidas con `, ` | `Sueldo Básico, Honorarios` |
| `cdps` | Lista `[{ numero_cdp_id, vigencia_cdp, rubro }]`, para recorrerla en una plantilla; `rubro` une sin repetir las filas de ese CDP | — |

Estos campos **no son obligatorios**: si el contrato no tiene el dato, la variable va vacía y la minuta se genera. Si el CRUD o `PARAMETROS_CRUD` fallan al consultarlos, se responde `502`, como con los demás servicios.

El rubro se consulta en paralelo, una vez por CDP distinto, con la unidad ejecutora del contrato (`01` Rectoría, `02` IDEXUD; `CODIGOS_UNIDAD_PRESUPUESTO` en `src/environments/environment.ts`) y un tiempo máximo de 3 s. Si la variable falta, la consulta falla o vence el tiempo, ese rubro va vacío, se registra un aviso (`rubro_cdp vacío: ...`) y la minuta se genera igual; los demás CDP conservan su rubro.

`fecha_suscripcion_estudios` se envía en español (`3 de noviembre de 2026`), tomada del texto de la fecha y sin conversión de zona horaria.

### Acta de aprobación de póliza

Genera el acta de aprobación de póliza en PDF (base64) a partir de la plantilla oficial PAAP.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/acta-poliza/contratos/:id?poliza_id=<id>` | Acta con la póliza y los amparos ya registrados. |
| POST | `/acta-poliza/contratos/borrador?contrato_id=<id>&poliza_id=<id>` | Borrador con los amparos tal como están en pantalla (aún sin registrar). Body: `{ "amparos": [{ "id", "valor", "fecha_inicio", "fecha_fin" }] }`. |

**Póliza del acta (`poliza_id`, opcional; #447).** Un contrato puede tener varias pólizas (#351):
- Con `poliza_id`, el número, la aseguradora, los amparos y la fecha de la firma salen todos de esa póliza. La póliza debe existir, estar activa y ser del contrato; si no, `404`. En el borrador, una fila con un amparo vinculado a otra póliza da `400`.
- Sin `poliza_id`, si el contrato tiene una sola póliza activa funciona como antes. Si tiene varias, responde `409`, porque no se sabe cuál firmar.
- `poliza_id` inválido (no es un entero positivo) responde HTTP `400`, como `contrato_id`.
- IDEXUD sigue sin plantilla (`404`).

Respuestas (en `Status`): `200` PDF generado, `400` faltan datos obligatorios o son inconsistentes, `404` contrato, póliza, contratista o plantilla no encontrados, `409` varias pólizas activas sin `poliza_id`, `500` falta configurar `PLANTILLA_ACTA_POLIZA_ID`, `502` un servicio del que depende no respondió.

**Plantilla por ambiente:** el id de la plantilla PAAP (el `_id` que devuelve el serverless de plantillas al crear la versión) va en `PLANTILLA_ACTA_POLIZA_ID`, no en el código, porque cambia con cada versión y en cada ambiente. Si la variable no está definida o no es un ObjectId (24 caracteres hexadecimales), el acta responde `Status` 500 con el nombre de la variable y no usa ningún id de respaldo. `src/acta_poliza/conf.ts` solo dice qué unidades ejecutoras y tipos de contrato usan esa variable (IDEXUD todavía no tiene plantilla: `404`).

**Datos obligatorios** (acta y borrador). Si falta alguno no se genera el PDF y `Message` trae la lista completa, separada por `;` (por ejemplo, `Faltan datos o hay datos inconsistentes para el acta de aprobación de póliza: contrato sin número; amparo Amparo de Cumplimiento sin valor`):

| Origen | Datos |
| --- | --- |
| Contrato | número, fecha de suscripción, objeto, valor (mayor que 0), plazo de ejecución y su unidad |
| Póliza | número, aseguradora, vigencia válida y fecha de expedición |
| Cada amparo | tipo, unidad (`tipo_valor_amparo_id`), suficiencia, valor asegurado y vigencia válida |

**Fecha de la firma:** es la fecha de aprobación de la póliza. Si la póliza aún no la tiene, el acta se genera igual con la fecha en blanco (`a los ______ (____) días del mes de ____ de ____`) para llenarla a mano; nunca se usa la fecha del día. Con `FIRMA_SIN_APROBACION_EN_BLANCO = false` en `formato-acta.ts`, la fecha de aprobación pasa a ser obligatoria.

**Formatos** (en `src/acta_poliza/formato-acta.ts`, para cambiarlos en un solo lugar): fecha de suscripción `dd/mm/aaaa`; plazo con la unidad del contrato, `180 Día(s)` o `6 Mes(es)`; unidad `Porcentaje` o `SMLV` (`tipo_valor_amparo_id` 1 = SMLV y 2 = Porcentaje, como los guarda el MF, o 6708/6709 de Parámetros); valor del contrato `$ 11.000.000`; valor asegurado sin símbolo, porque la columna del formato ya dice "($)"; mes de las vigencias y de la firma con su nombre; día de la firma en letras (`cinco`, `veintiún`).

**Diferencia conocida con la minuta:** el acta conserva su respuesta actual. El código HTTP no cambia con el resultado (el GET responde `200` y el POST del borrador `201`, el valor por defecto de NestJS) y el resultado va solo en `Status`, porque su consumidor en el MF revisa `Success` y se rompería con un 4xx. La única excepción es `contrato_id` ausente o inválido, que responde HTTP `400` sin generar nada. La minuta, en cambio, responde con el código HTTP igual a `Status`.

Servicios que consume: `GESTION_CONTRACTUAL_CRUD` (contrato y contratista), `GESTION_CONTRACTUAL_MID` (póliza y amparos), `PROVEEDORES_MID` (datos del contratista), `PARAMETROS_CRUD` (unidad del plazo de ejecución) y `PLANTILLAS_MID` (renderizado de la plantilla a HTML y luego a PDF).

El mid solo devuelve el PDF. La subida al gestor documental y el registro en `documentos-contratos` los hace el micro-frontend `gestion_contractual_mf`.

### Acta de inicio

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/acta-inicio/contratos/:id` | Datos precargados del acta, campos faltantes y prerrequisitos. |
| POST | `/acta-inicio/contratos/previsualizacion?contrato_id=<id>` | Vista previa del acta en PDF (base64), sin guardar. |
| POST | `/acta-inicio/contratos/:id` | Genera el acta: PDF, registro del acta y contrato en ejecución. |
| GET | `/acta-inicio/:id` | Acta registrada para el contrato y su documento. |

`contrato_id` y el `:id` de la generación deben ser enteros entre 1 y 2147483647; si no, la respuesta es HTTP `400` con `{ "Success": false, "Status": 400, "Message" }` y no se ejecuta la operación. La vista previa se declara antes de `POST /acta-inicio/contratos/:id` en el controlador para que Express no la tome como un id (lo cubre `test/actas-rutas.e2e-spec.ts`).

Pendientes conocidos: el catálogo de aseguradoras está fijo en el código (`TODO(#360)`) y la plantilla real en `plantillas_crud` trae una variable vacía (`{{ }}`) en "PLAZO DE EJECUCIÓN", por lo que en local se usa un mock de `plantillas_crud`.

### Reenvío del token y respuesta 401

Un middleware global guarda el `Authorization` de cada petición entrante en un
contexto propio de la petición (`AsyncLocalStorage`, en
`src/contexto-solicitud`). `ServicioHttpBase` lo agrega solo a los servicios
marcados con `reenviaToken: true`: `gestion_contractual_crud`,
`gestion_contractual_mid` y `presupuesto_contractual_mid`. El token se conserva en los reintentos y en las
llamadas en paralelo, y no se mezcla entre peticiones simultáneas.

- Si el consumidor pasa su propio `Authorization` en `headers`, ese tiene prioridad.
- Si la petición llega sin token, no se agrega nada.
- Parámetros, proveedores, ordenadores, cláusulas y plantillas no reciben el token.
- Un 401 de `presupuesto_contractual_mid` no se convierte en 401: el rubro va vacío.
- El token no se escribe en logs, errores ni respuestas.

Si `gestion_contractual_crud` o `gestion_contractual_mid` responden 401, la
minuta y las actas responden HTTP 401:

```json
{
  "Success": false,
  "Status": 401,
  "Message": "La solicitud no está autorizada en gestion_contractual_crud"
}
```

Aplica en `GET /minutas/contratos/:id`, `GET /acta-poliza/contratos/:id`,
`POST /acta-poliza/contratos/borrador`, `GET /acta-inicio/contratos/:id`,
`POST /acta-inicio/contratos/previsualizacion`, `POST /acta-inicio/contratos/:id`
y `GET /acta-inicio/:id`. Al generar el acta de inicio, si el acta ya se guardó y
el cambio de estado recibe 401, la respuesta trae `Status` 500 y el acta en `Data`.

Pruebas: `src/contexto-solicitud/contexto-solicitud.spec.ts` y
`test/reenvio-token.e2e-spec.ts`.

### Ejecución del Proyecto
```shell
#1. Instalación del Gestor de Paquetes
corepack enable pnpm

#2. Instalación de Dependencias
pnpm install

# 3. Crear el archivo .env y asignar las variables de entorno
touch .env

# 4. Ejectuar el proyecto
pnpm start:dev (Modo Desarrollo)
```
Nota: Para otras plataformas de PNPM consultar la [documentación oficial](https://pnpm.io/installation)

### Swagger
```shell
http://localhost:8080/swagger
```

### Ejecución Dockerfile
```shell
# TODO
```

### Ejecución docker-compose
```shell
# TODO
```

### Ejecución Pruebas

Pruebas unitarias
```shell
# Test
pnpm test

# Test
pnpm test:e2e

# Cobertura de pruebas
pnpm test:cov

# Se ejecutará jest, validando los casos de prueba en los archivos .spec.ts

```

## Estado CI

```shell
EN PROCESO
```

## Licencia

This file is part of minuta_contractual_mid.

minuta_contractual_mid is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

minuta_contractual_mid is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

You should have received a copy of the GNU General Public License along with sga_mid. If not, see https://www.gnu.org/licenses/.
