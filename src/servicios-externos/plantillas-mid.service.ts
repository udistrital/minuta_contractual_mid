import { Injectable } from '@nestjs/common';
import { ServicioExterno } from './servicio-externo';

// plantillas_mid (Beego): basePath /v1 en su Swagger
export const VERSION_PLANTILLAS_MID = 'v1';

@Injectable()
export class PlantillasMidService extends ServicioExterno {
  protected readonly variable = 'PLANTILLAS_MID';
  protected readonly version = VERSION_PLANTILLAS_MID;
}
