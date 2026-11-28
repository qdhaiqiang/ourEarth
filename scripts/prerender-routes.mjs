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
  await writeFile(target, source.replaceAll('"./assets/', `"${prefix}assets/`));
}
