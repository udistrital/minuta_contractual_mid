import { unirUrl } from './url';

describe('unirUrl', () => {
  const casos: [string, string | null, string, string][] = [
    // base, versión, ruta, esperado
    ['http://crud', 'v1', 'ordenadores/', 'http://crud/v1/ordenadores/'],
    ['http://crud/', 'v1', 'ordenadores/', 'http://crud/v1/ordenadores/'],
    ['http://crud', 'v1', '/ordenadores/', 'http://crud/v1/ordenadores/'],
    ['http://crud/', 'v1', '/ordenadores/', 'http://crud/v1/ordenadores/'],
    ['http://crud//', '/v1/', '//parametro/9', 'http://crud/v1/parametro/9'],
    [
      'http://mid',
      null,
      'contratos-generales/1?ids=true',
      'http://mid/contratos-generales/1?ids=true',
    ],
    [
      'http://mid/',
      null,
      '/contratos-generales/1?ids=true',
      'http://mid/contratos-generales/1?ids=true',
    ],
    [
      'https://host/apioas/servicio',
      'v1',
      'recurso',
      'https://host/apioas/servicio/v1/recurso',
    ],
  ];

  it.each(casos)('%s + %s + %s = %s', (base, version, ruta, esperado) => {
    expect(unirUrl(base, version, ruta)).toBe(esperado);
  });

  it('sin ruta devuelve la base con la versión y "/" final', () => {
    expect(unirUrl('http://crud/', 'v1')).toBe('http://crud/v1/');
    expect(unirUrl('http://mid', null)).toBe('http://mid/');
  });

  it('conserva la consulta y la "/" final de la ruta', () => {
    expect(
      unirUrl('http://crud', 'v1', 'ordenadores/?query=a:1,b:2&limit=0'),
    ).toBe('http://crud/v1/ordenadores/?query=a:1,b:2&limit=0');
  });

  it.each([
    ['sin versión', 'http://crud'],
    ['con /v1', 'http://crud/v1'],
    ['con /v1/', 'http://crud/v1/'],
  ])('base %s: no duplica la versión', (_caso, base) => {
    expect(unirUrl(base, 'v1', 'ordenadores/')).toBe(
      'http://crud/v1/ordenadores/',
    );
  });

  it('reconoce la versión en mayúscula y deja la base como viene', () => {
    expect(unirUrl('http://crud/V1/', 'v1', 'ordenadores/')).toBe(
      'http://crud/V1/ordenadores/',
    );
  });

  it('solo omite la versión si la base termina en ella', () => {
    expect(unirUrl('http://crud/v12', 'v1', 'x')).toBe('http://crud/v12/v1/x');
    expect(unirUrl('http://crudv1', 'v1', 'x')).toBe('http://crudv1/v1/x');
  });

  it('sin versión, la base se usa tal cual aunque termine en /v1', () => {
    expect(unirUrl('http://mid/v1', null, 'contratos-generales/1')).toBe(
      'http://mid/v1/contratos-generales/1',
    );
  });

  it('sin base deja la URL relativa (la variable de entorno falta)', () => {
    expect(unirUrl(undefined, 'v1', 'parametro/1')).toBe('/v1/parametro/1');
  });
});
