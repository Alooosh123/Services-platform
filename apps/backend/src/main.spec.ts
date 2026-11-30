import { IsString } from 'class-validator';
import { createGlobalValidationPipe, validateProductionSecrets } from './main';
import { Logger } from '@nestjs/common';

class ValidationFixtureDto {
  @IsString()
  name!: string;
}

describe('createGlobalValidationPipe', () => {
  const metadata = {
    type: 'body' as const,
    metatype: ValidationFixtureDto,
    data: undefined,
  };

  it('rejects properties not declared by the DTO', async () => {
    const pipe = createGlobalValidationPipe();

    await expect(
      pipe.transform({ name: 'valid', unexpected: true }, metadata),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejects values that violate DTO validators', async () => {
    const pipe = createGlobalValidationPipe();

    await expect(pipe.transform({ name: null }, metadata)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('transforms valid payloads to DTO instances', async () => {
    const pipe = createGlobalValidationPipe();

    await expect(pipe.transform({ name: 'valid' }, metadata)).resolves.toBeInstanceOf(
      ValidationFixtureDto,
    );
  });
});


describe('validateProductionSecrets', () => {
  const envKeys = [
    'NODE_ENV',
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'ENCRYPTION_KEY',
    'WEBHOOK_HMAC_SECRET',
  ] as const;
  const originals = new Map<string, string | undefined>();

  beforeEach(() => {
    for (const key of envKeys) originals.set(key, process.env[key]);
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'private-test-access-secret-that-is-long-enough';
    process.env.JWT_REFRESH_SECRET = 'private-test-refresh-secret-that-is-long-enough';
    process.env.ENCRYPTION_KEY = 'a'.repeat(64);
    process.env.WEBHOOK_HMAC_SECRET = 'private-test-webhook-hmac-secret-that-is-long-enough';
  });

  afterEach(() => {
    for (const key of envKeys) {
      const value = originals.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    originals.clear();
  });

  it('rejects JWT secrets containing unresolved deployment placeholders', () => {
    process.env.JWT_SECRET = 'production-jwt-secret-from-vault-placeholder-value';
    expect(() => validateProductionSecrets(new Logger())).toThrow(/JWT_SECRET/);
  });

  it('rejects webhook HMAC secrets containing unresolved placeholders', () => {
    process.env.WEBHOOK_HMAC_SECRET = 'production-webhook-hmac-secret-from-vault-placeholder-value';
    expect(() => validateProductionSecrets(new Logger())).toThrow(/WEBHOOK_HMAC_SECRET/);
  });
});
