import { Injectable, HttpStatus, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { plantillas } from './conf';
import {
  FIRMA_SIN_APROBACION_EN_BLANCO,
  SIMBOLO_EN_VALOR_ASEGURADO,
  UNIDADES_SUFICIENCIA,
  aFecha,
  desglosarFecha,
  fechaFirma,
  formatearFecha,
  formatearNumero,
  formatearPesos,
  formatearPlazo,
} from './formato-acta';
import { RespuestaServicio } from '../services/servicio-http.base';
import {
  ErrorServicio,
  validarRespuesta,
} from '../services/respuesta-servicio';
import { GestionContractualCrudService } from '../services/gestion-contractual-crud.service';
import { GestionContractualMidService } from '../services/gestion-contractual-mid.service';
import { ParametrosCrudService } from '../services/parametros-crud.service';
import { ProveedoresMidService } from '../services/proveedores-mid.service';
import { PlantillasMidService } from '../services/plantillas-mid.service';

// Fila de amparo tal como la edita el usuario antes de registrar la póliza
export interface FilaAmparoBorrador {
  id: number;
  valor?: number;
  fecha_inicio?: string;
  fecha_fin?: string;
}

// Respuesta de error del acta, en la misma forma que el resto de resultados
interface ErrorActa {
  Success: false;
  Status: HttpStatus;
  Message: string;
}

// Id de una llave foránea, venga como número o como objeto { id }
const idDe = (valor: any): number | null => {
  const id = valor && typeof valor === 'object' ? valor.id : valor;
  return id === null || id === undefined ? null : Number(id);
};

// Un servicio del que depende el acta no respondió o respondió con error
export class ServicioNoDisponibleError extends Error {
  constructor(public readonly servicio: string) {
    super(`Servicio no disponible: ${servicio}`);
  }
}

@Injectable()
export class ActaPolizaService {
  // TODO(#360): reemplazar por catálogo real cuando exista (igual que en el MF)
  private readonly aseguradoras: Record<number, string> = {
    1: 'Seguros del Estado',
    2: 'Seguros Bolívar',
    3: 'La Previsora Seguros',
    4: 'Aseguradora Solidaria de Colombia',
  };

  constructor(
    private readonly gestionContractualCrud: GestionContractualCrudService,
    private readonly gestionContractualMid: GestionContractualMidService,
    private readonly parametrosCrud: ParametrosCrudService,
    private readonly proveedoresMid: ProveedoresMidService,
    private readonly plantillasMid: PlantillasMidService,
    private readonly configService: ConfigService,
  ) {}

  private readonly logger = new Logger(ActaPolizaService.name);

  // Realiza una solicitud GET. Devuelve null si el recurso no existe (404) y
  // lanza ServicioNoDisponibleError si el servicio falla, para no confundir
  // una dependencia caída con un dato vacío.
  private async fetchData(
    peticion: Promise<RespuestaServicio>,
    servicio: string,
  ): Promise<any> {
    try {
      const data = validarRespuesta(await peticion);
      if (Number(data.Status) === 404) return null;
      if (!data.Success || Number(data.Status) !== 200) {
        throw new ServicioNoDisponibleError(servicio);
      }
      return data.Data;
    } catch (error: any) {
      if (error instanceof ServicioNoDisponibleError) throw error;
      if (error instanceof ErrorServicio && error.status === 404) return null;
      throw new ServicioNoDisponibleError(servicio);
    }
  }

  // Enviar una solicitud POST
  private async postData(peticion: Promise<RespuestaServicio>): Promise<any> {
    try {
      const data = validarRespuesta(await peticion);
      if (!data.Success || Number(data.Status) !== 200) return null;
      return data.Data;
    } catch {
      return null;
    }
  }

  // Función general para el procesamiento del acta de aprobación de póliza.
  // Con `borrador` (filas de amparos aún sin registrar) se genera una vista
  // previa con esos valores, sin exigir que ya estén vinculados a la póliza.
  // Con `polizaId` el acta sale de esa póliza (activa y del contrato); sin él,
  // de la única póliza activa del contrato (#447: un contrato puede tener varias).
  async obtenerActaPoliza(
    idContrato: number,
    borrador?: FilaAmparoBorrador[],
    polizaId?: number,
  ) {
    try {
      // Datos necesarios
      const contratoCrud = await this.obtenerContratoGeneralCrud(idContrato);

      if (!contratoCrud) {
        return {
          Success: false,
          Status: HttpStatus.NOT_FOUND,
          Message: `Contrato no encontrado`,
        };
      }

      // Plantilla: la combinación debe tener una variable y la variable, un id
      const variablePlantilla = this.obtenerVariablePlantilla(contratoCrud);
      if (!variablePlantilla) {
        return {
          Success: false,
          Status: HttpStatus.NOT_FOUND,
          Message: `Plantilla no encontrada`,
        };
      }
      const plantilla_id = this.leerIdPlantilla(variablePlantilla);
      if (!plantilla_id) {
        return {
          Success: false,
          Status: HttpStatus.INTERNAL_SERVER_ERROR,
          Message: `Falta configurar la plantilla del acta de aprobación de póliza: la variable de entorno ${variablePlantilla} debe tener el id de la plantilla en el serverless de plantillas`,
        };
      }

      // Póliza y amparos vinculados
      const seleccion = await this.obtenerPoliza(idContrato, polizaId);
      if ('error' in seleccion) return seleccion.error;
      const poliza = seleccion.poliza;
      const amparos = await this.obtenerAmparos(
        idContrato,
        poliza.id,
        borrador,
      );

      // Contratista y unidad del plazo de ejecución. En el CRUD Beego el
      // documento del contratista está en el contrato (proveedor_numero_documento).
      const documentoProveedor = contratoCrud.proveedor_numero_documento;
      if (!documentoProveedor) {
        return {
          Success: false,
          Status: HttpStatus.NOT_FOUND,
          Message: `Contratista no encontrado para el contrato`,
        };
      }
      const [contratista, unidadEjecucion] = await Promise.all([
        this.obtenerContratista(documentoProveedor),
        this.obtenerUnidadEjecucion(contratoCrud.unidad_ejecucion_id),
      ]);
      if (!contratista?.proveedor) {
        return {
          Success: false,
          Status: HttpStatus.NOT_FOUND,
          Message: `Contratista no encontrado en proveedores`,
        };
      }

      // Datos obligatorios del acta: si falta alguno no se genera el PDF y se
      // responde 400 con la lista completa (igual que la póliza inconsistente)
      const errores = this.validarDatosActa(
        contratoCrud,
        unidadEjecucion,
        poliza,
        amparos,
      );
      // Con la póliza indicada, el borrador no admite amparos de otra póliza
      if (polizaId && borrador) {
        errores.push(...this.amparosDeOtraPoliza(amparos, poliza.id));
      }
      if (errores.length > 0) {
        return {
          Success: false,
          Status: HttpStatus.BAD_REQUEST,
          Message: `Faltan datos o hay datos inconsistentes para el acta de aprobación de póliza: ${errores.join('; ')}`,
        };
      }

      // Datos iniciales
      const datosIniciales = this.obtenerDatosIniciales({
        contratoCrud,
        contratista,
        poliza,
        amparos,
        unidadEjecucion,
      });

      const html = await this.renderizarHTML(plantilla_id, datosIniciales);
      if (!html) {
        return {
          Success: false,
          Status: HttpStatus.INTERNAL_SERVER_ERROR,
          Message: `Error al generar acta de aprobación de póliza, paso 1`,
        };
      }

      // Datos finales
      const pdf = await this.renderizarPDF(datosIniciales, html);
      if (!pdf) {
        return {
          Success: false,
          Status: HttpStatus.INTERNAL_SERVER_ERROR,
          Message: `Error al generar acta de aprobación de póliza, paso 2`,
        };
      }

      return {
        Success: true,
        Status: HttpStatus.OK,
        Message: 'Acta de aprobación de póliza generada exitosamente',
        Data: pdf,
      };
    } catch (error: any) {
      if (error instanceof ServicioNoDisponibleError) {
        return {
          Success: false,
          Status: HttpStatus.BAD_GATEWAY,
          Message: error.message,
        };
      }
      return {
        Success: false,
        Status: error.response?.status || HttpStatus.INTERNAL_SERVER_ERROR,
        Message:
          error.message || 'Error al generar acta de aprobación de póliza',
      };
    }
  }

  // Asignación de datos iniciales (variables de la plantilla PAAP). Se llama
  // después de validarDatosActa, así que los datos obligatorios existen.
  private obtenerDatosIniciales(data: any) {
    const {
      contratoCrud: contrato,
      contratista,
      poliza,
      amparos,
      unidadEjecucion,
    } = data;

    return {
      numero_contrato: contrato.numero_contrato,
      fecha_suscripcion: formatearFecha(contrato.fecha_suscripcion),
      nombre_contratista: contratista.proveedor.nombre_completo_proveedor,
      objeto_contrato: contrato.objeto,
      entidad_aseguradora: this.aseguradoras[poliza.entidad_aseguradora_id],
      numero_poliza: poliza.numero_poliza,
      plazo_ejecucion: formatearPlazo(
        Number(contrato.plazo_ejecucion),
        unidadEjecucion,
      ),
      valor_contrato: formatearPesos(Number(contrato.valor_pesos)),
      amparos: amparos.map((amparo: any) => {
        const inicio = desglosarFecha(amparo.fecha_inicio)!;
        const fin = desglosarFecha(amparo.fecha_fin)!;
        return {
          tipo_amparo: amparo.amparo,
          // La variable conserva su nombre para que la plantilla anterior siga funcionando
          unidad_porcentaje: UNIDADES_SUFICIENCIA[amparo.tipo_valor_amparo_id],
          valor_unidad: formatearNumero(Number(amparo.suficiencia)),
          valor_asegurado: formatearPesos(
            Number(amparo.valor),
            SIMBOLO_EN_VALOR_ASEGURADO,
          ),
          fecha_inicial_dia: inicio.dia,
          fecha_inicial_mes: inicio.mes,
          fecha_inicial_anio: inicio.anio,
          fecha_final_dia: fin.dia,
          fecha_final_mes: fin.mes,
          fecha_final_anio: fin.anio,
        };
      }),
      // Fecha de la firma: la de aprobación de la póliza, o en blanco si aún no la tiene
      ...fechaFirma(poliza.fecha_aprobacion),
    };
  }

  // Datos obligatorios del acta (GC-PR-013-FR-044). Devuelve la lista de lo
  // que falta o es inconsistente, en el orden del formato.
  private validarDatosActa(
    contrato: any,
    unidadEjecucion: string | null,
    poliza: any,
    amparos: any[],
  ): string[] {
    const errores: string[] = [];
    const vacio = (valor: unknown) =>
      valor === null ||
      valor === undefined ||
      (typeof valor === 'string' && valor.trim() === '');
    const positivo = (valor: unknown) => !vacio(valor) && Number(valor) > 0;

    // Contrato
    if (vacio(contrato.numero_contrato)) errores.push('contrato sin número');
    if (!aFecha(contrato.fecha_suscripcion)) {
      errores.push('contrato sin fecha de suscripción');
    }
    if (vacio(contrato.objeto)) errores.push('contrato sin objeto');
    if (!positivo(contrato.valor_pesos)) errores.push('contrato sin valor');
    if (!positivo(contrato.plazo_ejecucion)) {
      errores.push('contrato sin plazo de ejecución');
    } else if (!unidadEjecucion) {
      errores.push('contrato sin unidad del plazo de ejecución');
    }

    // Póliza
    if (vacio(poliza.numero_poliza)) errores.push('sin número de póliza');
    if (!this.aseguradoras[poliza.entidad_aseguradora_id]) {
      errores.push('sin entidad aseguradora');
    }
    const inicioPoliza = aFecha(poliza.fecha_inicio);
    const finPoliza = aFecha(poliza.fecha_fin);
    if (!inicioPoliza || !finPoliza) {
      errores.push('sin vigencia');
    } else if (finPoliza < inicioPoliza) {
      errores.push('vigencia inválida (fecha fin anterior a fecha inicio)');
    }
    if (!aFecha(poliza.fecha_expedicion)) {
      errores.push('sin fecha de expedición');
    }
    if (!FIRMA_SIN_APROBACION_EN_BLANCO && !aFecha(poliza.fecha_aprobacion)) {
      errores.push('sin fecha de aprobación de la póliza');
    }
    if (amparos.length === 0) errores.push('sin amparos vinculados');

    // Amparos
    amparos.forEach((amparo) => {
      const nombre = amparo.amparo || `id ${amparo.amparo_id}`;
      if (vacio(amparo.amparo)) errores.push(`amparo ${nombre} sin tipo`);
      if (!UNIDADES_SUFICIENCIA[amparo.tipo_valor_amparo_id]) {
        errores.push(`amparo ${nombre} sin unidad`);
      }
      if (!positivo(amparo.suficiencia)) {
        errores.push(`amparo ${nombre} sin suficiencia`);
      }
      if (!positivo(amparo.valor)) errores.push(`amparo ${nombre} sin valor`);
      const inicio = aFecha(amparo.fecha_inicio);
      const fin = aFecha(amparo.fecha_fin);
      if (!inicio || !fin) {
        errores.push(`amparo ${nombre} sin vigencia`);
      } else if (fin < inicio) {
        errores.push(`amparo ${nombre} con vigencia inválida`);
      }
    });

    return errores;
  }

  // Variable de entorno de la plantilla, por unidad ejecutora y tipo de contrato
  private obtenerVariablePlantilla(contrato: any): string | undefined {
    const unidadEjecutoraId = contrato.unidad_ejecutora_id;
    const tipoContratoId = contrato.tipo_contrato_id;
    return plantillas?.[unidadEjecutoraId]?.[tipoContratoId] || undefined;
  }

  // Id de la plantilla en la variable del ambiente. Sin variable, o con un
  // valor que no es un ObjectId, devuelve null: no hay id de respaldo.
  private leerIdPlantilla(variable: string): string | null {
    const id = this.configService.get<string>(variable)?.trim();
    if (id && /^[0-9a-f]{24}$/i.test(id)) return id;
    this.logger.error(
      id
        ? `variable=${variable} no es un id de plantilla válido (ObjectId de 24 caracteres hexadecimales)`
        : `variable=${variable} no está definida`,
    );
    return null;
  }

  // Información de un contrato general por su id (strings)
  private async obtenerContratoGeneralCrud(idContrato: number): Promise<any> {
    return this.fetchData(
      this.gestionContractualCrud.get(`contratos-generales/${idContrato}`),
      'gestion_contractual_crud (contrato)',
    );
  }

  // Nombre de la unidad del plazo de ejecución (parámetro: DIAS, MESES, AÑOS...)
  private async obtenerUnidadEjecucion(
    unidadEjecucionId: number,
  ): Promise<string | null> {
    if (!unidadEjecucionId) return null;
    const data = await this.fetchData(
      this.parametrosCrud.get(`parametro/${unidadEjecucionId}`),
      'parametros_crud (unidad del plazo)',
    );
    return data?.Nombre || null;
  }

  // Póliza del acta. Con `polizaId`: esa póliza, si existe, está activa y es
  // del contrato (si no, 404). Sin él: la única póliza activa del contrato; si
  // tiene varias responde 409, porque no se sabe cuál firmar.
  private async obtenerPoliza(
    idContrato: number,
    polizaId?: number,
  ): Promise<{ poliza: any } | { error: ErrorActa }> {
    const noEncontrada = (Message: string) => ({
      error: { Success: false as const, Status: HttpStatus.NOT_FOUND, Message },
    });

    if (polizaId) {
      const data = await this.consultarPolizas({ id: polizaId }, 1);
      const poliza = Array.isArray(data) ? data[0] : null;
      if (!poliza) return noEncontrada(`Póliza ${polizaId} no encontrada`);
      if (idDe(poliza.contrato_general_id) !== Number(idContrato)) {
        return noEncontrada(
          `La póliza ${polizaId} no pertenece al contrato ${idContrato}`,
        );
      }
      if (poliza.activo === false) {
        return noEncontrada(`La póliza ${polizaId} no está activa`);
      }
      return { poliza };
    }

    const data = await this.consultarPolizas(
      { contrato_general_id: idContrato, activo: true },
      2,
    );
    const activas = Array.isArray(data) ? data : [];
    if (activas.length === 0) {
      return noEncontrada('Póliza no encontrada para el contrato');
    }
    if (activas.length > 1) {
      return {
        error: {
          Success: false,
          Status: HttpStatus.CONFLICT,
          Message:
            'El contrato tiene varias pólizas activas: indique la póliza del acta con el parámetro poliza_id',
        },
      };
    }
    return { poliza: activas[0] };
  }

  // Pólizas del MID con un filtro, en orden de id
  private async consultarPolizas(
    filtro: Record<string, unknown>,
    limite: number,
  ): Promise<any> {
    const query = encodeURIComponent(JSON.stringify(filtro));
    return this.fetchData(
      this.gestionContractualMid.get(
        `polizas?query=${query}&sortBy=id&orderBy=ASC&limit=${limite}`,
      ),
      'gestion_contractual_mid (póliza)',
    );
  }

  // Amparos del borrador ya vinculados a una póliza distinta de la del acta
  private amparosDeOtraPoliza(amparos: any[], polizaId: number): string[] {
    return amparos
      .filter((amparo) => {
        const vinculada = idDe(amparo.poliza_id);
        return vinculada !== null && vinculada !== Number(polizaId);
      })
      .map(
        (amparo) =>
          `amparo ${amparo.amparo || `id ${amparo.amparo_id}`} vinculado a otra póliza`,
      );
  }

  // Amparos del contrato vinculados a la póliza (con nombre del amparo)
  private async obtenerAmparos(
    idContrato: number,
    polizaId: number,
    borrador?: FilaAmparoBorrador[],
  ) {
    const data = await this.fetchData(
      this.gestionContractualMid.get(`amparos-contratos/${idContrato}`),
      'gestion_contractual_mid (amparos)',
    );
    if (!Array.isArray(data)) return [];

    // Borrador: amparos de las filas enviadas, con sus valores sin registrar
    if (borrador) {
      return borrador
        .map((fila) => {
          const amparo = data.find((a: any) => a.id === fila.id);
          return amparo ? { ...amparo, ...fila } : null;
        })
        .filter(Boolean);
    }

    return data.filter((amparo: any) => amparo.poliza_id === polizaId);
  }

  // Información del contratista (Persona natural) o contratista y representante (Persona juridica)
  private async obtenerContratista(documentoContratista: string) {
    return this.fetchData(
      this.proveedoresMid.get(`contratistas?id=${documentoContratista}`),
      'proveedores_mid (contratista)',
    );
  }

  // Generación de HTML con datos iniciales
  private async renderizarHTML(plantilla_id: string, datos: any) {
    return this.postData(
      this.plantillasMid.post('plantilla/renderizar-html', {
        plantilla_id,
        data: datos,
      }),
    );
  }

  // Generación del acta con datos finales
  private async renderizarPDF(datos: any, html: string) {
    return this.postData(
      this.plantillasMid.post('plantilla/renderizar-pdf', {
        data: datos,
        html,
      }),
    );
  }
}
