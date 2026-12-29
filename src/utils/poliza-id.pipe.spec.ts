import { BadRequestException } from '@nestjs/common';
import {
  MENSAJE_POLIZA_ID_INVALIDO,
  PolizaIdOpcionalPipe,
} from './poliza-id.pipe';

describe('PolizaIdOpcionalPipe', () => {
  const pipe = new PolizaIdOpcionalPipe();

  it('sin el parámetro devuelve undefined', () => {
    expect(pipe.transform(undefined)).toBeUndefined();
  });

  it.each([
    ['1', 1],
    ['4472', 4472],
    ['2147483647', 2147483647],
  ])('convierte %s en número', (valor, esperado) => {
    expect(pipe.transform(valor)).toBe(esperado);
  });

  it.each([
    '',
    'abc',
    '1.5',
    '0x10',
    '1e3',
    ' 1',
    '0',
    '-1',
    '2147483648',
    ['1', '2'],
  ])('400 con %p', (valor) => {
    try {
      pipe.transform(valor);
      fail('debía lanzar');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toEqual({
        Success: false,
        Status: 400,
        Message: MENSAJE_POLIZA_ID_INVALIDO,
      });
    }
  });
});
