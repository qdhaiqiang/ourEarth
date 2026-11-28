# 09-静态路由、URL 状态与接口契约

> 本项目没有运行时后端 HTTP API。本章定义静态页面路由、URL 白名单参数、本地 JSON 导入导出格式，以及达到 07 章 §5.2 门槛后启用 `science.worker` 时的消息协议约定。

## 1. 静态页面路由

| 路径 | 页面 | 说明 |
|---|---|---|
| `/` | 太阳系探索 | 全屏太阳系主画布、时间轴、变速、图层、天体拾取与讲解 |
| `/lab/earth` | 地球地理实验室 | 3D 矢量大洲地球仪、昼夜晨昏线、城市信标、节气与地轴倾角沙盒 |
| `/lab/moon` | 月相与食实验室 | 地月系统、8 档月相、交点线、本影/半影锥与太空/地球视角 |
| `/lab/orbits` | 卫星轨道实验室 | 人造卫星任务预设、高度/倾角/星数沙盒、覆盖锥、星间链路与地面轨迹 |
| `/lab/cosmic` | 宇宙尺度实验室 | 地月→太阳系→邻域→银河→星系群→可观测宇宙尺度阶梯与哈勃示意 |
| `/sky` | 真实 2D 星空 | 懒加载 `d3-celestial` 星图、5,044 颗星、89 星座与观测地参数 |
| `/atlas` | 知识星图 | 9 大领域关系星图、节点详情、可点击出处与实验室直达 |
| `/search` | 全局检索 | 打开 ⌘K 检索面板 |

构建期 `scripts/prerender-routes.mjs` 为以上子路由生成独立 `index.html`，配合 `public/_redirects` 支持直接打开与刷新；未知路径展示 404 坐标提示并返回探索页。不存在 `/api/*`、`/studio/*`、`/games/*` 或 `/paths/*`。

## 2. URL 白名单状态

### 2.1 太阳系与 3D 实验室参数
| 参数 | 合法范围 | 说明 |
|---|---|---|
| `date` | ISO 8601（1900-01-01 至 2050-01-01） | 当前历元日期 |
| `speed` | 有限数值（`-365` 至 `365`，非 0） | 模拟时间流速（天/秒，负值表示倒放） |
| `view` | `inner` / `full` / `transneptunian` / `oort` | 太阳系观测尺度档位 |
| `selected` | `src/data/bodies.ts` 白名单天体 ID | 当前聚焦天体 |

### 2.2 `/sky` 星空页参数
| 参数 | 合法范围 | 说明 |
|---|---|---|
| `date` | ISO 8601（1900–2050） | 观测 UTC 时刻 |
| `tz` | `-720..840`（分钟） | UTC 时区偏移 |
| `lat` / `lon` | `-90..90` / `-180..180` | 观测地经纬度 |
| `star` | XHIP 恒星 ID | 选中亮星 |
| `stars` / `names` / `constellations` / `grid` / `mw` / `horizon` | `0` / `1` | 星图图层开关 |

- 连续操作使用 `history.replaceState`，不污染浏览器返回栈。
- 未知参数忽略，越界或非法值自动回退默认值并清理 query，不执行脚本或任意跳转。
- 不保存 `playing=true`，也不保存语音讲解播放进度。

## 3. 本地导入导出格式

- 导出包装：`{ format: "space-atlas-local-save", schemaVersion: 1, exportedAt, siteVersion, data }`。
- 导入全部在浏览器通过 `<input type="file">` 读取，不上传任何服务器；按 08 章 §5 规则严格校验字段、大小、时间与白名单后合并。

## 4. `science.worker` 协议约定（按门槛启用）

当前 `src/science/` 在主线程同步执行；若未来触发 07 章 §5.2 门槛（单帧求解 > 8ms 或引入连续 N 体积分），迁移为单一 `science.worker` 时须遵循：
- 请求信封：`{ v: 1, id, op, modelVersion, generation, params }`；
- 拖动按 `requestAnimationFrame` 合并，主线程丢弃旧 `generation` 结果，不隐式重置相机视角；
- 批量粒子/位置数组使用 `Float32Array` + Transferable Objects；长任务在分块边界响应 `task.cancel`；
- 错误响应只返回结构化错误码（`params.invalid`、`date.out-of-range`、`model.unsupported`、`task.cancelled`、`worker.failed`），不向用户暴露堆栈或内部路径。
