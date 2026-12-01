import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpcionesSolicitud, ServicioHttpBase } from './servicio-http.base';

@Injectable()
export class OrdenadorSupervisorMidService extends ServicioHttpBase {
  constructor(configService: ConfigService) {
    super(configService, {
      claveEntorno: 'ORDENADORES_SUPERVISORES_CONTRATACION_MID',
      nombre: 'ordenadores y supervisores',
      version: 'v1',
    });
  }

  get<T = any>(endpoint: string, opciones: OpcionesSolicitud = {}) {
    return this.solicitar<T>('get', endpoint, opciones);
  }
}
