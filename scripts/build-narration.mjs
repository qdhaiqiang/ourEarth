#!/usr/bin/env node
/**
 * 旁白构建：content/narration/*.json → 逐句 WAV + 时长快照（public/assets/narration/…）
 *
 * 全程离线：调用本机 .tts-venv/bin/piper 与 .tts-models 下的音色，不需要任何 API key，
 * 也不会发起网络请求（g2pW 资源由本脚本预检，缺失时直接报错而不是偷偷下载）。
 * 逐句时长取自 PCM 字节数（sample_rate × 2 字节/秒），不依赖 ffprobe 猜边界。
 * 快照里带上模型 md5，保证「听到的声音」和「登记过的音色」是同一个。
 */

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PIPER = join(ROOT, '.tts-venv/bin/piper');
const PYTHON = join(ROOT, '.tts-venv/bin/python');
const MODEL_DIR = join(ROOT, '.tts-models');
/** 句间停顿：由快照记账，不写进音频，播放器按 startS 排程即可 */
const GAP_S = 0.35;

const specArg = process.argv[2] || 'content/narration/earth-seasons.json';
const specPath = resolve(ROOT, specArg);

function fail(msg, hint) {
  console.error(`[narration] ${msg}`);
  if (hint) console.error(`[narration]   ${hint}`);
  process.exit(1);
}

function md5(buf) {
  return createHash('md5').update(buf).digest('hex');
}

