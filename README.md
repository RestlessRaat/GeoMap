# 图寻手记

本机使用的图寻线索地图。点击一个国家即可打开它的无限画布，自由摆放照片和文字。

## 启动

安装 Node.js 18 或更新版本后，在 Windows 双击 `start-atlas.cmd`。也可以在项目目录运行 `npm start`，然后打开 [本机地图](http://127.0.0.1:4173)。保持服务窗口开启，结束时按 Ctrl+C。运行所需的地图库、ZIP 库和国家边界已随项目提供。

## 使用

- 在顶部「线索类型」选择电线杆、道路桩、文字，或新建自己的类型。菜单也支持改名和删除。切换类型时可以留在同一国家，对照不同线索。
- 每个国家在每种类型下都有独立画布，用于查看和编辑该类型的照片与文字。
- 滚轮缩放地图，拖动平移。也可在左侧用中文名、英文名或三字母地图代码搜索。地图采用 Natural Earth 的国家和地区划分。
- 点击国家后，拖入图片、粘贴截图，或点“图片”选择多个文件。双击画布空白处写字，双击已有文字修改。拖动对象调整位置，拖动图片右下角等比缩放。
- 拖动画布空白处平移，滚轮缩放。“查看全部”会让所有对象回到视野内。右上角展开按钮可切换全屏工作区。
- 用 Ctrl+Z 撤销，Ctrl+Y 或 Ctrl+Shift+Z 重做。选中对象后可置顶、置底或删除。“我的笔记”只列出已有线索的国家。

## 保存与备份

首次升级时，原有国家笔记会归入「未分类」。整库备份包含全部分类，恢复旧版 ZIP 也会将笔记归入「未分类」。
笔记自动存入当前浏览器配置的 IndexedDB。每次使用同一浏览器和同一地址。清理网站数据、换浏览器或换电脑前，点击“备份 → 导出全部笔记”。ZIP 含原始图片、可编辑文字、布局和各国画布视角。

“从备份恢复”会先验证文件，经确认后用备份替换整个笔记库。若保存状态提示失败，保持页面打开并导出备份，以保留当前编辑。

## 数据来源

国家边界与名称来自 [Natural Earth 1:10m Admin 0 – Countries](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/) 5.1.1。使用 `python scripts/prepare_map.py <ne_10m_admin_0_countries.geojson>` 可重新生成离线数据。Leaflet 1.9.4 和 fflate 0.8.2 的许可文件位于 `public/vendor`。

澳大利亚州与领地之间的边界来自 [Natural Earth 1:10m Admin 1 边界线](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.1/geojson/ne_10m_admin_1_states_provinces_lines.geojson)。
