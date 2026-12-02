import { Module } from '@nestjs/common';
import { ServiciosModule } from '../services/servicios.module';
import { ActaInicioService } from './acta_inicio.service';
import { ActaInicioController } from './acta_inicio.controller';

@Module({
  imports: [ServiciosModule],
  controllers: [ActaInicioController],
  providers: [ActaInicioService],
})
export class ActaInicioModule {}
