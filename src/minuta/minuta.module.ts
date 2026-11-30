import { Module } from '@nestjs/common';
import { ServiciosExternosModule } from 'src/servicios-externos';
import { MinutaService } from './minuta.service';
import { MinutaController } from './minuta.controller';

@Module({
  imports: [ServiciosExternosModule],
  controllers: [MinutaController],
  providers: [MinutaService],
})
export class MinutaModule {}
