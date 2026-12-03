import { defineConfig } from 'vite';

export default defineConfig({
  server: { host: '0.0.0.0', allowedHosts: true },
  plugins: [{
    name: 'pwogram-beta-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.startsWith('/api/auth')) { const { handleAuthRequest } = await import('./server/auth.js'); await handleAuthRequest(req, res, next); return; }
        if (req.url?.startsWith('/api/')) { const { handleApiRequest } = await import('./server/api.js'); await handleApiRequest(req, res, next); return; }
        next();
      });
    },
  }],
});
