import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The React dev server runs on :5173 and forwards /api/* to the Express API on :8080,
// so the browser talks to one origin and no CORS setup is needed.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.API_URL || 'http://localhost:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
