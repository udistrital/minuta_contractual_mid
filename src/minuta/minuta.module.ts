import { Module } from '@nestjs/common';
import { ServiciosModule } from '../services/servicios.module';
import { MinutaService } from './minuta.service';
import { MinutaController } from './minuta.controller';

@Module({
  imports: [ServiciosModule],
  controllers: [MinutaController],
  providers: [MinutaService],
})
export class MinutaModule {}
