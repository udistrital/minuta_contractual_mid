import { Module } from '@nestjs/common';
import { ServiciosExternosModule } from 'src/servicios-externos';
import { ActaInicioService } from './acta_inicio.service';
import { ActaInicioController } from './acta_inicio.controller';

@Module({
  imports: [ServiciosExternosModule],
  controllers: [ActaInicioController],
  providers: [ActaInicioService],
})
export class ActaInicioModule {}
