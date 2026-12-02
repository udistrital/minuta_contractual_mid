import { Module } from '@nestjs/common';
import { ServiciosModule } from '../services/servicios.module';
import { ActaPolizaService } from './acta_poliza.service';
import { ActaPolizaController } from './acta_poliza.controller';

@Module({
  imports: [ServiciosModule],
  controllers: [ActaPolizaController],
  providers: [ActaPolizaService],
})
export class ActaPolizaModule {}
