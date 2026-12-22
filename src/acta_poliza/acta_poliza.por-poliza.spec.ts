import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { HttpStatus } from '@nestjs/common';
import axios from 'axios';
import { ActaPolizaService } from './acta_poliza.service';
import { SERVICIOS_EXTERNOS } from '../services/servicios.module';

// Acta por póliza (udistrital/argo_documentacion#447): un contrato puede tener
// varias pólizas (#351). Con poliza_id el acta sale de esa póliza; sin él, de
// la única póliza activa, o 409 si hay varias.

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const ok = (Data: any) => ({ data: { Success: true, Status: 200, Data } });

const CONTRATO = 447;
const contrato = {
  id: CONTRATO,
  numero_contrato: 'C-447-PRUEBA',
  fecha_suscripcion: '2026-12-01',
  objeto: 'Objeto ficticio',
  valor_pesos: 10000000,
  plazo_ejecucion: 6,
  unidad_ejecucion_id: 180,
  unidad_ejecutora_id: 6818,
  tipo_contrato_id: 6537,
  proveedor_numero_documento: '900000001',
};
const polizaA = {
  id: 4471,
  contrato_general_id: CONTRATO,
  numero_poliza: 'POL-A-111',
  entidad_aseguradora_id: 1,
  fecha_inicio: '2026-12-01',
  fecha_fin: '2027-06-01',
  fecha_expedicion: '2026-12-02',
  fecha_aprobacion: '2026-12-10',
  activo: true,
};
const polizaB = {
  ...polizaA,
  id: 4472,
  numero_poliza: 'POL-B-222',
  entidad_aseguradora_id: 2,
  fecha_aprobacion: '2026-12-15',
};
const amparo = (id: number, poliza_id: number | null, valor: number) => ({
  id,
  contrato_general_id: CONTRATO,
  poliza_id,
  amparo_id: 6602,
  amparo: `Amparo ${id}`,
  tipo_valor_amparo_id: 2,
  suficiencia: 10,
  valor,
  fecha_inicio: '2026-12-05',
  fecha_fin: '2027-12-05',
});
const amparos = [
  amparo(44711, 4471, 1000000),
  amparo(44721, 4472, 2000000),
  amparo(44722, 4472, 3000000),
];

// Pólizas guardadas: el mock responde al filtro `query` como el MID
let polizas: any[];
let urlsPolizas: string[];

function mockServicios(opciones: { contrato?: any } = {}) {
  mockedAxios.get.mockImplementation(async (url: string) => {
    if (url.includes('contratos-generales/'))
      return ok(opciones.contrato ?? contrato);
    if (url.includes('parametro/'))
      return {
        data: { Success: true, Status: '200', Data: { Nombre: 'MESES' } },
      };
    if (url.includes('polizas?query')) {
      urlsPolizas.push(url);
      const params = new URL(url, 'http://x').searchParams;
      const filtro = JSON.parse(params.get('query') as string);
      const limite = Number(params.get('limit'));
      const filtradas = polizas
        .filter((p) =>
          Object.entries(filtro).every(([campo, valor]) => {
            const actual =
              campo === 'contrato_general_id'
                ? (p[campo]?.id ?? p[campo])
                : p[campo];
            return actual === valor;
          }),
        )
        .sort((a, b) => a.id - b.id);
      return ok(filtradas.slice(0, limite));
    }
    if (url.includes('amparos-contratos/')) return ok(amparos);
    if (url.includes('contratistas?id='))
      return ok({ proveedor: { nombre_completo_proveedor: 'Contratista' } });
    throw new Error(`URL no mockeada: ${url}`);
  });
  mockedAxios.post
    .mockResolvedValueOnce(ok('<html></html>'))
    .mockResolvedValueOnce(ok('PDF_BASE64'));
}

// Datos que se enviaron a la plantilla
const datosActa = () => (mockedAxios.post.mock.calls[0][1] as any).data;

