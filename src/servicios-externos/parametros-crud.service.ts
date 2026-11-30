import { Injectable } from '@nestjs/common';
import { ServicioExterno } from './servicio-externo';

// parametros_crud (Beego): basePath /v1 en su Swagger
export const VERSION_PARAMETROS_CRUD = 'v1';

@Injectable()
export class ParametrosCrudService extends ServicioExterno {
  protected readonly variable = 'PARAMETROS_CRUD';
  protected readonly version = VERSION_PARAMETROS_CRUD;
}