function wav(pcm, sampleRate) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write('WAVE', 8);
  head.write('fmt ', 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(sampleRate, 24);
  head.writeUInt32LE(sampleRate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

function assertWav(path, pcmLen, sampleRate) {
  const buf = readFileSync(path);
  const ok = buf.length === pcmLen + 44
    && buf.toString('ascii', 0, 4) === 'RIFF'
    && buf.readUInt32LE(4) === 36 + pcmLen
    && buf.toString('ascii', 36, 40) === 'data'
    && buf.readUInt32LE(40) === pcmLen
    && buf.readUInt32LE(24) === sampleRate;
  if (!ok) fail(`WAV 头校验不通过：${path}`);
}

if (!existsSync(specPath)) fail(`找不到讲解脚本：${specPath}`);
if (!existsSync(PIPER)) {
  fail('缺少本机 TTS 运行环境 .tts-venv', '创建方式见 AGENT.md：python3.12 -m venv .tts-venv && .tts-venv/bin/pip install piper-tts unicode-rbnf');
}

const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const modelPath = join(MODEL_DIR, `${spec.voice}.onnx`);
const configPath = join(MODEL_DIR, `${spec.voice}.onnx.json`);
if (!existsSync(modelPath) || !existsSync(configPath)) {
  fail(`缺少音色文件：${modelPath}`, '从 rhasspy/piper-voices 取模型与 .onnx.json，放到 .tts-models/ 下');
}
if (!existsSync(join(MODEL_DIR, 'g2pW/g2pw.onnx'))) {
  fail('缺少中文音素模型 .tts-models/g2pW/g2pw.onnx', 'piper 的中文音色依赖 g2pW，需预先放置（本脚本不联网下载）');
}

const modelBuf = readFileSync(modelPath);
if (spec.voiceSource?.modelMd5 && md5(modelBuf) !== spec.voiceSource.modelMd5) {
  fail(`音色 md5 与登记值不符：${spec.voice} ${md5(modelBuf)} ≠ ${spec.voiceSource.modelMd5}`, '若确已升级音色，需同步更新脚本与 THIRD_PARTY_NOTICES.md 的许可登记');
}

const config = JSON.parse(readFileSync(configPath, 'utf8'));
const sampleRate = config?.audio?.sample_rate;
const sampleWidth = config?.audio?.sample_width ?? 2;
if (!sampleRate || sampleWidth !== 2) fail(`模型配置音频参数异常：${JSON.stringify(config?.audio)}`);

const unitKey = spec.id.replace(/^narr\./, '');
const outDir = join(ROOT, 'public/assets/narration', unitKey);
mkdirSync(outDir, { recursive: true });
for (const stale of readdirSync(outDir)) {
  if (/^line-\d+\.wav$/.test(stale) || stale === `${unitKey}.build.json`) rmSync(join(outDir, stale));
}

const lines = [];
let cursor = 0;

// 单进程加载一次 Piper + g2pW 模型，批量合成全部句子（比逐句拉起子进程快 ~8x）
const pyScript = [
  'import json, os, sys',
  'from piper import PiperVoice',
  'model_path, config_path, model_dir, out_dir = sys.argv[1:5]',
  'payload = json.loads(sys.stdin.read())',
  'voice = PiperVoice.load(model_path, config_path=config_path, download_dir=model_dir)',
  'for item in payload:',
  '  pcm = b"".join(c.audio_int16_bytes for c in voice.synthesize(item["text"]))',
  '  with open(os.path.join(out_dir, f".raw-{item[\'i\']:02d}.pcm"), "wb") as f:',
  '    f.write(pcm)',
].join('\n');

const batchRes = spawnSync(PYTHON, ['-c', pyScript, modelPath, configPath, MODEL_DIR, outDir], {
  cwd: MODEL_DIR,
  input: Buffer.from(JSON.stringify(spec.lines.map((l) => ({ i: l.i, text: l.text }))), 'utf8'),
  encoding: 'utf8',
  maxBuffer: 16 * 1024 * 1024,
});
if (batchRes.status !== 0) {
  console.error(batchRes.stderr || '');
  fail(`Piper 批量合成失败（exit ${batchRes.status}）`);
}

for (const line of spec.lines) {
  const rawPath = join(outDir, `.raw-${String(line.i).padStart(2, '0')}.pcm`);
  const pcm = readFileSync(rawPath);
  rmSync(rawPath);
  // 16-bit 单声道：秒数 = 字节数 /(采样率 × 2)，不是「采样数 ÷ 采样率」的别名
  const durationS = Number((pcm.length / (sampleRate * sampleWidth)).toFixed(3));
  if (durationS < 0.3) fail(`第 ${line.i} 句音频过短（${durationS}s），疑似音素化为空：${line.text}`);
  const file = `line-${String(line.i).padStart(2, '0')}.wav`;
  writeFileSync(join(outDir, file), wav(pcm, sampleRate));
  assertWav(join(outDir, file), pcm.length, sampleRate);
  lines.push({
    i: line.i,
    file,
    text: line.text,
    emphasis: line.emphasis ?? null,
    highlights: line.highlights ?? [],
    startS: Number(cursor.toFixed(3)),
    durationS,
    endS: Number((cursor + durationS).toFixed(3)),
    md5: md5(pcm),
  });
  cursor += durationS + GAP_S;
}

const snapshot = {
  schemaVersion: 1,
  id: spec.id,
  unitId: spec.unitId,
  title: spec.title,
  language: spec.language,
  voice: spec.voice,
  engine: spec.engine,
  voiceSource: spec.voiceSource,
  facts: spec.facts,
  sampleRate,
  gapS: GAP_S,
  totalDurationS: Number((cursor - GAP_S).toFixed(3)),
  lines,
};
writeFileSync(join(outDir, `${unitKey}.build.json`), `${JSON.stringify(snapshot, null, 2)}\n`);

console.log(`[narration] ${spec.id} → ${lines.length} 句 / ${(snapshot.totalDurationS / 60).toFixed(1)} 分钟`);
for (const l of lines) console.log(`  ${String(l.i).padStart(2, '0')}  ${l.startS.toFixed(2).padStart(6)}s  ${l.durationS.toFixed(2)}s  ${l.text}`);
console.log(`[narration] 快照：public/assets/narration/${unitKey}/${unitKey}.build.json`);
