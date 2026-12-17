import 'dotenv/config';

/**
 * Centralized, validated environment config.
 * Fail fast at startup if a required secret is missing — never ship with defaults.
 */
function required(key: string): string {
  const value = process.env[key];
  if (!value || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

const isProd = process.env.NODE_ENV === 'production';
const accessSecret = required('JWT_ACCESS_SECRET');
const refreshSecret = required('JWT_REFRESH_SECRET');
const configuredOrigins = process.env.CLIENT_ORIGIN;
const clientOrigins = (configuredOrigins ?? 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim());

if (isProd) {
  if (!configuredOrigins || clientOrigins.some((origin) => !origin)) {
    throw new Error('CLIENT_ORIGIN must be explicitly configured in production.');
  }

  for (const origin of clientOrigins) {
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      throw new Error('CLIENT_ORIGIN must contain valid HTTPS origins in production.');
    }

    const hostname = parsedOrigin.hostname.toLowerCase();
    const isLoopback =
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname === '[::1]' ||
      /^127(?:\.\d{1,3}){3}$/.test(hostname);

    if (parsedOrigin.protocol !== 'https:' || parsedOrigin.origin !== origin || isLoopback) {
      throw new Error('CLIENT_ORIGIN must contain exact, non-local HTTPS origins in production.');
    }
  }

  if (
    Buffer.byteLength(accessSecret, 'utf8') < 32 ||
    Buffer.byteLength(refreshSecret, 'utf8') < 32
  ) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must each be at least 32 bytes in production.');
  }

  if (accessSecret === refreshSecret) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different in production.');
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd,
  port: Number(process.env.PORT ?? 4000),
  clientOrigins,
  databaseUrl: required('DATABASE_URL'),
  jwt: {
    accessSecret,
    refreshSecret,
    accessTtl: process.env.ACCESS_TOKEN_TTL ?? '15m',
    refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 7),
  },
};
