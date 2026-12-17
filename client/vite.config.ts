import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function validateProductionApiUrl(value: string | undefined) {
  if (!value) {
    throw new Error('VITE_API_URL must be set to the HTTPS backend base URL for production builds.');
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('VITE_API_URL must be an absolute HTTPS URL ending in /api/v1.');
  }

  const hostname = url.hostname.toLowerCase();
  const isLoopback =
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === '[::1]' ||
    /^127(?:\.\d{1,3}){3}$/.test(hostname);

  if (
    url.protocol !== 'https:' ||
    isLoopback ||
    url.pathname.replace(/\/+$/, '') !== '/api/v1'
  ) {
    throw new Error('VITE_API_URL must use HTTPS, must not point to localhost, and must end in /api/v1.');
  }
}

export default defineConfig(({ mode }) => {
  if (mode === 'production') {
    const env = loadEnv(mode, '.', 'VITE_');
    validateProductionApiUrl(env.VITE_API_URL);
  }

  return {
    plugins: [react()],
    server: { port: 5173 },
  };
});
