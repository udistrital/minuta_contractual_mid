import { Injectable, HttpStatus, Logger } from '@nestjs/common';
import { plantillas, RECURSOS_CRUD } from './conf';
import { environment } from 'src/environments/environment';
import { RespuestaMinutaDto } from './dto/respuesta-minuta.dto';
import { ServicioNoDisponibleError } from './servicio-no-disponible.error';
import { numeroALetras } from './numero-a-letras';
import {
  formatearFechaEnEspanol,
  formatearSuficiencia,
  formatearValorPesos,
} from './formatos';
import { RespuestaServicio } from '../services/servicio-http.base';
import {
  ErrorServicio,
  NoAutorizadoException,
  esNoAutorizado,
  esRechazoDeAutenticacion,
  validarRespuesta,
} from '../services/respuesta-servicio';
import { GestionContractualCrudService } from '../services/gestion-contractual-crud.service';
import { GestionContractualMidService } from '../services/gestion-contractual-mid.service';
import { ParametrosCrudService } from '../services/parametros-crud.service';
import { ProveedoresMidService } from '../services/proveedores-mid.service';
import { OrdenadorSupervisorMidService } from '../services/ordenador-supervisor-mid.service';
import { ClausulasParagrafosCrudService } from '../services/clausulas-paragrafos-crud.service';
import { PlantillasMidService } from '../services/plantillas-mid.service';
import { PresupuestoContractualMidService } from '../services/presupuesto-contractual-mid.service';

// Marcador de los datos que todavía no existen (por ejemplo, el número de
// contrato antes de quedar suscrito).
export const MARCADOR_FALTANTE = 'XXXXXXX';

// Datos sin los cuales no se genera la minuta: si falta alguno se responde 422
// sin documento. El representante no es obligatorio (persona natural). La
// plantilla no se valida aquí: si no está configurada se responde antes 404.
export const CAMPOS_OBLIGATORIOS_MINUTA = [
  'contratista',
  'ordenador',
  'vigencia',
  'clausulas',
] as const;

export type CampoObligatorioMinuta =
  (typeof CAMPOS_OBLIGATORIOS_MINUTA)[number];

// Nombres de los servicios que se reportan cuando uno no responde
export const SERVICIOS_MINUTA = {
  crud: 'gestion_contractual_crud',
  mid: 'gestion_contractual_mid',
  parametros: 'parametros_crud',
  proveedores: 'proveedores_mid',
  ordenadores: 'ordenador_supervisor_mid',
  clausulas: 'clausulas_paragrafos_crud',
  presupuesto: 'presupuesto_contractual_mid',
  renderizadoHtml: 'plantillas_mid (paso 1: HTML)',
  renderizadoPdf: 'plantillas_mid (paso 2: PDF)',
} as const;

// Servicios que reciben el token del usuario: su 401 sale como 401.
const SERVICIOS_CON_TOKEN: string[] = [
  SERVICIOS_MINUTA.crud,
  SERVICIOS_MINUTA.mid,
];

@Injectable()
export class MinutaService {
  private readonly logger = new Logger(MinutaService.name);

  constructor(
    private readonly gestionContractualCrud: GestionContractualCrudService,
    private readonly gestionContractualMid: GestionContractualMidService,
    private readonly parametrosCrud: ParametrosCrudService,
    private readonly proveedoresMid: ProveedoresMidService,
    private readonly ordenadorSupervisorMid: OrdenadorSupervisorMidService,
    private readonly clausulasParagrafosCrud: ClausulasParagrafosCrudService,
    private readonly plantillasMid: PlantillasMidService,
    private readonly presupuestoContractualMid: PresupuestoContractualMidService,
  ) {}

