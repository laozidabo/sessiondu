# ScrollPatch

**网页顶部多了一条公告，下面的价格也悄悄改了。** ScrollPatch 把两张长截图里相同的内容重新对齐，帮你找到真正改动的位置。

[下载离线版](https://github.com/laozidabo/sessiondu/raw/refs/heads/main/scrollpatch/ScrollPatch.html) · [查看对照图](docs/report.png) · [查看 Markdown 报告](docs/report.md) · [English](README.md)

![示例页面新增一条公告，价格和里程的变化用橙框标出](docs/review.png)

## 第一次使用

下载 [ScrollPatch.html](ScrollPatch.html)，用浏览器打开。如果 GitHub 展示的是源码，点击右上角的 **Download raw file** 即可。无需安装软件或启动服务器。界面可切换中英文。

1. 打开示例，切到「顶部对齐」。一条 72 像素高的公告把下方内容整体推移，粉色区域表示原位置的像素变化。
2. 切回「自动对齐」，打开「折叠未变区域」。除了公告，还能看到价格从 240 美元改成了 285 美元，路线从 8.4 英里改成了 9.2 英里。
3. 选择两张等宽截图，或依次粘贴原图和新图。按 J 和 K 切换改动，点眼睛标出右图中变化的像素。两边同步缩放，点击百分比恢复适应宽度。
4. 点击「导出 PNG」生成带上下文的对照图，或「复制 Markdown」把坐标表贴进 PR。浏览器限制剪贴板时会改为下载 Markdown 文件。

示例在一次 Chromium 测试中，直接按顶部比较有 872,276 个像素不同。对齐后标出了 59,931 个像素，其中公告占 57,600 个，价格和里程共占 2,331 个。不同设备的字体渲染可能改变这个结果。[示例数据](docs/report.json)

## 使用边界

- 高度可以不同，宽度必须相同。建议使用同一浏览器、字体、视口和缩放比例截取的静态 PNG。也支持 JPEG、WebP。
- 工具按完整像素行匹配。重复图案、横向移动、文字换行或压缩噪点可能影响判断，必要时切到「顶部对齐」复核。[算法说明](docs/alignment.md)
- 每张图片的宽、高、总像素上限分别为 8,192、30,000、16,777,216。设备可用内存也会限制处理能力。
- 图片在当前页面处理，无上传、统计跟踪和持久化存储。导出图会包含修改处周围的截图，请在分享前检查。Markdown 和 JSON 不包含文件名或原始图片。
- PNG 最多支持 24 处变化、高度 14,000 像素、总计 1,600 万像素。超限时仍可导出完整 Markdown。

## 可选命令行

网页版没有运行时依赖。命令行需要 Node.js 22+、Playwright 和 Chromium。在仓库根目录执行以下命令。已安装的工具可跳过相应安装步骤。

```sh
cd scrollpatch
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node scripts/compare.mjs before.png after.png --out review --lang zh
```

默认把 Markdown 打印到终端。指定全新的输出目录后，会同时生成 Markdown、JSON 和尺寸限制内的 PNG。加 `--top` 切到顶部对齐。加 `--check` 后，只要原始截图有任何像素差异，退出码就是 1。相同返回 0，运行出错返回 2。可以通过 `CHROMIUM_PATH` 指定已安装的 Chromium。

开发时可直接打开 `index.html`。运行 `node --test` 做单元测试，运行 `node scripts/build.mjs` 重新生成单文件版。浏览器回归测试见 [英文指南](README.md#develop)。

[MIT 许可证](LICENSE)
