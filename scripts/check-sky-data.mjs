import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'content/sky-assets.json'), 'utf8'));
const allowedLicenses = /^(BSD-3-Clause|CC0-1\.0)/;
const registered = new Set();
const failures = [];

for (const asset of manifest.assets) {
  const path = join(root, asset.path);
  registered.add(asset.path);
  if (!allowedLicenses.test(asset.license)) failures.push(`${asset.path}: 未确认的许可证 ${asset.license}`);
  if (!asset.attribution || !asset.modifications) failures.push(`${asset.path}: 缺少出处或修改说明`);
  if (!asset.sha256) continue;
  const bytes = readFileSync(path);
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== asset.sha256) failures.push(`${asset.path}: SHA-256 不匹配`);
}

for (const directory of ['src/vendor', 'src/data/sky']) {
  for (const file of readdirSync(join(root, directory))) {
    const relative = `${directory}/${file}`;
    if (!registered.has(relative)) failures.push(`${relative}: 未登记到 content/sky-assets.json`);
  }
}

function readJson(relative) {
  return JSON.parse(readFileSync(join(root, relative), 'utf8'));
}

const stars = readJson('src/data/sky/stars.6.json');
const starIds = new Set();
if (stars.type !== 'FeatureCollection' || stars.features.length !== 5044) failures.push('星表必须保留上游 5044 颗恒星');
for (const star of stars.features) {
  const id = String(star.id);
  if (starIds.has(id)) failures.push(`重复 HIP 编号: ${id}`);
  starIds.add(id);
  const [lon, lat] = star.geometry.coordinates;
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) {
    failures.push(`恒星坐标越界: ${id}`);
  }
  if (!Number.isFinite(star.properties.mag) || star.properties.mag < -2 || star.properties.mag > 7) {
    failures.push(`恒星视星等越界: ${id}`);
  }
}

const names = readJson('src/data/sky/starnames.json');
const brightIds = new Set(stars.features.filter((star) => star.properties.mag <= 3.5).map((star) => String(star.id)));
if (Object.keys(names).length !== brightIds.size) failures.push('星名子集必须与视星等 <= 3.5 的亮星集合一致');
for (const id of Object.keys(names)) {
  if (!brightIds.has(id)) failures.push(`星名包含非亮星条目: ${id}`);
  if (Object.keys(names[id]).some((key) => ['cn', 'zh', 'tw'].includes(key))) failures.push(`星名包含未核验的中文翻译字段: ${id}`);
}

const lines = readJson('src/data/sky/constellations.lines.json');
if (lines.type !== 'FeatureCollection' || lines.features.length !== 89) failures.push('星座连线必须是上游 89 个 Feature');
if (lines.features.some((feature) => feature.geometry.type !== 'MultiLineString')) failures.push('星座连线几何类型异常');

for (const file of ['dsos.bright.json', 'constellations.borders.json']) {
  const empty = readJson(`src/data/sky/${file}`);
  if (empty.type !== 'FeatureCollection' || empty.features.length !== 0) failures.push(`${file}: 未授权数据必须保持为空`);
}
for (const file of ['dsonames.json', 'planets.json']) {
  const empty = readJson(`src/data/sky/${file}`);
  if (Object.keys(empty).length !== 0) failures.push(`${file}: 未授权数据必须保持为空`);
}
const milkyWay = readJson('src/data/sky/mw.json');
if (!milkyWay.features.length || milkyWay.features.some((feature) => feature.properties.schematic !== true)) {
  failures.push('银河带必须全部明确标记为示意数据');
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`sky data OK: ${stars.features.length} stars, ${Object.keys(names).length} names, ${lines.features.length} constellations`);
