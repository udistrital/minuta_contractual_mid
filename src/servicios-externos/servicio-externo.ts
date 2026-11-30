import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { unirUrl } from './url';

// Base de los services que arman la URL de cada API externa. La variable de
// entorno trae solo el host y la ruta del servicio, sin versión ni "/" final;
// la versión la agrega cada service (ver la constante VERSION de cada uno).
// @Injectable() en la base para que Nest inyecte ConfigService en las clases
// hijas, que heredan este constructor
@Injectable()
export abstract class ServicioExterno {
  protected abstract readonly variable: string;
  protected abstract readonly version: string | null;

  constructor(protected readonly configService: ConfigService) {}

  // true si la variable de entorno del servicio tiene valor
  configurado(): boolean {
    return Boolean(this.configService.get<string>(this.variable));
  }

  // URL completa de una ruta del servicio, por ejemplo url('parametro/12')
  url(ruta = ''): string {
    return unirUrl(
      this.configService.get<string>(this.variable),
      this.version,
      ruta,
    );
  }
}
