import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // In development, /api requests go to the API server on port 4000.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
