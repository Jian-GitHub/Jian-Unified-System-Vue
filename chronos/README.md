# Chronos

一整页只有一只翻页钟，显示 JUS 历或当地时间。纯前端，时间由浏览器自己算，不请求任何接口。

| 操作 | 作用 | 键盘 |
| --- | --- | --- |
| 双击 | 切换明暗；没切过时跟随系统 | `D` |
| 三击 | 进出全屏 | `F` |
| 长按 | 切换 JUS 历与当地时间 | `J` |

地址：`/jus`、`/utc` 直接打开某一种；`/utc?timezone=Asia/Tokyo` 看别的时区。iPhone 的 Safari 不让网页进全屏，添加到主屏幕后打开就是全屏。

## 结构

```
src/
  time.ts        两种历法；JUS 历首年为 0 年
  gestures.ts    双击、三击、长按；拦下选择框、放大镜与系统菜单
  FlipCard.vue   一张翻页牌
  App.vue        明暗、历法、走时、全屏
```

iOS 与 macOS 版在 [Jian-Unified-System-Apple](https://github.com/Jian-GitHub/Jian-Unified-System-Apple) 的 `Chronos/`，历法用同一组测试数据核对。

## 开发

```sh
npm install
npm run dev     # http://localhost:16174
npm test
npm run build
```

## 部署

[Chronos Web](https://chronos.jianunifiedsystem.com/) 由 Cloudflare Pages 自动部署。推送到 `main` 且改动匹配 `chronos/*` 时触发构建。

- 根目录为 `chronos`，Node.js 版本为 `22.19.0`。
- 构建命令为 `npm run build`，输出目录为 `dist`。
