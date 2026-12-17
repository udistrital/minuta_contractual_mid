import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { HttpStatus } from '@nestjs/common';
import axios from 'axios';
import { ActaPolizaService } from './acta_poliza.service';
import * as formato from './formato-acta';
import { FECHA_FIRMA_EN_BLANCO } from './formato-acta';
import { SERVICIOS_EXTERNOS } from '../services/servicios.module';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const ok = (Data: any) => ({ data: { Success: true, Status: 200, Data } });

const contrato = {
  id: 10,
  numero_contrato: 'OS-2026-010',
  fecha_suscripcion: '2026-12-01T00:00:00Z',
  objeto: 'Objeto',
  valor_pesos: 1000000,
  plazo_ejecucion: 6,
  unidad_ejecucion_id: 180,
  unidad_ejecutora_id: 6818,
  tipo_contrato_id: 6537,
  proveedor_numero_documento: '1012345678',
};
const polizaOk = {
  id: 5,
  numero_poliza: 'P-1',
  entidad_aseguradora_id: 1,
  fecha_inicio: '2026-01-01',
  fecha_fin: '2026-12-31',
  fecha_expedicion: '2026-01-02',
  fecha_aprobacion: '2026-01-05',
};
const amparoOk = {
  id: 7,
  poliza_id: 5,
  amparo_id: 6602,
  amparo: 'Cumplimiento',
  tipo_valor_amparo_id: 2,
  suficiencia: 20,
  valor: 100,
  fecha_inicio: '2026-01-01',
  fecha_fin: '2026-12-31',
};

// Enruta cada GET según la URL; los POST devuelven html y luego pdf
// `opciones.caidos`: fragmentos de URL cuyo servicio simula estar caído
// `opciones.sinDocumento`: el contrato no tiene proveedor_numero_documento
// `opciones.proveedor`: respuesta de proveedores_mid (por defecto, un contratista)
function mockServicios(
  poliza: any,
  amparos: any[],
  opciones: {
    caidos?: string[];
    sinDocumento?: boolean;
    proveedor?: any;
    contrato?: any;
  } = {},
) {
  mockedAxios.get.mockImplementation(async (url: string) => {
    if (opciones.caidos?.some((fragmento) => url.includes(fragmento)))
      throw new Error('ECONNREFUSED');
    if (url.includes('contratos-generales/')) {
      const base = opciones.contrato ?? contrato;
      return ok(
        opciones.sinDocumento
          ? { ...base, proveedor_numero_documento: null }
          : base,
      );
    }
    if (url.includes('parametro/'))
      return {
        data: { Success: true, Status: '200', Data: { Nombre: 'MESES' } },
      };
    if (url.includes('polizas?query')) return ok(poliza ? [poliza] : []);
    if (url.includes('amparos-contratos/')) return ok(amparos);
    if (url.includes('contratistas?id='))
      return ok(
        'proveedor' in opciones
          ? opciones.proveedor
          : { proveedor: { nombre_completo_proveedor: 'Contratista' } },
      );
    throw new Error(`URL no mockeada: ${url}`);
  });
  mockedAxios.post
    .mockResolvedValueOnce(ok('<html></html>'))
    .mockResolvedValueOnce(ok('PDF_BASE64'));
}

// Variables de entorno de la prueba que no son URL de servicios
const ID_PLANTILLA_PRUEBA = '6b1c0000aaaabbbbccccdddd';
let entorno: Record<string, string | undefined>;

