import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConditionalModule, ConfigModule } from '@nestjs/config';
import { MinutaModule } from './minuta/minuta.module';
import { ActaInicioModule } from './acta_inicio/acta_inicio.module';
import { ActaInicioMockModule } from './acta_inicio/mock/acta_inicio_mock.module';
import { ActaPolizaModule } from './acta_poliza/acta_poliza.module';
import { ContextoSolicitudMiddleware } from './contexto-solicitud/contexto-solicitud.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MinutaModule,
    ActaInicioModule,
    ActaPolizaModule,
    // Datos simulados para probar el acta de inicio (ACTA_INICIO_MOCK=true)
    ConditionalModule.registerWhen(
      ActaInicioMockModule,
      (env) => env.ACTA_INICIO_MOCK === 'true',
    ),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  // El contexto de la petición (Authorization) se guarda en todas las rutas.
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(ContextoSolicitudMiddleware).forRoutes('{*ruta}');
  }
}

