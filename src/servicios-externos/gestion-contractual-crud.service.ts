import { Injectable } from '@nestjs/common';
import { ServicioExterno } from './servicio-externo';

// gestion_contractual_crud (Beego): basePath /v1 en su Swagger
export const VERSION_GESTION_CONTRACTUAL_CRUD = 'v1';

@Injectable()
export class GestionContractualCrudService extends ServicioExterno {
  protected readonly variable = 'GESTION_CONTRACTUAL_CRUD';
  protected readonly version = VERSION_GESTION_CONTRACTUAL_CRUD;
}
