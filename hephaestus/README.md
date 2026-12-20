# Hephaestus 前端 · v3

一个人的工作账本：记下做过的工作（手填，或只读同步自 Google 表格），按费率卡估算报酬，按付款方开发票、记收款，月度总览。后端是 Rust 仓库里的 `hephaestus` 服务（`/api/v2/*`）；登录走 Apollo SSO（`/api/v1/auth/*`、`/api/v1/session`）。

## 结构（一个功能尽量只开两个文件）

```
src/
  main.ts          路由、i18n（本应用 locales + 复用 Apollo 的外观/语言词条）
  App.vue          启动：会话 → 账本；语言/明暗；离线与重试
  api.ts           请求（CSRF、If-Match 乐观锁）、错误文案 explain()、类型、共享账本 book
  format.ts        金额（分 ↔ 输入）、时长、日期（全部本地时区）
  styles.css       页面骨架、卡片、列表行、按钮/胶囊/选择框（44px 触控）
  appearance.ts    外观偏好（替代 Apollo 的 @/store）
  pages/           总览、工作、发票、设置、登录问题/已退出
  components/      AppHead、HDialog、Field、MonthBars（12 个月柱图）、
                   EntryDialog、InvoiceDialog、PartyDialog、StreamDialog、SheetDialog、SyncDialog
  locales/         zh / en / ja / ko，四份键完全一致
```

复用 Apollo：`@apollo/*` 指向 `../apollo/src`（主题色、HdrBackdrop 背景、GlassSurface、设置胶囊、关闭图标）。Apollo 源里的 `@/` 仍解析到 Apollo 自己，`@/store` 改指本应用的 `appearance.ts`。设计规范以 `apollo/DESIGN-RULES.md` 为准。

## 开发

```sh
npm install
HEPHAESTUS_API_TARGET=http://localhost:21500 npm run dev   # http://localhost:15173，/api 代理到本地 jus-server
npm run build
```

`VITE_APOLLO_URL` 可选：Apollo 账户页地址；不设时生产域名自动推导，本地用 `:20551`。

## 部署

Cloudflare Pages。`functions/api/[[path]].ts` 把 `/api/*` 原样转发到 `API_BASE_URL`（Pages 环境变量），`redirect: 'manual'` 保留登录回调的 302 与 Cookie。

## 约定

- 写操作都带 `If-Match`：版本不符 409、缺失 428 → 提示“刚在别处改过”，并自动换上最新数据。
- 金额一律是“分”的十进制字符串；输入框接受 `1,234.50`、`$12`，小数逗号（`12,50`）视为看不懂而不是放大一百倍。
- 示例与测试数据一律用代号（Owner A、Client A/B、Shop C1）和假金额，绝不放真实客户、费率或发票。
