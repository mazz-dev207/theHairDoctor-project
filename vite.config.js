import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import optimizePhotos from './scripts/optimize-photos.js';
import appIcons from './scripts/app-icons.js';

const previewHost = process.env.HAIRDOCTOR_PREVIEW_HOST;
const allowedHosts = previewHost ? [previewHost] : [];
const apiPort = process.env.HAIRDOCTOR_API_PORT || '3001';
const proxy = {
  '/api': { target: 'http://127.0.0.1:' + apiPort, changeOrigin: true },
};

export default defineConfig({
  plugins: [react(), optimizePhotos(), appIcons()],
  server: { allowedHosts, proxy },
  preview: { allowedHosts, proxy },
});
