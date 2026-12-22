import { ConfigService } from '@nestjs/config';
import axios, {
  AxiosAdapter,
  AxiosError,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios';
import { ClausulasParagrafosCrudService } from './clausulas-paragrafos-crud.service';
import { GestionContractualCrudService } from './gestion-contractual-crud.service';
import { GestionContractualMidService } from './gestion-contractual-mid.service';
import { OrdenadorSupervisorMidService } from './ordenador-supervisor-mid.service';
import { ParametrosCrudService } from './parametros-crud.service';
import { PlantillasMidService } from './plantillas-mid.service';
import { ProveedoresMidService } from './proveedores-mid.service';
import { ErrorServicio, validarRespuesta } from './respuesta-servicio';

// Pruebas funcionales de la capa de servicios con servicios simulados: se
// reemplaza el adaptador de axios (como el mock del acta de inicio), así la
// petición pasa por todo axios. Se revisa la URL final (base + versión +
// endpoint), params, headers, payload y la salida { status, data, error }.

const configCon = (valores: Record<string, string | undefined>) =>
  ({ get: (clave: string) => valores[clave] }) as unknown as ConfigService;

// Sin espera entre reintentos para que las pruebas no tarden.
const sinEspera = <T>(servicio: T): T =>
  Object.assign(servicio, { esperaReintentoMs: 0 });

// Respuesta simulada: status y cuerpo, 'sin-respuesta' para un fallo de red,
// 'timeout' cuando vence el tiempo de espera o 'cancelada' si se cancela.
type Simulada =
  | { status: number; data?: any }
  | 'sin-respuesta'
  | 'timeout'
  | 'cancelada';

interface Peticion {
  metodo: string;
  url: string;
  body: any;
  headers: Record<string, any>;
}

describe('Capa de servicios (ServicioHttpBase)', () => {
  const adaptadorOriginal = axios.defaults.adapter;
  let peticiones: Peticion[];
  let respuestas: Simulada[];

  // Encola las respuestas que dará el servicio simulado, en orden.
  const responder = (...simuladas: Simulada[]) => respuestas.push(...simuladas);

  const adaptador: AxiosAdapter = async (
    config: InternalAxiosRequestConfig,
  ) => {
    peticiones.push({
      metodo: (config.method ?? 'get').toUpperCase(),
      url: axios.getUri(config),
      body:
        typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
      headers: { ...config.headers },
    });
    const simulada = respuestas.shift() ?? { status: 200, data: {} };
    if (simulada === 'sin-respuesta') {
      throw new AxiosError('connect ECONNREFUSED', 'ECONNREFUSED', config, {});
    }
    if (simulada === 'cancelada') {
      throw new AxiosError('canceled', AxiosError.ERR_CANCELED, config);
    }
    if (simulada === 'timeout') {
      throw new AxiosError(
        'timeout of 5000ms exceeded',
        AxiosError.ECONNABORTED,
        config,
        {},
      );
    }
    const respuesta: AxiosResponse = {
      status: simulada.status,
      statusText: '',
      data: simulada.data,
      headers: {},
      config,
    };
    if (simulada.status >= 400) {
      throw new AxiosError(
        `Request failed with status code ${simulada.status}`,
        simulada.status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST',
        config,
        {},
        respuesta,
      );
    }
    return respuesta;
  };

  beforeEach(() => {
    peticiones = [];
    respuestas = [];
    axios.defaults.adapter = adaptador;
  });

  afterAll(() => {
    axios.defaults.adapter = adaptadorOriginal;
  });

  describe('URL por servicio, con y sin versión en la variable', () => {
    // Servicios que requieren v1: se agrega solo si la variable no la trae.
    it.each([
      [
        GestionContractualCrudService,
        'GESTION_CONTRACTUAL_CRUD',
        'http://crud.test',
      ],
      [
        GestionContractualCrudService,
        'GESTION_CONTRACTUAL_CRUD',
        'http://crud.test/',
      ],
      [
        GestionContractualCrudService,
        'GESTION_CONTRACTUAL_CRUD',
        'http://crud.test/v1',
      ],
      [
        GestionContractualCrudService,
        'GESTION_CONTRACTUAL_CRUD',
        'http://crud.test/v1/',
      ],
      [ParametrosCrudService, 'PARAMETROS_CRUD', 'http://crud.test'],
      [ParametrosCrudService, 'PARAMETROS_CRUD', 'http://crud.test/v1/'],
      [
        OrdenadorSupervisorMidService,
        'ORDENADORES_SUPERVISORES_CONTRATACION_MID',
        'http://crud.test',
      ],
      [
        OrdenadorSupervisorMidService,
        'ORDENADORES_SUPERVISORES_CONTRATACION_MID',
        'http://crud.test/',
      ],
      [
        OrdenadorSupervisorMidService,
        'ORDENADORES_SUPERVISORES_CONTRATACION_MID',
        'http://crud.test/v1',
      ],
      [
        OrdenadorSupervisorMidService,
        'ORDENADORES_SUPERVISORES_CONTRATACION_MID',
        'http://crud.test/v1/',
      ],
      [ProveedoresMidService, 'PROVEEDORES_MID', 'http://crud.test'],
      [ProveedoresMidService, 'PROVEEDORES_MID', 'http://crud.test/v1/'],
    ] as const)(
      '%p con %s=%p consulta /v1/recurso',
      async (Servicio, variable, base) => {
        responder({ status: 200, data: { Success: true, Data: { id: 1 } } });
        const servicio = new Servicio(configCon({ [variable]: base }));

        await expect(servicio.get('recurso/1')).resolves.toEqual({
          status: 200,
          data: { Success: true, Data: { id: 1 } },
          error: null,
        });
        expect(peticiones).toEqual([
          expect.objectContaining({
            metodo: 'GET',
            url: 'http://crud.test/v1/recurso/1',
          }),
        ]);
      },
    );

    // Servicios sin versión: la base se usa tal cual.
    it.each([
      [
        GestionContractualMidService,
        'GESTION_CONTRACTUAL_MID',
        'http://mid.test',
      ],
      [
        GestionContractualMidService,
        'GESTION_CONTRACTUAL_MID',
        'http://mid.test/',
      ],
      [
        ClausulasParagrafosCrudService,
        'CLAUSULAS_PARAGRAFOS_CRUD',
        'http://mid.test',
      ],
      [
        ClausulasParagrafosCrudService,
        'CLAUSULAS_PARAGRAFOS_CRUD',
        'http://mid.test/',
      ],
    ] as const)(
      '%p con %s=%p consulta sin versión',
      async (Servicio, variable, base) => {
        responder({ status: 200, data: { Data: 'ok' } });
        const servicio = new Servicio(configCon({ [variable]: base }));

        await expect(servicio.get('contratistas?id=123')).resolves.toEqual({
          status: 200,
          data: { Data: 'ok' },
          error: null,
        });
        expect(peticiones[0].url).toBe('http://mid.test/contratistas?id=123');
      },
    );

    // plantillas_mid (beego) publica sus rutas bajo /v1
    it.each(['http://plantillas.test/', 'http://plantillas.test/v1/'])(
      'plantillas con PLANTILLAS_MID=%p recibe el POST en /v1/plantilla',
      async (base) => {
        responder({ status: 200, data: { Success: true, Data: '<html>' } });
        const plantillas = new PlantillasMidService(
          configCon({ PLANTILLAS_MID: base }),
        );

        await expect(
          plantillas.post('plantilla/renderizar-html', { plantilla_id: 'p1' }),
        ).resolves.toEqual({
          status: 200,
          data: { Success: true, Data: '<html>' },
          error: null,
        });
        expect(peticiones).toEqual([
          expect.objectContaining({
            metodo: 'POST',
            url: 'http://plantillas.test/v1/plantilla/renderizar-html',
            body: { plantilla_id: 'p1' },
          }),
        ]);
      },
    );
  });

  describe('petición y respuesta', () => {
    let crud: GestionContractualCrudService;

    beforeEach(() => {
      crud = sinEspera(
        new GestionContractualCrudService(
          configCon({ GESTION_CONTRACTUAL_CRUD: 'http://crud.test/' }),
        ),
      );
    });

    it('envía query params, headers y payload', async () => {
      responder({
        status: 201,
        data: { Success: true, Status: '201', Data: { id: 9 } },
      });

      const respuesta = await crud.post(
        'actas-inicio',
        { contrato_general_id: 1 },
        {
          params: { query: 'activo:true', limit: 0 },
          headers: { Authorization: 'Bearer token' },
        },
      );

      expect(respuesta).toEqual({
        status: 201,
        data: { Success: true, Status: '201', Data: { id: 9 } },
        error: null,
      });
      expect(peticiones[0]).toMatchObject({
        metodo: 'POST',
        url: 'http://crud.test/v1/actas-inicio?query=activo:true&limit=0',
        body: { contrato_general_id: 1 },
        headers: expect.objectContaining({ Authorization: 'Bearer token' }),
      });
    });

    it('soporta put', async () => {
      responder({ status: 200, data: { Success: true } });

      await expect(
        crud.put('actas-inicio/3', { activo: false }),
      ).resolves.toEqual({
        status: 200,
        data: { Success: true },
        error: null,
      });
      expect(peticiones[0]).toMatchObject({
        metodo: 'PUT',
        url: 'http://crud.test/v1/actas-inicio/3',
        body: { activo: false },
      });
    });

    it('un rechazo HTTP no lanza: devuelve el status entero, el cuerpo y un mensaje neutro', async () => {
      const cuerpo = { Success: false, Status: '404', Message: 'No existe' };
      responder({ status: 404, data: cuerpo });

      const respuesta = await crud.get('contratos-generales/99');

      expect(respuesta).toEqual({
        status: 404,
        data: cuerpo,
        error: 'No fue posible conectar con el servicio de gestión contractual',
      });
      expect(() => validarRespuesta(respuesta)).toThrow(ErrorServicio);
    });

    it('sin respuesta devuelve 502, data null y un mensaje que no expone el host', async () => {
      responder('sin-respuesta');

      await expect(crud.get('contratos-generales')).resolves.toEqual({
        status: 502,
        data: null,
        error: 'No fue posible conectar con el servicio de gestión contractual',
      });
    });

    it('si vence el tiempo de espera devuelve 504, data null y el mensaje de conexión', async () => {
      responder('timeout');

      await expect(crud.get('contratos-generales')).resolves.toEqual({
        status: 504,
        data: null,
        error: 'No fue posible conectar con el servicio de gestión contractual',
      });
    });

    it('con reintentos repite ante un 5xx y entrega la respuesta exitosa', async () => {
      responder({ status: 503, data: {} }, { status: 200, data: { Data: [] } });

      await expect(
        crud.get('contratos-generales', { reintentos: true }),
      ).resolves.toEqual({ status: 200, data: { Data: [] }, error: null });
      expect(peticiones).toHaveLength(2);
    });

    it('sin reintentos no repite la petición', async () => {
      responder({ status: 500, data: { Status: '500' } });

      const respuesta = await crud.post('estados-contrato', {});

      expect(respuesta.status).toBe(500);
      expect(respuesta.data).toEqual({ Status: '500' });
      expect(peticiones).toHaveLength(1);
    });

    it('con reintentos no repite un POST ante un 5xx', async () => {
      responder({ status: 503, data: {} }, { status: 200, data: {} });

      const respuesta = await crud.post(
        'estados-contrato',
        {},
        { reintentos: true },
      );

      expect(respuesta.status).toBe(503);
      expect(peticiones).toHaveLength(1);
    });

    it('con reintentos no repite una petición cancelada', async () => {
      responder('cancelada', { status: 200, data: {} });

      const respuesta = await crud.get('contratos-generales', {
        reintentos: true,
      });

      expect(respuesta.status).toBe(502);
      expect(peticiones).toHaveLength(1);
    });
  });

  describe('configuración de la variable', () => {
    it('sin variable responde 500 sin hacer la petición', async () => {
      const proveedores = new ProveedoresMidService(configCon({}));

      await expect(proveedores.get('contratistas?id=1')).resolves.toEqual({
        status: 500,
        data: null,
        error: 'El servicio de proveedores no está configurado correctamente',
      });
      expect(peticiones).toHaveLength(0);
    });

    it('la variable con otra versión se usa tal cual', async () => {
      const parametros = new ParametrosCrudService(
        configCon({ PARAMETROS_CRUD: 'http://crud.test/v2/' }),
      );

      await expect(parametros.get('parametro')).resolves.toMatchObject({
        status: 200,
      });
      expect(peticiones[0].url).toBe('http://crud.test/v2/parametro');
    });
  });

  describe('ErrorServicio y validarRespuesta', () => {
    it('validarRespuesta entrega data de una respuesta sin error', () => {
      expect(validarRespuesta({ status: 204, data: null, error: null })).toBe(
        null,
      );
    });

    it('ErrorServicio conserva status, data y el mensaje neutro', () => {
      const error = (() => {
        try {
          validarRespuesta({ status: 404, data: { Message: 'x' }, error: 'e' });
        } catch (e) {
          return e as ErrorServicio;
        }
      })();
      expect(error).toBeInstanceOf(ErrorServicio);
      expect(error.status).toBe(404);
      expect(error.data).toEqual({ Message: 'x' });
      expect(error.message).toBe('e');
      expect(error.respondio).toBe(true);
    });

    it('sin respuesta del servicio, respondio es false', () => {
      expect(
        new ErrorServicio({ status: 502, data: null, error: 'sin conexión' })
          .respondio,
      ).toBe(false);
    });
  });
});
