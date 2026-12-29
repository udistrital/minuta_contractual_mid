import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import request from 'supertest';
import axios from 'axios';
import { ActaInicioController } from './../src/acta_inicio/acta_inicio.controller';
import { ActaInicioService } from './../src/acta_inicio/acta_inicio.service';
import { ActaInicioModule } from './../src/acta_inicio/acta_inicio.module';
import { ActaPolizaController } from './../src/acta_poliza/acta_poliza.controller';
import { ActaPolizaService } from './../src/acta_poliza/acta_poliza.service';
import { ESCENARIOS_MOCK } from './../src/acta_inicio/mock/datos-mock';
import {
  SERVICIOS_MOCK,
  ServiciosMock,
} from './../src/acta_inicio/mock/servicios-mock';

// Rutas del acta de inicio y del acta de póliza con contrato_id en la consulta
// (udistrital/argo_documentacion#414).

const CONTRATO_ID_INVALIDO = {
  Success: false,
  Status: 400,
  Message: 'El id del contrato es obligatorio y debe ser un entero positivo',
};
const ID_RUTA_INVALIDO = {
  Success: false,
  Status: 400,
  Message: 'El id del contrato debe ser un entero positivo',
};
const INVALIDOS = [
  '',
  'abc',
  '1.5',
  '0x10',
  '1e3',
  '%201',
  '0',
  '-1',
  '2147483648',
  '1&contrato_id=2',
];
const POLIZA_ID_INVALIDO = {
  Success: false,
  Status: 400,
  Message: 'El parámetro poliza_id debe ser un entero positivo',
};
const POLIZA_ID_INVALIDOS = [
  '',
  'abc',
  '1.5',
  '0',
  '-1',
  '2147483648',
  '1&poliza_id=2',
];
const usuario = { usuario_id: 1, usuario_rol: 'ABOGADO_CONTRATACION_RECTOR' };
const amparos = [
  {
    id: 1,
    valor: 5000000,
    fecha_inicio: '2024-01-15',
    fecha_fin: '2025-01-15',
  },
];

