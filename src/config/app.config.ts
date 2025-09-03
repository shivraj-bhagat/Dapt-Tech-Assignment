import { AppConfig } from './type';
import { registerAs } from '@nestjs/config';
import validateConfig from './utils/validation-config';
import { Environment } from 'src/common/enums';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUrl,
  Max,
  Min,
} from 'class-validator';

class EnvironmentVariablesValidator {
  @IsEnum(Environment)
  @IsNotEmpty()
  APP_ENV: Environment;

  @IsString()
  @IsNotEmpty()
  APP_NAME: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  @IsNotEmpty()
  APP_PORT: number;

  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  BACKEND_DOMAIN: string;
}

export default registerAs<AppConfig>('app', () => {
  validateConfig(process.env, EnvironmentVariablesValidator);
  return {
    env: process.env.APP_ENV ?? Environment.Development,
    name: process.env.APP_NAME ?? 'Dapt Tech Assignment',
    port: parseInt(process.env.APP_PORT ?? process.env.PORT ?? '3000', 10),
    backendDomain: process.env.BACKEND_DOMAIN ?? 'http://localhost',
  };
});
