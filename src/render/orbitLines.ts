/**
 * 轨道线预计算：把「算轨道」与「画轨道」分开，
 * 这样开场编排的 EPHEMERIS 阶段对应真实工作量，渲染层只负责消费结果。
 *
 * 输出的顶点已经过与天体位置相同的径向压缩映射，因此轨道线与天体始终重合。
 */

import { BODIES, STANDISH } from '../data/bodies.js';
import { sampleOrbitPath, standishElements } from '../science/orbits.js';
import { auToUnits } from './scale.js';

export type OrbitLines = Record<string, Float32Array>;

export function buildOrbitLines(jd: number, segments = 320): OrbitLines {
  const out: OrbitLines = {};
  for (const body of BODIES) {
    if (!body.standishKey) continue;
    const el = standishElements(STANDISH[body.standishKey], jd);
    const pts = sampleOrbitPath(el, segments);
    const mapped = new Float32Array(pts.length);
    for (let v = 0; v < pts.length; v += 3) {
      const x = pts[v]!, y = pts[v + 1]!, z = pts[v + 2]!;
      const rAu = Math.sqrt(x * x + y * y + z * z) || 1e-9;
      const k = auToUnits(rAu) / rAu;
      // 黄道 (x,y,z) -> 场景 (x, z, -y)，与 solvePositions 保持一致
      mapped[v] = x * k;
      mapped[v + 1] = z * k;
      mapped[v + 2] = -y * k;
    }
    out[body.id] = mapped;
  }
  return out;
}