describe('Rutas de actas con contrato_id (servicios simulados)', () => {
  let app: INestApplication;
  const respuestaPrevia = {
    Success: true,
    Status: 200,
    Data: { pdf: 'JVBER' },
  };
  const respuestaGenerada = {
    Success: true,
    Status: 201,
    Data: { pdf: 'JVBER' },
  };
  const respuestaBorrador = { Success: true, Status: 200, Data: 'JVBER' };
  const actaInicio = {
    obtenerMinuta: jest.fn(),
    generarActaInicio: jest.fn(),
    obtenerPrecarga: jest.fn(),
    obtenerActaPorContrato: jest.fn(),
  };
  const actaPoliza = { obtenerActaPoliza: jest.fn() };
  const servicios = () => [
    ...Object.values(actaInicio),
    ...Object.values(actaPoliza),
  ];

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      controllers: [ActaInicioController, ActaPolizaController],
      providers: [
        { provide: ActaInicioService, useValue: actaInicio },
        { provide: ActaPolizaService, useValue: actaPoliza },
      ],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    actaInicio.obtenerMinuta.mockResolvedValue(respuestaPrevia);
    actaInicio.generarActaInicio.mockResolvedValue(respuestaGenerada);
    actaPoliza.obtenerActaPoliza.mockResolvedValue(respuestaBorrador);
  });

  afterAll(() => app.close());

  describe('POST /acta-inicio/contratos/previsualizacion', () => {
    it('201: genera la vista previa del contrato de contrato_id', async () => {
      const res = await request(app.getHttpServer())
        .post('/acta-inicio/contratos/previsualizacion?contrato_id=9001')
        .send({ objeto: 'Objeto de prueba' })
        .expect(201);

      expect(res.body).toEqual(respuestaPrevia);
      expect(actaInicio.obtenerMinuta).toHaveBeenCalledWith(9001, {
        objeto: 'Objeto de prueba',
      });
    });

    // Falla si 'contratos/previsualizacion' se declara después de 'contratos/:id'
    it('no cae en la generación del acta aunque el cuerpo traiga usuario y rol', async () => {
      await request(app.getHttpServer())
        .post('/acta-inicio/contratos/previsualizacion?contrato_id=1')
        .send(usuario)
        .expect(201);

      expect(actaInicio.generarActaInicio).not.toHaveBeenCalled();
      expect(actaInicio.obtenerMinuta).toHaveBeenCalledWith(1, usuario);
    });

    it('400: sin contrato_id no ejecuta nada, ni la generación', async () => {
      const res = await request(app.getHttpServer())
        .post('/acta-inicio/contratos/previsualizacion')
        .send(usuario)
        .expect(400);

      expect(res.body).toEqual(CONTRATO_ID_INVALIDO);
      servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
    });

    it.each(INVALIDOS)('400: contrato_id %p no es válido', async (valor) => {
      const res = await request(app.getHttpServer())
        .post(`/acta-inicio/contratos/previsualizacion?contrato_id=${valor}`)
        .send({})
        .expect(400);

      expect(res.body).toEqual(CONTRATO_ID_INVALIDO);
      servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
    });

    it('400: el nombre con guion (contrato-id) no se acepta', async () => {
      const res = await request(app.getHttpServer())
        .post('/acta-inicio/contratos/previsualizacion?contrato-id=9001')
        .send({})
        .expect(400);

      expect(res.body).toEqual(CONTRATO_ID_INVALIDO);
      servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
    });

    it('404: la ruta anterior con el id en el path ya no existe', async () => {
      await request(app.getHttpServer())
        .post('/acta-inicio/contratos/9001/previsualizacion')
        .send({})
        .expect(404);

      servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
    });
  });

  describe('POST /acta-inicio/contratos/:id (generar)', () => {
    it('201: un id válido genera el acta como antes', async () => {
      const res = await request(app.getHttpServer())
        .post('/acta-inicio/contratos/9001')
        .send(usuario)
        .expect(201);

      expect(res.body).toEqual(respuestaGenerada);
      expect(actaInicio.generarActaInicio).toHaveBeenCalledWith(9001, usuario);
    });

    it.each(['texto', 'abc', '1.5', '0'])(
      '400: el id %p no ejecuta nada',
      async (id) => {
        const res = await request(app.getHttpServer())
          .post(`/acta-inicio/contratos/${id}`)
          .send(usuario)
          .expect(400);

        expect(res.body).toEqual(ID_RUTA_INVALIDO);
        servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
      },
    );
  });

  describe('GET /acta-poliza/contratos/:id (#447)', () => {
    it('200: sin poliza_id llama al servicio como antes', async () => {
      const res = await request(app.getHttpServer())
        .get('/acta-poliza/contratos/9001')
        .expect(200);

      expect(res.body).toEqual(respuestaBorrador);
      expect(actaPoliza.obtenerActaPoliza).toHaveBeenCalledWith(
        '9001',
        undefined,
        undefined,
      );
    });

    it('200: con poliza_id lo pasa al servicio', async () => {
      await request(app.getHttpServer())
        .get('/acta-poliza/contratos/9001?poliza_id=4472')
        .expect(200);

      expect(actaPoliza.obtenerActaPoliza).toHaveBeenCalledWith(
        '9001',
        undefined,
        4472,
      );
    });

    it('200: los errores del acta siguen en el cuerpo (Status 409)', async () => {
      const conflicto = {
        Success: false,
        Status: 409,
        Message:
          'El contrato tiene varias pólizas activas: indique la póliza del acta con el parámetro poliza_id',
      };
      actaPoliza.obtenerActaPoliza.mockResolvedValue(conflicto);
      const res = await request(app.getHttpServer())
        .get('/acta-poliza/contratos/9001')
        .expect(200);

      expect(res.body).toEqual(conflicto);
    });

    it.each(POLIZA_ID_INVALIDOS)(
      '400: poliza_id=%s no ejecuta nada',
      async (valor) => {
        const res = await request(app.getHttpServer())
          .get(`/acta-poliza/contratos/9001?poliza_id=${valor}`)
          .expect(400);

        expect(res.body).toEqual(POLIZA_ID_INVALIDO);
        servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
      },
    );
  });

  describe('POST /acta-poliza/contratos/borrador', () => {
    it('201: genera el borrador con las filas enviadas', async () => {
      const res = await request(app.getHttpServer())
        .post('/acta-poliza/contratos/borrador?contrato_id=9001')
        .send({ amparos })
        .expect(201);

      expect(res.body).toEqual(respuestaBorrador);
      expect(actaPoliza.obtenerActaPoliza).toHaveBeenCalledWith(
        9001,
        amparos,
        undefined,
      );
    });

    it('201: con poliza_id lo pasa al servicio (#447)', async () => {
      await request(app.getHttpServer())
        .post('/acta-poliza/contratos/borrador?contrato_id=9001&poliza_id=4472')
        .send({ amparos })
        .expect(201);

      expect(actaPoliza.obtenerActaPoliza).toHaveBeenCalledWith(
        9001,
        amparos,
        4472,
      );
    });

    it.each(POLIZA_ID_INVALIDOS)(
      '400: poliza_id=%s no ejecuta nada (#447)',
      async (valor) => {
        const res = await request(app.getHttpServer())
          .post(
            `/acta-poliza/contratos/borrador?contrato_id=9001&poliza_id=${valor}`,
          )
          .send({ amparos })
          .expect(400);

        expect(res.body).toEqual(POLIZA_ID_INVALIDO);
        servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
      },
    );

    it('201: sin amparos en el cuerpo envía una lista vacía, como antes', async () => {
      await request(app.getHttpServer())
        .post('/acta-poliza/contratos/borrador?contrato_id=9001')
        .send({})
        .expect(201);

      expect(actaPoliza.obtenerActaPoliza).toHaveBeenCalledWith(
        9001,
        [],
        undefined,
      );
    });

    it('400: sin contrato_id no ejecuta nada', async () => {
      const res = await request(app.getHttpServer())
        .post('/acta-poliza/contratos/borrador')
        .send({ amparos })
        .expect(400);

      expect(res.body).toEqual(CONTRATO_ID_INVALIDO);
      servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
    });

    it.each(INVALIDOS)('400: contrato_id %p no es válido', async (valor) => {
      const res = await request(app.getHttpServer())
        .post(`/acta-poliza/contratos/borrador?contrato_id=${valor}`)
        .send({ amparos })
        .expect(400);

      expect(res.body).toEqual(CONTRATO_ID_INVALIDO);
      servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
    });

    it('400: el nombre con guion (contrato-id) no se acepta', async () => {
      const res = await request(app.getHttpServer())
        .post('/acta-poliza/contratos/borrador?contrato-id=9001')
        .send({ amparos })
        .expect(400);

      expect(res.body).toEqual(CONTRATO_ID_INVALIDO);
      servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
    });

    it('404: la ruta anterior con el id en el path ya no existe', async () => {
      await request(app.getHttpServer())
        .post('/acta-poliza/contratos/9001/borrador')
        .send({ amparos })
        .expect(404);

      servicios().forEach((fn) => expect(fn).not.toHaveBeenCalled());
    });
  });
});

