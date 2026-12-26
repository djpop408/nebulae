import { readFile } from 'node:fs/promises';
import { defineConfig } from 'vite';
import { dialkit } from 'dialkit/vite';

const viewer = new URL('./Pillars.html', import.meta.url);

export default defineConfig({
  server: { host: '127.0.0.1' },
  plugins: [
    dialkit(),
    {
      name: 'pillars-dev-viewer',
      configureServer(server) {
        server.middlewares.use(async (request, response, next) => {
          const pathname = request.url?.split('?')[0];
          if (pathname !== '/' && pathname !== '/Pillars.html') return next();
          try {
            const html = (await readFile(viewer, 'utf8')).replace(
              '</body>',
              '<script type="module" src="/src/tuning.dev.js"></script>\n</body>',
            );
            const page = await server.transformIndexHtml('/Pillars.html', html, request.url);
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.end(page);
          } catch (error) {
            next(error);
          }
        });
      },
    },
  ],
});
