/**
 * P4-01：science.worker 主线程客户端封装。
 * 遵循 09 章 §4 协议（generation 丢弃过期帧 + Transferable Float32Array）；
 * 若浏览器不支持 Module Worker，自动静默回退至主线程同步积分。
 */

import {
  createNBodySystem,
  injectRogueStar,
  stepNBody,
  type NBodySystem,
} from './nbody.js';
import type { WorkerRequest, WorkerResponse } from './science.worker.js';

export interface NBodySnapshot {
  elapsedDays: number;
  escapedCount: number;
  sunMassScale: number;
  ids: string[];
  positions: Float32Array;
}

export interface ScienceWorkerClient {
  isWorkerBacked(): boolean;
  initNBody(seeds: Array<{ id: string; name: string; x: number; y: number; z: number }>): void;
  stepNBody(dtDays: number): void;
  setSunMass(scale: number): void;
  injectRogue(massSolar?: number): void;
  latestSnapshot(): NBodySnapshot | null;
  stop(): void;
  dispose(): void;
}

export function createScienceWorkerClient(): ScienceWorkerClient {
  let worker: Worker | null = null;
  let workerOk = false;
  try {
    worker = new Worker(new URL('./science.worker.ts', import.meta.url), { type: 'module' });
    workerOk = true;
  } catch {
    worker = null;
    workerOk = false;
  }

  let fallbackSys: NBodySystem | null = null;
  let snapshot: NBodySnapshot | null = null;
  let generation = 0;
  let reqId = 0;
  let inFlight = false;

  if (worker) {
    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      inFlight = false;
      const res = ev.data;
      if (!res.ok || res.generation !== generation) return;
      snapshot = {
        elapsedDays: res.elapsedDays,
        escapedCount: res.escapedCount,
        sunMassScale: res.sunMassScale,
        ids: res.ids,
        positions: res.positions,
      };
    };
    worker.onerror = () => {
      workerOk = false;
      inFlight = false;
    };
  }

  function syncFallback(escapedCount = 0) {
    if (!fallbackSys) return;
    const ids = fallbackSys.particles.map((p) => p.id);
    const positions = new Float32Array(fallbackSys.particles.length * 3);
    for (let i = 0; i < fallbackSys.particles.length; i++) {
      const p = fallbackSys.particles[i]!;
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
    }
    snapshot = {
      elapsedDays: fallbackSys.elapsedDays,
      escapedCount,
      sunMassScale: fallbackSys.sunMassScale,
      ids,
      positions,
    };
  }

  function send(msg: WorkerRequest) {
    if (worker && workerOk) {
      inFlight = true;
      worker.postMessage(msg);
    }
  }

  return {
    isWorkerBacked: () => workerOk,
    initNBody(seeds) {
      generation++;
      snapshot = null;
      inFlight = false;
      if (worker && workerOk) {
        send({ v: 1, id: ++reqId, generation, op: 'nbody.init', params: { seeds } });
      } else {
        fallbackSys = createNBodySystem(seeds);
        syncFallback(0);
      }
    },
    stepNBody(dtDays) {
      if (worker && workerOk) {
        if (inFlight) return; // 按帧合并，避免积压队列
        send({ v: 1, id: ++reqId, generation, op: 'nbody.step', params: { dtDays } });
      } else if (fallbackSys) {
        const res = stepNBody(fallbackSys, dtDays);
        syncFallback(res.escapedCount);
      }
    },
    setSunMass(scale) {
      if (worker && workerOk) {
        send({ v: 1, id: ++reqId, generation, op: 'nbody.setSunMass', params: { scale } });
      } else if (fallbackSys) {
        fallbackSys.sunMassScale = Math.max(0.2, Math.min(3.0, scale));
      }
    },
    injectRogue(massSolar = 1.5) {
      if (worker && workerOk) {
        send({ v: 1, id: ++reqId, generation, op: 'nbody.injectRogue', params: { massSolar } });
      } else if (fallbackSys) {
        injectRogueStar(fallbackSys, massSolar);
      }
    },
    latestSnapshot: () => snapshot,
    stop() {
      generation++;
      snapshot = null;
      fallbackSys = null;
      inFlight = false;
    },
    dispose() {
      generation++;
      worker?.terminate();
      worker = null;
      fallbackSys = null;
      snapshot = null;
    },
  };
}