  // Realiza una solicitud GET. Devuelve null si el recurso no existe (404) y
  // lanza ServicioNoDisponibleError si el servicio falla, para no confundir
  // una dependencia caída con un dato vacío.
  private async fetchData(
    peticion: Promise<RespuestaServicio>,
    servicio: string,
  ): Promise<any> {
    try {
      const data = validarRespuesta(await peticion);
      if (Number(data?.Status) === HttpStatus.NOT_FOUND) return null;
      if (!data?.Success || Number(data.Status) !== HttpStatus.OK) {
        throw new ServicioNoDisponibleError(servicio);
      }
      return data.Data;
    } catch (error: any) {
      if (error instanceof ServicioNoDisponibleError) throw error;
      if (
        esRechazoDeAutenticacion(error) &&
        SERVICIOS_CON_TOKEN.includes(servicio)
      ) {
        throw new NoAutorizadoException(servicio);
      }
      if (
        error instanceof ErrorServicio &&
        error.status === HttpStatus.NOT_FOUND
      ) {
        return null;
      }
      throw new ServicioNoDisponibleError(servicio);
    }
  }

  // Envía una solicitud POST. Cualquier fallo es del servicio que la recibe.
  private async postData(
    peticion: Promise<RespuestaServicio>,
    servicio: string,
  ): Promise<any> {
    try {
      const data = validarRespuesta(await peticion);
      if (
        !data?.Success ||
        Number(data.Status) !== HttpStatus.OK ||
        !data.Data
      ) {
        throw new ServicioNoDisponibleError(servicio);
      }
      return data.Data;
    } catch (error: any) {
      if (error instanceof ServicioNoDisponibleError) throw error;
      throw new ServicioNoDisponibleError(servicio);
    }
  }

  // Sobre de respuesta: Status lleva el resultado y Data solo va con el PDF
  private respuesta(
    Status: number,
    Message: string,
    Data?: string,
  ): RespuestaMinutaDto {
    const respuesta: RespuestaMinutaDto = {
      Success: Status === HttpStatus.OK,
      Status,
      Message,
    };
    if (Data !== undefined) respuesta.Data = Data;
    return respuesta;
  }

  // Id del contrato como entero positivo, o null si no lo es
  private idValido(id: unknown): number | null {
    const texto = String(id ?? '').trim();
    if (!/^\d+$/.test(texto)) return null;
    const numero = Number(texto);
    return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
  }

  // Campos obligatorios ausentes, en el orden de CAMPOS_OBLIGATORIOS_MINUTA
  private camposFaltantes(
    presentes: Record<CampoObligatorioMinuta, boolean>,
  ): CampoObligatorioMinuta[] {
    return CAMPOS_OBLIGATORIOS_MINUTA.filter((campo) => !presentes[campo]);
  }

  // Función general para el procesamiento de la minuta
  async obtenerMinuta(idContrato: unknown): Promise<RespuestaMinutaDto> {
    const id = this.idValido(idContrato);
    if (id === null) {
      return this.respuesta(
        HttpStatus.BAD_REQUEST,
        'El id del contrato debe ser un entero positivo',
      );
    }

    try {
      // Contrato general
      const contratoMid = await this.obtenerContratoGeneralMid(id);
      if (!contratoMid) {
        return this.respuesta(
          HttpStatus.NOT_FOUND,
          'Contrato general no encontrado',
        );
      }

      // Plantilla
      const plantilla_id = this.obtenerIdPlantilla(contratoMid);
      if (!plantilla_id) {
        return this.respuesta(HttpStatus.NOT_FOUND, 'Plantilla no encontrada');
      }

      // Datos iniciales
      const [
        vigencia,
        ordenadorArgoId,
        clausulas,
        especificaciones,
        contratista,
        unidadPlazo,
        disponibilidades,
        supervisor,
      ] = await Promise.all([
        this.obtenerVigencia(contratoMid.vigencia_id),
        this.obtenerOrdenadorArgoId(id),
        this.obtenerPlantillaClausulas(id),
        this.obtenerEspecificaciones(contratoMid),
        this.obtenerContratista(contratoMid.proveedor_numero_documento),
        this.obtenerUnidadPlazo(contratoMid.unidad_ejecucion_id),
        this.obtenerDisponibilidadesConRubro(
          id,
          contratoMid.unidad_ejecutora_id,
        ),
        this.obtenerSupervisor(id),
      ]);
      const ordenador = await this.obtenerOrdenador(ordenadorArgoId);

      const faltantes = this.camposFaltantes({
        contratista: Boolean(contratista?.proveedor),
        ordenador: Boolean(ordenador),
        vigencia: Boolean(vigencia),
        clausulas: Array.isArray(clausulas) && clausulas.length > 0,
      });
      if (faltantes.length > 0) {
        return this.respuesta(
          HttpStatus.UNPROCESSABLE_ENTITY,
          `Faltan datos: ${faltantes.join(', ')}`,
        );
      }

      const amparos = this.aplicaPoliza(contratoMid)
        ? await this.obtenerAmparos(id)
        : null;
      const datosIniciales = this.obtenerDatosIniciales({
        contratoMid,
        vigencia,
        contratista,
        ordenador,
        especificaciones,
        amparos,
        clausulas,
        unidadPlazo,
        disponibilidades,
        supervisor,
      });

      const html = await this.renderizarHTML(plantilla_id, datosIniciales);

      // Datos finales
      const pdf = await this.renderizarPDF(datosIniciales, html);

      return this.respuesta(HttpStatus.OK, 'Minuta generada exitosamente', pdf);
    } catch (error: any) {
      if (esNoAutorizado(error)) {
        return this.respuesta(HttpStatus.UNAUTHORIZED, error.message);
      }
      if (error instanceof ServicioNoDisponibleError) {
        return this.respuesta(HttpStatus.BAD_GATEWAY, error.message);
      }
      return this.respuesta(
        HttpStatus.INTERNAL_SERVER_ERROR,
        'Error al generar la minuta',
      );
    }
  }

