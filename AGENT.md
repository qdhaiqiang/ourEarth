# AGENT.md

给在本仓库工作的 AI 编码代理与新接手的人的第一份说明。

## 1. 产品定位与第一要素

本项目是一个面向探索者的 **「宇宙 + 星体 + 地理」全屏交互探索系统**（纯前端静态站点）。

**第一要素：高科技感与可玩性。** 打开任意主页面，第一眼必须是一件正在实时运行的深空与地球仪器：

- **满视口画布**：画布占满整个视口，两侧不留白，HUD 与仪器条悬浮其上。
- **常驻真实运动**：轨道、地球自转、月球公转、卫星运行与星野由真实天文/地理/轨道模型驱动，不靠摆拍。
- **高可玩性**：时间轴、多档变速、多视角穿梭、天体拾取与跟随、地理坐标/城市/倾角沙盒、卫星轨道参数调节、宇宙尺度阶梯、真实星空操控，每次操作在 100ms 内给出即时读数与画面反馈。
- **可听可溯源**：关键主题配构建期离线合成的语音讲解 + 逐句字幕 + 同步画面高亮；所有显示的科学数字均可追溯到 `content/sources.json` 或明确标注为示意/估计。

**明确不包含（不做、不预留）：**
- 教学场景、教师备课/微课、课堂讲义、课程路径、学习测评与教学小游戏。
- AI 智能问答或任何云端大模型/云端 TTS 调用。
- UGC、社区、评论、聊天、排行榜、登录账号、审核后台、业务数据库或商业化体系。

## 2. 设计文档在哪里

全部设计与核验文档在 `docs/space-atlas-design/` 目录：
- 总纲与索引：[docs/space-atlas-design/README.md](docs/space-atlas-design/README.md)
- **必读三件套**：
  1. [16-沉浸体验与品质基线.md](docs/space-atlas-design/16-沉浸体验与品质基线.md) — 高科技感与可玩性的可执行门槛，冲突时以它为准。
  2. [04-信息架构与用户体验.md](docs/space-atlas-design/04-信息架构与用户体验.md) — 全屏布局、导航路由、HUD、检索与本地存档。
  3. [05-3D互动与仿真设计.md](docs/space-atlas-design/05-3D互动与仿真设计.md) — 太阳系、地球地理、月相食、卫星轨道、宇宙尺度与 2D 星空设计。
- 实施进度与验收：[12-实施路线图与验收.md](docs/space-atlas-design/12-实施路线图与验收.md)

## 3. 当前技术栈与依赖边界

- **核心技术栈**：TypeScript 5.9.3 + Vite 7.2.4 + Three.js 0.187.0（`@types/three` 仅构建期）。**无 UI 框架、无 CSS 框架**：HUD 与控制面板使用原生 DOM + 手写单份样式表 `src/styles/atlas.css`，画布保持命令式渲染。
- **2D 星空懒加载依赖**：`/sky` 路由动态加载 `src/vendor/` 下的 `d3@3.5.17`（BSD-3-Clause）与 `d3-celestial@0.7.35`（BSD-3-Clause），配合 `src/data/sky/` 的受控子集（XHIP 5,044 颗恒星、288 亮星名、89 组 IAU 星座连线、示意银河带）；首页首屏不加载该引擎与星表。数据与哈希由 `content/sky-assets.json` 登记并由 `npm run check:sky` 校验。
- **`astronomy-engine`**：当前未接入。行星位置由 `src/science/orbits.ts` 按 JPL Standish Table 1（1800–2050 AD，J2000 黄道系）自行求解，月球位置由 `src/science/lunar.ts` 按 Meeus 截断级数求解，卫星轨道由 `src/science/satellites.ts` 按二体开普勒轨道力学求解，宇宙尺度由 `src/science/cosmic.ts` 计算。
- **架构基线**：纯前端静态站点（`base: './'`），运行时零外部域名请求、零后端 API、零数据库。第三方依赖、借鉴与素材许可统一登记在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 4. 目录职责

