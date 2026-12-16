import { environment } from 'src/environments/environment';

// Variable de entorno con el id (ObjectId) de la plantilla PAAP del acta de
// aprobación de póliza en el serverless de plantillas. Cambia con cada versión
// de la plantilla y en cada ambiente, por eso no va en el código.
export const VARIABLE_PLANTILLA_ACTA_POLIZA = 'PLANTILLA_ACTA_POLIZA_ID';

// Variable de entorno con el id de la plantilla, por unidad ejecutora y tipo de
// contrato. Vacío: sin plantilla para esa combinación (responde 404).
export const plantillas: Record<number, Record<number, string>> = {
  [environment.UNIDADES_EJECUTORAS.RECTORIA]: {
    [environment.TIPOS_DE_CONTRATO.ORDEN_DE_SERVICIO]:
      VARIABLE_PLANTILLA_ACTA_POLIZA,
    [environment.TIPOS_DE_CONTRATO.ORDEN_DE_COMPRA]:
      VARIABLE_PLANTILLA_ACTA_POLIZA,
    [environment.TIPOS_DE_CONTRATO.ARRENDAMIENTO]:
      VARIABLE_PLANTILLA_ACTA_POLIZA,
    [environment.TIPOS_DE_CONTRATO.COMPRA_VENTA]:
      VARIABLE_PLANTILLA_ACTA_POLIZA,
    [environment.TIPOS_DE_CONTRATO.INTERADMINISTRATIVO]:
      VARIABLE_PLANTILLA_ACTA_POLIZA,
    [environment.TIPOS_DE_CONTRATO.COMISION_ESTUDIOS]:
      VARIABLE_PLANTILLA_ACTA_POLIZA,
    [environment.TIPOS_DE_CONTRATO.OBRA]: VARIABLE_PLANTILLA_ACTA_POLIZA,
    [environment.TIPOS_DE_CONTRATO.SUMINISTRO]: VARIABLE_PLANTILLA_ACTA_POLIZA,
    [environment.TIPOS_DE_CONTRATO.PRESTACION_DE_SERVICIOS]:
      VARIABLE_PLANTILLA_ACTA_POLIZA,
    [environment.TIPOS_DE_CONTRATO.PRESTACION_DE_SERVICIOS_PROFESIONALES]:
      VARIABLE_PLANTILLA_ACTA_POLIZA,
  },
  [environment.UNIDADES_EJECUTORAS.IDEXUD]: {
    [environment.TIPOS_DE_CONTRATO.ORDEN_DE_SERVICIO]: '',
    [environment.TIPOS_DE_CONTRATO.ORDEN_DE_COMPRA]: '',
    [environment.TIPOS_DE_CONTRATO.ARRENDAMIENTO]: '',
    [environment.TIPOS_DE_CONTRATO.COMPRA_VENTA]: '',
    [environment.TIPOS_DE_CONTRATO.INTERADMINISTRATIVO]: '',
    [environment.TIPOS_DE_CONTRATO.COMISION_ESTUDIOS]: '',
    [environment.TIPOS_DE_CONTRATO.OBRA]: '',
    [environment.TIPOS_DE_CONTRATO.SUMINISTRO]: '',
    [environment.TIPOS_DE_CONTRATO.PRESTACION_DE_SERVICIOS]: '',
    [environment.TIPOS_DE_CONTRATO.PRESTACION_DE_SERVICIOS_PROFESIONALES]: '',
  },
};
