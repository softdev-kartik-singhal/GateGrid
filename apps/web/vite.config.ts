import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    {
      name: 'scanner-shell',
      enforce: 'post',
      generateBundle(_, bundle) {
        const assets = Object.keys(bundle)
          .filter(
            (name) =>
              name.startsWith('assets/') &&
              !name.startsWith('assets/pdf-') &&
              !name.startsWith('assets/Organise-'),
          )
          .map((name) => '/' + name);
        assets.push('/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png');
        const source = readFileSync(new URL('./worker.txt', import.meta.url), 'utf8').replace(
          '__FILES__',
          JSON.stringify(assets),
        );
        const version = createHash('sha256')
          .update(source)
          .update(readFileSync(new URL('./index.html', import.meta.url)))
          .digest('hex');
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: source.replace('__VERSION__', version),
        });
      },
    },
  ],
});
