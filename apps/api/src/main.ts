import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { validateEnvironment } from './config/environment';

async function bootstrap() {
  const environment = validateEnvironment(process.env);
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: environment.WEB_ORIGIN });
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.listen(environment.PORT);
}
void bootstrap();
