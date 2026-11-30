import { Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import axios from 'axios';
import { ActaInicioService } from '../acta_inicio.service';
import { ActaInicioMockController } from './acta_inicio_mock.controller';
import { SERVICIOS_MOCK, ServiciosMock } from './servicios-mock';
import {
  GestionContractualCrudService,
  GestionContractualMidService,
  ParametrosCrudService,
  PlantillasMidService,
  ProveedoresMidService,
  ServicioExterno,
  ServiciosExternosModule,
} from 'src/servicios-externos';

// Simulador con la base de cada servicio tal como la arma su service (con la
// versión); un servicio queda sin base si su variable de entorno no tiene valor
export function crearServiciosMock(
  crud: ServicioExterno,
  mid: ServicioExterno,
  proveedores: ServicioExterno,
  plantillas: ServicioExterno,
  parametros: ServicioExterno,
): ServiciosMock {
  const servicios: Record<string, ServicioExterno> = {
    GESTION_CONTRACTUAL_CRUD: crud,
    GESTION_CONTRACTUAL_MID: mid,
    PROVEEDORES_MID: proveedores,
    PLANTILLAS_MID: plantillas,
    PARAMETROS_CRUD: parametros,
  };
  return new ServiciosMock(
    Object.fromEntries(
      SERVICIOS_MOCK.map((nombre) => [
        nombre,
        servicios[nombre].configurado() ? servicios[nombre].url() : undefined,
      ]),
    ),
  );
}

// Solo se registra con ACTA_INICIO_MOCK=true (ver app.module.ts)
@Module({
  imports: [ServiciosExternosModule],
  controllers: [ActaInicioMockController],
  providers: [
    ActaInicioService,
    {
      provide: ServiciosMock,
      inject: [
        GestionContractualCrudService,
        GestionContractualMidService,
        ProveedoresMidService,
        PlantillasMidService,
        ParametrosCrudService,
      ],
      useFactory: crearServiciosMock,
    },
  ],
})
export class ActaInicioMockModule implements OnModuleInit, OnModuleDestroy {
  private adaptadorOriginal = axios.defaults.adapter;

  constructor(private readonly serviciosMock: ServiciosMock) {}

  onModuleInit() {
    axios.defaults.adapter = this.serviciosMock.crearAdaptador(
      axios.getAdapter(this.adaptadorOriginal),
    );
  }

  onModuleDestroy() {
    axios.defaults.adapter = this.adaptadorOriginal;
  }
}
