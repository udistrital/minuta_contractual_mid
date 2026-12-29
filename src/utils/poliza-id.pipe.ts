import { BadRequestException, HttpStatus, PipeTransform } from '@nestjs/common';
import { CONTRATO_ID_MAXIMO } from './contrato-id.pipe';

export const MENSAJE_POLIZA_ID_INVALIDO =
  'El parámetro poliza_id debe ser un entero positivo';

// Ausente devuelve undefined; inválido responde 400 con la misma forma que `contrato_id`.
export class PolizaIdOpcionalPipe
  implements PipeTransform<unknown, number | undefined>
{
  transform(valor: unknown): number | undefined {
    if (valor === undefined) return undefined;
    if (
      typeof valor !== 'string' ||
      !/^[1-9]\d{0,9}$/.test(valor) ||
      Number(valor) > CONTRATO_ID_MAXIMO
    ) {
      throw new BadRequestException({
        Success: false,
        Status: HttpStatus.BAD_REQUEST,
        Message: MENSAJE_POLIZA_ID_INVALIDO,
      });
    }
    return Number(valor);
  }
}
