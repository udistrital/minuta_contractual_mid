import { Injectable } from '@nestjs/common';
import { ServicioExterno } from './servicio-externo';

// proveedores_mid (NestJS): sin versión, sus rutas están en la raíz de su Swagger
export const VERSION_PROVEEDORES_MID = null;

@Injectable()
export class ProveedoresMidService extends ServicioExterno {
  protected readonly variable = 'PROVEEDORES_MID';
  protected readonly version = VERSION_PROVEEDORES_MID;
}
