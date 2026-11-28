# 第三方来源与授权说明

本文件记录本项目使用的代码、数据与素材来源，以及各自的授权范围。
凡「借鉴思路」均指阅读其思路后由本项目使用 TypeScript 重写，不复制源码文本；逐字引入的代码与数据均在此列明版本、来源与许可。

最后核对日期：2026-11-28。

## 1. 运行时依赖与懒加载 Vendor

| 包 / 文件 | 版本 | 授权 | 用途与加载方式 |
| --- | --- | --- | --- |
| `three` | 0.187.0 | MIT | 三维渲染（太阳系、地球地理、月相食、卫星轨道、宇宙尺度）；由 Vite 打进 `dist/`，不使用 CDN importmap |
| `src/vendor/d3-v3.5.17.min.js` | 3.5.17 | BSD-3-Clause | 仅 `/sky` 路由动态懒加载，作为 `d3-celestial` 运行时依赖 |
| `src/vendor/d3.geo.projection-v0.7.35.min.js` | 0.7.35 | BSD-3-Clause | 仅 `/sky` 路由动态懒加载，天球投影插件 |
| `src/vendor/celestial-v0.7.35.min.js` | 0.7.35 | BSD-3-Clause | 仅 `/sky` 路由动态懒加载，2D 交互星图引擎（附 `LICENSE-d3-celestial.txt`） |

构建期依赖不随产物分发：`typescript 5.9.3`（Apache-2.0）、`vite 7.2.4`（MIT）、`@types/three 0.187.0`（MIT）。
产物为纯静态文件，运行时不向任何外部域名发起请求。

## 2. 借鉴的开源思路

### ChrisJDiMarco/solar-system-atlas（MIT）
<https://github.com/ChrisJDiMarco/solar-system-atlas>

借鉴并用本项目 TypeScript 重写的部分：
- JPL Standish Table 1 根数 + 线性长期项求解行星日心位置；
- 椭圆开普勒方程牛顿迭代与双曲分支 `asinh` 初值选取；
- 小天体种群（主带、特洛伊、柯伊伯带、奥尔特云）确定性采样与小偏心率快路径；
- 程序化 Canvas 行星表面贴图思路。

本项目独立实现的部分：地球地理矢量轮廓与光照实验、月相与食几何实验、人造卫星轨道与星座沙盒、宇宙尺度阶梯、`/sky` 真实星图集成、中文知识星图与来源治理、离线语音讲解与同步字幕高亮、HUD 与本地存档系统。

## 3. 天文、星表与地理数据

| 来源 | 授权 | 用于 |
| --- | --- | --- |
| E. M. Standish, *Keplerian Elements for Approximate Positions of the Major Planets*, JPL SSD（Table 1，1800–2050 AD，J2000 黄道系） | 美国联邦政府成果，公开使用 | 行星轨道根数与长期项 |
| NASA NSSDC Planetary Fact Sheets / Moon Facts / Eclipses | 美国联邦政府成果，公开使用 | 天体半径、质量、自转周期、转轴倾角、地月与食几何基准 |
| IAU 2006 General Assembly Resolution 5A / 6A | 文本可自由引用 | 行星与矮行星分类 |
| XHIP（Anderson & Francis 2012，VizieR V/137D）与 IAU 星座数据 via `d3-celestial` | BSD-3-Clause（逐文件哈希登记于 `content/sky-assets.json`） | `/sky` 路由的 5,044 颗恒星、288 颗亮星名与 89 组星座连线 |
| 本项目衍生示意数据（`src/data/sky/mw.json`、`src/data/geography.ts`） | CC0-1.0 / 本项目原创 | `/sky` 银道面示意带；地球仪简化大洲轮廓线与地标城市经纬度（明确标注为宏观示意轮廓，不作测绘用途） |

实测数值若来自推算而非直接引用（如谷神星部分参数），在 `src/data/bodies.ts` 以 `est: true` 标记，界面焦点卡显示「含估计数」。

## 4. 3D 场景星野与银河

3D 场景背景星野（`src/render/starfield.ts`）为**程序化示意星野**，按银北极 J2000（RA 192.8595° / Dec 27.1284°）与黄赤交角 23.43928° 确定银河带方位；真实 5,044 颗 XHIP 恒星目录目前位于 `/sky` 路由。

## 5. 素材与音频

- **贴图**：全部运行时程序化生成（`src/render/textures.ts`），无第三方图片文件。
- **界面音效与宇宙氛围音**：WebAudio 实时合成（`src/ui/sfx.ts`、`src/ui/ambience.ts`），无音频素材文件。
- **字体**：系统字体栈，未打包第三方字体文件。
- **旁白音频**：构建期由本机离线 `piper` 生成到 `public/assets/narration/`（不入库、不进 bundle），仓库仅提交讲解脚本 `content/narration/*.json` 与许可登记。

## 6. 讲解音频构建期模型与许可

`scripts/build-narration.mjs` 全离线运行，不请求外部模型服务，不需要也不保存任何 API key：

| 项 | 版本 / 校验 | 许可 | 用途与合规口径 |
| --- | --- | --- | --- |
| `piper-tts` | 1.8.0 | **GPL-3.0-or-later** | 仅构建期本机执行；代码不进入站点 bundle，分发产物为合成 PCM 音频 |
| `onnxruntime` / `unicode-rbnf` | 1.32.0 / 2.5.1 | MIT | 构建期推理与中文数字读法规范化 |
| `g2pW` | piper 内置 | Apache-2.0 | 中文音素化 |
| 音色 `zh_CN-chaowen-medium` | md5 `6a5fa2ac1cdacad3deb10eb60844a35d` | 数据集 **CC0** | 中文旁白声音 |
| 基座 `en_US-hifi_tts_92-medium` | MODEL_CARD 存证 | 数据集 **CC BY 4.0**（NVIDIA Hi-Fi TTS，Cori Samuel） | 站点依据面板已标注署名 |