describe('ActaPolizaService: acta por póliza (#447)', () => {
  let service: ActaPolizaService;

  beforeEach(async () => {
    jest.resetAllMocks();
    polizas = [polizaA, polizaB];
    urlsPolizas = [];
    mockedAxios.request.mockImplementation(
      ({ method, url, data, ...config }: any) =>
        method === 'post'
          ? mockedAxios.post(url, data, config)
          : mockedAxios.get(url, config),
    );
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActaPolizaService,
        ...SERVICIOS_EXTERNOS,
        {
          provide: ConfigService,
          useValue: {
            get: (k: string) =>
              k === 'PLANTILLA_ACTA_POLIZA_ID'
                ? '6b1c0000aaaabbbbccccdddd'
                : `http://${k}/`,
          },
        },
      ],
    }).compile();
    service = module.get(ActaPolizaService);
    mockServicios();
  });

  describe('con poliza_id', () => {
    it('póliza, amparos y fecha de aprobación salen de la póliza indicada (B)', async () => {
      const res = await service.obtenerActaPoliza(CONTRATO, undefined, 4472);
      expect(res.Status).toBe(HttpStatus.OK);
      const datos = datosActa();
      expect(datos.numero_poliza).toBe('POL-B-222');
      expect(datos.entidad_aseguradora).toBe('Seguros Bolívar');
      expect(datos.dia_numero).toBe(15);
      expect(datos.amparos.map((a: any) => a.tipo_amparo)).toEqual([
        'Amparo 44721',
        'Amparo 44722',
      ]);
      expect(decodeURIComponent(urlsPolizas[0])).toContain('query={"id":4472}');
    });

    it('la póliza A da el acta de A aunque el contrato tenga otra', async () => {
      const res = await service.obtenerActaPoliza(CONTRATO, undefined, 4471);
      expect(res.Status).toBe(HttpStatus.OK);
      expect(datosActa().numero_poliza).toBe('POL-A-111');
      expect(datosActa().amparos).toHaveLength(1);
    });

    it('acepta contrato_general_id como objeto { id }', async () => {
      polizas = [{ ...polizaB, contrato_general_id: { id: CONTRATO } }];
      const res = await service.obtenerActaPoliza(CONTRATO, undefined, 4472);
      expect(res.Status).toBe(HttpStatus.OK);
    });

    it.each([
      ['inexistente', 9999, 'Póliza 9999 no encontrada'],
      [
        'de otro contrato',
        5001,
        `La póliza 5001 no pertenece al contrato ${CONTRATO}`,
      ],
      ['inactiva', 4473, 'La póliza 4473 no está activa'],
    ])(
      '404 si la póliza es %s, sin generar el PDF',
      async (_caso, id, mensaje) => {
        polizas = [
          polizaA,
          polizaB,
          { ...polizaA, id: 5001, contrato_general_id: 999 },
          { ...polizaA, id: 4473, activo: false },
        ];
        const res = await service.obtenerActaPoliza(CONTRATO, undefined, id);
        expect(res).toEqual({
          Success: false,
          Status: HttpStatus.NOT_FOUND,
          Message: mensaje,
        });
        expect(mockedAxios.post).not.toHaveBeenCalled();
      },
    );

    it('borrador: póliza y fecha de B con las filas de B (sin vincular o ya de B)', async () => {
      const res = await service.obtenerActaPoliza(
        CONTRATO,
        [
          { id: 44721, valor: 2500000 },
          { id: 44722, valor: 3000000 },
        ],
        4472,
      );
      expect(res.Status).toBe(HttpStatus.OK);
      const datos = datosActa();
      expect(datos.numero_poliza).toBe('POL-B-222');
      expect(datos.dia_numero).toBe(15);
      expect(datos.amparos[0].valor_asegurado).toBe('2.500.000');
    });

    it('borrador: 400 si una fila trae un amparo vinculado a otra póliza', async () => {
      const res = await service.obtenerActaPoliza(
        CONTRATO,
        [
          { id: 44721, valor: 2000000 },
          { id: 44711, valor: 1000000 },
        ],
        4472,
      );
      expect(res.Status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.Message).toContain(
        'amparo Amparo 44711 vinculado a otra póliza',
      );
      expect(mockedAxios.post).not.toHaveBeenCalled();
    });

    it('IDEXUD no cambia: 404 de plantilla antes de consultar la póliza', async () => {
      mockServicios({ contrato: { ...contrato, unidad_ejecutora_id: 6819 } });
      const res = await service.obtenerActaPoliza(CONTRATO, undefined, 4472);
      expect(res.Status).toBe(HttpStatus.NOT_FOUND);
      expect(res.Message).toBe('Plantilla no encontrada');
      expect(urlsPolizas).toHaveLength(0);
    });
  });

  describe('sin poliza_id', () => {
    it('con una sola póliza activa funciona como antes, con orden por id', async () => {
      polizas = [polizaB, { ...polizaA, activo: false }];
      const res = await service.obtenerActaPoliza(CONTRATO);
      expect(res.Status).toBe(HttpStatus.OK);
      expect(datosActa().numero_poliza).toBe('POL-B-222');
      expect(urlsPolizas[0]).toContain('sortBy=id&orderBy=ASC&limit=2');
    });

    it('409 si el contrato tiene varias pólizas activas, sin generar el PDF', async () => {
      const res = await service.obtenerActaPoliza(CONTRATO);
      expect(res).toEqual({
        Success: false,
        Status: HttpStatus.CONFLICT,
        Message:
          'El contrato tiene varias pólizas activas: indique la póliza del acta con el parámetro poliza_id',
      });
      expect(mockedAxios.post).not.toHaveBeenCalled();
    });

    it('409 también en el borrador', async () => {
      const res = await service.obtenerActaPoliza(CONTRATO, [
        { id: 44721, valor: 1 },
      ]);
      expect(res.Status).toBe(HttpStatus.CONFLICT);
    });

    it('404 como antes si el contrato no tiene póliza activa', async () => {
      polizas = [];
      const res = await service.obtenerActaPoliza(CONTRATO);
      expect(res.Status).toBe(HttpStatus.NOT_FOUND);
      expect(res.Message).toBe('Póliza no encontrada para el contrato');
    });

    it('borrador con una póliza: no revisa a qué póliza está vinculado cada amparo (como antes)', async () => {
      polizas = [polizaB];
      const res = await service.obtenerActaPoliza(CONTRATO, [
        { id: 44711, valor: 1000000 },
      ]);
      expect(res.Status).toBe(HttpStatus.OK);
    });
  });

  it('502 si el MID de pólizas no responde', async () => {
    mockedAxios.get.mockImplementation(async (url: string) => {
      if (url.includes('polizas?query')) throw new Error('ECONNREFUSED');
      if (url.includes('contratos-generales/')) return ok(contrato);
      throw new Error(`URL no mockeada: ${url}`);
    });
    const res = await service.obtenerActaPoliza(CONTRATO, undefined, 4472);
    expect(res.Status).toBe(HttpStatus.BAD_GATEWAY);
  });
});
