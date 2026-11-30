import { Injectable } from '@nestjs/common';
import { ServicioExterno } from './servicio-externo';

// clausulas_paragrafos_crud (NestJS): sin versión, sus rutas están en la raíz de su Swagger
export const VERSION_CLAUSULAS_PARAGRAFOS_CRUD = null;

@Injectable()
export class ClausulasParagrafosCrudService extends ServicioExterno {
  protected readonly variable = 'CLAUSULAS_PARAGRAFOS_CRUD';
  protected readonly version = VERSION_CLAUSULAS_PARAGRAFOS_CRUD;
}
