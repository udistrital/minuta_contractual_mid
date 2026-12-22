import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpcionesSolicitud, ServicioHttpBase } from './servicio-http.base';

@Injectable()
export class GestionContractualCrudService extends ServicioHttpBase {
  constructor(configService: ConfigService) {
    super(configService, {
      claveEntorno: 'GESTION_CONTRACTUAL_CRUD',
      nombre: 'gestión contractual',
      version: 'v1',
      // El CRUD recibe el token del usuario para su auditoría (#439).
      reenviaToken: true,
    });
  }

  get<T = any>(endpoint: string, opciones: OpcionesSolicitud = {}) {
    return this.solicitar<T>('get', endpoint, opciones);
  }

  post<T = any>(
    endpoint: string,
    payload: any,
    opciones: OpcionesSolicitud = {},
  ) {
    return this.solicitar<T>('post', endpoint, { ...opciones, payload });
  }

  put<T = any>(
    endpoint: string,
    payload: any,
    opciones: OpcionesSolicitud = {},
  ) {
    return this.solicitar<T>('put', endpoint, { ...opciones, payload });
  }
}