  // Asignación de datos iniciales
  private obtenerDatosIniciales(data: any) {
    // Desestructuración
    const {
      numero_contrato,
      justificacion,
      modalidad_seleccion,
      fecha_suscripcion_estudios,
      perfil_contratista,
    } = data.contratoMid || {};

    const { proveedor, representante } = data.contratista || {};
    const {
      nombre_completo_proveedor,
      tipo_persona,
      numero_documento,
      ciudad_expedicion_documento,
    } = proveedor || {};

    const {
      nombre_ordenador,
      documento,
      nombre_ciudad,
      rol_nombre,
      info_resolucion,
    } = data.ordenador || {};

    // Combinacion de los datos
    let datos: any = {
      contrato_numero: numero_contrato || MARCADOR_FALTANTE,
      vigencia: data.vigencia,
      ordenador_nombre: nombre_ordenador || MARCADOR_FALTANTE,
      ordenador_cedula: documento || MARCADOR_FALTANTE,
      ordenador_lugar_exp: nombre_ciudad || MARCADOR_FALTANTE,
      ordenador_cargo: rol_nombre || MARCADOR_FALTANTE,
      ordenador_resolucion: info_resolucion || MARCADOR_FALTANTE,
      contratista_nombre: nombre_completo_proveedor || MARCADOR_FALTANTE,
      contratista_tipo_persona: tipo_persona || MARCADOR_FALTANTE,
      contratista_numero_documento: numero_documento || MARCADOR_FALTANTE,
      contratista_lugar_exp: ciudad_expedicion_documento || MARCADOR_FALTANTE,
      justificacion: justificacion || MARCADOR_FALTANTE,
      modalidad_seleccion_tipo: modalidad_seleccion || MARCADOR_FALTANTE,
      fecha_suscripcion_estudios: fecha_suscripcion_estudios
        ? formatearFechaEnEspanol(fecha_suscripcion_estudios)
        : MARCADOR_FALTANTE,
      perfil_profesional: this.esPerfilProfesional(perfil_contratista),
      ...this.obtenerCamposClausulas(data),
    };

    if (representante) {
      const datosRepresentante = this.obtenerRepresentante(representante);
      datos = { ...datos, ...datosRepresentante };
    }

    if (data.especificaciones) {
      datos.especificaciones = data.especificaciones;
    }

    if (data.amparos) {
      datos.amparos = data.amparos;
    }

    if (data.clausulas) {
      datos.clausulas = data.clausulas;
    }

    return datos;
  }

