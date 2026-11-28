#!/usr/bin/env node
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const sources = JSON.parse(readFileSync(resolve(root, 'content/sources.json'), 'utf8'));
const golden = JSON.parse(readFileSync(resolve(root, 'content/science-golden.json'), 'utf8'));
const sourceIds = new Set(sources.sources.map((source) => source.id));
const result = await build({
  stdin: {
    contents: `
      export * from './src/science/time.ts';
      export * from './src/science/orbits.ts';
      export * from './src/science/solarGeometry.ts';
      export * from './src/science/lunar.ts';
      export * from './src/science/satellites.ts';
      export * from './src/science/cosmic.ts';
      export * from './src/science/geography.ts';
      export * from './src/science/transfer.ts';
      export * from './src/science/gravity.ts';
      export * from './src/science/models.ts';
      export { STANDISH } from './src/data/bodies.ts';
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const science = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

function fail(message) {
  throw new Error(message);
}

function close(actual, expected, tolerance, label) {
  if (typeof expected === 'number') {
    if (typeof actual !== 'number' || !Number.isFinite(actual) || Math.abs(actual - expected) > tolerance) {
      fail(`${label}: 期望 ${expected} ± ${tolerance}，实际 ${actual}`);
    }
    return;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) fail(`${label}: 数组长度不符`);
    expected.forEach((value, index) => close(actual[index], value, tolerance, `${label}[${index}]`));
    return;
  }
  if (expected && typeof expected === 'object') {
    if (!actual || typeof actual !== 'object') fail(`${label}: 期望对象`);
    for (const [key, value] of Object.entries(expected)) close(actual[key], value, tolerance, `${label}.${key}`);
    return;
  }
  if (actual !== expected) fail(`${label}: 期望 ${expected}，实际 ${actual}`);
}

function atPath(value, path) {
  return path.split('.').reduce((current, key) => current?.[key], value);
}

function evaluateModel(testCase) {
  const input = testCase.input;
  switch (testCase.modelId) {
    case 'time.utc-jd':
      return { jd: science.jdFromDate(new Date(input.iso)) };
    case 'orbit.kepler':
      return { eccentricAnomalyRad: science.solveKepler(input.meanAnomalyRad, input.eccentricity) };
    case 'ephemeris.standish': {
      const position = [0, 0, 0];
      science.ellipseToEcliptic(science.standishElements(science.STANDISH[input.body], input.jd), position);
      return { positionAu: position };
    }
    case 'solar.longitude':
      return { longitudeDeg: science.apparentSolarLongitudeDeg(input.jd) };
    case 'daylight.at-location':
      return { geometry: science.observerSolarGeometry(input.latDeg, input.lonDeg, input.subsolarLonDeg, input.declinationDeg) };
    case 'moon.position':
      return { position: science.moonEclipticPosition(input.jd) };
    case 'moon.phase':
      return { phase: science.moonSunGeometry(input.jd) };
    case 'events.solar-term':
      return { jd: science.findSolarEvent(input.year, input.targetLongitudeDeg) };
    case 'events.moon-phase':
      return { jd: science.findMoonPhase(input.startJd, input.targetElongationDeg) };
    case 'satellite.kepler':
      return { orbit: science.evaluateSatelliteOrbit(input.altitudeKm, input.inclinationDeg) };
    case 'cosmic.hubble':
      return { hubble: science.hubbleRecession(input.distanceMly, input.gravitationallyBound) };
    case 'geo.great-circle':
      return { route: science.greatCircleRoute(input.lat1Deg, input.lon1Deg, input.lat2Deg, input.lon2Deg) };
    case 'transfer.hohmann':
      return { transfer: science.hohmannTransferMetrics(input.r1Au, input.r2Au) };
    case 'planet.gravity':
      return { drop: science.evaluateFreeFall(input.heightMeters, input.gravityMS2) };
    default:
      fail(`没有模型求值器：${testCase.modelId}`);
  }
}

if (golden.schemaVersion !== 1) fail('science-golden.json schemaVersion 应为 1');
const modelIds = new Set();
const coveredModels = new Set();
for (const model of science.SCIENCE_MODELS) {
  if (modelIds.has(model.id)) fail(`模型 ID 重复：${model.id}`);
  modelIds.add(model.id);
  if (!/^\d+\.\d+\.\d+$/.test(model.version)) fail(`${model.id}: 版本号无效`);
  if (!['M0', 'M1', 'M2'].includes(model.level)) fail(`${model.id}: 模型等级无效`);
  if (!(model.validFromJd < model.validToJd)) fail(`${model.id}: 有效历元范围无效`);
  if (!existsSync(resolve(root, model.implementation))) fail(`${model.id}: 实现文件不存在 ${model.implementation}`);
  for (const sourceId of model.sourceIds) {
    if (!sourceIds.has(sourceId)) fail(`${model.id}: 来源未登记 ${sourceId}`);
  }
  if (!model.limitations.trim()) fail(`${model.id}: 缺少模型限制说明`);
}
const caseIds = new Set();
for (const testCase of golden.cases) {
  if (caseIds.has(testCase.id)) fail(`黄金样例 ID 重复：${testCase.id}`);
  caseIds.add(testCase.id);
  if (!modelIds.has(testCase.modelId)) fail(`${testCase.id}: 模型未登记 ${testCase.modelId}`);
  if (!(testCase.tolerance >= 0)) fail(`${testCase.id}: 容差无效`);
  const actual = atPath(evaluateModel(testCase), testCase.path);
  close(actual, testCase.expected, testCase.tolerance, testCase.id);
  coveredModels.add(testCase.modelId);
}
for (const id of modelIds) {
  if (!coveredModels.has(id)) fail(`${id}: 没有黄金样例覆盖`);
}

const eccentricAnomaly = science.solveKepler(1, 0.5);
close(eccentricAnomaly - 0.5 * Math.sin(eccentricAnomaly), 1, 1e-12, '开普勒方程残差');
const moon = science.moonEclipticPosition(2451545);
if (!(moon.distanceKm > 350000 && moon.distanceKm < 410000)) fail('月球距离超出合理范围');
let rejected = false;
try { science.moonEclipticPosition(2500000); } catch { rejected = true; }
if (!rejected) fail('月球模型未拒绝超出有效范围的历元');

console.log(`[check-science] 模型注册 ${science.SCIENCE_MODELS.length} 个 · 黄金样例 ${golden.cases.length} 个`);
console.log('[check-science] 通过：固定样例、方程残差、距离范围、历元边界与来源引用全部一致');
console.log('[check-science] 当前全部为 M1 简化模型；未声明已完成 JPL Horizons 独立对照');