```text
index.html                 # Vite 入口：满视口画布 + 顶栏/HUD/实验室/星空/知识星图/本地数据壳
src/
├── main.ts                # 总装配：开场编排、路由切换、渲染循环、场景联动
├── science/               # 纯函数科学计算（无 DOM / 无 three，满足整体迁入 Worker 条件）
│   ├── time.ts            # 儒略日与公历换算
│   ├── orbits.ts          # JPL Standish Table 1 + 开普勒方程求解
│   ├── solarGeometry.ts   # 太阳黄经、赤纬、高度、方位、日出日落、节气搜索
│   ├── lunar.ts           # Meeus 月球位置、月相、地心食几何
│   ├── satellites.ts      # 地球轨道速度、周期、覆盖锥、同步轨道与星座几何
│   ├── cosmic.ts          # 宇宙尺度阶梯、光行时、哈勃退行速度示意
│   └── models.ts          # M0/M1 模型注册表与有效范围检查
├── data/                  # 静态真源与本地存储
│   ├── bodies.ts          # 中文天体表（src 出处由 content/sources.json 派生）
│   ├── geography.ts       # 全球大洲简化矢量轮廓、经纬线与全球地标城市
│   ├── knowledge.ts       # 知识星图清单类型与导出
│   ├── localStore.ts      # localStorage 本地存档（设置/收藏/最近/预设 + JSON 导入导出）
│   └── sky/               # /sky 专用受控星表与星座数据
├── render/                # Three.js 场景与图层
│   ├── solar.ts           # 太阳系总装、相机、拾取、图层、质量控制
│   ├── earthFrame.ts      # 地球自转相位与地理坐标变换
│   ├── earthLab.ts        # 地球地理与昼夜四季 3D 地球仪（大洲轮廓、经纬网、晨昏圈、城市信标）
│   ├── lunarLab.ts        # 月相与食几何 3D 图层（轨道、交点线、本影/半影锥、太阳光向）
│   ├── orbitLab.ts        # 人造卫星与近地轨道 3D 实验室（轨道环、星座点、覆盖锥、星间链路、地面轨迹）
│   ├── cosmicLab.ts       # 宇宙尺度阶梯 3D 视图（邻域亮星、银河旋臂、星系群与宇宙网）
│   ├── belts.ts           # 小行星带 / 柯伊伯带 / 奥尔特云粒子系统
│   ├── orbitLines.ts      # 行星轨道线采样
│   ├── starfield.ts       # 程序化示意星野与银道带
│   ├── textures.ts        # 程序化天体与光晕贴图
│   └── scale.ts           # 尺度映射与视口裁剪面
├── ui/                    # 原生 DOM 控件与交互层
│   ├── router.ts          # History 静态路由与 URL 参数同步
│   ├── boot.ts            # 真实计时四阶段开场编排
│   ├── hud.ts             # 四角读数、时间轴、多档变速、图层、画质、焦点卡
│   ├── earthLabControls.ts / moonLabControls.ts / orbitLabControls.ts / cosmicLabControls.ts
│   ├── sky.ts             # /sky 独立 2D 星空控制器（懒加载 d3-celestial）
│   ├── knowledgeAtlas.ts  # /atlas 知识星图与来源详情面板
│   ├── palette.ts         # ⌘K 全局检索（含中文同义词、实验室、天体、地理城市、知识）
│   ├── localDataDrawer.ts # 本地收藏、预设、JSON 导入导出与清空抽屉
│   ├── narration.ts       # WebAudio 采样时钟逐句讲解播放器
│   ├── sfx.ts / ambience.ts # 界面短音效与宇宙氛围音
└── styles/atlas.css       # 全站唯一样式表
content/                   # sources.json、knowledge.json、science-golden.json、sky-assets.json、narration/、units/
scripts/                   # check-content.mjs、check-science.mjs、check-sky-data.mjs、build-narration.mjs、prerender-routes.mjs
```

## 5. 常用命令与验证约定

- `npm run dev` — 本地开发服务器（`http://localhost:5173`）
- `npm run typecheck` — `tsc --noEmit`（`strict` + `noUncheckedIndexedAccess`）
- `npm run check:content` — 校验来源、单元、讲解音频哈希与知识星图引用
- `npm run check:science` — 校验全部已注册科学模型与黄金回归样例
- `npm run check:sky` — 校验 `/sky` 星图资产许可与 SHA-256
- `npm run narration` — 本机离线 Piper 合成语音讲解到 `public/assets/narration/`
- `npm run build` — 依次执行 `tsc --noEmit` → `check:content` → `check:science` → `check:sky` → `vite build` → `prerender-routes.mjs`
- `npm run preview` — 本地静态预览 `dist/`（端口 4173）

科学计算模块保持无 DOM / 无 three 依赖；当前同步调用成本极低，当单帧同步求解超过 8ms 或需要实时 N 体积分时整体迁入 `science.worker`（见 07 章 §5.2）。