  // Campos que usan las cláusulas guardadas ({{objeto}}, {{valorPesos}}...).
  // Se resuelven en la segunda pasada del renderizado con los datos actuales
  // del contrato; la cláusula guardada conserva sus marcadores. Si un dato no
  // está registrado, el campo va vacío (no son obligatorios).
  private obtenerCamposClausulas(data: any) {
    const { objeto, actividades, plazo_ejecucion, valor_pesos } =
      data.contratoMid || {};
    const tieneValor =
      valor_pesos !== null &&
      valor_pesos !== undefined &&
      valor_pesos !== '' &&
      Number.isFinite(Number(valor_pesos));
    const disponibilidades = this.formatearDisponibilidades(
      data.disponibilidades,
    );
    const cdps = disponibilidades.map(({ rubros, ...cdp }) => ({
      ...cdp,
      rubro: rubros.join(', '),
    }));
    return {
      objeto: objeto || '',
      actividades: actividades || '',
      plazo_ejecucion: this.formatearPlazo(plazo_ejecucion, data.unidadPlazo),
      valorPesos: tieneValor ? formatearValorPesos(valor_pesos) : '',
      valorTexto: tieneValor
        ? numeroALetras(Number(valor_pesos)).toUpperCase()
        : '',
      supervisor: data.supervisor || '',
      numero_cdp_id: cdps.map((cdp) => cdp.numero_cdp_id).join(', '),
      vigencia_cdp: [...new Set(cdps.map((cdp) => cdp.vigencia_cdp))]
        .filter((vigencia) => vigencia !== '')
        .join(', '),
      rubro_cdp: this.sinRepetir(
        disponibilidades.flatMap((cdp) => cdp.rubros),
      ).join(', '),
      cdps,
    };
  }

  // Plazo con su unidad, por ejemplo "6 MESES"; vacío si no hay plazo
  private formatearPlazo(plazo: unknown, unidad: string | null): string {
    if (plazo === null || plazo === undefined || plazo === '') return '';
    return `${plazo} ${unidad || ''}`.trim();
  }

  // CDP del contrato en el orden del CRUD: número y vigencia como texto
  private formatearDisponibilidades(
    disponibilidades: any,
  ): { numero_cdp_id: string; vigencia_cdp: string; rubros: string[] }[] {
    if (!Array.isArray(disponibilidades)) return [];
    return disponibilidades
      .filter(
        (cdp) =>
          cdp?.numero_cdp_id !== null && cdp?.numero_cdp_id !== undefined,
      )
      .map((cdp) => ({
        numero_cdp_id: String(cdp.numero_cdp_id),
        vigencia_cdp:
          cdp.vigencia_cdp_id === null || cdp.vigencia_cdp_id === undefined
            ? ''
            : String(cdp.vigencia_cdp_id),
        rubros: Array.isArray(cdp.rubros) ? cdp.rubros : [],
      }));
  }

  private sinRepetir(valores: string[]): string[] {
    return [...new Set(valores.filter((valor) => valor !== ''))];
  }

  // Plantilla por unidad ejecutora y tipo de contrato
  private obtenerIdPlantilla(contrato: any) {
    const { unidad_ejecutora_id, tipo_contrato_id } = contrato;
    return plantillas?.[unidad_ejecutora_id]?.[tipo_contrato_id];
  }

  // Identificar si un perfil es profesional o no
  private esPerfilProfesional(perfilContratista: string): boolean {
    const perfilesProfesionales = ['Profesional', 'Asesor'];
    if (perfilContratista) {
      return perfilesProfesionales.some((perfilProfesional) =>
        perfilContratista.includes(perfilProfesional),
      );
    }
    return false;
  }

  // Formatear número a moneda colombiana
  private formatearAPesosColombianos(value: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(value);
  }

  // Especificaciones con valores formateados (si aplica)
  private async obtenerEspecificaciones(contrato: any) {
    const tiposContrato = [
      environment.TIPOS_DE_CONTRATO.ORDEN_DE_COMPRA,
      environment.TIPOS_DE_CONTRATO.ORDEN_DE_SERVICIO,
    ];
    if (tiposContrato.includes(contrato.tipo_contrato_id)) {
      const especificacionesTecnicas =
        await this.obtenerEspecificacionesTecnicas(contrato.id);
      return this.formatearEspecificaciones(especificacionesTecnicas);
    }
    return null;
  }

