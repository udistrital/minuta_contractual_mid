import { Module } from '@nestjs/common';
import { ClausulasParagrafosCrudService } from './clausulas-paragrafos-crud.service';
import { GestionContractualCrudService } from './gestion-contractual-crud.service';
import { GestionContractualMidService } from './gestion-contractual-mid.service';
import { OrdenadorSupervisorMidService } from './ordenador-supervisor-mid.service';
import { ParametrosCrudService } from './parametros-crud.service';
import { PlantillasMidService } from './plantillas-mid.service';
import { PresupuestoContractualMidService } from './presupuesto-contractual-mid.service';
import { ProveedoresMidService } from './proveedores-mid.service';

// Servicios externos de la capa de servicios. Usan el ConfigService global.
export const SERVICIOS_EXTERNOS = [
  ClausulasParagrafosCrudService,
  GestionContractualCrudService,
  GestionContractualMidService,
  OrdenadorSupervisorMidService,
  ParametrosCrudService,
  PlantillasMidService,
  PresupuestoContractualMidService,
  ProveedoresMidService,
];

@Module({
  providers: SERVICIOS_EXTERNOS,
  exports: SERVICIOS_EXTERNOS,
})
export class ServiciosModule {}
