// Une la URL base de un servicio, su versión de API y la ruta del recurso con
// una sola "/" entre cada parte. La base puede venir con o sin "/" final y la
// ruta con o sin "/" inicial; la ruta se conserva tal cual después de eso
// (incluida una "/" final o una consulta "?…").
export function unirUrl(
  base: string | undefined,
  version: string | null,
  ruta = '',
): string {
  const partes = [
    (base ?? '').replace(/\/+$/, ''),
    ...(version ? [version.replace(/^\/+|\/+$/g, '')] : []),
  ];
  return `${partes.join('/')}/${ruta.replace(/^\/+/, '')}`;
}
