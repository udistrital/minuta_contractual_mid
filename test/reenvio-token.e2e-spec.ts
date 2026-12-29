import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { ActaInicioService } from './../src/acta_inicio/acta_inicio.service';
import { ejecutarConContexto } from './../src/contexto-solicitud/contexto-solicitud';
import { environment } from './../src/environments/environment';
import {
  NoAutorizadoException,
  esNoAutorizado,
} from './../src/services/respuesta-servicio';
import { GestionContractualCrudService } from './../src/services/gestion-contractual-crud.service';
import { plantillas } from './../src/acta_poliza/conf';

// e2e con el AppModule real (incluye el middleware del contexto) y los
// servicios externos simulados con un adaptador de axios. Tokens ficticios.
const TOKEN_A = 'Bearer ficticio-a';
const TOKEN_B = 'Bearer ficticio-b';

const ENTORNO: Record<string, string> = {
  GESTION_CONTRACTUAL_CRUD: 'http://crud.test',
  GESTION_CONTRACTUAL_MID: 'http://mid.test',
  PARAMETROS_CRUD: 'http://parametros.test',
  PROVEEDORES_MID: 'http://proveedores.test',
  ORDENADORES_SUPERVISORES_CONTRATACION_MID: 'http://ordenadores.test',
  PLANTILLAS_MID: 'http://plantillas.test',
  CLAUSULAS_PARAGRAFOS_CRUD: 'http://clausulas.test',
  PRESUPUESTO_CONTRACTUAL_MID: 'http://presupuesto.test',
};

type Respuesta = { status: number; data: any; demoraMs?: number };
type Ruteador = (url: string, metodo: string) => Respuesta;
interface Llamada {
  url: string;
  metodo: string;
  authorization: unknown;
}

const OK = (Data: any = []): Respuesta => ({
  status: 200,
  data: { Success: true, Status: 200, Message: 'ok', Data },
});
const R401: Respuesta = {
  status: 401,
  data: { Success: false, Status: '401', Message: 'unauthorized', Data: null },
};
const R500: Respuesta = {
  status: 500,
  data: { Success: false, Status: '500', Message: 'falla', Data: null },
};

// Contrato con plantilla de minuta (Rectoría, orden de servicio)
const CONTRATO_MID = {
  id: 5,
  unidad_ejecutora_id: environment.UNIDADES_EJECUTORAS.RECTORIA,
  tipo_contrato_id: environment.TIPOS_DE_CONTRATO.ORDEN_DE_SERVICIO,
  vigencia_id: 1,
  proveedor_numero_documento: '123',
  unidad_ejecucion_id: 2,
};

const esServicio = (url: string, servicio: 'crud' | 'mid') =>
  url.startsWith(`http://${servicio}.test`);

const noAutorizado = (servicio: string) => ({
  Success: false,
  Status: 401,
  Message: `La solicitud no está autorizada en ${servicio}`,
});

