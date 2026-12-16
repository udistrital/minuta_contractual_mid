import {
  FECHA_FIRMA_EN_BLANCO,
  fechaFirma,
  UNIDADES_SUFICIENCIA,
  desglosarFecha,
  diaEnLetras,
  formatearFecha,
  formatearNumero,
  formatearPesos,
  formatearPlazo,
} from './formato-acta';

describe('formato-acta', () => {
  it('fecha en dd/mm/aaaa, sin correr el día por la zona horaria', () => {
    expect(formatearFecha('2026-12-01T00:00:00Z')).toBe('01/12/2026');
    expect(formatearFecha('2026-01-31')).toBe('31/01/2026');
    expect(formatearFecha(null)).toBeNull();
    expect(formatearFecha('no es fecha')).toBeNull();
  });

  it('desglosa la fecha en día, nombre del mes y año', () => {
    expect(desglosarFecha('2027-09-21')).toEqual({
      dia: 21,
      mes: 'septiembre',
      anio: 2027,
    });
    expect(desglosarFecha(undefined)).toBeNull();
  });

  it('plazo con la unidad del contrato, como "6 Mes(es)"', () => {
    expect(formatearPlazo(180, 'DIAS')).toBe('180 Día(s)');
    expect(formatearPlazo(6, 'MESES')).toBe('6 Mes(es)');
    expect(formatearPlazo(1, 'MESES')).toBe('1 Mes(es)');
    expect(formatearPlazo(2, 'AÑOS')).toBe('2 Año(s)');
    expect(formatearPlazo(1.5, 'meses')).toBe('1,5 Mes(es)');
    expect(formatearPlazo(3, 'QUINCENAS')).toBe('3 Quincenas');
  });

  it('pesos con y sin símbolo, con separador de miles y hasta 2 decimales', () => {
    expect(formatearPesos(11000000)).toBe('$ 11.000.000');
    expect(formatearPesos(1391524.75, false)).toBe('1.391.524,75');
    expect(formatearPesos(284700000, false)).toBe('284.700.000');
  });

  it('suficiencia sin ceros sobrantes', () => {
    expect(formatearNumero(10)).toBe('10');
    expect(formatearNumero(5.5)).toBe('5,5');
  });

  it('día en letras con apócope antes de "días"', () => {
    expect(diaEnLetras(1)).toBe('un');
    expect(diaEnLetras(5)).toBe('cinco');
    expect(diaEnLetras(21)).toBe('veintiún');
    expect(diaEnLetras(31)).toBe('treinta y un');
  });

  it('unidades de la suficiencia: las del MF (1, 2) y las de Parámetros (6708, 6709)', () => {
    expect(UNIDADES_SUFICIENCIA[1]).toBe('SMLV');
    expect(UNIDADES_SUFICIENCIA[2]).toBe('Porcentaje');
    expect(UNIDADES_SUFICIENCIA[6708]).toBe('SMLV');
    expect(UNIDADES_SUFICIENCIA[6709]).toBe('Porcentaje');
    expect(UNIDADES_SUFICIENCIA[3]).toBeUndefined();
  });

  it('fecha de la firma desde la aprobación de la póliza, o en blanco si no la hay', () => {
    expect(fechaFirma('2026-11-24')).toEqual({
      dias: 'veinticuatro',
      dia_numero: 24,
      mes: 'noviembre',
      year: 2026,
    });
    expect(fechaFirma(null)).toEqual(FECHA_FIRMA_EN_BLANCO);
    expect(fechaFirma('no es fecha')).toEqual(FECHA_FIRMA_EN_BLANCO);
  });
});
