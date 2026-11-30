import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  ClausulasParagrafosCrudService,
  GestionContractualCrudService,
  GestionContractualMidService,
  OrdenadoresSupervisoresMidService,
  ParametrosCrudService,
  PlantillasMidService,
  ProveedoresMidService,
  ServiciosExternosModule,
  ServicioExterno,
} from '.';

type Clase = new (config: ConfigService) => ServicioExterno;

// Versión de cada API, según su Swagger (basePath /v1 en los Beego; los NestJS
// exponen sus rutas en la raíz)
const servicios: [Clase, string, string, string][] = [
  // clase, variable, ruta de ejemplo, URL esperada para la base http://host
  [
    GestionContractualCrudService,
    'GESTION_CONTRACTUAL_CRUD',
    'ordenadores/?query=x',
    'http://host/v1/ordenadores/?query=x',
  ],
  [
    ParametrosCrudService,
    'PARAMETROS_CRUD',
    'parametro/9002',
    'http://host/v1/parametro/9002',
  ],
  [
    PlantillasMidService,
    'PLANTILLAS_MID',
    'plantilla/renderizar-html',
    'http://host/v1/plantilla/renderizar-html',
  ],
  [
    GestionContractualMidService,
    'GESTION_CONTRACTUAL_MID',
    'contratos-generales/1?ids=true',
    'http://host/contratos-generales/1?ids=true',
  ],
  [
    ProveedoresMidService,
    'PROVEEDORES_MID',
    'contratistas?id=900123',
    'http://host/contratistas?id=900123',
  ],
  [
    OrdenadoresSupervisoresMidService,
    'ORDENADORES_SUPERVISORES_CONTRATACION_MID',
    'ordenadores/7',
    'http://host/ordenadores/7',
  ],
  [
    ClausulasParagrafosCrudService,
    'CLAUSULAS_PARAGRAFOS_CRUD',
    'contratos/1',
    'http://host/contratos/1',
  ],
];

describe('Services de las API externas', () => {
  describe.each(servicios)('%p', (Servicio, variable, ruta, esperado) => {
    const crear = (valor?: string) =>
      new Servicio(
        new ConfigService(valor === undefined ? {} : { [variable]: valor }),
      );

    it.each([
      ['base sin "/" y ruta sin "/"', 'http://host', ruta],
      ['base con "/" y ruta sin "/"', 'http://host/', ruta],
      ['base sin "/" y ruta con "/"', 'http://host', `/${ruta}`],
      ['base con "/" y ruta con "/"', 'http://host/', `/${ruta}`],
    ])('%s', (_caso, base, rutaPedida) => {
      expect(crear(base).url(rutaPedida)).toBe(esperado);
    });

    const conVersion = esperado.startsWith('http://host/v1/');
    it.each([
      ['/v1', 'http://host/v1'],
      ['/v1/', 'http://host/v1/'],
    ])('base que ya trae %s', (_caso, base) => {
      // Con versión: no se duplica. Sin versión: la base se usa tal cual.
      expect(crear(base).url(ruta)).toBe(
        conVersion
          ? esperado
          : esperado.replace('http://host/', 'http://host/v1/'),
      );
    });

    it(`lee la URL de ${variable} y dice si está configurada`, () => {
      expect(crear('http://host').configurado()).toBe(true);
      expect(crear('').configurado()).toBe(false);
      expect(crear().configurado()).toBe(false);
    });
  });

  it('el módulo exporta los siete services con ConfigService inyectado', async () => {
    const modulo = await Test.createTestingModule({
      imports: [ServiciosExternosModule],
    })
      .useMocker((token) =>
        token === ConfigService
          ? new ConfigService({ GESTION_CONTRACTUAL_CRUD: 'http://crud/' })
          : undefined,
      )
      .compile();
    expect(modulo.get(GestionContractualCrudService).url('actas-inicio')).toBe(
      'http://crud/v1/actas-inicio',
    );
    for (const [Servicio] of servicios) {
      expect(modulo.get(Servicio)).toBeInstanceOf(Servicio);
    }
  });
});
