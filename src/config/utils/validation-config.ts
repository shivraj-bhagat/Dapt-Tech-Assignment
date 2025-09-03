import { plainToClass } from 'class-transformer';
import { validateSync } from 'class-validator';

export default function validateConfig<T extends object>(
  config: Record<string, unknown>,
  configClass: new () => T,
): T {
  const validatedConfig = plainToClass(configClass, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  });

  if (errors.length > 0) {
    const errorMessages = errors.map((error) => {
      const constraints = error.constraints
        ? Object.values(error.constraints)
        : [];
      return `${error.property}: ${constraints.join(', ')}`;
    });

    throw new Error(
      `Configuration validation failed:\n${errorMessages.join('\n')}\n\n` +
        `Please check your environment variables and ensure all required values are set.`,
    );
  }

  return validatedConfig;
}
