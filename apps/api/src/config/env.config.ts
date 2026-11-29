const ALLOWED_ENVS = ['development', 'staging', 'production', 'test'] as const;

export interface EnvConfig {
  NODE_ENV: (typeof ALLOWED_ENVS)[number];
  PORT: number;
  API_PREFIX: string;
  DATABASE_URL: string;
  DIRECT_URL?: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  JWT_REFRESH_SECRET: string;
  JWT_REFRESH_EXPIRES_IN: string;
}

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const nodeEnv = String(config.NODE_ENV ?? 'development');
  if (!ALLOWED_ENVS.includes(nodeEnv as EnvConfig['NODE_ENV'])) {
    throw new Error(`Environment validation failed: NODE_ENV must be one of ${ALLOWED_ENVS.join(', ')}`);
  }

  const databaseUrl = typeof config.DATABASE_URL === 'string' ? config.DATABASE_URL.trim() : '';
  if (!databaseUrl) {
    throw new Error('Environment validation failed: DATABASE_URL is required');
  }

  const port = Number(config.PORT ?? 4000);
  if (!Number.isFinite(port) || port <= 0) {
    throw new Error('Environment validation failed: PORT must be a positive number');
  }

  const jwtSecret = String(config.JWT_SECRET ?? 'kanoondeck_default_secret_dev');
  const jwtRefreshSecret = String(
    config.JWT_REFRESH_SECRET ?? 'kanoondeck_default_refresh_secret_dev_2026',
  );
  if (jwtSecret.length < 8 || jwtRefreshSecret.length < 8) {
    throw new Error('Environment validation failed: JWT secrets must be at least 8 characters');
  }

  return {
    NODE_ENV: nodeEnv as EnvConfig['NODE_ENV'],
    PORT: port,
    API_PREFIX: String(config.API_PREFIX ?? '/api/v1'),
    DATABASE_URL: databaseUrl,
    DIRECT_URL: typeof config.DIRECT_URL === 'string' ? config.DIRECT_URL : undefined,
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: String(config.JWT_EXPIRES_IN ?? '7d'),
    JWT_REFRESH_SECRET: jwtRefreshSecret,
    JWT_REFRESH_EXPIRES_IN: String(config.JWT_REFRESH_EXPIRES_IN ?? '30d'),
  };
}