  // Formatear y obtener valores de reemplazo de las especificaciones
  // (sin especificaciones registradas devuelve una lista vacía)
  private formatearEspecificaciones(especificaciones: any) {
    if (!Array.isArray(especificaciones)) return [];
    return especificaciones.map((especificacion: any) => ({
      descripcion: especificacion.descripcion,
      cantidad: especificacion.cantidad,
      valor_unitario: this.formatearAPesosColombianos(
        especificacion.valor_unitario,
      ),
      valor_total: this.formatearAPesosColombianos(especificacion.valor_total),
    }));
  }

  // Información del representante
  private obtenerRepresentante(representante: any) {
    // Desestructuración
    const {
      primer_nombre,
      segundo_nombre,
      primer_apellido,
      segundo_apellido,
      numero_documento,
      ciudad_expedicion_documento,
    } = representante || {};

    return {
      representante_nombre:
        [primer_nombre, segundo_nombre, primer_apellido, segundo_apellido]
          .filter(Boolean)
          .join(' ') || MARCADOR_FALTANTE, // Unir nombres y apellidos
      representante_numero_documento: numero_documento || MARCADOR_FALTANTE,
      representante_lugar_exp: ciudad_expedicion_documento || MARCADOR_FALTANTE,
    };
  }

  // Información de un contrato general por su id (id's y valores)
  private async obtenerContratoGeneralMid(idContrato: number): Promise<any> {
    return this.fetchData(
      this.gestionContractualMid.get(
        `contratos-generales/${idContrato}?ids=true`,
      ),
      SERVICIOS_MINUTA.mid,
    );
  }

  // Año de la vigencia: el contrato guarda el Id del parámetro (tipo 121)
  private async obtenerVigencia(vigenciaId: number): Promise<string | null> {
    if (!vigenciaId) return null;
    const data = await this.fetchData(
      this.parametrosCrud.get(`parametro/${vigenciaId}`),
      SERVICIOS_MINUTA.parametros,
    );
    return data?.Nombre ?? null;
  }

  // Nombre de la unidad del plazo de ejecución (parámetro: DIAS, MESES...)
  private async obtenerUnidadPlazo(
    unidadEjecucionId: number,
  ): Promise<string | null> {
    if (!unidadEjecucionId) return null;
    const data = await this.fetchData(
      this.parametrosCrud.get(`parametro/${unidadEjecucionId}`),
      SERVICIOS_MINUTA.parametros,
    );
    return data?.Nombre || null;
  }

  // CDP activos del contrato, en el orden en que los devuelve el CRUD
  private async obtenerDisponibilidades(idContrato: number) {
    const query = `query=contrato_general_id.id:${idContrato},activo:true&limit=0`;
    return this.fetchData(
      this.gestionContractualCrud.get(
        `${RECURSOS_CRUD.disponibilidadPresupuestal}/?${query}`,
      ),
      SERVICIOS_MINUTA.crud,
    );
  }

  // CDP activos con los rubros de presupuesto_contractual_mid en `rubros`.
  // Las consultas van en paralelo, una por CDP distinto, y no lanzan errores.
  private async obtenerDisponibilidadesConRubro(
    idContrato: number,
    unidadEjecutoraId: number,
  ) {
    const disponibilidades = await this.obtenerDisponibilidades(idContrato);
    if (!Array.isArray(disponibilidades) || disponibilidades.length === 0) {
      return disponibilidades;
    }
    const unidad = environment.CODIGOS_UNIDAD_PRESUPUESTO[unidadEjecutoraId];
    if (!unidad) {
      this.logger.warn(
        `rubro_cdp vacío: unidad_ejecutora_id=${unidadEjecutoraId} sin código de presupuesto`,
      );
      return disponibilidades;
    }
    const consultas = new Map<string, Promise<string[]>>();
    const rubros = await Promise.all(
      disponibilidades.map((cdp) => {
        const numero = cdp?.numero_cdp_id;
        const vigencia = cdp?.vigencia_cdp_id;
        if (numero == null || vigencia == null) return [];
        const clave = `${vigencia}/${numero}`;
        if (!consultas.has(clave)) {
          consultas.set(
            clave,
            this.obtenerRubrosCdp(String(numero), String(vigencia), unidad),
          );
        }
        return consultas.get(clave);
      }),
    );
    return disponibilidades.map((cdp, i) => ({ ...cdp, rubros: rubros[i] }));
  }

