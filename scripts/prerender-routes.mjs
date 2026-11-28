import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const root = resolve('dist');
const source = await readFile(resolve(root, 'index.html'), 'utf8');
const routes = [
  ['lab/earth', '../../'],
  ['lab/moon', '../../'],
  ['lab/orbits', '../../'],
  ['lab/cosmic', '../../'],
  ['sky', '../'],
  ['atlas', '../'],
  ['search', '../'],
];

for (const [route, prefix] of routes) {
  const target = resolve(root, route, 'index.html');
  await mkdir(dirname(target), { recursive: true });
  const html = source
    .replaceAll('"./assets/', `"${prefix}assets/`)
    .replaceAll('"./manifest.webmanifest"', `"${prefix}manifest.webmanifest"`)
    .replaceAll('"./icon.svg"', `"${prefix}icon.svg"`);
  await writeFile(target, html);
}

// GitHub Pages 静态托管：禁用 Jekyll 处理并生成 SPA 回退 404.html
await writeFile(resolve(root, '.nojekyll'), '');
await writeFile(resolve(root, '404.html'), source);
