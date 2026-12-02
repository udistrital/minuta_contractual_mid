import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpcionesSolicitud, ServicioHttpBase } from './servicio-http.base';

@Injectable()
export class ParametrosCrudService extends ServicioHttpBase {
  constructor(configService: ConfigService) {
    super(configService, {
      claveEntorno: 'PARAMETROS_CRUD',
      nombre: 'parámetros',
      version: 'v1',
    });
  }

  get<T = any>(endpoint: string, opciones: OpcionesSolicitud = {}) {
    return this.solicitar<T>('get', endpoint, opciones);
  }
}