  // Rubros (descripcion) de un CDP, sin repetir. Vacío si la consulta falla.
  private async obtenerRubrosCdp(
    numero: string,
    vigencia: string,
    unidad: string,
  ): Promise<string[]> {
    const avisar = (causa: string) =>
      this.logger.warn(
        `rubro_cdp vacío: servicio=${SERVICIOS_MINUTA.presupuesto} ` +
          `vigencia=${vigencia} cdp=${numero} causa=${causa}`,
      );
    try {
      const respuesta = await this.presupuestoContractualMid.get('cdps', {
        params: {
          vigencia,
          numero_disponibilidad: numero,
          unidad_ejecutora: unidad,
        },
      });
      const filas = respuesta.data?.Data;
      if (
        respuesta.error ||
        !respuesta.data?.Success ||
        !Array.isArray(filas)
      ) {
        avisar(`status ${respuesta.status} ${respuesta.error ?? ''}`.trim());
        return [];
      }
      const rubros = this.sinRepetir(
        filas.map((fila) => String(fila?.descripcion ?? '').trim()),
      );
      if (rubros.length === 0) avisar('sin descripcion');
      return rubros;
    } catch (error: any) {
      avisar(error?.name ?? 'desconocido');
      return [];
    }
  }

  // Cargo de los supervisores del contrato para {{supervisor}} ("estará a
  // cargo de...", "por el cargo de..."). El CRUD guarda el documento de cada
  // supervisor; el cargo sale de ordenador_supervisor_mid. Una persona repetida
  // cuenta una sola vez y varios cargos se unen con "y". Vacío si no hay
  // supervisor registrado o el MID no lo encuentra (no es obligatorio).
  private async obtenerSupervisor(idContrato: number): Promise<string> {
    const query = `query=contrato_general_id.id:${idContrato},activo:true&sortby=id&order=asc&limit=0`;
    const supervisores = await this.fetchData(
      this.gestionContractualCrud.get(`${RECURSOS_CRUD.supervisor}/?${query}`),
      SERVICIOS_MINUTA.crud,
    );
    if (!Array.isArray(supervisores)) return '';
    const documentos = [
      ...new Set(
        supervisores
          .map((supervisor) => String(supervisor?.documento ?? '').trim())
          .filter((documento) => documento !== ''),
      ),
    ];
    const cargos = await Promise.all(
      documentos.map((documento) => this.obtenerCargoSupervisor(documento)),
    );
    return this.unirConY([...new Set(cargos.filter(Boolean))]);
  }

  // Cargo de la franja vigente del supervisor o, si no hay una vigente, de la
  // más reciente (ordenador_supervisor_mid devuelve todas sus franjas)
  private async obtenerCargoSupervisor(documento: string): Promise<string> {
    const franjas = await this.fetchData(
      this.ordenadorSupervisorMid.get(
        `supervisores/documento/${encodeURIComponent(documento)}`,
      ),
      SERVICIOS_MINUTA.ordenadores,
    );
    if (!Array.isArray(franjas)) return '';
    const conCargo = franjas.filter((franja) =>
      String(franja?.cargo ?? '').trim(),
    );
    const inicio = (franja: any) =>
      String(franja?.fecha_inicio ?? '').slice(0, 10);
    const [franja] = [...conCargo].sort(
      (a, b) =>
        Number(String(b?.estado) === 'true') -
          Number(String(a?.estado) === 'true') ||
        inicio(b).localeCompare(inicio(a)),
    );
    return franja ? String(franja.cargo).trim() : '';
  }

  // "A", "A y B", "A, B y C"
  private unirConY(valores: string[]): string {
    if (valores.length <= 1) return valores[0] ?? '';
    return `${valores.slice(0, -1).join(', ')} y ${valores[valores.length - 1]}`;
  }