describe('ActaPolizaService', () => {
  let service: ActaPolizaService;

  beforeEach(async () => {
    jest.resetAllMocks();
    entorno = { PLANTILLA_ACTA_POLIZA_ID: ID_PLANTILLA_PRUEBA };
    // La capa de servicios hace cada petición con axios.request; se pasa al
    // mock del método como (url, config) o (url, body, config).
    mockedAxios.request.mockImplementation(
      ({ method, url, data, ...config }: any) =>
        method === 'post' || method === 'put'
          ? mockedAxios[method](url, data, config)
          : mockedAxios[method](url, config),
    );
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActaPolizaService,
        ...SERVICIOS_EXTERNOS,
        {
          provide: ConfigService,
          useValue: {
            get: (k: string) => (k in entorno ? entorno[k] : `http://${k}/`),
          },
        },
      ],
    }).compile();

    service = module.get<ActaPolizaService>(ActaPolizaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('genera el PDF con póliza y amparos consistentes', async () => {
    mockServicios(polizaOk, [amparoOk]);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.OK);
    expect((res as any).Data).toBe('PDF_BASE64');
    const bodyHtml = mockedAxios.post.mock.calls[0][1] as any;
    expect(bodyHtml.data.entidad_aseguradora).toBe('Seguros del Estado');
    expect(bodyHtml.data.amparos).toHaveLength(1);
    expect(bodyHtml.data.plazo_ejecucion).toBe('6 Mes(es)');
  });

  it('usa el id de la plantilla de la variable PLANTILLA_ACTA_POLIZA_ID', async () => {
    mockServicios(polizaOk, [amparoOk]);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.OK);
    const bodyHtml = mockedAxios.post.mock.calls[0][1] as any;
    expect(bodyHtml.plantilla_id).toBe(ID_PLANTILLA_PRUEBA);
  });

  it.each([
    ['sin la variable', undefined],
    ['con la variable vacía', '  '],
    ['con un valor que no es un id', 'plantilla-paap'],
  ])(
    '500 con mensaje claro %s, sin id de respaldo ni PDF',
    async (_caso, valor) => {
      entorno.PLANTILLA_ACTA_POLIZA_ID = valor;
      mockServicios(polizaOk, [amparoOk]);
      const res = await service.obtenerActaPoliza(10);
      expect(res.Status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(res.Message).toContain(
        'la variable de entorno PLANTILLA_ACTA_POLIZA_ID debe tener el id de la plantilla',
      );
      expect(mockedAxios.post).not.toHaveBeenCalled();
    },
  );

  it('404 si la unidad ejecutora no tiene plantilla (IDEXUD), aunque la variable exista', async () => {
    mockServicios(polizaOk, [amparoOk], {
      contrato: { ...contrato, unidad_ejecutora_id: 6819 },
    });
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.NOT_FOUND);
    expect(res.Message).toBe('Plantilla no encontrada');
  });

  it('envía el número del contrato, no su id', async () => {
    mockServicios(polizaOk, [amparoOk], {
      contrato: { ...contrato, numero_contrato: 'CPS-2026-010' },
    });
    await service.obtenerActaPoliza(10);
    const bodyHtml = mockedAxios.post.mock.calls[0][1] as any;
    expect(bodyHtml.data.numero_contrato).toBe('CPS-2026-010');
  });

  it('400 con la lista si al contrato le faltan número, suscripción, objeto, valor y plazo; sin PDF', async () => {
    mockServicios(polizaOk, [amparoOk], {
      contrato: {
        ...contrato,
        numero_contrato: null,
        fecha_suscripcion: null,
        objeto: '  ',
        valor_pesos: 0,
        plazo_ejecucion: null,
      },
    });
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
    expect(res.Success).toBe(false);
    expect((res as any).Data).toBeUndefined();
    for (const falta of [
      'contrato sin número',
      'contrato sin fecha de suscripción',
      'contrato sin objeto',
      'contrato sin valor',
      'contrato sin plazo de ejecución',
    ]) {
      expect(res.Message).toContain(falta);
    }
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('400 si el plazo no tiene unidad', async () => {
    mockServicios(polizaOk, [amparoOk], {
      contrato: { ...contrato, unidad_ejecucion_id: null },
    });
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
    expect(res.Message).toContain('contrato sin unidad del plazo de ejecución');
  });

  it('sin fecha de aprobación genera el acta con la fecha de la firma en blanco (no la del día)', async () => {
    mockServicios({ ...polizaOk, fecha_aprobacion: null }, [amparoOk]);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.OK);
    const data = (mockedAxios.post.mock.calls[0][1] as any).data;
    expect(data).toMatchObject(FECHA_FIRMA_EN_BLANCO);
    expect(data.year).not.toBe(new Date().getUTCFullYear());
  });

  it('con la opción de firma en blanco apagada, la fecha de aprobación es obligatoria', async () => {
    const opcion = jest.replaceProperty(
      formato,
      'FIRMA_SIN_APROBACION_EN_BLANCO',
      false,
    );
    try {
      mockServicios({ ...polizaOk, fecha_aprobacion: null }, [amparoOk]);
      const res = await service.obtenerActaPoliza(10);
      expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.Message).toContain('sin fecha de aprobación de la póliza');
      expect(mockedAxios.post).not.toHaveBeenCalled();
    } finally {
      opcion.restore();
    }
  });

  it('400 con la lista de lo que le falta a cada amparo', async () => {
    mockServicios(polizaOk, [
      {
        ...amparoOk,
        amparo: null,
        tipo_valor_amparo_id: null,
        suficiencia: null,
        valor: null,
        fecha_fin: null,
      },
    ]);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
    for (const falta of [
      'amparo id 6602 sin tipo',
      'amparo id 6602 sin unidad',
      'amparo id 6602 sin suficiencia',
      'amparo id 6602 sin valor',
      'amparo id 6602 sin vigencia',
    ]) {
      expect(res.Message).toContain(falta);
    }
  });

  it('envía los datos con el formato del acta', async () => {
    mockServicios(
      { ...polizaOk, fecha_aprobacion: '2026-12-05' },
      [
        {
          ...amparoOk,
          suficiencia: 5.5,
          valor: 2200000.5,
          fecha_inicio: '2026-12-02',
          fecha_fin: '2027-04-02',
        },
      ],
      { contrato: { ...contrato, valor_pesos: 11000000 } },
    );
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.OK);
    const datos = (mockedAxios.post.mock.calls[0][1] as any).data;
    expect(datos.fecha_suscripcion).toBe('01/12/2026');
    expect(datos.valor_contrato).toBe('$ 11.000.000');
    expect(datos.amparos[0]).toMatchObject({
      unidad_porcentaje: 'Porcentaje',
      valor_unidad: '5,5',
      valor_asegurado: '2.200.000,5',
      fecha_inicial_dia: 2,
      fecha_inicial_mes: 'diciembre',
      fecha_inicial_anio: 2026,
      fecha_final_mes: 'abril',
      fecha_final_anio: 2027,
    });
    expect(datos.amparos[0].valor_asegurado).not.toContain('$');
    expect(datos).toMatchObject({
      dias: 'cinco',
      dia_numero: 5,
      mes: 'diciembre',
      year: 2026,
    });
  });

  it.each([
    [1, 'SMLV'],
    [2, 'Porcentaje'],
    [6708, 'SMLV'],
    [6709, 'Porcentaje'],
  ])('tipo_valor_amparo_id %p se muestra como %p', async (tipo, unidad) => {
    mockServicios(polizaOk, [{ ...amparoOk, tipo_valor_amparo_id: tipo }]);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.OK);
    const datos = (mockedAxios.post.mock.calls[0][1] as any).data;
    expect(datos.amparos[0].unidad_porcentaje).toBe(unidad);
  });

  it('400 si tipo_valor_amparo_id no es una unidad conocida', async () => {
    mockServicios(polizaOk, [{ ...amparoOk, tipo_valor_amparo_id: 3 }]);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
    expect(res.Message).toContain('amparo Cumplimiento sin unidad');
  });

  it('incluye contratista y objeto del contrato en los datos de la plantilla', async () => {
    mockServicios(polizaOk, [amparoOk]);
    await service.obtenerActaPoliza(10);
    const bodyHtml = mockedAxios.post.mock.calls[0][1] as any;
    expect(bodyHtml.data.nombre_contratista).toBe('Contratista');
    expect(bodyHtml.data.objeto_contrato).toBe('Objeto');
  });

  it('consulta la póliza a través del MID, no del CRUD', async () => {
    mockServicios(polizaOk, [amparoOk]);
    await service.obtenerActaPoliza(10);
    const urls = mockedAxios.get.mock.calls.map((c) => c[0] as string);
    const urlPoliza = urls.find((u) => u.includes('polizas?query'));
    expect(urlPoliza).toContain('GESTION_CONTRACTUAL_MID');
  });

  it('toma el documento del contratista del contrato (CRUD Beego), sin contratistas/contrato', async () => {
    mockServicios(polizaOk, [amparoOk]);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.OK);
    const urls = mockedAxios.get.mock.calls.map((c) => c[0] as string);
    expect(urls).toContain(
      'http://PROVEEDORES_MID/v1/contratistas?id=1012345678',
    );
    expect(urls.some((u) => u.includes('contratistas/contrato/'))).toBe(false);
  });

  it('404 si el contrato no tiene contratista', async () => {
    mockServicios(polizaOk, [amparoOk], { sinDocumento: true });
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.NOT_FOUND);
    expect(res.Message).toContain('Contratista no encontrado');
    expect(mockedAxios.get).not.toHaveBeenCalledWith(
      expect.stringContaining('contratistas?id='),
    );
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('404 si proveedores no tiene datos del contratista', async () => {
    mockServicios(polizaOk, [amparoOk], { proveedor: {} });
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.NOT_FOUND);
    expect(res.Message).toContain('Contratista no encontrado');
  });

  it('502 si el MID de amparos está caído, no "sin amparos vinculados"', async () => {
    mockServicios(polizaOk, [amparoOk], { caidos: ['amparos-contratos/'] });
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_GATEWAY);
    expect(res.Message).toContain('amparos');
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('502 si parámetros está caído, no genera plazo sin unidad', async () => {
    mockServicios(polizaOk, [amparoOk], { caidos: ['parametro/'] });
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_GATEWAY);
    expect(res.Message).toContain('parametros_crud');
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('502 si proveedores está caído', async () => {
    mockServicios(polizaOk, [amparoOk], { caidos: ['contratistas?id='] });
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_GATEWAY);
    expect(res.Message).toContain('proveedores_mid');
  });

  it('502 si el MID de pólizas está caído, no "póliza no encontrada"', async () => {
    mockServicios(polizaOk, [amparoOk], { caidos: ['polizas?query'] });
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_GATEWAY);
  });

  it('404 si el contrato no tiene póliza', async () => {
    mockServicios(null, []);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.NOT_FOUND);
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('400 si no hay amparos vinculados a la póliza', async () => {
    mockServicios(polizaOk, [{ ...amparoOk, poliza_id: 99 }]);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
    expect(res.Message).toContain('sin amparos vinculados');
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('400 si la vigencia de la póliza es inválida', async () => {
    mockServicios({ ...polizaOk, fecha_fin: '2025-01-01' }, [amparoOk]);
    const res = await service.obtenerActaPoliza(10);
    expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
    expect(res.Message).toContain('vigencia inválida');
  });

  it('borrador: usa las filas enviadas aunque no estén vinculadas a la póliza', async () => {
    mockServicios(polizaOk, [{ ...amparoOk, poliza_id: null }]);
    const res = await service.obtenerActaPoliza(10, [{ id: 7, valor: 250 }]);
    expect(res.Status).toBe(HttpStatus.OK);
    const bodyHtml = mockedAxios.post.mock.calls[0][1] as any;
    expect(bodyHtml.data.amparos).toHaveLength(1);
    expect(bodyHtml.data.amparos[0].valor_asegurado).toBe('250');
  });

  it('borrador: también responde 400 con la lista de faltantes', async () => {
    mockServicios({ ...polizaOk, fecha_aprobacion: null }, [
      { ...amparoOk, poliza_id: null },
    ]);
    const res = await service.obtenerActaPoliza(10, [{ id: 7, valor: 0 }]);
    expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
    expect(res.Message).not.toContain('sin fecha de aprobación de la póliza');
    expect(res.Message).toContain('amparo Cumplimiento sin valor');
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('borrador: 400 si no se envía ninguna fila de amparo', async () => {
    mockServicios(polizaOk, [{ ...amparoOk, poliza_id: null }]);
    const res = await service.obtenerActaPoliza(10, []);
    expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
    expect(res.Message).toContain('sin amparos vinculados');
  });
});
