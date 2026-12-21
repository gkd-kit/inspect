import legacy from '@vitejs/plugin-legacy';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import tailwindcss from '@tailwindcss/vite';
import data from 'unplugin-data/vite';
import { defineConfig } from 'vite';
import { _404Page, mirror, svgMinify } from './plugins';

const chromeVersion = 119;
const host = '127.0.0.1';
const port = 8444;

export default defineConfig(() => {
  return {
    worker: {
      format: `es` as const,
    },
    resolve: {
      tsconfigPaths: true,
    },
    plugins: [
      svgMinify(),
      vue(),
      vueJsx(),
      tailwindcss(),
      data(),
      legacy({
        renderLegacyChunks: false,
        modernPolyfills: true,
        modernTargets: `chrome>=${chromeVersion}`,
      }),
      mirror(),
      _404Page(),
    ],
    server: {
      host,
      port,
    },
    preview: {
      host,
      port,
    },
    build: {
      rolldownOptions: {
        input: { index: 'index.html', connect: 'src/app/connect.ts' },
        output: {
          entryFileNames: (chunk) =>
            chunk.name === 'connect' ? 'connect.js' : 'assets/[name]-[hash].js',
        },
      },
      sourcemap: true,
      chunkSizeWarningLimit: Number.MAX_SAFE_INTEGER,
    },
  };
});
