/**
 * P4-01：科学计算专用 Web Worker（遵循 09-API与接口设计.md §4 协议）。
 *
 * 承载高频 N 体辛积分（Velocity Verlet），通过 Float32Array Transferable Objects
 * 零拷贝回传粒子位置，确保主线程渲染稳定 60 FPS。
 */

import {
  createNBodySystem,
  injectRogueStar,
  stepNBody,
  type NBodySystem,
} from './nbody.js';

export type WorkerRequest =
  | {
      v: 1;
      id: number;
      generation: number;
      op: 'nbody.init';
      params: { seeds: Array<{ id: string; name: string; x: number; y: number; z: number }> };
    }
  | {
      v: 1;
      id: number;
      generation: number;
      op: 'nbody.step';
      params: { dtDays: number };
    }
  | {
      v: 1;
      id: number;
      generation: number;
      op: 'nbody.setSunMass';
      params: { scale: number };
    }
  | {
      v: 1;
      id: number;
      generation: number;
      op: 'nbody.injectRogue';
      params: { massSolar: number };
    };

export type WorkerResponse =
  | {
      v: 1;
      id: number;
      generation: number;
      ok: true;
      elapsedDays: number;
      escapedCount: number;
      sunMassScale: number;
      ids: string[];
      positions: Float32Array;
    }
  | {
      v: 1;
      id: number;
      generation: number;
      ok: false;
      code: 'params.invalid' | 'model.unsupported' | 'worker.failed';
    };

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
};

let sys: NBodySystem | null = null;
let lastEscaped = 0;

function replySnapshot(id: number, generation: number) {
  if (!sys) {
    workerScope.postMessage({ v: 1, id, generation, ok: false, code: 'params.invalid' });
    return;
  }
  const ids = sys.particles.map((p) => p.id);
  const positions = new Float32Array(sys.particles.length * 3);
  for (let i = 0; i < sys.particles.length; i++) {
    const p = sys.particles[i]!;
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;
  }
  const msg: WorkerResponse = {
    v: 1,
    id,
    generation,
    ok: true,
    elapsedDays: sys.elapsedDays,
    escapedCount: lastEscaped,
    sunMassScale: sys.sunMassScale,
    ids,
    positions,
  };
  workerScope.postMessage(msg, [positions.buffer]);
}

workerScope.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  if (!req || req.v !== 1) {
    workerScope.postMessage({ v: 1, id: 0, generation: 0, ok: false, code: 'params.invalid' });
    return;
  }
  try {
    if (req.op === 'nbody.init') {
      sys = createNBodySystem(req.params.seeds);
      lastEscaped = 0;
      replySnapshot(req.id, req.generation);
    } else if (req.op === 'nbody.step') {
      if (!sys) return;
      const res = stepNBody(sys, req.params.dtDays);
      lastEscaped = res.escapedCount;
      replySnapshot(req.id, req.generation);
    } else if (req.op === 'nbody.setSunMass') {
      if (sys) sys.sunMassScale = Math.max(0.2, Math.min(3.0, req.params.scale));
      replySnapshot(req.id, req.generation);
    } else if (req.op === 'nbody.injectRogue') {
      if (sys) injectRogueStar(sys, req.params.massSolar);
      replySnapshot(req.id, req.generation);
    } else {
      workerScope.postMessage({ v: 1, id: (req as { id: number }).id ?? 0, generation: 0, ok: false, code: 'model.unsupported' });
    }
  } catch {
    workerScope.postMessage({ v: 1, id: req.id, generation: req.generation, ok: false, code: 'worker.failed' });
  }
};
