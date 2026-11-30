import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

/**
 * Validates critical production secrets and environment integrity (SG-05).
 */
export function validateProductionSecrets(logger: Logger) {
  const isProduction = process.env.NODE_ENV === 'production';
  const defaultJwt = 'digital-topup-jwt-access-token-secret-replace-in-production-key-998877';
  const defaultRefresh = 'digital-topup-jwt-refresh-token-secret-replace-in-production-key-112233';
  const placeholderSecretPattern = /replace[-_ ]?with|change[-_ ]?me|your[-_ ]|vault|example|placeholder|<[^>]+>/i;

  if (isProduction) {
    const jwtSecret = process.env.JWT_SECRET;
    const refreshSecret = process.env.JWT_REFRESH_SECRET;

    if (!jwtSecret || jwtSecret === defaultJwt || jwtSecret.trim().length < 32 || placeholderSecretPattern.test(jwtSecret)) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: Missing or insecure JWT_SECRET in production (must be >= 32 characters and non-default).';
      logger.error(msg);
      throw new Error(msg);
    }

    if (!refreshSecret || refreshSecret === defaultRefresh || refreshSecret.trim().length < 32 || placeholderSecretPattern.test(refreshSecret)) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: Missing or insecure JWT_REFRESH_SECRET in production (must be >= 32 characters and non-default).';
      logger.error(msg);
      throw new Error(msg);
    }

    if (!/^[0-9a-f]{64}$/i.test(process.env.ENCRYPTION_KEY || '')) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: ENCRYPTION_KEY must be 32 bytes encoded as 64 hexadecimal characters.';
      logger.error(msg);
      throw new Error(msg);
    }

    if (!process.env.WEBHOOK_HMAC_SECRET || Buffer.byteLength(process.env.WEBHOOK_HMAC_SECRET, 'utf8') < 32 || placeholderSecretPattern.test(process.env.WEBHOOK_HMAC_SECRET)) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: WEBHOOK_HMAC_SECRET must contain at least 32 bytes.';
      logger.error(msg);
      throw new Error(msg);
    }

    if (!process.env.REDIS_URL) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: REDIS_URL is required for financial idempotency.';
      logger.error(msg);
      throw new Error(msg);
    }
    try {
      const parsedRedisUrl = new URL(process.env.REDIS_URL);
      if (parsedRedisUrl.protocol !== 'rediss:' || !parsedRedisUrl.hostname || !parsedRedisUrl.password) {
        throw new Error('REDIS_URL must use rediss:// with a host and password.');
      }
    } catch (error) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: REDIS_URL must be a valid TLS Redis TCP connection URL (rediss://).';
      logger.error(msg);
      throw new Error(msg);
    }

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: DATABASE_URL is required in production.';
      logger.error(msg);
      throw new Error(msg);
    }
    try {
      const parsedDatabaseUrl = new URL(databaseUrl);
      if (
        !['postgres:', 'postgresql:'].includes(parsedDatabaseUrl.protocol) ||
        parsedDatabaseUrl.searchParams.get('sslmode') !== 'require'
      ) {
        throw new Error('DATABASE_URL must use PostgreSQL with sslmode=require.');
      }
    } catch (error) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: DATABASE_URL must be a valid TLS-protected PostgreSQL connection URL.';
      logger.error(msg);
      throw new Error(msg);
    }

    if (jwtSecret === refreshSecret) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: JWT_SECRET and JWT_REFRESH_SECRET must be distinct values.';
      logger.error(msg);
      throw new Error(msg);
    }

    const configuredOrigins = (process.env.CORS_ORIGIN || '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);

    if (configuredOrigins.length === 0 || configuredOrigins.includes('*')) {
      const msg = 'CRITICAL SECURITY GATE FAILURE: CORS_ORIGIN must contain explicit HTTPS application origins; wildcard and empty lists are forbidden.';
      logger.error(msg);
      throw new Error(msg);
    }

    for (const origin of configuredOrigins) {
      let parsedOrigin: URL;
      try {
        parsedOrigin = new URL(origin);
      } catch {
        const msg = 'CRITICAL SECURITY GATE FAILURE: CORS_ORIGIN contains an invalid origin.';
        logger.error(msg);
        throw new Error(msg);
      }

      if (
        parsedOrigin.protocol !== 'https:' ||
        parsedOrigin.origin !== origin ||
        parsedOrigin.username ||
        parsedOrigin.password
      ) {
        const msg = 'CRITICAL SECURITY GATE FAILURE: every CORS_ORIGIN entry must be an exact HTTPS origin without paths or credentials.';
        logger.error(msg);
        throw new Error(msg);
      }
    }
  }
}

export function createGlobalValidationPipe() {
  return new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
    transformOptions: { enableImplicitConversion: true },
  });
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  // SG-05: Enforce secrets validation on startup
  validateProductionSecrets(logger);

  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Nest 11 uses Express 5, whose default query parser is "simple".
  // Keep the previous Express 4 extended parsing behavior for backwards compatibility.
  app.getHttpAdapter().getInstance().set('query parser', 'extended');

  const apiPrefix = process.env.API_PREFIX || 'api';
  app.setGlobalPrefix(apiPrefix);

  app.use(
    helmet({
      hsts: process.env.NODE_ENV === 'production' ? undefined : false,
    }),
  );

  // CORS configuration
  const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
    : ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:3002'];

  app.enableCors({
    origin: allowedOrigins,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // Global validation pipe
  app.useGlobalPipes(createGlobalValidationPipe());

  // Swagger Documentation Setup
  const config = new DocumentBuilder()
    .setTitle('Digital TopUp & Services Platform API')
    .setDescription(
      'Enterprise-grade Modular Monolith REST API for Gaming recharges, Digital Gift Cards, Immutable Ledger Wallets, and Provider Integrations.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addTag('Authentication', 'User sign up, login, OTP simulation, JWT tokens')
    .addTag('Catalog & Products', 'Games, Gift cards, Dynamic form schemas, and Packages')
    .addTag('Orders', 'Order placement, Idempotency, and fulfillment lifecycle')
    .addTag('Wallet', 'Customer balance and deposit management')
    .addTag('Financial Ledger & Auditing', 'Immutable double-entry ledger & admin adjustments')
    .addTag('TopUp Providers', 'Provider adapter integrations and Mock testing')
    .addTag('Admin Analytics & Reports', 'Executive dashboard KPIs and financial performance')
    .addTag('Audit & Compliance', 'Immutable staff audit trail logs')
    .addTag('Operations & Monitoring', 'Health probes, Prometheus telemetry, and Automated alerts')
    .addTag('Database Backups & Disaster Recovery', 'Backup snapshots, SHA-256 verification, and AT-20 DR drills')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(`${apiPrefix}/docs`, app, document, {
    customSiteTitle: 'Digital TopUp Platform API Docs',
    customCss: '.swagger-ui .topbar { display: none }',
  });

  const port = process.env.PORT || 4000;
  await app.listen(port);

  logger.log(`====================================================`);
  logger.log(`🚀 Digital TopUp Platform Backend API is running!`);
  logger.log(`📡 URL: http://localhost:${port}/${apiPrefix}`);
  logger.log(`📚 Swagger Docs: http://localhost:${port}/${apiPrefix}/docs`);
  logger.log(`🛡️ Security Gate: ACTIVE (MFA: TOTP RFC 6238, BOLA: ENFORCED, SSRF: BLOCKED)`);
  logger.log(`====================================================`);
}

if (require.main === module) {
  void bootstrap();
}
