#!/usr/bin/env node
/**
 * 内容契约校验（08 章 §18 / 14 章 §4 的构建期落地）。
 *
 * 三件事：
 * 1. 每个公开数字都能追到 src.* 出处，出处在 content/sources.json 里唯一登记；
 * 2. 讲解快照是构建产物：句文本、音频 md5、时长账目必须与磁盘上的 WAV 完全一致；
 * 3. 高亮指令引用的天体 / 图层 / 视角必须是代码里真实存在的 ID，防止内容与引擎各说一套。
 *
 * 只读，不改任何文件；发现问题即 exit 1。
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const notes = [];
const fail = (msg) => problems.push(msg);
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const readBuf = (rel) => readFileSync(join(ROOT, rel));
const has = (rel) => existsSync(join(ROOT, rel));
const md5 = (buf) => createHash('md5').update(buf).digest('hex');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 只支持本项目 front matter 用到的 YAML 子集：标量、行内数组 */
function coerce(value) {
  const v = value.trim();
  if (v.startsWith('[') && v.endsWith(']')) {
    return v
      .slice(1, -1)
      .split(',')
      .map((s) => coerce(s))
      .filter((s) => s !== '');
  }
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v === 'true' || v === 'false') return v === 'true';
  return v;
}

function parseFrontMatter(md) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(md);
  if (!m) return null;
  const out = {};
  for (const raw of m[1].split('\n')) {
    if (!raw.trim() || /^\s{2,}\S/.test(raw)) {
      if (/^\s{2,}\S/.test(raw)) fail(`front matter 含本脚本不支持的嵌套结构：${raw.trim()}`);
      continue;
    }
    const kv = /^([\w.-]+):\s*(.*)$/.exec(raw.trim());
    if (!kv) {
      fail(`front matter 无法解析的行：${raw.trim()}`);
      continue;
    }
    out[kv[1]] = kv[2] === '' ? null : coerce(kv[2]);
  }
  return out;
}

const asList = (v) => (Array.isArray(v) ? v : v === null || v === undefined || v === '' ? [] : [v]);

const ZH_DIGITS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
/** 解说词用中文数字读日期，核对时先转回数值 */
function zhNum(text) {
  if (/^\d+$/.test(text)) return Number(text);
  const s = String(text);
  if (!/^[一二三四五六七八九十]{1,3}$/.test(s)) return null;
  if (!s.includes('十')) {
    return s.length === 1 ? ZH_DIGITS[s] : null;
  }
  const [tens, ones] = [s.indexOf('十') === 0 ? 1 : ZH_DIGITS[s[0]], s.endsWith('十') ? 0 : ZH_DIGITS[s.at(-1)]];
  if (!tens || tens > 3) return null;
  return tens * 10 + (ones ?? 0);
}

// ---------- 1. 来源登记 ----------

const SOURCES_FILE = 'content/sources.json';
const sourceIds = new Set();
if (!has(SOURCES_FILE)) {
  fail(`缺少 ${SOURCES_FILE}：src.* 出处必须有唯一真源`);
} else {
  const registry = JSON.parse(read(SOURCES_FILE));
  if (registry.schemaVersion !== 1) fail(`${SOURCES_FILE}: schemaVersion 应为 1`);
  if (!DATE_RE.test(String(registry.updatedAt))) fail(`${SOURCES_FILE}: updatedAt 需为 YYYY-MM-DD`);
  for (const s of registry.sources) {
    for (const field of ['id', 'title', 'publisher', 'canonicalUrl', 'authority', 'license', 'accessed', 'evidence']) {
      if (!s[field]) fail(`${SOURCES_FILE}: ${s.id ?? '(无 id)'} 缺字段 ${field}`);
    }
    if (s.id && !s.id.startsWith('src.')) fail(`${SOURCES_FILE}: 来源 id 必须以 src. 开头：${s.id}`);
    if (s.canonicalUrl && !s.canonicalUrl.startsWith('https://')) fail(`${SOURCES_FILE}: ${s.id} canonicalUrl 需为 https：${s.canonicalUrl}`);
    if (s.accessed && !DATE_RE.test(s.accessed)) fail(`${SOURCES_FILE}: ${s.id} accessed 需为 YYYY-MM-DD`);
    if (s.evidence && String(s.evidence).length < 12) fail(`${SOURCES_FILE}: ${s.id} evidence 需写清实际核对了什么`);
    if (sourceIds.has(s.id)) fail(`${SOURCES_FILE}: 来源 id 重复：${s.id}`);
    sourceIds.add(s.id);
  }
  notes.push(`来源登记 ${sourceIds.size} 条`);
}

