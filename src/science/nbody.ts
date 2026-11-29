/**
 * P3-02：实时牛顿引力 N 体沙盒积分器（Velocity Verlet 辛积分，零 DOM / Three.js 依赖）。
 *
 * 单位制：距离 AU、时间 地球日（day）、质量 太阳质量（M☉）。
 * 引力常数 G = k² ≈ 0.0002959122082855911 AU³ / (M☉ · day²)。
 */

export const G_AU_DAY = 0.0002959122082855911;

export interface NBodyParticle {
  id: string;
  name: string;
  massSolar: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  escaped: boolean;
}

export interface NBodySystem {
  particles: NBodyParticle[];
  elapsedDays: number;
  sunMassScale: number;
  rogueActive: boolean;
}

/** 典型天体质量（太阳质量单位） */
export const BODY_MASS_SOLAR: Record<string, number> = {
  sun: 1.0,
  mercury: 1.66e-7,
  venus: 2.45e-6,
  earth: 3.003e-6,
  mars: 3.23e-7,
  jupiter: 9.546e-4,
  saturn: 2.858e-4,
  uranus: 4.366e-5,
  neptune: 5.15e-5,
  pluto: 6.58e-9,
};

export function createNBodySystem(
  seeds: Array<{ id: string; name: string; x: number; y: number; z: number }>,
): NBodySystem {
  const particles: NBodyParticle[] = seeds.map((s) => {
    const r = Math.hypot(s.x, s.y, s.z);
    if (s.id === 'sun' || r < 1e-4) {
      return { id: s.id, name: s.name, massSolar: 1.0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, escaped: false };
    }
    // 圆形开普勒初速 v = sqrt(G * M_sun / r)，沿黄道逆时针切向 (-y/r, x/r, 0)
    const vCirc = Math.sqrt(G_AU_DAY / r);
    const rxy = Math.max(1e-4, Math.hypot(s.x, s.y));
    return {
      id: s.id,
      name: s.name,
      massSolar: BODY_MASS_SOLAR[s.id] ?? 1e-7,
      x: s.x,
      y: s.y,
      z: s.z,
      vx: (-s.y / rxy) * vCirc,
      vy: (s.x / rxy) * vCirc,
      vz: 0,
      escaped: false,
    };
  });
  return {
    particles,
    elapsedDays: 0,
    sunMassScale: 1.0,
    rogueActive: false,
  };
}

export function injectRogueStar(sys: NBodySystem, massSolar = 1.4): void {
  // 移除旧流浪恒星
  sys.particles = sys.particles.filter((p) => p.id !== 'rogue');
  // 从 (-9 AU, -4 AU) 高速斜穿内太阳系
  sys.particles.push({
    id: 'rogue',
    name: '流浪恒星',
    massSolar,
    x: -8.5,
    y: -3.2,
    z: 0.4,
    vx: 0.022,  // ~38 km/s
    vy: 0.011,
    vz: -0.001,
    escaped: false,
  });
  sys.rogueActive = true;
}

function computeAccelerations(
  particles: NBodyParticle[],
  sunMassScale: number,
  ax: Float64Array,
  ay: Float64Array,
  az: Float64Array,
): void {
  const n = particles.length;
  const SOFT2 = 0.025 * 0.025; // 数值软化防止奇点爆炸
  ax.fill(0);
  ay.fill(0);
  az.fill(0);
  for (let i = 0; i < n; i++) {
    const pi = particles[i]!;
    const mi = pi.id === 'sun' ? pi.massSolar * sunMassScale : pi.massSolar;
    for (let j = i + 1; j < n; j++) {
      const pj = particles[j]!;
      const mj = pj.id === 'sun' ? pj.massSolar * sunMassScale : pj.massSolar;
      const dx = pj.x - pi.x;
      const dy = pj.y - pi.y;
      const dz = pj.z - pi.z;
      const r2 = dx * dx + dy * dy + dz * dz + SOFT2;
      const invR3 = G_AU_DAY / (r2 * Math.sqrt(r2));
      ax[i]! += dx * invR3 * mj;
      ay[i]! += dy * invR3 * mj;
      az[i]! += dz * invR3 * mj;
      ax[j]! -= dx * invR3 * mi;
      ay[j]! -= dy * invR3 * mi;
      az[j]! -= dz * invR3 * mi;
    }
  }
}

/** 推进 N 体系统 dtDays（自动细分小步长保证数值稳定） */
export function stepNBody(sys: NBodySystem, dtDays: number): { escapedCount: number } {
  const substeps = 6;
  const h = dtDays / substeps;
  const n = sys.particles.length;
  const ax0 = new Float64Array(n);
  const ay0 = new Float64Array(n);
  const az0 = new Float64Array(n);
  const ax1 = new Float64Array(n);
  const ay1 = new Float64Array(n);
  const az1 = new Float64Array(n);

  for (let s = 0; s < substeps; s++) {
    computeAccelerations(sys.particles, sys.sunMassScale, ax0, ay0, az0);
    for (let i = 0; i < n; i++) {
      const p = sys.particles[i]!;
      p.x += p.vx * h + 0.5 * ax0[i]! * h * h;
      p.y += p.vy * h + 0.5 * ay0[i]! * h * h;
      p.z += p.vz * h + 0.5 * az0[i]! * h * h;
    }
    computeAccelerations(sys.particles, sys.sunMassScale, ax1, ay1, az1);
    for (let i = 0; i < n; i++) {
      const p = sys.particles[i]!;
      p.vx += 0.5 * (ax0[i]! + ax1[i]!) * h;
      p.vy += 0.5 * (ay0[i]! + ay1[i]!) * h;
      p.vz += 0.5 * (az0[i]! + az1[i]!) * h;
    }
  }
  sys.elapsedDays += dtDays;

  // 统计相对太阳比机械能 E = v²/2 - GM/r > 0 的逃逸行星数
  const sun = sys.particles.find((p) => p.id === 'sun');
  let escapedCount = 0;
  if (sun) {
    const muSun = G_AU_DAY * sun.massSolar * sys.sunMassScale;
    for (const p of sys.particles) {
      if (p.id === 'sun' || p.id === 'rogue') continue;
      const r = Math.max(0.05, Math.hypot(p.x - sun.x, p.y - sun.y, p.z - sun.z));
      const v2 = (p.vx - sun.vx) ** 2 + (p.vy - sun.vy) ** 2 + (p.vz - sun.vz) ** 2;
      p.escaped = 0.5 * v2 - muSun / r > 0;
      if (p.escaped) escapedCount++;
    }
  }
  return { escapedCount };
}
