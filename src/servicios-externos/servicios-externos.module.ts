import { Module } from '@nestjs/common';
import { ClausulasParagrafosCrudService } from './clausulas-paragrafos-crud.service';
import { GestionContractualCrudService } from './gestion-contractual-crud.service';
import { GestionContractualMidService } from './gestion-contractual-mid.service';
import { OrdenadoresSupervisoresMidService } from './ordenadores-supervisores-mid.service';
import { ParametrosCrudService } from './parametros-crud.service';
import { PlantillasMidService } from './plantillas-mid.service';
import { ProveedoresMidService } from './proveedores-mid.service';

// Un service por cada API externa; cada uno arma sus URL con su versión.
// Lo importa cada módulo que llama a otros servicios.
export const SERVICIOS_EXTERNOS = [
  GestionContractualCrudService,
  GestionContractualMidService,
  ParametrosCrudService,
  PlantillasMidService,
  ProveedoresMidService,
  OrdenadoresSupervisoresMidService,
  ClausulasParagrafosCrudService,
];

@Module({
  providers: SERVICIOS_EXTERNOS,
  exports: SERVICIOS_EXTERNOS,
})
export class ServiciosExternosModule {}