  // Información del contratista (Persona natural) o contratista y representante (Persona juridica)
  private async obtenerContratista(documentoContratista: string) {
    if (!documentoContratista) return null;
    return this.fetchData(
      this.proveedoresMid.get(`contratistas?id=${documentoContratista}`),
      SERVICIOS_MINUTA.proveedores,
    );
  }

  // Id de argo del ordenador asociado a un contrato general
  // (el registro activo más reciente; un arreglo vacío es que no hay ordenador)
  private async obtenerOrdenadorArgoId(idContrato: number) {
    const query = `query=contrato_general_id.id:${idContrato},activo:true&sortby=fecha_creacion,id&order=desc&limit=1`;
    const data = await this.fetchData(
      this.gestionContractualCrud.get(`${RECURSOS_CRUD.ordenador}/?${query}`),
      SERVICIOS_MINUTA.crud,
    );
    return Array.isArray(data) ? data[0]?.ordenador_argo_id : undefined;
  }

  // Información del ordenador (Argo)
  private async obtenerOrdenador(idArgo: number) {
    if (!idArgo) return null;
    return this.fetchData(
      this.ordenadorSupervisorMid.get(`ordenadores/${idArgo}`),
      SERVICIOS_MINUTA.ordenadores,
    );
  }

  // Clausulas asociadas al id de un contrato general (contiene variables {{}} a reemplazar)
  private async obtenerPlantillaClausulas(idContrato: number) {
    return this.fetchData(
      this.clausulasParagrafosCrud.get(`contratos/${idContrato}`),
      SERVICIOS_MINUTA.clausulas,
    );
  }

  private esOrden(contrato: any): boolean {
    const ordenes = [
      environment.TIPOS_DE_CONTRATO.ORDEN_DE_SERVICIO,
      environment.TIPOS_DE_CONTRATO.ORDEN_DE_COMPRA,
    ];
    return (
      Number(contrato?.tipo_compromiso_id) ===
        environment.TIPOS_DE_COMPROMISO.ORDEN ||
      ordenes.includes(Number(contrato?.tipo_contrato_id))
    );
  }

  private aplicaPoliza(contrato: any): boolean {
    return this.esOrden(contrato) ? contrato?.aplica_poliza === true : true;
  }

  // Amparos activos con el formato de la cláusula de garantías
  private async obtenerAmparos(idContrato: number | string) {
    const data = await this.fetchData(
      this.gestionContractualMid.get(`amparos-contratos/${idContrato}`),
      SERVICIOS_MINUTA.mid,
    );
    if (!Array.isArray(data)) return [];
    return data
      .filter((amparo: any) => amparo && amparo.activo !== false)
      .map((amparo: any) => ({
        nombre: amparo.amparo || MARCADOR_FALTANTE,
        suficiencia:
          formatearSuficiencia(
            amparo.suficiencia,
            amparo.tipo_valor_amparo_id,
          ) || MARCADOR_FALTANTE,
        descripcion: amparo.descripcion || '',
      }));
  }

  // Lista de especificaciones técnicas asociadas al id de un contrato general
  private async obtenerEspecificacionesTecnicas(idContrato: number) {
    const query = `query=contrato_general_id.id:${idContrato},activo:true&limit=0`;
    return this.fetchData(
      this.gestionContractualCrud.get(
        `${RECURSOS_CRUD.especificacionTecnica}/?${query}`,
      ),
      SERVICIOS_MINUTA.crud,
    );
  }

  // Generación de HTML con datos iniciales
  private async renderizarHTML(plantilla_id: string, datos: any) {
    return this.postData(
      this.plantillasMid.post('plantilla/renderizar-html', {
        plantilla_id,
        data: datos,
      }),
      SERVICIOS_MINUTA.renderizadoHtml,
    );
  }

  // Generación de minuta con datos finales
  private async renderizarPDF(datos: any, html: string) {
    return this.postData(
      this.plantillasMid.post('plantilla/renderizar-pdf', {
        data: datos,
        html,
      }),
      SERVICIOS_MINUTA.renderizadoPdf,
    );
  }
}
