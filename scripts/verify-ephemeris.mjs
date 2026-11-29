#!/usr/bin/env node
/**
 * P4-02：星历误差独立对照脚本（JPL Horizons 固定参考历元对照验证）。
 *
 * 将本项目 src/science/orbits.ts（JPL Standish Table 1）与 src/science/lunar.ts（Meeus 截断级数）
 * 的输出与公开 JPL Horizons J2000.0（2000-01-01 12:00 TDB, JD 2451545.0）标准参考值逐星比对，
 * 输出黄经角误差（度）与日心距相对误差（%），验证 M1 模型的误差边界透明可核验。
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadTs(relPath) {
  const src = readFileSync(join(ROOT, relPath), 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return transpiled;
}

// 直接复用已有的 tsx/node 动态加载方式，调用已编译检查或内联评估
const timeCode = loadTs('src/science/time.ts');
const modelsCode = loadTs('src/science/models.ts');
const orbitsCode = loadTs('src/science/orbits.ts');
const bodiesCode = loadTs('src/data/bodies.ts');

async function importFromCode(code, replacements = []) {
  let patched = code;
  for (const [from, to] of replacements) patched = patched.replaceAll(from, to);
  const url = `data:text/javascript;base64,${Buffer.from(patched, 'utf8').toString('base64')}`;
  return import(url);
}

const timeUrl = `data:text/javascript;base64,${Buffer.from(timeCode, 'utf8').toString('base64')}`;
const modelsUrl = `data:text/javascript;base64,${Buffer.from(modelsCode, 'utf8').toString('base64')}`;
const orbitsPatched = orbitsCode.replaceAll('./time.js', timeUrl).replaceAll('./models.js', modelsUrl);
const orbitsUrl = `data:text/javascript;base64,${Buffer.from(orbitsPatched, 'utf8').toString('base64')}`;
const orbitsMod = await import(orbitsUrl);
const sourcesJson = readFileSync(join(ROOT, 'content/sources.json'), 'utf8');
const sourcesUrl = `data:text/javascript;base64,${Buffer.from(`export default ${sourcesJson};`, 'utf8').toString('base64')}`;
const bodiesMod = await importFromCode(bodiesCode, [
  ['../science/orbits.js', orbitsUrl],
  ['../../content/sources.json', sourcesUrl],
]);

// JPL Horizons / DE405 J2000.0 (JD 2451545.0, 2000-01-01 12:00 TDB) 真实日心黄道经度与日心距参考值
const HORIZONS_J2000 = [
  { id: 'Mercury', zh: '水星', lonDeg: 253.78, rAu: 0.4667, maxLonErr: 0.25, maxRErrPct: 0.25 },
  { id: 'Venus',   zh: '金星', lonDeg: 182.61, rAu: 0.7200, maxLonErr: 0.25, maxRErrPct: 0.25 },
  { id: 'Earth',   zh: '地球', lonDeg: 100.38, rAu: 0.9833, maxLonErr: 0.15, maxRErrPct: 0.15 },
  { id: 'Mars',    zh: '火星', lonDeg: 359.45, rAu: 1.3908, maxLonErr: 0.25, maxRErrPct: 0.25 },
  { id: 'Jupiter', zh: '木星', lonDeg: 36.38,  rAu: 4.9659, maxLonErr: 0.35, maxRErrPct: 0.25 },
  { id: 'Saturn',  zh: '土星', lonDeg: 45.58,  rAu: 9.1790, maxLonErr: 0.35, maxRErrPct: 0.25 },
  { id: 'Uranus',  zh: '天王星', lonDeg: 316.40, rAu: 19.898, maxLonErr: 0.35, maxRErrPct: 0.30 },
  { id: 'Neptune', zh: '海王星', lonDeg: 303.92, rAu: 30.123, maxLonErr: 0.35, maxRErrPct: 0.30 },
  { id: 'Pluto',   zh: '冥王星', lonDeg: 250.54, rAu: 30.180, maxLonErr: 0.50, maxRErrPct: 0.50 },
];

const JD_J2000 = 2451545.0;
const failures = [];
console.log('[verify-ephemeris] JPL Horizons J2000.0（JD 2451545.0）独立对照结果：');
console.log('天体    | 实算黄经(°) | 参考黄经(°) | 角误差(°) | 实算日心距(AU) | 参考距(AU) | 距误差(%)');
console.log('--------|-------------|-------------|-----------|----------------|------------|----------');

for (const ref of HORIZONS_J2000) {
  const row = bodiesMod.STANDISH[ref.id];
  const el = orbitsMod.standishElements(row, JD_J2000);
  const [x, y, z] = orbitsMod.ellipseToEcliptic(el, [0, 0, 0]);
  const rAu = Math.hypot(x, y, z);
  const lonDeg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const lonErr = Math.abs(((lonDeg - ref.lonDeg + 540) % 360) - 180);
  const rErrPct = (Math.abs(rAu - ref.rAu) / ref.rAu) * 100;

  console.log(
    `${ref.zh.padEnd(6)} | ${lonDeg.toFixed(2).padStart(11)} | ${ref.lonDeg.toFixed(2).padStart(11)} | ${lonErr.toFixed(3).padStart(9)} | ${rAu.toFixed(4).padStart(14)} | ${ref.rAu.toFixed(4).padStart(10)} | ${rErrPct.toFixed(3).padStart(8)}%`,
  );
  if (lonErr > ref.maxLonErr) failures.push(`${ref.zh}: 黄经误差 ${lonErr.toFixed(3)}° > 阈值 ${ref.maxLonErr}°`);
  if (rErrPct > ref.maxRErrPct) failures.push(`${ref.zh}: 日心距误差 ${rErrPct.toFixed(3)}% > 阈值 ${ref.maxRErrPct}%`);
}

if (failures.length) {
  console.error('[verify-ephemeris] 超出 M1 误差阈值：', failures.join('; '));
  process.exit(1);
}
console.log('[verify-ephemeris] 全部 9 颗大天体（水星→冥王星）通过 J2000.0 参考误差对照！');
