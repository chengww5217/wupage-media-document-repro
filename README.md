# WuPage 原生媒体文档页视频黑屏复现

在 Chrome 原生媒体文档页（直接打开 `.mp4` 链接）上，开启 WuPage 网页翻译 1.30.0 的「视频字幕」后，页面每 6 秒黑屏 6 秒，循环闪烁。黑屏时 `<video>` 的布局尺寸塌成 `0×0`。

- 相关 issue：mr-wuliu/wupage#181
- 修复 PR：mr-wuliu/wupage#182

## 环境

- Chrome 159.0.8154.113（macOS 27.3.1 / Apple M5 上复现；Playwright 自带 Chromium 也能复现）
- WuPage 网页翻译 1.30.0（扩展 id `oimcejdmobjcmiklbidamgpfmgkdaiej`）

## 手动复现

1. 安装并启用 WuPage 网页翻译，打开「视频字幕」
2. 在仓库目录启动本地服务器：`python3 -m http.server 8765`
3. Chrome 打开 <http://127.0.0.1:8765/media/repro.mp4>（`media/repro.mp4` 为 ffmpeg 合成的 540×960 H.264 测试视频），播放或暂停均可
4. 观察画面：正常 6 秒 → 全黑 6 秒 → 正常 6 秒 → 全黑 6 秒…… 周期 12 秒

最小复现（不需要扩展，任意 mp4 原生媒体文档页）：DevTools Console 执行

```js
document.body.style.position = 'relative'   // 视频立刻塌成 0×0，整页黑
document.body.removeAttribute('style')      // 立即恢复
```

## 自动复现

```bash
npm i playwright && npx playwright install chromium
node check.mjs /path/to/wupage/dist    # 传入解压后的扩展目录（含 manifest.json）
```

脚本会加载扩展、打开 `media/repro.mp4`、暂停后每 150ms 采样 `<video>` 尺寸共 15 秒：

- 复现：输出 `zeroSamples > 0`，`=> REPRODUCED: video collapses to 0x0`，退出码 1
- 已修复：输出 `zeroSamples: 0`，`=> OK: video size stable`，退出码 0

## 原因

`src/content/video-player.ts` 对 `position: static` 的容器（原生媒体文档页里是 `body`）设置 `position: relative`，并把浮层挂到 body。媒体文档的 UA 样式把 `<video>` 绝对定位并设 `max-height: 100%`，body 没有确定高度；body 变成定位元素后其高度按 auto 解析为 0（唯一子元素脱流），`max-height: 100%` 随之为 0，视频塌成 `0×0`。扩展 6 秒定时刷新时反复挂载/卸载浮层，形成 6 秒周期的黑屏闪烁。

修复方式：媒体文档页（`document.contentType` 为 `video/*`）不再给 body 设置定位，浮层改为 `position: fixed` 按视口坐标定位。
