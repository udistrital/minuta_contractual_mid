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

  it('sin base deja la URL relativa (la variable de entorno falta)', () => {
    expect(unirUrl(undefined, 'v1', 'parametro/1')).toBe('/v1/parametro/1');
  });
});
