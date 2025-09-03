import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { AllConfigType } from './config/type';
import { setupSwagger } from './swagger.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Get config values for port, env, name, and backendDomain
  const configService = app.get(ConfigService<AllConfigType>);
  const port = configService.getOrThrow('app.port', { infer: true });
  const env = configService.getOrThrow('app.env', { infer: true });
  const name = configService.getOrThrow('app.name', { infer: true });
  const backendDomain = configService.getOrThrow('app.backendDomain', {
    infer: true,
  });

  // Setup Swagger
  setupSwagger(app);

  await app.listen(port);
  console.info(
    `[${name}]: Server running for environment ${env} on port ${port} (${backendDomain}:${port})`,
  );
}

bootstrap();
