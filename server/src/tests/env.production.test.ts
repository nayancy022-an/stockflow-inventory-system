import { afterEach, describe, expect, it, vi } from 'vitest';

const validProductionEnvironment = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:55439/stockflow_test',
  JWT_ACCESS_SECRET: 'a'.repeat(64),
  JWT_REFRESH_SECRET: 'b'.repeat(64),
  CLIENT_ORIGIN: 'https://stockflow.example',
};

async function loadProductionConfig(overrides: Partial<typeof validProductionEnvironment> = {}) {
  vi.resetModules();
  for (const [key, value] of Object.entries({ ...validProductionEnvironment, ...overrides })) {
    vi.stubEnv(key, value);
  }
  return import('../config/env');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('production environment validation', () => {
  it('requires an explicitly configured frontend origin', async () => {
    await expect(loadProductionConfig({ CLIENT_ORIGIN: '' })).rejects.toThrow(
      'CLIENT_ORIGIN must be explicitly configured in production.',
    );
  });

  it('rejects non-HTTPS and localhost frontend origins', async () => {
    await expect(loadProductionConfig({ CLIENT_ORIGIN: 'http://localhost:5173' })).rejects.toThrow(
      'CLIENT_ORIGIN must contain exact, non-local HTTPS origins in production.',
    );
  });

  it('requires long access and refresh secrets', async () => {
    await expect(loadProductionConfig({ JWT_ACCESS_SECRET: 'short' })).rejects.toThrow(
      'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must each be at least 32 bytes in production.',
    );
  });

  it('requires separate access and refresh secrets', async () => {
    await expect(
      loadProductionConfig({ JWT_REFRESH_SECRET: validProductionEnvironment.JWT_ACCESS_SECRET }),
    ).rejects.toThrow('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different in production.');
  });

  it('accepts distinct long JWT secrets and exact HTTPS origins', async () => {
    const config = await loadProductionConfig({
      CLIENT_ORIGIN: 'https://stockflow.example,https://admin.stockflow.example',
    });

    expect(config.env.clientOrigins).toEqual([
      'https://stockflow.example',
      'https://admin.stockflow.example',
    ]);
    expect(config.env.isProd).toBe(true);
  });
});