describe('Reenvío del token y 401 del CRUD o del MID (e2e)', () => {
  let app: INestApplication;
  const adaptadorOriginal = axios.defaults.adapter;
  const entornoPrevio = { ...process.env };
  let llamadas: Llamada[] = [];
  let ruteador: Ruteador = () => OK();

  beforeAll(async () => {
    Object.assign(process.env, ENTORNO);
    delete process.env.ACTA_INICIO_MOCK;
    axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      const url = axios.getUri(config);
      const metodo = (config.method ?? 'get').toLowerCase();
      llamadas.push({
        url,
        metodo,
        authorization: config.headers?.get?.('Authorization') ?? undefined,
      });
      const { status, data, demoraMs } = ruteador(url, metodo);
      if (demoraMs) await new Promise((r) => setTimeout(r, demoraMs));
      const respuesta = { data, status, statusText: '', headers: {}, config };
      if (status >= 400) {
        throw new AxiosError(
          `Request failed with status code ${status}`,
          AxiosError.ERR_BAD_RESPONSE,
          config,
          null,
          respuesta,
        );
      }
      return respuesta;
    };
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });

  beforeEach(() => {
    llamadas = [];
    ruteador = () => OK();
  });

  afterAll(async () => {
    await app.close();
    axios.defaults.adapter = adaptadorOriginal;
    process.env = entornoPrevio;
  });

  // El MID entrega el contrato; el resto responde vacío.
  const minutaBase: Ruteador = (url) =>
    esServicio(url, 'mid') && url.includes('contratos-generales/')
      ? OK(CONTRATO_MID)
      : OK();

  describe('reenvío por el middleware global', () => {
    it('con token: solo el CRUD y el MID lo reciben', async () => {
      ruteador = minutaBase;

      await request(app.getHttpServer())
        .get('/minutas/contratos/5')
        .set('Authorization', TOKEN_A);

      const conToken = llamadas.filter(
        (l) => esServicio(l.url, 'crud') || esServicio(l.url, 'mid'),
      );
      const otros = llamadas.filter((l) => !conToken.includes(l));
      expect(conToken.some((l) => esServicio(l.url, 'crud'))).toBe(true);
      expect(conToken.some((l) => esServicio(l.url, 'mid'))).toBe(true);
      expect(conToken.every((l) => l.authorization === TOKEN_A)).toBe(true);
      // parámetros, proveedores, cláusulas: sin marcar, sin token
      expect(otros.length).toBeGreaterThan(0);
      expect(otros.every((l) => l.authorization === undefined)).toBe(true);
    });

    it('con token y un CDP: presupuesto también lo recibe', async () => {
      ruteador = (url, metodo) => {
        if (url.includes('disponibilidades-presupuestales/')) {
          return OK([{ numero_cdp_id: 1, vigencia_cdp_id: 2026 }]);
        }
        if (url.startsWith('http://presupuesto.test/v1/cdps')) {
          return OK([{ descripcion: 'Rubro ficticio' }]);
        }
        return minutaBase(url, metodo);
      };

      await request(app.getHttpServer())
        .get('/minutas/contratos/5')
        .set('Authorization', TOKEN_A);

      const presupuesto = llamadas.filter((l) =>
        l.url.startsWith('http://presupuesto.test/v1/cdps'),
      );
      expect(presupuesto).toHaveLength(1);
      expect(presupuesto[0].url).toContain('unidad_ejecutora=01');
      expect(presupuesto[0].authorization).toBe(TOKEN_A);
    });

    it('sin token: nadie recibe Authorization y la respuesta no es 401', async () => {
      ruteador = minutaBase;

      const respuesta = await request(app.getHttpServer()).get(
        '/minutas/contratos/5',
      );

      expect(respuesta.status).not.toBe(401);
      expect(llamadas.length).toBeGreaterThan(0);
      expect(llamadas.every((l) => l.authorization === undefined)).toBe(true);
    });

    it('dos peticiones HTTP simultáneas con tokens distintos no se mezclan', async () => {
      ruteador = () => ({ ...OK(), demoraMs: 15 });

      await Promise.all([
        request(app.getHttpServer())
          .get('/acta-inicio/7')
          .set('Authorization', TOKEN_A),
        request(app.getHttpServer())
          .get('/acta-inicio/8')
          .set('Authorization', TOKEN_B),
      ]);

      const de = (id: number) =>
        llamadas.filter((l) => l.url.includes(`/contrato/${id}`));
      expect(de(7).length).toBeGreaterThan(0);
      expect(de(8).length).toBeGreaterThan(0);
      expect(de(7).every((l) => l.authorization === TOKEN_A)).toBe(true);
      expect(de(8).every((l) => l.authorization === TOKEN_B)).toBe(true);
    });

    it('los reintentos y las llamadas en paralelo conservan el token', async () => {
      let intentos = 0;
      ruteador = (url) =>
        url.endsWith('/reintento') && ++intentos < 3
          ? { status: 503, data: {} }
          : OK();
      const crud = Object.assign(app.get(GestionContractualCrudService), {
        esperaReintentoMs: 0,
      });

      await ejecutarConContexto({ authorization: TOKEN_A }, () =>
        Promise.all([
          crud.get('reintento', { reintentos: true }),
          crud.get('paralelo/1'),
          crud.get('paralelo/2'),
        ]),
      );

      expect(llamadas.filter((l) => l.url.endsWith('/reintento'))).toHaveLength(
        3,
      );
      expect(llamadas).toHaveLength(5);
      expect(llamadas.every((l) => l.authorization === TOKEN_A)).toBe(true);
    });

    it('un Authorization explícito tiene prioridad', async () => {
      const crud = app.get(GestionContractualCrudService);

      await ejecutarConContexto({ authorization: TOKEN_A }, () =>
        crud.get('recurso', { headers: { authorization: 'Bearer explicito' } }),
      );

      expect(llamadas.map((l) => l.authorization)).toEqual([
        'Bearer explicito',
      ]);
    });
  });

  describe('un 401 del CRUD o del MID sale como HTTP 401', () => {
    it.each([
      [
        '#13 minuta: CRUD',
        '/minutas/contratos/5',
        'get',
        (url: string, m: string) =>
          esServicio(url, 'crud') ? R401 : minutaBase(url, m),
        'gestion_contractual_crud',
      ],
      [
        '#14 minuta: MID',
        '/minutas/contratos/5',
        'get',
        (url: string, m: string) =>
          esServicio(url, 'mid') ? R401 : minutaBase(url, m),
        'gestion_contractual_mid',
      ],
      [
        '#15 acta de póliza: CRUD (GET)',
        '/acta-poliza/contratos/5',
        'get',
        (url: string) => (esServicio(url, 'crud') ? R401 : OK()),
        'gestion_contractual_crud',
      ],
      [
        '#15 acta de póliza: CRUD (borrador)',
        '/acta-poliza/contratos/borrador?contrato_id=5',
        'post',
        (url: string) => (esServicio(url, 'crud') ? R401 : OK()),
        'gestion_contractual_crud',
      ],
      [
        '#16 acta de inicio, precarga: CRUD',
        '/acta-inicio/contratos/5',
        'get',
        (url: string) => (esServicio(url, 'crud') ? R401 : OK({ id: 5 })),
        'gestion_contractual_crud',
      ],
      [
        '#16 acta de inicio, precarga: MID',
        '/acta-inicio/contratos/5',
        'get',
        (url: string) => (esServicio(url, 'mid') ? R401 : OK()),
        'gestion_contractual_mid',
      ],
      [
        '#16 acta de inicio, vista previa: CRUD',
        '/acta-inicio/contratos/previsualizacion?contrato_id=5',
        'post',
        (url: string) => (esServicio(url, 'crud') ? R401 : OK()),
        'gestion_contractual_crud',
      ],
      [
        '#16 acta de inicio por contrato: CRUD',
        '/acta-inicio/5',
        'get',
        (url: string) => (esServicio(url, 'crud') ? R401 : OK()),
        'gestion_contractual_crud',
      ],
    ] as const)('%s', async (_caso, ruta, metodo, rutear, servicio) => {
      ruteador = rutear;

      const peticion = request(app.getHttpServer())
        [metodo](ruta)
        .set('Authorization', TOKEN_A);
      const respuesta = await (metodo === 'post'
        ? peticion.send({})
        : peticion);

      expect(respuesta.status).toBe(401);
      expect(respuesta.body).toEqual(noAutorizado(servicio));
      expect(JSON.stringify(respuesta.body)).not.toContain('ficticio');
    });

    it.each([
      ['GET', '/acta-poliza/contratos/5?poliza_id=7', 'get'],
      [
        'borrador',
        '/acta-poliza/contratos/borrador?contrato_id=5&poliza_id=7',
        'post',
      ],
    ] as const)(
      'acta de póliza con poliza_id (%s): la consulta de la póliza lleva el token y su 401 sale como HTTP 401',
      async (_caso, ruta, metodo) => {
        const variable =
          plantillas[CONTRATO_MID.unidad_ejecutora_id][
            CONTRATO_MID.tipo_contrato_id
          ];
        const previa = process.env[variable];
        process.env[variable] = '0123456789abcdef01234567';
        ruteador = (url) => {
          if (esServicio(url, 'crud') && url.includes('contratos-generales/5'))
            return OK(CONTRATO_MID);
          if (esServicio(url, 'mid') && url.includes('/polizas')) return R401;
          return OK();
        };
        try {
          const peticion = request(app.getHttpServer())
            [metodo](ruta)
            .set('Authorization', TOKEN_A);
          const respuesta = await (metodo === 'post'
            ? peticion.send({ amparos: [] })
            : peticion);

          expect(respuesta.status).toBe(401);
          expect(respuesta.body).toEqual(
            noAutorizado('gestion_contractual_mid'),
          );
          const polizas = llamadas.filter(
            (l) => esServicio(l.url, 'mid') && l.url.includes('/polizas'),
          );
          expect(polizas).toHaveLength(1);
          expect(decodeURIComponent(polizas[0].url)).toContain('"id":7');
          expect(polizas[0].authorization).toBe(TOKEN_A);
          expect(
            llamadas.some((l) => l.url.includes('amparos-contratos')),
          ).toBe(false);
        } finally {
          if (previa === undefined) delete process.env[variable];
          else process.env[variable] = previa;
        }
      },
    );

    it('#17 acta de inicio: un 401 al guardar el acta corta la solicitud', async () => {
      ruteador = (url) => (esServicio(url, 'crud') ? R401 : OK());
      const servicio = app.get(ActaInicioService);

      const error = await ejecutarConContexto({ authorization: TOKEN_A }, () =>
        servicio
          .guardarActaInicio(5, null, {} as any, {} as any)
          .catch((e: unknown) => e),
      );

      expect(esNoAutorizado(error)).toBe(true);
      expect((error as NoAutorizadoException).getStatus()).toBe(401);
      expect(llamadas.map((l) => l.metodo)).toEqual(['post']);
    });

    it('#17 acta de inicio: un 401 al registrar el estado, con el acta ya guardada, devuelve null sin cortar la solicitud', async () => {
      ruteador = (url) => (esServicio(url, 'crud') ? R401 : OK());
      const servicio = app.get(ActaInicioService);

      const estado = await ejecutarConContexto({ authorization: TOKEN_A }, () =>
        servicio.registrarEstado(5, null, {} as any),
      );

      expect(estado).toBeNull();
    });
  });

  describe('otros errores', () => {
    it('minuta: 500 del CRUD responde 502', async () => {
      ruteador = (url, m) =>
        esServicio(url, 'crud') ? R500 : minutaBase(url, m);

      const respuesta = await request(app.getHttpServer())
        .get('/minutas/contratos/5')
        .set('Authorization', TOKEN_A);

      expect(respuesta.status).toBe(502);
    });

    it('acta de póliza: 500 del CRUD responde 200 con Status 502 en el cuerpo', async () => {
      ruteador = (url) => (esServicio(url, 'crud') ? R500 : OK());

      const respuesta = await request(app.getHttpServer())
        .get('/acta-poliza/contratos/5')
        .set('Authorization', TOKEN_A)
        .expect(200);

      expect(respuesta.body.Status).toBe(502);
    });

    it('un 401 de un servicio sin token (parámetros) no se convierte en 401', async () => {
      ruteador = (url, m) =>
        url.startsWith('http://parametros.test') ? R401 : minutaBase(url, m);

      const respuesta = await request(app.getHttpServer())
        .get('/minutas/contratos/5')
        .set('Authorization', TOKEN_A);

      expect(respuesta.status).toBe(502);
    });
  });
});
