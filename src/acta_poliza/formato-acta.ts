// Formatos de los datos del acta de aprobación de póliza (GC-PR-013-FR-044).
// Están reunidos aquí para cambiarlos en un solo lugar cuando el analista
// confirme el formato definitivo.

// Unidad de la suficiencia del amparo según tipo_valor_amparo_id. El MF guarda
// 1 (SMLV) y 2 (porcentaje); Parámetros tiene el tipo 131 (6708 SMLV y 6709
// Porcentaje). Cualquier otro valor se trata como dato faltante.
export const UNIDADES_SUFICIENCIA: Record<number, string> = {
  1: 'SMLV',
  2: 'Porcentaje',
  6708: 'SMLV',
  6709: 'Porcentaje',
};

// Unidad del plazo de ejecución (Nombre del parámetro) como se escribe en el
// acta, después del número: "6 Mes(es)", "180 Día(s)" (versión ajustada por Ivan)
export const UNIDADES_PLAZO: Record<string, string> = {
  SEGUNDOS: 'Segundo(s)',
  MINUTOS: 'Minuto(s)',
  HORAS: 'Hora(s)',
  DIAS: 'Día(s)',
  SEMANAS: 'Semana(s)',
  MESES: 'Mes(es)',
  AÑOS: 'Año(s)',
};

// La columna "VALOR ASEGURADO ($)" del formato ya trae el símbolo, así que el
// valor del amparo va sin él. El valor del contrato sí lo lleva.
export const SIMBOLO_EN_VALOR_ASEGURADO = false;

// La fecha de la firma es la de aprobación de la póliza. Si la póliza aún no la
// tiene, el acta se genera igual con la fecha en blanco para llenarla a mano
// (nunca la del día). En false, la fecha de aprobación pasa a ser obligatoria
// y el acta responde 400 sin ella.
export const FIRMA_SIN_APROBACION_EN_BLANCO: boolean = true;

// Partes de la fecha en blanco: la plantilla escribe
// "a los ______ (____) días del mes de ____________ de ______."
export const FECHA_FIRMA_EN_BLANCO = {
  dias: '__________',
  dia_numero: '____',
  mes: '______________',
  year: '________',
};

const ZONA = 'UTC'; // las fechas llegan sin hora (YYYY-MM-DD); en UTC no se corre el día

// Fecha válida o null (acepta YYYY-MM-DD o ISO con hora)
export function aFecha(valor: unknown): Date | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const fecha = new Date(valor as string);
  return isNaN(fecha.getTime()) ? null : fecha;
}

// dd/mm/aaaa
export function formatearFecha(valor: unknown): string | null {
  const fecha = aFecha(valor);
  if (!fecha) return null;
  const dd = String(fecha.getUTCDate()).padStart(2, '0');
  const mm = String(fecha.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${fecha.getUTCFullYear()}`;
}

// Nombre del mes en minúscula (diciembre)
export function nombreMes(fecha: Date): string {
  return fecha.toLocaleString('es-CO', { month: 'long', timeZone: ZONA });
}

// Día, mes (nombre) y año de una fecha, para las columnas de vigencia
export function desglosarFecha(valor: unknown) {
  const fecha = aFecha(valor);
  if (!fecha) return null;
  return {
    dia: fecha.getUTCDate(),
    mes: nombreMes(fecha),
    anio: fecha.getUTCFullYear(),
  };
}

// "180 Día(s)", "6 Mes(es)", "1 Año(s)". Unidad desconocida: su nombre con mayúscula inicial
export function formatearPlazo(plazo: number, unidad: string): string {
  const nombre = unidad.trim();
  const etiqueta =
    UNIDADES_PLAZO[nombre.toUpperCase()] ??
    nombre.charAt(0).toUpperCase() + nombre.slice(1).toLowerCase();
  return `${formatearNumero(plazo)} ${etiqueta}`;
}

// Pesos colombianos: "$ 11.000.000" o, sin símbolo, "11.000.000"; hasta 2 decimales
export function formatearPesos(valor: number, conSimbolo = true): string {
  const numero = new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(valor);
  return conSimbolo ? `$ ${numero}` : numero;
}

// Número sin ceros decimales sobrantes (10.0000000 -> 10; 5.5 -> 5,5)
export function formatearNumero(valor: number): string {
  return valor.toLocaleString('es-CO', { maximumFractionDigits: 7 });
}

// Día del mes (1-31) en letras, como se escribe antes de "días":
// "un", "veintiún" y "treinta y un" (a los veintiún días)
const UNIDADES = [
  'cero',
  'un',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
  'veintiún',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
  'treinta',
  'treinta y un',
];
export function diaEnLetras(dia: number): string {
  return UNIDADES[dia] ?? String(dia);
}

// Variables de la fecha de la firma (dias, dia_numero, mes, year) a partir de
// la fecha de aprobación de la póliza; sin fecha, la línea en blanco.
export function fechaFirma(valor: unknown) {
  const fecha = aFecha(valor);
  if (!fecha) return { ...FECHA_FIRMA_EN_BLANCO };
  const dia = fecha.getUTCDate();
  return {
    dias: diaEnLetras(dia),
    dia_numero: dia,
    mes: nombreMes(fecha),
    year: fecha.getUTCFullYear(),
  };
}
