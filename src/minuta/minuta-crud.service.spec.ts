import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError } from 'axios';
import {
  CAMPOS_OBLIGATORIOS_MINUTA,
  MARCADOR_FALTANTE,
  MinutaService,
} from './minuta.service';
import { SERVICIOS_EXTERNOS } from '../services/servicios.module';
import { TIMEOUT_PRESUPUESTO_MS } from '../services/presupuesto-contractual-mid.service';
import { environment } from '../environments/environment';
import { plantillas } from './conf';

// Datos ficticios. Las URL replican la forma de las variables de entorno:
// terminan en "/" y la del CRUD incluye v1/.
const config: Record<string, string> = {
  GESTION_CONTRACTUAL_CRUD: 'http://crud/v1/',
  GESTION_CONTRACTUAL_MID: 'http://mid/',
  PARAMETROS_CRUD: 'http://parametros/v1/',
  PROVEEDORES_MID: 'http://proveedores/',
  ORDENADORES_SUPERVISORES_CONTRATACION_MID: 'http://ordenadores/v1/',
  CLAUSULAS_PARAGRAFOS_CRUD: 'http://clausulas/v1/',
  PLANTILLAS_MID: 'http://plantillas/v1/',
  PRESUPUESTO_CONTRACTUAL_MID: 'http://presupuesto',
};

const URL = {
  contrato: (id: number) => `http://mid/contratos-generales/${id}?ids=true`,
  ordenador: (id: number) =>
    `http://crud/v1/ordenadores/?query=contrato_general_id.id:${id},activo:true&sortby=fecha_creacion,id&order=desc&limit=1`,
  especificaciones: (id: number) =>
    `http://crud/v1/especificaciones-tecnicas/?query=contrato_general_id.id:${id},activo:true&limit=0`,
  disponibilidades: (id: number) =>
    `http://crud/v1/disponibilidades-presupuestales/?query=contrato_general_id.id:${id},activo:true&limit=0`,
  supervisores: (id: number) =>
    `http://crud/v1/supervisores/?query=contrato_general_id.id:${id},activo:true&sortby=id&order=asc&limit=0`,
  supervisorDocumento: (doc: string) =>
    `http://ordenadores/v1/supervisores/documento/${doc}`,
  vigencia: (id: number) => `http://parametros/v1/parametro/${id}`,
  unidadPlazo: (id: number) => `http://parametros/v1/parametro/${id}`,
  contratista: (doc: string) => `http://proveedores/v1/contratistas?id=${doc}`,
  ordenadorArgo: (id: number) => `http://ordenadores/v1/ordenadores/${id}`,
  clausulas: (id: number) => `http://clausulas/v1/contratos/${id}`,
  amparos: (id: number) => `http://mid/amparos-contratos/${id}`,
  presupuesto: 'http://presupuesto/v1/cdps',
  html: 'http://plantillas/v1/plantilla/renderizar-html',
  pdf: 'http://plantillas/v1/plantilla/renderizar-pdf',
};

const ok = (Data: any) => ({
  data: { Success: true, Status: 200, Message: 'Request successful', Data },
});
// Errores con la forma de los de axios (isAxiosError), como los recibe la
// capa de servicios
const noEncontrado = () =>
  Object.assign(new Error('Request failed with status code 404'), {
    isAxiosError: true,
    response: { status: 404, data: { Success: false, Status: '404' } },
  });
const caido = () =>
  Object.assign(new Error('connect ECONNREFUSED'), {
    isAxiosError: true,
    code: 'ECONNREFUSED',
  });
const error500 = () =>
  Object.assign(new Error('Request failed with status code 500'), {
    isAxiosError: true,
    response: { status: 500, data: { Success: false, Status: 500 } },
  });

// Contrato de prestación de servicios profesionales de Rectoría, sin número
const contratoServicios = () => ({
  id: 1,
  numero_contrato: null,
  vigencia_id: 9002,
  unidad_ejecutora_id: 6818,
  tipo_contrato_id: 6546,
  aplica_poliza: false,
  justificacion: 'Justificación ficticia',
  modalidad_seleccion: 'Contratación Directa',
  perfil_contratista: 'Profesional Especializado',
  fecha_suscripcion_estudios: '2026-11-02',
  proveedor_numero_documento: '1012345678',
});

// Orden de compra de Rectoría con número
const ordenCompra = () => ({
  ...contratoServicios(),
  id: 2,
  numero_contrato: 'OC-15',
  tipo_contrato_id: 6538,
  proveedor_numero_documento: '900123456',
});

const proveedorNatural = {
  proveedor: {
    nombre_completo_proveedor: 'CONTRATISTA FICTICIO',
    tipo_persona: 'NATURAL',
    numero_documento: '1012345678',
    ciudad_expedicion_documento: 'Bogotá',
  },
  representante: null,
};

const proveedorJuridico = {
  proveedor: {
    nombre_completo_proveedor: 'EMPRESA FICTICIA SAS',
    tipo_persona: 'JURIDICA',
    numero_documento: '900123456',
    ciudad_expedicion_documento: 'Bogotá',
  },
  representante: {
    primer_nombre: 'ANA',
    primer_apellido: 'PRUEBA',
    numero_documento: 41000111,
    ciudad_expedicion_documento: 'Tunja',
  },
};

const ordenadorArgo = {
  nombre_ordenador: 'ORDENADOR FICTICIO',
  documento: '79000111',
  nombre_ciudad: 'Bogotá',
  rol_nombre: 'Rector',
  info_resolucion: 'Resolución 1 de 2026',
};

type Respuesta = (opciones?: any) => any;

// Filas de presupuesto_contractual_mid por 'unidad/vigencia/numero'
type FilasCdp = Record<string, any[] | (() => any)>;