// Generación real del acta con los servicios externos simulados por el adaptador
// de axios del modo mock: mismo cuerpo y mismas llamadas salientes que antes.
describe('Generación del acta de inicio con dependencias simuladas', () => {
  // Llamadas salientes al generar el acta del contrato 9001, en orden alfabético
  const LLAMADAS_9001 = [
    'get http://gestion_contractual_crud/v1/actas-inicio',
    'get http://gestion_contractual_crud/v1/contratistas/contrato/9001',
    'get http://gestion_contractual_crud/v1/disponibilidad_presupuestal/contrato/9001',
    'get http://gestion_contractual_crud/v1/estados-contrato/contrato/9001/actual',
    'get http://gestion_contractual_crud/v1/lugares-ejecucion/contrato/9001',
    'get http://gestion_contractual_mid/contratos-generales/9001?ids=true',
    'get http://gestion_contractual_mid/polizas?query=%7B%22contrato_general_id%22%3A9001%2C%22activo%22%3Atrue%7D&limit=0',
    'get http://gestion_contractual_mid/supervisores/contrato/9001',
    'get http://parametros_crud/v1/parametro/211',
    'get http://proveedores_mid/v1/contratistas?id=1032456789',
    'get http://proveedores_mid/v1/contratistas?id=79845123',
    'post http://gestion_contractual_crud/v1/actas-inicio',
    'post http://gestion_contractual_crud/v1/estados-contrato',
    'post http://plantillas_mid/v1/plantilla/renderizar-html',
    'post http://plantillas_mid/v1/plantilla/renderizar-pdf',
  ];
  let app: INestApplication;
  let llamadas: [string, string, any][];
  const adaptadorOriginal = axios.defaults.adapter;

  beforeAll(async () => {
    SERVICIOS_MOCK.forEach(
      (servicio) =>
        (process.env[servicio] = `http://${servicio.toLowerCase()}/`),
    );
    const moduleFixture = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        ActaInicioModule,
      ],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });

  beforeEach(() => {
    llamadas = [];
    const simulados = new ServiciosMock(
      Object.fromEntries(
        SERVICIOS_MOCK.map((servicio) => [servicio, process.env[servicio]]),
      ),
    ).crearAdaptador(() =>
      Promise.reject(new Error('sin conexión en pruebas')),
    );
    axios.defaults.adapter = (config) => {
      llamadas.push([
        config.method,
        axios.getUri(config),
        config.data ? JSON.parse(config.data) : null,
      ]);
      return simulados(config);
    };
  });

  afterAll(async () => {
    axios.defaults.adapter = adaptadorOriginal;
    await app.close();
  });

  it('201: el contrato 9001 se genera con las mismas llamadas de antes', async () => {
    const res = await request(app.getHttpServer())
      .post('/acta-inicio/contratos/9001')
      .send({ ...ESCENARIOS_MOCK[9001].datosFormulario, ...usuario })
      .expect(201);

    expect(res.body).toMatchObject({
      Success: true,
      Status: 201,
      Message: 'Acta de inicio generada exitosamente',
    });
    expect(Object.keys(res.body.Data).sort()).toEqual([
      'acta_inicio',
      'estado',
      'pdf',
    ]);
    // Las variables de esta prueba no traen versión: la capa de servicios
    // agrega /v1 al CRUD, a Parámetros y a Plantillas; los demás MID van sin
    // versión.
    expect(llamadas.map(([metodo, url]) => `${metodo} ${url}`).sort()).toEqual(
      LLAMADAS_9001,
    );
    const escrituras = llamadas.filter(([, url]) =>
      url.startsWith('http://gestion_contractual_crud/'),
    );
    escrituras
      .filter(([metodo]) => metodo === 'post')
      .forEach(([, , cuerpo]) => expect(cuerpo.contrato_general_id).toBe(9001));
  });

  it('201: con /v1 ya en las variables del CRUD, Parámetros y Plantillas las llamadas son las mismas', async () => {
    const sinVersion = {
      GESTION_CONTRACTUAL_CRUD: process.env.GESTION_CONTRACTUAL_CRUD,
      PARAMETROS_CRUD: process.env.PARAMETROS_CRUD,
      PLANTILLAS_MID: process.env.PLANTILLAS_MID,
    };
    process.env.GESTION_CONTRACTUAL_CRUD =
      'http://gestion_contractual_crud/v1/';
    process.env.PARAMETROS_CRUD = 'http://parametros_crud/v1';
    process.env.PLANTILLAS_MID = 'http://plantillas_mid/v1/';
    try {
      await request(app.getHttpServer())
        .post('/acta-inicio/contratos/9001')
        .send({ ...ESCENARIOS_MOCK[9001].datosFormulario, ...usuario })
        .expect(201);
    } finally {
      Object.assign(process.env, sinVersion);
    }

    // Sin /v1/v1 ni barras dobles
    expect(llamadas.map(([metodo, url]) => `${metodo} ${url}`).sort()).toEqual(
      LLAMADAS_9001,
    );
  });

  it.each(['texto', 'abc'])(
    '400: con el id %p no hace ninguna llamada saliente',
    async (id) => {
      const res = await request(app.getHttpServer())
        .post(`/acta-inicio/contratos/${id}`)
        .send({ ...ESCENARIOS_MOCK[9001].datosFormulario, ...usuario })
        .expect(400);

      expect(res.body).toEqual(ID_RUTA_INVALIDO);
      expect(llamadas).toEqual([]);
    },
  );
});
