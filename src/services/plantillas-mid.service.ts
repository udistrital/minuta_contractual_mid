import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpcionesSolicitud, ServicioHttpBase } from './servicio-http.base';

@Injectable()
export class PlantillasMidService extends ServicioHttpBase {
  constructor(configService: ConfigService) {
    super(configService, {
      claveEntorno: 'PLANTILLAS_MID',
      nombre: 'plantillas',
      version: 'v1',
    });
  }

  post<T = any>(
    endpoint: string,
    payload: any,
    opciones: OpcionesSolicitud = {},
  ) {
    return this.solicitar<T>('post', endpoint, { ...opciones, payload });
  }
}
