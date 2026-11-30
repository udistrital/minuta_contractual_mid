import { Injectable } from '@nestjs/common';
import { ServicioExterno } from './servicio-externo';

// gestion_contractual_mid (NestJS): sin versión, sus rutas están en la raíz de su Swagger
export const VERSION_GESTION_CONTRACTUAL_MID = null;

@Injectable()
export class GestionContractualMidService extends ServicioExterno {
  protected readonly variable = 'GESTION_CONTRACTUAL_MID';
  protected readonly version = VERSION_GESTION_CONTRACTUAL_MID;
}
