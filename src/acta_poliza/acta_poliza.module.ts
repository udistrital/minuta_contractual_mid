import { Module } from '@nestjs/common';
import { ServiciosExternosModule } from 'src/servicios-externos';
import { ActaPolizaService } from './acta_poliza.service';
import { ActaPolizaController } from './acta_poliza.controller';

@Module({
  imports: [ServiciosExternosModule],
  controllers: [ActaPolizaController],
  providers: [ActaPolizaService],
})
export class ActaPolizaModule {}
