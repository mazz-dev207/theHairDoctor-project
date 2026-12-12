import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const previewHost = process.env.HAIRDOCTOR_PREVIEW_HOST;
const allowedHosts = previewHost ? [previewHost] : [];
const apiPort = process.env.HAIRDOCTOR_API_PORT || '3001';
const proxy = {
  '/api': { target: 'http://127.0.0.1:' + apiPort, changeOrigin: true },
};

export default defineConfig({
  plugins: [react()],
  server: { allowedHosts, proxy },
  preview: { allowedHosts, proxy },
});
