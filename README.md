# 檐下 · Yanxia

**把一座建筑拖进浏览器，看看它是怎么盖起来的。** 檐下可以直接打开 MineColonies（模拟殖民地）与 Structurize 的建筑蓝图，支持离线使用。

[凤凰生长 · 随机建镇](https://chuanye-0v0.github.io/Yanxia/phoenix/)　·　[在线打开图鉴](https://chuanye-0v0.github.io/Yanxia/)　·　[下载单文件版](https://github.com/Chuanye-0v0/Yanxia/releases/latest/download/Yanxia.html)　·　[下载无示例版](https://github.com/Chuanye-0v0/Yanxia/releases/latest/download/Yanxia-Core.html)

An offline 3D viewer for MineColonies blueprints and style packs. Drop a local file into the page, inspect individual blocks, slice through floors and compare building levels. The interface is in Simplified Chinese.

## 凤凰生长

[打开小镇](https://chuanye-0v0.github.io/Yanxia/phoenix/) 后点「换一座镇」，或点种子名调整地形、街巷疏密和桥数。种子与设置相同时，同一版生成器可以重现布局。试试「茶峒」搭配峡谷高岭、繁密商埠和五座桥。

- 种子控制河谷、林地、桥位、地块选择和建筑组合。房屋外形及等级取自 [凤凰建筑展示数据](examples/phoenix/README.md)。酒馆和餐厅门前的接路台阶由生成器补齐。
- 点「全镇试映」看一分钟的建设过程，或在「施工进度」里从头建、设置时长、跳转工程。拖动旋转、滚轮缩放、右键平移，触屏可用双指缩放和平移。播放进度保存在本机浏览器。
- 这是独立的 WebGL 2 施工演示。工人动作和进度是视觉模拟，不会读取游戏存档或写回世界。
- 使用 Node.js 22+ 运行 `npm run build:phoenix`，生成可离线打开的 `dist/phoenix/index.html`。完整构建也会生成该页面。图鉴与小镇各自加载，图鉴的无示例构建不含小镇数据。

![白鹭水门从一级到三级的并排对比](docs/levels.png)

## [看白鹭水门从空地升到三级](https://chuanye-0v0.github.io/Yanxia/#build)

点第一张卡片上的「看建造」，或者打开自己的建筑，选择「模拟施工」。建筑工在脚手架上挥锤，送货员往返工地。橙框标出下一格要拆的旧构件，青框标出下一格要放的方块。

- 施工从已有的最低等级开始。升级时保留相同的方块，先从上向下拆旧，再从下向上补建。可以点击某次升级直接跳转，或拖动进度条回看任意时刻。
- 支持 ¼ 到 4 倍速、暂停、重播和跟随工人。独立蓝图从空地建到成品。退出施工回到原视角和等级对比。
- 这是按蓝图原点和方块差异推演的动画，工人动作与配送是示意。计数包含地形占位格，不代表材料清单、游戏寻路或真实工时。模拟限每组累计 35 万个显示格，公共边界体积最多 420 万格。

## 看不同等级的区别

打开**白鹭水门**，选「对照 1 级」，将「并排」切到「滑动」。拖动中间的分界线，看看灰瓦、灯笼和水门是怎样装上去的。再将右下角的「剖层」拉低，能看到楼板下面的构造。

另外四座示例是凤凰的**望潮楼**、窑洞的**琉璃窑**、蒙古的**金帐居所**和小小新江南的**一窗小筑**。

**想放进游戏里建造？** 这些建筑来自 Veneto_pupil 和 Maisha022 的 [大概是风格包 · Likely_a_pack](https://www.curseforge.com/minecraft/mc-mods/likely-a-pack)。游戏用的完整风格包请从 CurseForge 获取。

![檐下首页，五个风格各选一组建筑](docs/gallery.png)

## 打开自己的建筑

1. 用近期版本的 Edge 或 Chrome 打开下载好的 HTML。也可以直接访问在线版。
2. 将 `.blueprint`、`.zip`、`.jar` 或 `.rar` 拖到页面。已有解压目录时，点「导入建筑 → 选文件夹」。
3. 在风格和分类下拉框中筛选，按 `/` 搜索名称、路径或职业。构件不在列表里时，勾选「包含附属构件」。
4. 若要对比升级效果，将同目录下的 `望潮楼1.blueprint` 到 `望潮楼5.blueprint` 一起导入。按文件名末尾的单个 0–5 归组。跨尺寸对比按蓝图原点对齐，扫描边界移动会让更多方块显示为变化。
5. 「存图」保存当前视角的 PNG。「已导入 → 另存离线图鉴」会生成一份可独立打开的 HTML，适合交给其他人看样。分享前请先移除不想附带的包，并确认有权分享这些作品。

| 操作 | 用法 |
| --- | --- |
| 旋转、缩放、平移 | 拖动、滚轮、右键拖动。触屏可用双指捏合和平移 |
| 查材料 | 点击方块查看局部坐标、方块 ID、状态和材质槽 |
| 看内部 | 拖动「剖层」，配合「俯视」查看布局 |
| 看改动 | 选对照等级，再点「标改动」。橙色对应对照图，青色对应当前图 |
| 看相邻建筑、返回 | 方向键左右切换，Esc 回图鉴 |

### 数据和限制

- 解析在浏览器本地完成，无需登录。页面不会上传文件或运行 JAR 中的代码。收藏仅在当前浏览器记录标识，重开后需重新导入文件，或打开已另存的图鉴。
- 另存的图鉴含导入的展示数据，包括组名、文件名、包内相对路径、方块位置、状态和材质。接收人可以读取这些数据。不会复制原始 NBT、容器库存、实体、已移除的包或内置示例。请勿打开来源不可信的 HTML。
- 模型由代码近似生成，未附带游戏资源包。特殊方块、邻接、实体和光照可能与游戏内不同。大模型或缺少 WebGL 2 时自动使用简化绘制。预览无法验证工人寻路或游戏内建造结果。
- 读取 Structurize 使用的 NBT 蓝图。暂不支持 Litematica 和 WorldEdit 文件、嵌套压缩包、加密包及分卷包。部分固实 RAR 或旧编码文件请先解压再选文件夹。
- 每次选择最多 10,000 张蓝图、总文件大小 384 MiB、单包 192 MiB、单张体积 4,194,304 格。大包建议分批导入。详细限制见 [读取器](src/nbt.js)。

## 本地构建

使用 Node.js 22 或更新版本。在仓库根目录执行下列命令，无需安装 npm 依赖。

```sh
node tools/build.mjs
node --test
```

在浏览器打开 `dist/Yanxia.html`。若只需要无示例版，可单独执行 `node tools/build.mjs --core`，生成 `dist/Yanxia-Core.html`。直接打开 `src/index.html` 会缺少构建时嵌入的脚本和资源。

- [读取器](src/nbt.js) 负责 ZIP 和 NBT 解码。[图鉴](src/catalog.js) 负责分组、坐标和逐格比较。
- [基础方块](src/models.js)与[扩展构件](src/ornament.js)生成几何体，供 [WebGL 2](src/renderer.js) 和 [Canvas](src/canvas.js) 共用。
- [施工推演](src/construction.js)、[交互](src/viewer.js)和[书架](src/app.js)管理视角、筛选与离线导出。
- RAR 使用内嵌的 libarchive 子集。仓库提供 WebAssembly 文件、封装源码和[重建方法](vendor/rar/README.md)。

欢迎通过 [Issues](https://github.com/Chuanye-0v0/Yanxia/issues) 反馈。请附浏览器版本、复现方式及现象。涉及私有风格包时，可用小型测试蓝图代替完整作品。

## 许可

- 檐下的自有代码采用 [GPL-3.0-only](LICENSE)。分发修改版时请遵循同一许可证并提供对应源代码。
- [示例建筑](examples/README.md)与截图中的建筑作品 © Veneto_pupil、Maisha022，单独保留版权。发布自己的工具分支时可使用无示例构建。
- 第三方组件沿用[各自的许可和声明](vendor/rar/THIRD_PARTY_NOTICES.txt)。

本项目是独立社区工具，与 Mojang、Microsoft 和 MineColonies 官方无隶属关系。
