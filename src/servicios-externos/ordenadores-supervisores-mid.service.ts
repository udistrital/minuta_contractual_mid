import { Injectable } from '@nestjs/common';
import { ServicioExterno } from './servicio-externo';

// ordenadores_supervisores_contratacion_mid (NestJS): sin versión, sus rutas están en la raíz de su Swagger
export const VERSION_ORDENADORES_SUPERVISORES_CONTRATACION_MID = null;

@Injectable()
export class OrdenadoresSupervisoresMidService extends ServicioExterno {
  protected readonly variable = 'ORDENADORES_SUPERVISORES_CONTRATACION_MID';
  protected readonly version =
    VERSION_ORDENADORES_SUPERVISORES_CONTRATACION_MID;
}
