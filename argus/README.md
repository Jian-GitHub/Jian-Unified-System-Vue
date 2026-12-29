# Argus 前端

服务器与服务的状态面板，布局与交互参考哪吒面板。后端是 Rust 仓库里的 `argus` 服务；登录走 Apollo SSO，只有后端名单里的账户能进。

## 结构（一个功能尽量只开两个文件）

```
src/
  main.ts          路由、i18n（本应用 locales + 复用 Apollo 的外观/语言词条）
  App.vue          启动：会话 → 实时画面；语言/明暗；离线与重试
  api.ts           请求、错误文案 explain()、类型、登录态、实时画面 live（SSE，全应用一份）
  format.ts        容量、速率、时长、日期、地区名
  charts.ts        图表的系列色与取整
  flow.ts          流量图：节点怎么叫、好坏怎么分、dagre 排布
  serverOrder.ts   服务器字段排序及筛选时的位置调整
  useServerDrag.ts 服务器卡片和行的鼠标、触屏拖放
  solar.ts         按 UTC 计算太阳在地球坐标系中的方向，供 Globe.vue 绘制实时昼夜
  incident.ts      事件的标题与说明，列表与详情共用
  form.ts          编辑对话框共用的提交、报错、两次点击删除
  appearance.ts    外观偏好与列表的显示选择（替代 Apollo 的 @/store）
  pages/           服务器与服务两个列表、各自的详情、网络汇总、流量图（TrafficPage）与点线详情（FlowPage）、事件与事件详情、设置、登录问题/已退出
  components/      ServerCard、ServiceCard、UptimeBars（30 天日条）、LineChart、ChartCard（点开放大的曲线）、FlowGraph、EdgeRows（连线列表）、LatencyPanel、四个编辑对话框……
  locales/         zh / en / ja / ko，四份键完全一致
```

复用源码而不复制：`@apollo/*`（主题、背景、玻璃、设置胶囊）与 `@heph/*`（页面骨架、对话框、输入框）指向相邻应用的 `src`。界面规范以 `apollo/DESIGN-RULES.md` 为准；与哪吒的布局冲突时以哪吒为先。

## 服务器与流量

服务器卡片和列表行都可以拖动。触屏长按后拖动，键盘聚焦服务器后用 Ctrl 加上下方向键。松开后自动切换到「自定义顺序」，按服务器编号保存在当前浏览器。切换筛选后只调整可见项，新增服务器排在末尾。选「默认顺序」可查看后端原始顺序。

列表视图中点按表头可排序，列名右侧的箭头表示排序方向。再次点按同一列可反向排序。系统和名称默认升序，时长和各项读数默认降序，缺失值排在末尾。切回「自定义顺序」即可恢复拖动后的排列。

「流量 → 地球」中，蓝色圆点表示请求来源，绿色圆点表示服务器。背光面带有淡淡的阴影，晨昏交界处自然过渡。切换流量统计时段不会改变光照时间。开启「减少动态效果」时，每 30 秒更新一次光照。页面或地球不可见时暂停绘制，重新可见时按当前时间刷新。

地球的请求总数和服务器、服务概览的计数只滚动发生变化的数位。地区占比淡入，条形长度平滑更新。首次加载、连续快速更新和开启「减少动态效果」时，数字直接显示最新值。

## 开发

```sh
npm install
ARGUS_API_TARGET=http://localhost:21700 npm run dev   # http://localhost:16173，/api 代理到本地 argus
npm test
npm run build
```

`VITE_APOLLO_URL` 可选：Apollo 账户页地址；不设时生产域名自动推导。

## 部署

Cloudflare Pages。`functions/api/[[path]].ts` 把 `/api/*` 转发到 `API_BASE_URL`（Pages 环境变量），保留登录回调的 302 与 Cookie，并逐块转发实时推送。探针不经过这里，直接上报到后端的 `agent_url`。
