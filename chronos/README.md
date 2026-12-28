# Chronos

一整页只有一只翻页钟，显示 JUS 历或当地时间。纯前端，时间由浏览器自己算，不请求任何接口。

| 操作 | 作用 | 键盘 |
| --- | --- | --- |
| 双击 | 切换明暗；没切过时跟随系统 | `D` |
| 长按 | 切换 JUS 历与当地时间 | `J` |
| 动一下鼠标，或点一下屏幕 | 露出全屏按钮，2.5 秒后隐去 | `F` 直接全屏 |

地址：`/jus`、`/utc` 直接打开某一种；`/utc?timezone=Asia/Tokyo` 看别的时区。iPhone 的 Safari 不让网页进全屏，添加到主屏幕后打开就是全屏。

## 结构

```
src/
  time.ts        两种历法；JUS 历的定义与旧 Java 后端一致
  gestures.ts    双击、长按、单击；拦下选择框、放大镜与系统菜单
  FlipCard.vue   一张翻页牌
  App.vue        明暗、历法、走时、全屏
```

iOS 与 macOS 版在 [Jian-Unified-System-iOS](https://github.com/Jian-GitHub/Jian-Unified-System-iOS) 的 `Chronos/`，历法用同一组测试数据核对。

## 开发

```sh
npm install
npm run dev     # http://localhost:16174
npm test
npm run build
```

部署用 Cloudflare Pages：根目录 `chronos`，构建命令 `npm run build`，输出 `dist`。
