import { defineConfig, type Plugin } from 'vite';
import stars from './src/data/sky/stars.6.json';
import starNames from './src/data/sky/starnames.json';
import constellationLines from './src/data/sky/constellations.lines.json';
import constellations from './src/data/sky/constellations.json';
import constellationBorders from './src/data/sky/constellations.borders.json';
import deepSkyObjects from './src/data/sky/dsos.bright.json';
import deepSkyNames from './src/data/sky/dsonames.json';
import planets from './src/data/sky/planets.json';
import milkyWay from './src/data/sky/mw.json';

const skyData: Record<string, unknown> = {
  'stars.6.json': stars,
  'starnames.json': starNames,
  'constellations.lines.json': constellationLines,
  'constellations.json': constellations,
  'constellations.borders.json': constellationBorders,
  'dsos.bright.json': deepSkyObjects,
  'dsonames.json': deepSkyNames,
  'planets.json': planets,
  'mw.json': milkyWay,
};

const skyDataAssets: Plugin = {
  name: 'sky-data-assets',
  generateBundle() {
    for (const [file, data] of Object.entries(skyData)) {
      this.emitFile({
        type: 'asset',
        fileName: `assets/data/sky/${file}`,
        source: JSON.stringify(data),
      });
    }
  },
};

export default defineConfig({
  // 运行时零外联：three 与所有资源一律本地打包，不引用任何 CDN。
  base: './',
  plugins: [skyDataAssets],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          science: [
            'src/science/time.ts',
            'src/science/orbits.ts',
            'src/science/solarGeometry.ts',
            'src/science/lunar.ts',
            'src/science/satellites.ts',
            'src/science/cosmic.ts',
            'src/science/models.ts',
          ],
        },
      },
    },
  },
  server: { port: 5173, strictPort: true },
});