describe('MinutaService con el CRUD de gestión contractual', () => {
  let service: MinutaService;
  let rutasGet: Record<string, Respuesta>;
  let rutasPost: Record<string, Respuesta>;
  let get: jest.SpyInstance;
  let post: jest.SpyInstance;
  let request: jest.SpyInstance;
  let filasCdp: FilasCdp;

  // Rutas de un contrato completo: id 1 (servicios) o 2 (orden de compra)
  const rutasContrato = (contrato: any, proveedor: any) => ({
    [URL.contrato(contrato.id)]: () => ok(contrato),
    [URL.ordenador(contrato.id)]: () => ok([{ id: 7, ordenador_argo_id: 55 }]),
    [URL.vigencia(9002)]: () => ok({ Id: 9002, Nombre: '2026' }),
    [URL.clausulas(contrato.id)]: () =>
      ok([{ nombre: `Cláusula del contrato ${contrato.id}`, paragrafos: [] }]),
    [URL.contratista(contrato.proveedor_numero_documento)]: () => ok(proveedor),
    [URL.ordenadorArgo(55)]: () => ok(ordenadorArgo),
    [URL.disponibilidades(contrato.id)]: () => ok([]),
    [URL.supervisores(contrato.id)]: () => ok([]),
    [URL.amparos(contrato.id)]: () => ok([]),
    [URL.presupuesto]: ({ params }: any) => {
      const filas =
        filasCdp[
          `${params.unidad_ejecutora}/${params.vigencia}/${params.numero_disponibilidad}`
        ];
      return typeof filas === 'function' ? filas() : ok(filas ?? []);
    },
  });

  const responder =
    (rutas: () => Record<string, Respuesta>) =>
    async (url: string, opciones?: any) => {
      const ruta = rutas()[url];
      if (!ruta) throw new Error(`URL no simulada: ${url}`);
      return ruta(opciones);
    };

  // Datos que llegaron al renderizador en el paso 2
  const datosRenderizados = () =>
    post.mock.calls.find(([url]) => url === URL.pdf)?.[1]?.data;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MinutaService,
        ...SERVICIOS_EXTERNOS,
        { provide: ConfigService, useValue: { get: (k: string) => config[k] } },
      ],
    }).compile();
    service = module.get<MinutaService>(MinutaService);

    filasCdp = {};
    rutasGet = rutasContrato(contratoServicios(), proveedorNatural);
    rutasPost = {
      [URL.html]: () => ok('<html>minuta</html>'),
      [URL.pdf]: () => ok('UERGLWJhc2U2NA=='),
    };
    get = jest
      .spyOn(axios, 'get')
      .mockImplementation(responder(() => rutasGet));
    post = jest
      .spyOn(axios, 'post')
      .mockImplementation(responder(() => rutasPost) as any);
    // La capa de servicios hace cada petición con axios.request; se pasa al
    // método simulado como (url, config) o (url, body, config).
    request = jest
      .spyOn(axios, 'request')
      .mockImplementation(({ method, url, data, ...config }: any) =>
        method === 'post' || method === 'put'
          ? (axios as any)[method](url, data, config)
          : (axios as any)[method](url, config),
      );
  });

  afterEach(() => jest.restoreAllMocks());

  describe('consultas', () => {
    it('genera la minuta con las rutas nuevas y sin contratistas/contrato', async () => {
      const r = await service.obtenerMinuta('1');

      expect(r).toEqual({
        Success: true,
        Status: 200,
        Message: 'Minuta generada exitosamente',
        Data: 'UERGLWJhc2U2NA==',
      });
      const urls = get.mock.calls.map(([url]) => url);
      expect(urls).toEqual(
        expect.arrayContaining([
          URL.contrato(1),
          URL.ordenador(1),
          URL.vigencia(9002),
          URL.clausulas(1),
          URL.contratista('1012345678'),
          URL.ordenadorArgo(55),
        ]),
      );
      expect(urls.some((u) => u.includes('contratistas/contrato'))).toBe(false);
      expect(urls.some((u) => u.includes('ordenador-contrato'))).toBe(false);
      // Prestación de servicios: no consulta especificaciones
      expect(urls).not.toContain(URL.especificaciones(1));
    });

    it('envía al renderizador vigencia, justificación, contratista y ordenador', async () => {
      await service.obtenerMinuta(1);

      expect(datosRenderizados()).toEqual(
        expect.objectContaining({
          vigencia: '2026',
          justificacion: 'Justificación ficticia',
          contratista_nombre: 'CONTRATISTA FICTICIO',
          contratista_numero_documento: '1012345678',
          ordenador_nombre: 'ORDENADOR FICTICIO',
          ordenador_resolucion: 'Resolución 1 de 2026',
          modalidad_seleccion_tipo: 'Contratación Directa',
          perfil_profesional: true,
        }),
      );
      expect(post).toHaveBeenCalledWith(
        URL.html,
        {
          plantilla_id: '678af37d58bf2385b5ccd4ee',
          data: datosRenderizados(),
        },
        expect.anything(),
      );
    });

    it('usa el marcador cuando el contrato todavía no tiene número', async () => {
      await service.obtenerMinuta(1);
      expect(datosRenderizados().contrato_numero).toBe(MARCADOR_FALTANTE);
    });

    it('usa el número del contrato cuando existe', async () => {
      rutasGet = {
        ...rutasContrato(ordenCompra(), proveedorJuridico),
        [URL.especificaciones(2)]: () => ok([]),
      };
      await service.obtenerMinuta(2);
      expect(datosRenderizados().contrato_numero).toBe('OC-15');
    });

    it('trae las cláusulas del contrato solicitado, no las de otro', async () => {
      await service.obtenerMinuta(1);

      expect(get).toHaveBeenCalledWith(URL.clausulas(1), expect.anything());
      expect(get).not.toHaveBeenCalledWith(
        URL.clausulas(9512),
        expect.anything(),
      );
      expect(datosRenderizados().clausulas).toEqual([
        { nombre: 'Cláusula del contrato 1', paragrafos: [] },
      ]);
    });

    it('formatea las especificaciones de una orden de compra', async () => {
      rutasGet = {
        ...rutasContrato(ordenCompra(), proveedorJuridico),
        [URL.especificaciones(2)]: () =>
          ok([
            {
              descripcion: 'Portátil',
              cantidad: 2,
              valor_unitario: 4000000,
              valor_total: 8000000,
            },
            {
              descripcion: 'Monitor',
              cantidad: 3,
              valor_unitario: 1000000,
              valor_total: 3000000,
            },
          ]),
      };
      const r = await service.obtenerMinuta(2);

      expect(r.Status).toBe(200);
      const [primera, segunda] = datosRenderizados().especificaciones;
      expect(primera).toEqual(
        expect.objectContaining({ descripcion: 'Portátil', cantidad: 2 }),
      );
      expect(primera.valor_total).toMatch(/8\.000\.000/);
      expect(segunda.descripcion).toBe('Monitor');
    });

    it.each([
      ['un arreglo vacío', () => ok([])],
      [
        'un 404',
        () => {
          throw noEncontrado();
        },
      ],
    ])('no se rompe si las especificaciones responden %s', async (_, resp) => {
      rutasGet = {
        ...rutasContrato(ordenCompra(), proveedorJuridico),
        [URL.especificaciones(2)]: resp,
      };
      const r = await service.obtenerMinuta(2);

      expect(r.Status).toBe(200);
      expect(datosRenderizados().especificaciones).toEqual([]);
    });

    it('incluye el representante de una persona jurídica', async () => {
      rutasGet = {
        ...rutasContrato(ordenCompra(), proveedorJuridico),
        [URL.especificaciones(2)]: () => ok([]),
      };
      await service.obtenerMinuta(2);

      expect(datosRenderizados()).toEqual(
        expect.objectContaining({
          representante_nombre: 'ANA PRUEBA',
          representante_numero_documento: 41000111,
          representante_lugar_exp: 'Tunja',
        }),
      );
    });

    it('el representante no es obligatorio para una persona natural', async () => {
      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados()).not.toHaveProperty('representante_nombre');
    });
  });

  describe('400: id inválido', () => {
    it.each(['abc', '0', '-3', '1.5', '', ' ', undefined, '9007199254740993'])(
      'rechaza %p sin consultar servicios',
      async (id) => {
        const r = await service.obtenerMinuta(id);

        expect(r).toEqual({
          Success: false,
          Status: 400,
          Message: 'El id del contrato debe ser un entero positivo',
        });
        expect(get).not.toHaveBeenCalled();
      },
    );
  });

  describe('404', () => {
    it('contrato inexistente', async () => {
      rutasGet[URL.contrato(1)] = () => {
        throw noEncontrado();
      };
      const r = await service.obtenerMinuta(1);

      expect(r).toEqual({
        Success: false,
        Status: 404,
        Message: 'Contrato general no encontrado',
      });
      expect(post).not.toHaveBeenCalled();
    });

    it('plantilla no configurada (IDEXUD)', async () => {
      rutasGet[URL.contrato(1)] = () =>
        ok({ ...contratoServicios(), unidad_ejecutora_id: 6819 });
      const r = await service.obtenerMinuta(1);

      expect(r).toEqual({
        Success: false,
        Status: 404,
        Message: 'Plantilla no encontrada',
      });
    });
  });

  describe('422: datos obligatorios', () => {
    it('la lista de obligatorios es contratista, ordenador, vigencia y cláusulas (sin plantilla)', () => {
      expect([...CAMPOS_OBLIGATORIOS_MINUTA]).toEqual([
        'contratista',
        'ordenador',
        'vigencia',
        'clausulas',
      ]);
    });

    it.each([
      ['[] (sin cláusulas guardadas)', () => ok([])],
      [
        '404 (sin documento de cláusulas)',
        () => {
          throw noEncontrado();
        },
      ],
    ])(
      'contrato sin cláusulas propias, %s: 422 y no consulta las del tipo de contrato',
      async (_, respuesta) => {
        rutasGet[URL.clausulas(1)] = respuesta;
        const r = await service.obtenerMinuta(1);

        expect(r).toEqual({
          Success: false,
          Status: 422,
          Message: 'Faltan datos: clausulas',
        });
        const urls = get.mock.calls.map(([url]) => url as string);
        expect(urls.some((u) => u.includes('plantilla-tipo-contratos'))).toBe(
          false,
        );
        expect(post).not.toHaveBeenCalled();
      },
    );

    it('sin ordenador registrado ([] en el CRUD) no genera el documento', async () => {
      rutasGet[URL.ordenador(1)] = () => ok([]);
      const r = await service.obtenerMinuta(1);

      expect(r).toEqual({
        Success: false,
        Status: 422,
        Message: 'Faltan datos: ordenador',
      });
      expect(r).not.toHaveProperty('Data');
      expect(post).not.toHaveBeenCalled();
      expect(get).not.toHaveBeenCalledWith(
        URL.ordenadorArgo(55),
        expect.anything(),
      );
    });

    it('ordenador no encontrado en ordenador_supervisor_mid', async () => {
      rutasGet[URL.ordenadorArgo(55)] = () => {
        throw noEncontrado();
      };
      const r = await service.obtenerMinuta(1);
      expect(r.Message).toBe('Faltan datos: ordenador');
    });

    it('contratista no encontrado en proveedores_mid', async () => {
      rutasGet[URL.contratista('1012345678')] = () => {
        throw noEncontrado();
      };
      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(422);
      expect(r.Message).toBe('Faltan datos: contratista');
    });

    it('contrato sin documento del proveedor: no consulta proveedores_mid', async () => {
      rutasGet[URL.contrato(1)] = () =>
        ok({ ...contratoServicios(), proveedor_numero_documento: null });
      const r = await service.obtenerMinuta(1);

      expect(r.Message).toBe('Faltan datos: contratista');
      expect(get.mock.calls.some(([u]) => u.includes('contratistas'))).toBe(
        false,
      );
    });

    it('lista todos los faltantes en orden: sin vigencia y sin cláusulas', async () => {
      rutasGet[URL.contrato(1)] = () =>
        ok({ ...contratoServicios(), vigencia_id: null });
      rutasGet[URL.clausulas(1)] = () => ok([]);
      const r = await service.obtenerMinuta(1);

      expect(r).toEqual({
        Success: false,
        Status: 422,
        Message: 'Faltan datos: vigencia, clausulas',
      });
    });

    it('vigencia inexistente en Parámetros', async () => {
      rutasGet[URL.vigencia(9002)] = () => {
        throw noEncontrado();
      };
      const r = await service.obtenerMinuta(1);
      expect(r.Message).toBe('Faltan datos: vigencia');
    });
  });

  describe('502: servicio no disponible', () => {
    it.each([
      [
        'el MID responde 500',
        URL.contrato(1),
        error500,
        'gestion_contractual_mid',
      ],
      [
        'el CRUD está apagado',
        URL.ordenador(1),
        caido,
        'gestion_contractual_crud',
      ],
      [
        'Parámetros responde Success false',
        URL.vigencia(9002),
        () => ({ data: { Success: false, Status: '500' } }),
        'parametros_crud',
      ],
      [
        'proveedores_mid está apagado',
        URL.contratista('1012345678'),
        caido,
        'proveedores_mid',
      ],
      [
        'ordenador_supervisor_mid responde 500',
        URL.ordenadorArgo(55),
        error500,
        'ordenador_supervisor_mid',
      ],
      [
        'clausulas_paragrafos_crud está apagado',
        URL.clausulas(1),
        caido,
        'clausulas_paragrafos_crud',
      ],
    ])('%s', async (_, url, fallo, servicio) => {
      rutasGet[url] = () => {
        const r = fallo();
        if (r instanceof Error) throw r;
        return r;
      };
      const r = await service.obtenerMinuta(1);

      expect(r).toEqual({
        Success: false,
        Status: 502,
        Message: `Servicio no disponible: ${servicio}`,
      });
      expect(post).not.toHaveBeenCalled();
    });

    it('el renderizador falla en el paso 1 (HTML)', async () => {
      rutasPost[URL.html] = () => {
        throw error500();
      };
      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(502);
      expect(r.Message).toBe(
        'Servicio no disponible: plantillas_mid (paso 1: HTML)',
      );
    });

    it('el renderizador falla en el paso 2 (PDF) con Success false', async () => {
      rutasPost[URL.pdf] = () => ({
        data: { Success: false, Status: 400, Message: 'error', Data: null },
      });
      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(502);
      expect(r.Message).toBe(
        'Servicio no disponible: plantillas_mid (paso 2: PDF)',
      );
      expect(r).not.toHaveProperty('Data');
    });
  });

  describe('rubro del CDP (presupuesto_contractual_mid)', () => {
    let aviso: jest.SpyInstance;

    const usarCdps = (cdps: any[], contrato: any = contratoServicios()) => {
      rutasGet = {
        ...rutasContrato(contrato, proveedorNatural),
        [URL.disponibilidades(contrato.id)]: () => ok(cdps),
      };
    };
    const fila = (descripcion: string) => ({
      descripcion,
      rubro_interno: '1',
      estadocdp: 'VIGENTE',
    });
    const consultasPresupuesto = () =>
      get.mock.calls.filter(([url]) => url === URL.presupuesto);
    const avisos = () => aviso.mock.calls.map(([mensaje]) => String(mensaje));

    beforeEach(() => {
      aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });

    it('un CDP: rubro_cdp y el rubro en cdps, con la unidad 01 de Rectoría', async () => {
      usarCdps([{ numero_cdp_id: 328, vigencia_cdp_id: 2024 }]);
      filasCdp = { '01/2024/328': [fila('Rubro ficticio A')] };

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados()).toEqual(
        expect.objectContaining({
          rubro_cdp: 'Rubro ficticio A',
          cdps: [
            {
              numero_cdp_id: '328',
              vigencia_cdp: '2024',
              rubro: 'Rubro ficticio A',
            },
          ],
        }),
      );
      expect(consultasPresupuesto()).toHaveLength(1);
      expect(consultasPresupuesto()[0][1].params).toEqual({
        vigencia: '2024',
        numero_disponibilidad: '328',
        unidad_ejecutora: '01',
      });
      expect(avisos()).toEqual([]);
    });

    it('IDEXUD consulta con la unidad 02', async () => {
      const idexud = environment.UNIDADES_EJECUTORAS.IDEXUD;
      const tipo = contratoServicios().tipo_contrato_id;
      const plantillaPrevia = plantillas[idexud][tipo];
      plantillas[idexud][tipo] = 'plantilla-ficticia';
      try {
        usarCdps([{ numero_cdp_id: 3, vigencia_cdp_id: 2026 }], {
          ...contratoServicios(),
          unidad_ejecutora_id: idexud,
        });
        filasCdp = { '02/2026/3': [fila('Rubro ficticio IDEXUD')] };

        const r = await service.obtenerMinuta(1);

        expect(r.Status).toBe(200);
        expect(consultasPresupuesto()[0][1].params.unidad_ejecutora).toBe('02');
        expect(datosRenderizados().rubro_cdp).toBe('Rubro ficticio IDEXUD');
      } finally {
        plantillas[idexud][tipo] = plantillaPrevia;
      }
    });

    it('unidad sin código de presupuesto: rubro vacío, sin consulta y con aviso', async () => {
      const codigos = environment.CODIGOS_UNIDAD_PRESUPUESTO;
      const rectoria = environment.UNIDADES_EJECUTORAS.RECTORIA;
      const codigoPrevio = codigos[rectoria];
      delete codigos[rectoria];
      try {
        usarCdps([{ numero_cdp_id: 3, vigencia_cdp_id: 2026 }]);

        const r = await service.obtenerMinuta(1);

        expect(r.Status).toBe(200);
        expect(datosRenderizados().rubro_cdp).toBe('');
        expect(consultasPresupuesto()).toHaveLength(0);
        expect(avisos()).toEqual([
          expect.stringContaining('unidad_ejecutora_id=6818'),
        ]);
      } finally {
        codigos[rectoria] = codigoPrevio;
      }
    });

    it('varios CDP: rubros en el orden de los números, unidos con ", "', async () => {
      usarCdps([
        { numero_cdp_id: 900, vigencia_cdp_id: 2026 },
        { numero_cdp_id: 15, vigencia_cdp_id: 2025 },
        { numero_cdp_id: 77, vigencia_cdp_id: 2026 },
      ]);
      filasCdp = {
        '01/2026/900': [fila('Rubro C')],
        '01/2025/15': [fila('Rubro A')],
        '01/2026/77': [fila('Rubro B')],
      };

      await service.obtenerMinuta(1);

      const datos = datosRenderizados();
      expect(datos.numero_cdp_id).toBe('900, 15, 77');
      expect(datos.rubro_cdp).toBe('Rubro C, Rubro A, Rubro B');
      expect(datos.cdps.map((cdp: any) => cdp.rubro)).toEqual([
        'Rubro C',
        'Rubro A',
        'Rubro B',
      ]);
    });

    it('las consultas van en paralelo', async () => {
      usarCdps([
        { numero_cdp_id: 1, vigencia_cdp_id: 2026 },
        { numero_cdp_id: 2, vigencia_cdp_id: 2026 },
      ]);
      let pendientes = 0;
      let maximo = 0;
      const lenta = (descripcion: string) => async () => {
        pendientes++;
        maximo = Math.max(maximo, pendientes);
        await new Promise((resolve) => setTimeout(resolve, 5));
        pendientes--;
        return ok([fila(descripcion)]);
      };
      filasCdp = {
        '01/2026/1': lenta('Rubro A'),
        '01/2026/2': lenta('Rubro B'),
      };

      await service.obtenerMinuta(1);

      expect(maximo).toBe(2);
      expect(datosRenderizados().rubro_cdp).toBe('Rubro A, Rubro B');
    });

    it('rubro repetido: varias filas del mismo CDP y CDP con el mismo rubro salen una vez', async () => {
      usarCdps([
        { numero_cdp_id: 10, vigencia_cdp_id: 2026 },
        { numero_cdp_id: 11, vigencia_cdp_id: 2026 },
        { numero_cdp_id: 10, vigencia_cdp_id: 2026 },
      ]);
      filasCdp = {
        '01/2026/10': [
          fila('Rubro A'),
          fila(' Rubro A '),
          fila('Rubro B'),
          fila(''),
        ],
        '01/2026/11': [fila('Rubro B')],
      };

      await service.obtenerMinuta(1);

      const datos = datosRenderizados();
      expect(datos.rubro_cdp).toBe('Rubro A, Rubro B');
      expect(datos.cdps.map((cdp: any) => cdp.rubro)).toEqual([
        'Rubro A, Rubro B',
        'Rubro B',
        'Rubro A, Rubro B',
      ]);
      // Un CDP repetido se consulta una vez
      expect(consultasPresupuesto()).toHaveLength(2);
    });

    it('sin CDP: rubro vacío y no consulta presupuesto', async () => {
      usarCdps([]);

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados().rubro_cdp).toBe('');
      expect(consultasPresupuesto()).toHaveLength(0);
    });

    it('CDP sin filas en presupuesto: rubro vacío y aviso', async () => {
      usarCdps([{ numero_cdp_id: 5, vigencia_cdp_id: 2026 }]);

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados().rubro_cdp).toBe('');
      expect(avisos()).toEqual([
        expect.stringContaining('vigencia=2026 cdp=5 causa=sin descripcion'),
      ]);
    });

    it('fallo de uno de varios CDP: salen los demás y queda un aviso', async () => {
      usarCdps([
        { numero_cdp_id: 1, vigencia_cdp_id: 2026 },
        { numero_cdp_id: 2, vigencia_cdp_id: 2026 },
        { numero_cdp_id: 3, vigencia_cdp_id: 2026 },
      ]);
      filasCdp = {
        '01/2026/1': [fila('Rubro A')],
        '01/2026/2': () => {
          throw error500();
        },
        '01/2026/3': [fila('Rubro C')],
      };

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      const datos = datosRenderizados();
      expect(datos.rubro_cdp).toBe('Rubro A, Rubro C');
      expect(datos.cdps.map((cdp: any) => cdp.rubro)).toEqual([
        'Rubro A',
        '',
        'Rubro C',
      ]);
      expect(avisos()).toEqual([
        expect.stringContaining('vigencia=2026 cdp=2 causa=status 500'),
      ]);
    });

    it('presupuesto caído: la minuta se genera con el rubro vacío', async () => {
      usarCdps([{ numero_cdp_id: 1, vigencia_cdp_id: 2026 }]);
      filasCdp = {
        '01/2026/1': () => {
          throw caido();
        },
      };

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados().rubro_cdp).toBe('');
      expect(avisos()).toEqual([expect.stringContaining('causa=status 502')]);
    });

    it('demora: la consulta usa el tiempo máximo y al vencer el rubro va vacío', async () => {
      usarCdps([{ numero_cdp_id: 1, vigencia_cdp_id: 2026 }]);
      filasCdp = {
        '01/2026/1': () => {
          throw new AxiosError(
            `timeout of ${TIMEOUT_PRESUPUESTO_MS}ms exceeded`,
            AxiosError.ECONNABORTED,
          );
        },
      };

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados().rubro_cdp).toBe('');
      expect(avisos()).toEqual([expect.stringContaining('causa=status 504')]);
      const peticion = request.mock.calls.find(
        ([opciones]) => opciones.url === URL.presupuesto,
      )?.[0];
      expect(peticion.timeout).toBe(TIMEOUT_PRESUPUESTO_MS);
      expect(TIMEOUT_PRESUPUESTO_MS).toBeLessThanOrEqual(3000);
    });

    it('sin la variable de entorno: rubro vacío, aviso y sin petición', async () => {
      const original = config.PRESUPUESTO_CONTRACTUAL_MID;
      delete config.PRESUPUESTO_CONTRACTUAL_MID;
      try {
        usarCdps([{ numero_cdp_id: 1, vigencia_cdp_id: 2026 }]);
        filasCdp = { '01/2026/1': [fila('Rubro A')] };

        const r = await service.obtenerMinuta(1);

        expect(r.Status).toBe(200);
        expect(datosRenderizados().rubro_cdp).toBe('');
        expect(consultasPresupuesto()).toHaveLength(0);
        expect(avisos()).toEqual([expect.stringContaining('causa=status 500')]);
      } finally {
        config.PRESUPUESTO_CONTRACTUAL_MID = original;
      }
    });

    it('sin la variable de entorno el módulo se crea igual', async () => {
      const sinVariable = { ...config };
      delete sinVariable.PRESUPUESTO_CONTRACTUAL_MID;

      const module = await Test.createTestingModule({
        providers: [
          MinutaService,
          ...SERVICIOS_EXTERNOS,
          {
            provide: ConfigService,
            useValue: { get: (k: string) => sinVariable[k] },
          },
        ],
      }).compile();

      expect(module.get(MinutaService)).toBeInstanceOf(MinutaService);
    });
  });

  describe('campos de las cláusulas y fecha de los estudios', () => {
    // Contrato con los datos que usan las cláusulas guardadas (ficticios)
    const conCampos = () => ({
      ...contratoServicios(),
      objeto: 'Objeto ficticio del contrato',
      actividades: 'Actividad uno. Actividad dos.',
      plazo_ejecucion: 6,
      unidad_ejecucion_id: 9100,
      valor_pesos: 25300450,
    });

    const usarContrato = (contrato: any, cdps: any[] | (() => any)) => {
      rutasGet = {
        ...rutasContrato(contrato, proveedorNatural),
        [URL.unidadPlazo(9100)]: () => ok({ Id: 9100, Nombre: 'MESES' }),
        [URL.disponibilidades(contrato.id)]:
          typeof cdps === 'function' ? cdps : () => ok(cdps),
      };
    };

    it('envía objeto, actividades, plazo con su unidad, valor, valor en letras y el CDP', async () => {
      usarContrato(conCampos(), [
        { id: 1, numero_cdp_id: 345, vigencia_cdp_id: 2026, activo: true },
      ]);

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados()).toEqual(
        expect.objectContaining({
          objeto: 'Objeto ficticio del contrato',
          actividades: 'Actividad uno. Actividad dos.',
          plazo_ejecucion: '6 MESES',
          valorPesos: '25.300.450',
          valorTexto:
            'VEINTICINCO MILLONES TRESCIENTOS MIL CUATROCIENTOS CINCUENTA PESOS M/CTE',
          numero_cdp_id: '345',
          vigencia_cdp: '2026',
          cdps: [{ numero_cdp_id: '345', vigencia_cdp: '2026', rubro: '' }],
        }),
      );
      const urls = get.mock.calls.map(([url]) => url);
      expect(urls).toEqual(
        expect.arrayContaining([
          URL.unidadPlazo(9100),
          URL.disponibilidades(1),
        ]),
      );
    });

    it('varios CDP: números unidos con coma en el orden del CRUD y vigencias sin repetir', async () => {
      usarContrato(conCampos(), [
        { numero_cdp_id: 900, vigencia_cdp_id: 2026 },
        { numero_cdp_id: 15, vigencia_cdp_id: 2025 },
        { numero_cdp_id: 77, vigencia_cdp_id: 2026 },
        { numero_cdp_id: null, vigencia_cdp_id: 2024 },
      ]);

      await service.obtenerMinuta(1);

      const datos = datosRenderizados();
      expect(datos.numero_cdp_id).toBe('900, 15, 77');
      expect(datos.vigencia_cdp).toBe('2026, 2025');
      expect(datos.cdps).toEqual([
        { numero_cdp_id: '900', vigencia_cdp: '2026', rubro: '' },
        { numero_cdp_id: '15', vigencia_cdp: '2025', rubro: '' },
        { numero_cdp_id: '77', vigencia_cdp: '2026', rubro: '' },
      ]);
    });

    it('el valor con centavos sale con dos decimales y en letras solo la parte entera', async () => {
      usarContrato({ ...conCampos(), valor_pesos: 1500000.5 }, []);

      await service.obtenerMinuta(1);

      expect(datosRenderizados()).toEqual(
        expect.objectContaining({
          valorPesos: '1.500.000,50',
          valorTexto: 'UN MILLÓN QUINIENTOS MIL PESOS M/CTE',
        }),
      );
    });

    it('valor cero: "0" y "CERO PESOS M/CTE", como en el MF', async () => {
      usarContrato({ ...conCampos(), valor_pesos: 0 }, []);

      await service.obtenerMinuta(1);

      expect(datosRenderizados()).toEqual(
        expect.objectContaining({
          valorPesos: '0',
          valorTexto: 'CERO PESOS M/CTE',
        }),
      );
    });

    it('sin datos registrados los campos van vacíos y la minuta se genera (no son obligatorios)', async () => {
      usarContrato(contratoServicios(), []);

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados()).toEqual(
        expect.objectContaining({
          objeto: '',
          actividades: '',
          plazo_ejecucion: '',
          valorPesos: '',
          valorTexto: '',
          numero_cdp_id: '',
          vigencia_cdp: '',
          cdps: [],
        }),
      );
      // Sin unidad del plazo no se consulta Parámetros para ella
      expect(get.mock.calls.map(([url]) => url)).not.toContain(
        URL.unidadPlazo(9100),
      );
      expect(CAMPOS_OBLIGATORIOS_MINUTA).not.toEqual(
        expect.arrayContaining(['objeto']),
      );
    });

    it('plazo sin unidad registrada: solo el número', async () => {
      usarContrato({ ...conCampos(), unidad_ejecucion_id: null }, []);

      await service.obtenerMinuta(1);

      expect(datosRenderizados().plazo_ejecucion).toBe('6');
    });

    it('sin CDP en el CRUD (404) los campos del CDP van vacíos', async () => {
      usarContrato(conCampos(), () => {
        throw noEncontrado();
      });

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados().numero_cdp_id).toBe('');
      expect(datosRenderizados().cdps).toEqual([]);
    });

    it('502 si el CRUD falla al consultar los CDP', async () => {
      usarContrato(conCampos(), () => {
        throw caido();
      });

      const r = await service.obtenerMinuta(1);

      expect(r).toEqual({
        Success: false,
        Status: 502,
        Message: 'Servicio no disponible: gestion_contractual_crud',
      });
      expect(post).not.toHaveBeenCalled();
    });

    it('502 si Parámetros falla al consultar la unidad del plazo', async () => {
      usarContrato(conCampos(), []);
      rutasGet[URL.unidadPlazo(9100)] = () => {
        throw error500();
      };

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(502);
      expect(r.Message).toBe('Servicio no disponible: parametros_crud');
      expect(post).not.toHaveBeenCalled();
    });

    it('fecha de los estudios en español, sin desfase de zona horaria', async () => {
      await service.obtenerMinuta(1);

      expect(datosRenderizados().fecha_suscripcion_estudios).toBe(
        '2 de noviembre de 2026',
      );
    });

    it('sin fecha de los estudios sigue el marcador', async () => {
      rutasGet = rutasContrato(
        { ...contratoServicios(), fecha_suscripcion_estudios: null },
        proveedorNatural,
      );

      await service.obtenerMinuta(1);

      expect(datosRenderizados().fecha_suscripcion_estudios).toBe(
        MARCADOR_FALTANTE,
      );
    });
  });
  describe('supervisor de la cláusula de supervisión ({{supervisor}})', () => {
    // Franjas ficticias como las devuelve ordenador_supervisor_mid
    const franja = (cargo: string, fecha_inicio: string, estado = 'false') => ({
      cargo,
      fecha_inicio: `${fecha_inicio}+00:00`,
      estado,
      nombre: 'SUPERVISOR FICTICIO',
      documento: '0',
    });
    const conSupervisores = (
      supervisores: any[],
      franjas: Record<string, Respuesta>,
    ) => {
      rutasGet[URL.supervisores(1)] = () => ok(supervisores);
      for (const [doc, respuesta] of Object.entries(franjas)) {
        rutasGet[URL.supervisorDocumento(doc)] = respuesta;
      }
    };
    const urlsGet = () => get.mock.calls.map(([url]) => url);

    it('envía el cargo de la franja más reciente cuando ninguna está vigente', async () => {
      conSupervisores([{ id: 5, documento: 11111111, dependencia_id: 95 }], {
        '11111111': () =>
          ok([
            franja('JEFE OFICINA FICTICIA', '2021-10-26'),
            franja('JEFE OFICINA FICTICIA DOS', '2024-01-31'),
            franja('ASESOR FICTICIO', '2023-07-06'),
          ]),
      });

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados().supervisor).toBe('JEFE OFICINA FICTICIA DOS');
    });

    it('prefiere la franja vigente aunque haya otra más reciente', async () => {
      conSupervisores([{ id: 5, documento: 11111111 }], {
        '11111111': () =>
          ok([
            franja('CARGO VIGENTE', '2020-01-01', 'true'),
            franja('CARGO ANTERIOR', '2024-01-31'),
          ]),
      });

      await service.obtenerMinuta(1);

      expect(datosRenderizados().supervisor).toBe('CARGO VIGENTE');
    });

    it('dos supervisores: cargos unidos con "y" en el orden del CRUD', async () => {
      conSupervisores(
        [
          { id: 7, documento: 22222222 },
          { id: 8, documento: 11111111 },
        ],
        {
          '22222222': () => ok([franja('CARGO UNO', '2024-01-01')]),
          '11111111': () => ok([franja('CARGO DOS', '2024-01-01')]),
        },
      );

      await service.obtenerMinuta(1);

      expect(datosRenderizados().supervisor).toBe('CARGO UNO y CARGO DOS');
    });

    it('la misma persona como supervisor 1 y 2 sale una sola vez', async () => {
      conSupervisores(
        [
          { id: 7, documento: 11111111 },
          { id: 8, documento: 11111111 },
        ],
        { '11111111': () => ok([franja('CARGO UNO', '2024-01-01')]) },
      );

      await service.obtenerMinuta(1);

      expect(datosRenderizados().supervisor).toBe('CARGO UNO');
      expect(
        urlsGet().filter((u) => u === URL.supervisorDocumento('11111111')),
      ).toHaveLength(1);
    });

    it('sin supervisor registrado va vacío, no consulta el MID y la minuta se genera', async () => {
      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados().supervisor).toBe('');
      expect(urlsGet().some((u) => u.includes('supervisores/documento'))).toBe(
        false,
      );
    });

    it('supervisor sin documento o sin franjas en el MID (404): vacío', async () => {
      conSupervisores(
        [
          { id: 7, documento: null },
          { id: 8, documento: 33333333 },
        ],
        {
          '33333333': () => {
            throw noEncontrado();
          },
        },
      );

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(200);
      expect(datosRenderizados().supervisor).toBe('');
    });

    it('502 si ordenador_supervisor_mid falla al consultar el supervisor', async () => {
      conSupervisores([{ id: 7, documento: 11111111 }], {
        '11111111': () => {
          throw error500();
        },
      });

      const r = await service.obtenerMinuta(1);

      expect(r).toEqual({
        Success: false,
        Status: 502,
        Message: 'Servicio no disponible: ordenador_supervisor_mid',
      });
      expect(post).not.toHaveBeenCalled();
    });

    it('502 si el CRUD falla al consultar los supervisores', async () => {
      rutasGet[URL.supervisores(1)] = () => {
        throw caido();
      };

      const r = await service.obtenerMinuta(1);

      expect(r.Status).toBe(502);
      expect(r.Message).toBe(
        'Servicio no disponible: gestion_contractual_crud',
      );
    });

    it('no cambia el plazo: plazo_ejecucion sigue con su unidad', async () => {
      rutasGet[URL.contrato(1)] = () =>
        ok({
          ...contratoServicios(),
          plazo_ejecucion: 10,
          unidad_ejecucion_id: 9100,
        });
      rutasGet[URL.unidadPlazo(9100)] = () => ok({ Id: 9100, Nombre: 'MESES' });
      conSupervisores([{ id: 7, documento: 11111111 }], {
        '11111111': () => ok([franja('CARGO UNO', '2024-01-01')]),
      });

      await service.obtenerMinuta(1);

      expect(datosRenderizados()).toEqual(
        expect.objectContaining({
          plazo_ejecucion: '10 MESES',
          supervisor: 'CARGO UNO',
        }),
      );
    });
  });

  describe('amparos de la cláusula de garantías ({{amparos}})', () => {
    const amparo = (id: number, extra: any) => ({
      id,
      amparo: `Amparo ficticio ${id}`,
      amparo_id: 6600 + id,
      descripcion: `Descripción ${id}`,
      activo: true,
      ...extra,
    });

    it('en un Contrato los trae aunque aplica_poliza venga en null, con nombre, suficiencia y descripción', async () => {
      rutasGet = {
        ...rutasContrato(
          { ...contratoServicios(), aplica_poliza: null },
          proveedorNatural,
        ),
        [URL.amparos(1)]: () =>
          ok([
            amparo(1, { suficiencia: 20, tipo_valor_amparo_id: 2 }),
            amparo(2, { suficiencia: 2, tipo_valor_amparo_id: 1 }),
            amparo(3, {
              suficiencia: 10,
              tipo_valor_amparo_id: 2,
              activo: false,
            }),
            amparo(4, { suficiencia: 1.5, tipo_valor_amparo_id: 6708 }),
          ]),
      };

      expect((await service.obtenerMinuta(1)).Status).toBe(200);

      expect(datosRenderizados().amparos).toEqual([
        {
          nombre: 'Amparo ficticio 1',
          suficiencia: '20%',
          descripcion: 'Descripción 1',
        },
        {
          nombre: 'Amparo ficticio 2',
          suficiencia: '2 SMLV',
          descripcion: 'Descripción 2',
        },
        {
          nombre: 'Amparo ficticio 4',
          suficiencia: '1,50 SMLV',
          descripcion: 'Descripción 4',
        },
      ]);
    });

    it('incluye los amparos activos del contrato sin filtrar por póliza', async () => {
      rutasGet = {
        ...rutasContrato(
          { ...contratoServicios(), aplica_poliza: true },
          proveedorNatural,
        ),
        [URL.amparos(1)]: () =>
          ok([
            amparo(1, {
              suficiencia: 20,
              tipo_valor_amparo_id: 2,
              poliza_id: 7,
            }),
            amparo(2, {
              suficiencia: 10,
              tipo_valor_amparo_id: 2,
              poliza_id: 8,
            }),
            amparo(3, {
              suficiencia: 5,
              tipo_valor_amparo_id: 2,
              poliza_id: null,
            }),
          ]),
      };

      expect((await service.obtenerMinuta(1)).Status).toBe(200);

      expect(datosRenderizados().amparos.map((a: any) => a.nombre)).toEqual([
        'Amparo ficticio 1',
        'Amparo ficticio 2',
        'Amparo ficticio 3',
      ]);
      expect(get.mock.calls.map(([url]) => url)).not.toContainEqual(
        expect.stringContaining('polizas'),
      );
    });

    it('una Orden con póliza No no consulta amparos ni los envía', async () => {
      rutasGet = rutasContrato(
        { ...ordenCompra(), aplica_poliza: false },
        proveedorJuridico,
      );
      rutasGet[URL.especificaciones(2)] = () => ok([]);

      expect((await service.obtenerMinuta(2)).Status).toBe(200);

      expect(get.mock.calls.map(([url]) => url)).not.toContain(URL.amparos(2));
      expect(datosRenderizados()).not.toHaveProperty('amparos');
    });

    it('una Orden con póliza Sí los trae', async () => {
      rutasGet = {
        ...rutasContrato(
          { ...ordenCompra(), aplica_poliza: true },
          proveedorJuridico,
        ),
        [URL.especificaciones(2)]: () => ok([]),
        [URL.amparos(2)]: () =>
          ok([amparo(5, { suficiencia: 10, tipo_valor_amparo_id: 2 })]),
      };

      expect((await service.obtenerMinuta(2)).Status).toBe(200);

      expect(datosRenderizados().amparos).toEqual([
        {
          nombre: 'Amparo ficticio 5',
          suficiencia: '10%',
          descripcion: 'Descripción 5',
        },
      ]);
    });

    it('sin amparos registrados (404) la minuta se genera con la lista vacía', async () => {
      rutasGet[URL.amparos(1)] = () => {
        throw noEncontrado();
      };

      expect((await service.obtenerMinuta(1)).Status).toBe(200);
      expect(datosRenderizados().amparos).toEqual([]);
    });

    it('si el servicio de amparos falla, responde 502', async () => {
      rutasGet[URL.amparos(1)] = () => {
        throw caido();
      };

      expect((await service.obtenerMinuta(1)).Status).toBe(502);
    });
  });
});
