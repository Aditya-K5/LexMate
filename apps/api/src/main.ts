import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { gzip } from 'node:zlib';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

function createAuthRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const entry = hits.get(key);

    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 5000) {
        for (const [k, v] of hits.entries()) {
          if (now > v.resetAt) hits.delete(k);
        }
      }
      return next();
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        success: false,
        statusCode: 429,
        message: 'Too many authentication attempts. Please try again shortly.',
        timestamp: new Date().toISOString(),
        path: req.url,
      });
      return;
    }

    return next();
  };
}

export async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.enableShutdownHooks();
  app.useBodyParser('json', { limit: '2mb' });

  const configService = app.get(ConfigService);
  const nodeEnv = configService.get<string>('NODE_ENV', 'development');
  const isProd = nodeEnv === 'production';
  const port = configService.get<number>('PORT', 4000);
  const apiPrefix = configService.get<string>('API_PREFIX', '/api/v1');
  const normalizedPrefix = apiPrefix.replace(/^\//, '');

  // Security headers
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Gzip compression for large JSON payloads over mobile connections
  app.use((req: Request, res: Response, next: NextFunction) => {
    const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
    if (!acceptEncoding.includes('gzip')) {
      return next();
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.headersSent) {
        return originalJson(body);
      }
      const raw = JSON.stringify(body);
      if (raw.length < 1024) {
        return originalJson(body);
      }
      gzip(Buffer.from(raw, 'utf8'), (err, compressed) => {
        if (err || res.headersSent) {
          originalJson(body);
          return;
        }
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Length', String(compressed.length));
        res.send(compressed);
      });
      return res;
    }) as Response['json'];

    return next();
  });

  // Rate limiting on auth endpoints
  const authLimiter = createAuthRateLimiter(isProd ? 25 : 200, 60_000);
  app.use(`/${normalizedPrefix}/auth/login`, authLimiter);
  app.use(`/${normalizedPrefix}/auth/register`, authLimiter);
  app.use(`/${normalizedPrefix}/auth/refresh`, authLimiter);

  // Global API Versioning Prefix
  app.setGlobalPrefix(normalizedPrefix);

  // CORS
  const rawCorsOrigin = configService.get<string>('CORS_ORIGIN');
  const allowedOrigins = rawCorsOrigin
    ? rawCorsOrigin
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    : [];

  if (isProd && allowedOrigins.length === 0) {
    logger.warn('CORS_ORIGIN is not set in production; browser cross-origin requests will be blocked.');
  }

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || !isProd || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} is not allowed by CORS`), false);
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // Global Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Global Filters & Interceptors
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor(), new TransformInterceptor());

  await app.listen(port);
  logger.log(`KanoonDeck API is running on http://localhost:${port}/${normalizedPrefix}`);
  logger.log(`Health check: http://localhost:${port}/${normalizedPrefix}/health`);
  return app;
}

if (process.env.NODE_ENV !== 'test') {
  bootstrap().catch((err) => {
    console.error('Fatal error during API bootstrap:', err);
    process.exit(1);
  });
}