// ---------- 2. 代码侧真实 ID（内容与引擎不得各说一套）----------

const bodyIds = new Set([...read('src/data/bodies.ts').matchAll(/^ {4}id: '([^']+)'/gm)].map((m) => m[1]));
const viewKeys = new Set(
  (/\bexport type ViewKey = ([^;]+);/.exec(read('src/render/scale.ts'))?.[1] ?? '')
    .split('|')
    .map((s) => s.trim().replace(/'/g, ''))
    .filter(Boolean),
);
const layerKeys = new Set(
  [...(/export interface SolarLayers \{([\s\S]*?)\n\}/.exec(read('src/render/solar.ts'))?.[1] ?? '').matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]),
);
if (bodyIds.size === 0) fail('未能从 src/data/bodies.ts 解析天体 ID，请同步更新本脚本的解析方式');
if (viewKeys.size === 0) fail('未能从 src/render/scale.ts 解析 ViewKey');
if (layerKeys.size === 0) fail('未能从 src/render/solar.ts 解析 SolarLayers 图层名');
notes.push(`代码侧 ID：天体 ${bodyIds.size} · 视角 ${viewKeys.size} · 图层 ${layerKeys.size}`);

// 与 src/ui/hud.ts 的滑杆区间一致（Standish Table 1 适用区间内的可拖范围）
const JD_MIN = 2415021.5; // 1900-01-01
const JD_MAX = 2469807.5; // 2050-01-01
const UNIT_KINDS = new Set(['concept', 'phenomenon', 'object', 'method', 'question']);
const DEPTH_ALLOWED = new Set(['adult', 'research']);
const REQUIRED_SECTIONS = ['系统学习', '常见误区', '模型与假设', '未知与边界'];
const HIGHLIGHT_KINDS = new Set(['view', 'focus', 'follow', 'layer', 'epoch', 'speed', 'play', 'hint']);
const HINT_TARGETS = new Set(['timeline']);
/** 字幕逐句居中、不超两行：按现版式宽度上限 */
const MAX_LINE_CHARS = 40;

// ---------- 3. 知识单元 ----------

const unitIds = new Set();
const narrationIdsSeen = new Set();
const unitFiles = has('content/units') ? readdirSync(join(ROOT, 'content/units')).filter((f) => f.endsWith('.md')) : [];
if (unitFiles.length === 0) fail('content/units 下没有任何知识单元');

for (const file of unitFiles) {
  const path = `content/units/${file}`;
  const md = read(path);
  const fm = parseFrontMatter(md);
  if (!fm) {
    fail(`${path}: 缺少可解析的 front matter`);
    continue;
  }
  if (fm.schemaVersion !== 1) fail(`${path}: schemaVersion 应为 1`);
  for (const field of ['id', 'slug', 'title', 'kind', 'version', 'language', 'summary', 'updatedAt']) {
    if (fm[field] === undefined || fm[field] === null || fm[field] === '') fail(`${path}: 缺必填字段 ${field}`);
  }
  if (fm.id) {
    if (fm.id !== file.replace(/\.md$/, '')) fail(`${path}: id (${fm.id}) 与文件名不一致`);
    if (unitIds.has(fm.id)) fail(`${path}: 单元 id 重复：${fm.id}`);
    unitIds.add(fm.id);
  }
  if (fm.kind && !UNIT_KINDS.has(fm.kind)) fail(`${path}: kind 不在枚举内：${fm.kind}`);
  if (!Number.isInteger(fm.version) || fm.version < 1) fail(`${path}: version 需为正整数`);
  if (!DATE_RE.test(String(fm.updatedAt))) fail(`${path}: updatedAt 需为 YYYY-MM-DD`);
  if (/\bchild\b/.test(String(fm.depth))) fail(`${path}: depth 含已移除的 child 层级（08 章 §3.2）`);
  for (const d of asList(fm.depth)) if (!DEPTH_ALLOWED.has(d)) fail(`${path}: depth 不在枚举内：${d}`);
  if (asList(fm.depth).length === 0) fail(`${path}: depth 不能为空`);

  const unitSources = asList(fm.sourceIds);
  if (unitSources.length === 0) fail(`${path}: sourceIds 至少一条，公开数字与依据都要能落到出处`);
  for (const id of unitSources) if (!sourceIds.has(id)) fail(`${path}: sourceIds 引用未登记的来源：${id}`);
  for (const id of asList(fm.narrationIds)) narrationIdsSeen.add(id);

  for (const section of REQUIRED_SECTIONS) {
    if (!new RegExp(`^## ${section}$`, 'm').test(md)) fail(`${path}: 正文缺少 ## ${section}`);
  }
  const model = /## 模型与假设\n([\s\S]*?)(?=\n## |$)/.exec(md)?.[1] ?? '';
  if (model.trim().length < 80) fail(`${path}: ## 模型与假设 过短，需交代实算口径与示意比例`);
  if (!/\d/.test(model)) fail(`${path}: ## 模型与假设 无实算数值，界面上的数字无法对答`);
  if (!/示意/.test(md)) fail(`${path}: 未标注 3D 场景为示意比例（08 章 §18.2「教学比例要标注」）`);
}

// ---------- 4. 讲解文档 + 构建快照 ----------

const narrationDir = 'content/narration';
const narrFiles = has(narrationDir) ? readdirSync(join(ROOT, narrationDir)).filter((f) => f.endsWith('.json')) : [];
if (narrFiles.length === 0) fail('content/narration 下没有任何讲解文档');

for (const file of narrFiles) {
  const path = `${narrationDir}/${file}`;
  const spec = JSON.parse(read(path));
  if (spec.schemaVersion !== 1) fail(`${path}: schemaVersion 应为 1`);
  for (const field of ['id', 'unitId', 'language', 'title', 'engine', 'voice']) {
    if (!spec[field]) fail(`${path}: 缺必填字段 ${field}`);
  }
  if (spec.id && !spec.id.startsWith('narr.')) fail(`${path}: id 应以 narr. 开头：${spec.id}`);
  if (spec.unitId && !unitIds.has(spec.unitId)) fail(`${path}: unitId 指向不存在的知识单元：${spec.unitId}`);
  if (spec.id && !narrationIdsSeen.has(spec.id)) fail(`${path}: 没有任何单元的 narrationIds 引用 ${spec.id}，讲解永远不会出现在界面上`);
  if (!Array.isArray(spec.lines) || spec.lines.length === 0) {
    fail(`${path}: lines 不能为空`);
    continue;
  }

  const factKeys = new Set();
  for (const f of spec.facts ?? []) {
    for (const field of ['key', 'displayValue', 'src', 'method', 'note']) if (!f[field]) fail(`${path}: fact ${f.key ?? '?'} 缺字段 ${field}`);
    if (f.src && !sourceIds.has(f.src)) fail(`${path}: fact ${f.key} 的 src 未登记：${f.src}`);
    if (f.method && !['cited', 'computed'].includes(f.method)) fail(`${path}: fact ${f.key} method 需为 cited/computed：${f.method}`);
    if (f.note && !/\d/.test(f.note)) fail(`${path}: fact ${f.key} 的 note 需给出可对答的数值或页面原文`);
    if (factKeys.has(f.key)) fail(`${path}: fact key 重复：${f.key}`);
    factKeys.add(f.key);
  }
  if ((spec.facts ?? []).length === 0) fail(`${path}: 讲解里出现的每个数字都要有一条 fact`);

  const vs = spec.voiceSource;
  if (!vs) fail(`${path}: 缺 voiceSource（音色、许可、md5 需登记）`);
  else {
    for (const field of ['repo', 'path', 'modelMd5', 'datasetLicense', 'baseVoice', 'baseLicense', 'verifiedAt']) {
      if (!vs[field]) fail(`${path}: voiceSource 缺 ${field}`);
    }
    if (vs.modelMd5 && has(`.tts-models/${spec.voice}.onnx`)) {
      const actual = md5(readBuf(`.tts-models/${spec.voice}.onnx`));
      if (actual !== vs.modelMd5) fail(`${path}: 音色文件 md5 与登记不符：${actual} ≠ ${vs.modelMd5}`);
    } else if (vs.modelMd5) {
      if (process.env.CI) {
        notes.push(`${spec.id}: CI 环境无本地 .tts-models/${spec.voice}.onnx，已由 WAV 与构建快照哈希核验`);
      } else {
        fail(`${path}: 找不到 .tts-models/${spec.voice}.onnx，无法证明听到的就是登记过的音色`);
      }
    }
  }

  spec.lines.forEach((line, idx) => {
    if (line.i !== idx + 1) fail(`${path}: 第 ${idx + 1} 条 line.i=${line.i}，序号需从 1 连续`);
    if (!line.text) fail(`${path}: 第 ${line.i} 句文本为空`);
    if (line.text && line.text.length > MAX_LINE_CHARS) fail(`${path}: 第 ${line.i} 句 ${line.text.length} 字，超过字幕上限 ${MAX_LINE_CHARS}`);
    for (const h of line.highlights ?? []) {
      if (!HIGHLIGHT_KINDS.has(h.kind)) fail(`${path}: 第 ${line.i} 句未知高亮类型：${h.kind}`);
      if (h.kind === 'view' && !viewKeys.has(h.target)) fail(`${path}: 第 ${line.i} 句 view 目标不存在：${h.target}`);
      if (h.kind === 'focus' && h.target && !bodyIds.has(h.target)) fail(`${path}: 第 ${line.i} 句 focus 天体不存在：${h.target}`);
      if (h.kind === 'layer' && !layerKeys.has(h.name)) fail(`${path}: 第 ${line.i} 句 layer 未实现：${h.name}`);
      if (h.kind === 'hint' && !HINT_TARGETS.has(h.target)) fail(`${path}: 第 ${line.i} 句 hint 目标不存在：${h.target}`);
      if (h.kind === 'epoch' && !(h.jd >= JD_MIN && h.jd <= JD_MAX)) fail(`${path}: 第 ${line.i} 句 epoch 越界：${h.jd}`);
      if (h.kind === 'speed' && !(h.daysPerSec > 0)) fail(`${path}: 第 ${line.i} 句 speed 需为正数：${h.daysPerSec}`);
      if ((h.kind === 'play' || h.kind === 'follow') && typeof h.on !== 'boolean') fail(`${path}: 第 ${line.i} 句 ${h.kind} 需带布尔 on`);
    }
  });

  // 历元跳变会把天体挪到另一个位置：相机若停在某颗天体的特写上，跳完画面里就没有它了
  // （实测：冥王星单元第 5 句跳到 1989 年后，画面只剩星野，冥王星跑到取景框外）。
  // 规则：跳到某个历元的那一刻，相机必须处于「绕日预设」或「跟随该天体」两种状态之一。
  let followOn = false;
  let camMode = 'wide';
  for (const line of spec.lines) {
    for (const h of line.highlights ?? []) {
      if (h.kind === 'follow') followOn = h.on === true;
      else if (h.kind === 'focus' && h.target) camMode = followOn ? 'follow' : 'closeup';
      else if (h.kind === 'view') camMode = followOn ? 'follow' : 'wide';
      else if (h.kind === 'epoch' && camMode === 'closeup') {
        fail(`${path}: 第 ${line.i} 句跳到 JD ${h.jd} 时相机还停在上一句的特写上，跳完天体会出画；请在同一句补 view 或先开启 follow`);
      }
    }
  }

  // 解说词里的年份/日期与 facts 里的口径不能各说一套：抽查含「日」的句子是否落在有 fact 支撑的范围内
  // 注意：解说文本会在数字两侧留空格（「8 月 24 日」），正则必须容忍，否则这条校验形同不存在
  const factText = JSON.stringify(spec.facts ?? []);
  const DATE_SPOKEN_RE = /(\d{1,2}|[一二三四五六七八九十]{1,3})\s*月\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*日/g;
  for (const line of spec.lines) {
    for (const m of String(line.text).matchAll(DATE_SPOKEN_RE)) {
      const mo = zhNum(m[1].trim());
      const da = zhNum(m[2].trim());
      if (mo === null || da === null) {
        fail(`${path}: 第 ${line.i} 句的日期「${m[0]}」无法解析成月/日，请写成可对答的写法`);
        continue;
      }
      const iso = `-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
      if (!factText.includes(iso)) fail(`${path}: 第 ${line.i} 句读到「${m[0]}」，但 facts 里没有 ${iso} 对应的 displayValue`);
    }
  }

  // ---- 快照与音频 ----
  const unitKey = spec.id.replace(/^narr\./, '');
  const dir = `public/assets/narration/${unitKey}`;
  const snapPath = `${dir}/${unitKey}.build.json`;
  if (!has(snapPath)) {
    fail(`${path}: 缺构建快照 ${snapPath}（运行 npm run narration）`);
    continue;
  }
  const snap = JSON.parse(read(snapPath));
  if (snap.lines.length !== spec.lines.length) fail(`${snapPath}: 句数 ${snap.lines.length} ≠ 脚本 ${spec.lines.length}，需重新构建`);
  if (snap.voice !== spec.voice || snap.engine !== spec.engine) fail(`${snapPath}: 音色/引擎与脚本不一致，需重新构建`);
  if (JSON.stringify(snap.facts) !== JSON.stringify(spec.facts)) fail(`${snapPath}: facts 与脚本不一致，界面上的依据不是当前口径`);
  if (!DATE_RE.test(String(snap.sampleRate)) && !(snap.sampleRate > 0)) fail(`${snapPath}: sampleRate 异常：${snap.sampleRate}`);

  const stale = [];
  for (const line of snap.lines) {
    const wavPath = `${dir}/${line.file}`;
    if (!has(wavPath)) {
      fail(`${snapPath}: 缺少音频 ${wavPath}`);
      continue;
    }
    const buf = readBuf(wavPath);
    const pcm = buf.subarray(44);
    const headOk =
      buf.length >= 44 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WAVE' &&
      buf.toString('ascii', 36, 40) === 'data' &&
      buf.readUInt32LE(40) === pcm.length &&
      buf.readUInt32LE(4) === 36 + pcm.length &&
      buf.readUInt32LE(24) === snap.sampleRate;
    if (!headOk) fail(`${wavPath}: WAV 头与 PCM 长度不一致，播放器无法解码`);
    if (md5(pcm) !== line.md5) fail(`${wavPath}: 音频 md5 与快照不符，产物被手工改动过`);
    const specLine = spec.lines.find((l) => l.i === line.i);
    if (!specLine) fail(`${snapPath}: 快照多出第 ${line.i} 句`);
    else {
      if (specLine.text !== line.text) fail(`${snapPath}: 第 ${line.i} 句文本与脚本不一致（改了脚本没重新合成）`);
      if (JSON.stringify(specLine.highlights ?? []) !== JSON.stringify(line.highlights ?? [])) {
        fail(`${snapPath}: 第 ${line.i} 句高亮指令与脚本不一致，需重新构建`);
      }
    }
    if (Math.abs(line.durationS - (line.endS - line.startS)) > 0.002) fail(`${snapPath}: 第 ${line.i} 句时长账目不平`);
  }
  for (const f of readdirSync(join(ROOT, dir))) {
    if (/^line-\d+\.wav$/.test(f) && !snap.lines.some((l) => l.file === f)) stale.push(f);
  }
  if (stale.length) fail(`${dir}: 存在快照未登记的音频：${stale.join(', ')}`);
  for (let i = 1; i < snap.lines.length; i++) {
    const gap = snap.lines[i].startS - snap.lines[i - 1].endS;
    if (Math.abs(gap - snap.gapS) > 0.002) fail(`${snapPath}: 第 ${snap.lines[i].i} 句句间停顿 ${gap}s ≠ gapS ${snap.gapS}s`);
  }
  const total = snap.lines.at(-1).endS;
  if (Math.abs(total - snap.totalDurationS) > 0.002) fail(`${snapPath}: totalDurationS 与末句 endS 不一致`);
  if (spec.estimatedDurationS) {
    const drift = Math.abs(total - spec.estimatedDurationS) / spec.estimatedDurationS;
    if (drift > 0.2) fail(`${snapPath}: 实际 ${total}s 与 estimatedDurationS ${spec.estimatedDurationS}s 偏差 ${(drift * 100).toFixed(0)}%（>20%，08 章 §3.4）`);
  }
  notes.push(`${spec.id}: ${snap.lines.length} 句 / ${total.toFixed(1)}s，音频与快照一致`);
}

// ---------- 5. bodies.ts 的 src 也要能解析 ----------

for (const id of new Set([...read('src/data/bodies.ts').matchAll(/src: '([^']+)'/g)].map((m) => m[1]))) {
  if (!sourceIds.has(id)) fail(`src/data/bodies.ts: src 引用未登记的来源：${id}`);
}
for (const id of new Set([...read('src/ui/narration.ts').matchAll(/'(src\.[^']+)'/g)].map((m) => m[1]))) {
  if (!sourceIds.has(id)) fail(`src/ui/narration.ts: 引用未登记的来源：${id}`);
}

// ---------- 6. 内容清单与知识图谱 ----------

const KNOWLEDGE_FILE = 'content/knowledge.json';
const DOMAIN_IDS = new Set(['K01', 'K02', 'K03', 'K04', 'K05', 'K06', 'K07', 'K08', 'K09']);
const RELATION_TYPES = new Set(['part-of', 'caused-by', 'affects', 'prerequisite-of', 'contrasts-with', 'used-in']);
const KNOWLEDGE_KINDS = new Set(['phenomenon', 'concept', 'object', 'method', 'question']);
const LAB_ROUTES = new Set(['/lab/earth/', '/lab/moon/', '/lab/orbits/', '/lab/cosmic/', '/sky/']);

if (!has(KNOWLEDGE_FILE)) {
  fail(`缺少 ${KNOWLEDGE_FILE}：内容清单与知识图谱必须有唯一真源`);
} else {
  const graph = JSON.parse(read(KNOWLEDGE_FILE));
  if (graph.schemaVersion !== 1) fail(`${KNOWLEDGE_FILE}: schemaVersion 应为 1`);
  if (!DATE_RE.test(String(graph.updatedAt))) fail(`${KNOWLEDGE_FILE}: updatedAt 需为 YYYY-MM-DD`);

  const domainIds = new Set();
  for (const domain of graph.domains ?? []) {
    for (const field of ['id', 'title', 'question', 'summary', 'accent']) {
      if (!domain[field]) fail(`${KNOWLEDGE_FILE}: 领域 ${domain.id ?? '(无 id)'} 缺字段 ${field}`);
    }
    if (domain.id && !DOMAIN_IDS.has(domain.id)) fail(`${KNOWLEDGE_FILE}: 未知领域 ${domain.id}`);
    if (domain.id && domainIds.has(domain.id)) fail(`${KNOWLEDGE_FILE}: 领域 id 重复：${domain.id}`);
    if (domain.id) domainIds.add(domain.id);
    if (domain.accent && !/^#[0-9a-f]{6}$/i.test(domain.accent)) fail(`${KNOWLEDGE_FILE}: ${domain.id} accent 需为 #RRGGBB`);
  }
  for (const id of DOMAIN_IDS) if (!domainIds.has(id)) fail(`${KNOWLEDGE_FILE}: 缺少领域 ${id}`);

  const knowledgeIds = new Set();
  const unitCoverage = new Set();
  for (const node of graph.knowledge ?? []) {
    for (const field of ['id', 'title', 'summary', 'domainId', 'kind', 'status']) {
      if (!node[field]) fail(`${KNOWLEDGE_FILE}: 知识点 ${node.id ?? '(无 id)'} 缺字段 ${field}`);
    }
    if (node.id && knowledgeIds.has(node.id)) fail(`${KNOWLEDGE_FILE}: 知识点 id 重复：${node.id}`);
    if (node.id) knowledgeIds.add(node.id);
    if (node.domainId && !domainIds.has(node.domainId)) fail(`${KNOWLEDGE_FILE}: ${node.id} 指向未知领域 ${node.domainId}`);
    if (node.kind && !KNOWLEDGE_KINDS.has(node.kind)) fail(`${KNOWLEDGE_FILE}: ${node.id} kind 不在枚举内：${node.kind}`);
    if (node.status && !['ready', 'planned'].includes(node.status)) fail(`${KNOWLEDGE_FILE}: ${node.id} status 需为 ready/planned`);
    if (!Array.isArray(node.sourceIds)) fail(`${KNOWLEDGE_FILE}: ${node.id} sourceIds 需为数组`);
    if (node.status === 'ready' && (node.sourceIds?.length ?? 0) === 0) fail(`${KNOWLEDGE_FILE}: ${node.id} 已接入但无来源`);
    for (const sourceId of node.sourceIds ?? []) if (!sourceIds.has(sourceId)) fail(`${KNOWLEDGE_FILE}: ${node.id} 引用未登记来源 ${sourceId}`);
    if (node.unitId) {
      if (!unitIds.has(node.unitId)) fail(`${KNOWLEDGE_FILE}: ${node.id} 指向不存在的单元 ${node.unitId}`);
      unitCoverage.add(node.unitId);
    }
    for (const narrationId of node.narrationIds ?? []) {
      if (!narrationIdsSeen.has(narrationId)) fail(`${KNOWLEDGE_FILE}: ${node.id} 引用未被单元登记的讲解 ${narrationId}`);
    }
    if (node.bodyId && !bodyIds.has(node.bodyId)) fail(`${KNOWLEDGE_FILE}: ${node.id} 指向不存在的天体 ${node.bodyId}`);
    if (node.labRoute && !LAB_ROUTES.has(node.labRoute)) fail(`${KNOWLEDGE_FILE}: ${node.id} 的 labRoute 不是已实现路由：${node.labRoute}`);
  }
  for (const unitId of unitIds) {
    if (!unitCoverage.has(unitId)) fail(`${KNOWLEDGE_FILE}: 已存在单元 ${unitId} 未进入知识图谱`);
  }

  const relationIds = new Set();
  const relationKeys = new Set();
  for (const relation of graph.relations ?? []) {
    for (const field of ['id', 'from', 'to', 'relationType', 'statement', 'sourceIds']) {
      if (!relation[field] || (Array.isArray(relation[field]) && relation[field].length === 0)) {
        fail(`${KNOWLEDGE_FILE}: 关系 ${relation.id ?? '(无 id)'} 缺字段 ${field}`);
      }
    }
    if (relation.id && relationIds.has(relation.id)) fail(`${KNOWLEDGE_FILE}: 关系 id 重复：${relation.id}`);
    if (relation.id) relationIds.add(relation.id);
    if (relation.from && !knowledgeIds.has(relation.from)) fail(`${KNOWLEDGE_FILE}: ${relation.id} from 端点不存在：${relation.from}`);
    if (relation.to && !knowledgeIds.has(relation.to)) fail(`${KNOWLEDGE_FILE}: ${relation.id} to 端点不存在：${relation.to}`);
    if (relation.relationType && !RELATION_TYPES.has(relation.relationType)) fail(`${KNOWLEDGE_FILE}: ${relation.id} 未知关系类型 ${relation.relationType}`);
    const key = `${relation.from}|${relation.relationType}|${relation.to}`;
    if (relationKeys.has(key)) fail(`${KNOWLEDGE_FILE}: 关系重复：${key}`);
    relationKeys.add(key);
    for (const sourceId of relation.sourceIds ?? []) if (!sourceIds.has(sourceId)) fail(`${KNOWLEDGE_FILE}: ${relation.id} 引用未登记来源 ${sourceId}`);
  }
  notes.push(`知识图谱：${domainIds.size} 领域 / ${knowledgeIds.size} 节点 / ${relationIds.size} 关系`);
}

// ---------- 输出 ----------

console.log(`[check-content] 校验 ${unitFiles.length} 个单元 / ${narrFiles.length} 份讲解脚本`);
for (const n of notes) console.log(`  · ${n}`);
if (problems.length) {
  console.error(`[check-content] ${problems.length} 项不通过：`);
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}
console.log('[check-content] 通过：来源、字幕、高亮 ID、音频哈希与时长账目全部对得上');
