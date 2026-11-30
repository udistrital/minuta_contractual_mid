// Une la URL base de un servicio, su versión de API y la ruta del recurso con
// una sola "/" entre cada parte. La base puede venir con o sin "/" final y la
// ruta con o sin "/" inicial; la ruta se conserva tal cual después de eso
// (incluida una "/" final o una consulta "?…"). Si la base ya termina en la
// versión (".../v1" o ".../v1/"), no se agrega de nuevo.
export function unirUrl(
  base: string | undefined,
  version: string | null,
  ruta = '',
): string {
  const baseLimpia = (base ?? '').replace(/\/+$/, '');
  const versionLimpia = (version ?? '').replace(/^\/+|\/+$/g, '');
  const yaTraeVersion =
    versionLimpia !== '' &&
    baseLimpia.toLowerCase().endsWith(`/${versionLimpia.toLowerCase()}`);
  const partes =
    versionLimpia && !yaTraeVersion
      ? [baseLimpia, versionLimpia]
      : [baseLimpia];
  return `${partes.join('/')}/${ruta.replace(/^\/+/, '')}`;
}
