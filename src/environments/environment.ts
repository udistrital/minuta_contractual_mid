const UNIDADES_EJECUTORAS = {
  RECTORIA: 6818,
  IDEXUD: 6819,
};

export const environment = {
  UNIDADES_EJECUTORAS,
  // Código de la unidad ejecutora en presupuesto_contractual_mid
  CODIGOS_UNIDAD_PRESUPUESTO: {
    [UNIDADES_EJECUTORAS.RECTORIA]: '01',
    [UNIDADES_EJECUTORAS.IDEXUD]: '02',
  } as Record<number, string>,
  TIPOS_DE_COMPROMISO: {
    ORDEN: 6534,
    CONTRATO: 6535,
  },
  TIPOS_DE_CONTRATO: {
    ORDEN_DE_SERVICIO: 6537,
    ORDEN_DE_COMPRA: 6538,
    ARRENDAMIENTO: 6539,
    COMPRA_VENTA: 6540,
    INTERADMINISTRATIVO: 6541,
    COMISION_ESTUDIOS: 6542,
    OBRA: 6543,
    SUMINISTRO: 6544,
    PRESTACION_DE_SERVICIOS: 6545,
    PRESTACION_DE_SERVICIOS_PROFESIONALES: 6546,
  },
  // Estados generales del contrato (Parámetros CRUD, tipo 137)
  ESTADOS_GENERALES: {
    SUSCRITO: 6774,
    LEGALIZADO: 6776,
    EN_EJECUCION: 6777,
  },
  // Roles que pueden generar el acta de inicio
  ROLES_ACTA_INICIO: [
    'ABOGADO_CONTRATACION_RECTOR',
    'ABOGADO_CONTRATACION_IDEXUD',
    'CONTRATISTA',
  ],
  // Tipos de documento en Parámetros CRUD
  TIPO_DOCUMENTO_ID_PARAMETROS: {
    MINUTA: 6805,
  },
  // Tipos de documento en el Gestor Documental (Nuxeo)
  TIPO_DOCUMENTO_ID_GESTOR_DOCUMENTAL: {
    ACTAS_DE_INICIO: 175,
  },
  CIUDAD_SUSCRIPCION: 'Bogotá D.C.',
};
