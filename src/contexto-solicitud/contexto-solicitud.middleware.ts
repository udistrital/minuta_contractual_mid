import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ejecutarConContexto, leerAuthorization } from './contexto-solicitud';

// Guarda el Authorization de cada petición para que la capa de servicios lo
// reenvíe (ServicioHttpBase, reenviaToken). No valida ni rechaza la petición.
@Injectable()
export class ContextoSolicitudMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    ejecutarConContexto({ authorization: leerAuthorization(req.headers) }, () =>
      next(),
    );
  }
}
