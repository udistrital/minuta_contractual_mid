import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpcionesSolicitud, ServicioHttpBase } from './servicio-http.base';

// Tiempo máximo de espera en ms.
export const TIMEOUT_PRESUPUESTO_MS = 3000;

@Injectable()
export class PresupuestoContractualMidService extends ServicioHttpBase {
  constructor(configService: ConfigService) {
    super(configService, {
      claveEntorno: 'PRESUPUESTO_CONTRACTUAL_MID',
      nombre: 'presupuesto',
      version: 'v1',
      timeout: TIMEOUT_PRESUPUESTO_MS,
      reenviaToken: true,
    });
  }

  get<T = any>(endpoint: string, opciones: OpcionesSolicitud = {}) {
    return this.solicitar<T>('get', endpoint, opciones);
  }
}
