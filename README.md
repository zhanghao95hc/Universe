# Universe · NEXUS LAB 手势交互实验室

用一只手探索三维银河系。**食指选区，再伸出小指，整只手上移放大，指向恒星停留进入行星系统。** 镜头会跟随选定的星区，未选区时沿当前视角中心放大。

**[下载最新桌面版](https://github.com/zhanghao95hc/Universe/releases/latest)** · [选择 Windows 或 Mac 版本](#桌面版)

> 1.2.1 源码使用食指和小指控制缩放，保留[全天星座](#全天星座)和三维纵深。下方的 v1.0.0 下载链接对应早期版本，不含星座和新缩放手势。

![Universe 银河全景，包含太阳系、Kepler-747 与 MOA-2011-BLG-293L 的入口，以及单手操作和取景刻度](docs/images/galaxy-overview.jpg)

应用使用 Vite、Three.js 和 MediaPipe。摄像头可选，视频在浏览器本地处理。也可以用鼠标、触屏或键盘操作。除了星图，还能拆解三维模型或导入本机 GLB 文件。

[桌面版](#桌面版) · [网页开发](#启动与构建) · [单手手势](#五种单手动作) · [鼠标和键盘](#其他操作) · [数据来源](#数据边界和署名) · [故障排查](#摄像头与排查)

## 桌面版

按设备下载一个安装包即可，无需另装 Node.js 或启动服务器。星图、摄像头手势、模型导入和本机截图均可离线运行。查阅外部论文链接需要联网。

| 设备 | v1.0.0 直接下载 | 打开方式 |
| --- | --- | --- |
| Windows 10 / 11 x64 | [安装版 EXE](https://github.com/zhanghao95hc/Universe/releases/download/v1.0.0/Universe-1.0.0-Windows-x64-Setup.exe) | 双击安装，之后从开始菜单启动 Universe |
| Windows 10 / 11 x64 免安装 | [免安装版 ZIP](https://github.com/zhanghao95hc/Universe/releases/download/v1.0.0/Universe-1.0.0-Windows-x64.zip) | 完整解压后打开 `Universe/Universe.exe`，请保留同目录文件 |
| Apple 芯片 Mac，macOS 13 及以上 | [Apple 芯片版 ZIP](https://github.com/zhanghao95hc/Universe/releases/download/v1.0.0/Universe-1.0.0-macOS-arm64.zip) | 在 Mac 上解压，将 Universe.app 拖入「应用程序」 |
| Intel Mac，macOS 13 及以上 | [Intel 版 ZIP](https://github.com/zhanghao95hc/Universe/releases/download/v1.0.0/Universe-1.0.0-macOS-x64.zip) | 在 Mac 上解压，将 Universe.app 拖入「应用程序」 |

[查看 v1.0.0 发布说明](https://github.com/zhanghao95hc/Universe/releases/tag/v1.0.0) · [下载 SHA-256 校验值](https://github.com/zhanghao95hc/Universe/releases/download/v1.0.0/SHA256SUMS.txt)

Windows 版未使用发行商证书签名。Mac 版使用 ad-hoc 签名，未经 Apple 公证。如果 macOS 提示无法验证开发者，请先核实文件来源和校验值，再按 [Apple 的打开说明](https://support.apple.com/zh-cn/102445) 操作。macOS 包含框架符号链接，应直接将原始 ZIP 传到 Mac 解压。

首次点击「开启摄像头」时，按系统提示授权。若未授权，所有鼠标和键盘操作仍可使用。点击「关闭摄像头」即可停止跟踪。

### 从源码打包

构建端需 Node.js 24、Python 3.9+ 和 curl。以下命令可在 Windows x64 上生成两个平台的程序。首次运行会下载并校验 Electron 45.7.0 和各平台打包工具。应用资源在 `.build/app/` 暂存，安装包、免安装包和校验文件输出到 `release/`。这两个目录均由 Git 忽略。

```powershell
npm ci
npm test
npm run desktop:prepare
python scripts/package-win.py
python scripts/package-mac.py
node scripts/release-manifest.mjs
```

只需一个平台时，执行至 `desktop:prepare` 后选择对应的打包脚本即可。Mac 脚本支持 `--arch arm64` 或 `--arch x64`。在 macOS 上构建时需自行提供 rcodesign，可用 `--rcodesign` 指定路径。最后一步汇总四份产物，写入运行说明和 SHA-256 校验文件。使用发行商证书发布时，请参阅[平台代码签名和公证](https://www.electronjs.org/docs/latest/tutorial/code-signing)。

## 启动与构建

安装 Git 和 Node.js（推荐 24，也支持 22.12 及以上的 22.x 版本）。首次运行时克隆仓库并按锁文件安装依赖。

```powershell
git clone https://github.com/zhanghao95hc/Universe.git
cd Universe
npm ci
npm run dev
```

已有项目时，在项目根目录执行后两行即可。安装完依赖后，再次启动只需运行 `npm run dev`。在浏览器打开 [http://127.0.0.1:5194/](http://127.0.0.1:5194/)，端口被占用时以终端输出为准。推荐使用已开启图形加速的 Chrome 或 Edge。请通过本机地址或 HTTPS 访问，直接双击 HTML 无法正常加载模块和摄像头。

星表快照、太阳系贴图、手势模型和 WASM 已随仓库提供。首次运行无需 API 密钥、Python 或额外下载天文数据。

- `npm test` 运行 Node 自动化测试。
- `npm run build` 将应用和本地资源打包到 `dist/`。部署时复制整个目录并挂载在站点根路径。
- `npm run preview` 用本机服务器预览刚构建的版本。

## 从银河系进入一颗系外行星

1. **指向星区，再伸出小指放大**。伸出食指指向任意旋臂、银心或盘面空隙。看到青色准星后，保持食指伸直，伸出同一只手的小指，中指和无名指保持弯曲，拇指自然放松。待摄像头预览中两个指尖显示金环，整只手上移放大、下移拉远。镜头会把选区带到中心。收起小指即可停止缩放。重新指向可以更换星区。未指定位置时，从当前视角中心放大。也可以对准某处滚动滚轮，或点击空白处后用加号或刻度放大。
2. **进入系统**。指向金色太阳或青色宿主星及名称，保持 1.5 秒即可进入。若只想放大这颗恒星附近，请在进度环走满前伸出小指。举例来说，短暂指向太阳，再伸出小指并上移，再选 25 pc 刻度，可尝试寻找 TRAPPIST-1。进入后移开食指，再指向字母 e 停留，即可查看 TRAPPIST-1 e。点击「天体数据」查阅参数、上下限、估算标记、发现方法与论文链接。
3. **切换目标**。指向「返回系统全景」并停留，再指向「返回星图」。返回时恢复进入前的视角、倍率和位置。若星点密集，可旋转或继续放大。画面底部的「银河全景」「1,000 pc」「100 pc」「25 pc」「5 pc」既可停留也可点击。刻度表示取景半径，1 pc 约为 3.26 光年。数值越小，看到的细节越多。太阳周围 5 pc 内可尝试比邻星与巴纳德星。两指复位手势或 R 键可回到初始银河全景。
4. **查找目标**。「系统目录」允许用食指停留筛选、翻页、进入结果。可用键盘输入恒星名、行星名、HIP 或 HD 编号。搜索「比邻星」「巴纳德星」「Kepler-90」也能找到对应的档案名 Proxima Cen、Barnard's star 和 KOI-351。搜索行星名称后先进入所属系统。筛选器可切换至多行星系统、直接成像和距离未知的记录。

## 全天星座

选择星图右上角的「星座」，或用食指指向它停留 1.5 秒。首次打开默认显示猎户座。摄像头、鼠标都可操作。

![猎户座地球视角与相邻星座](docs/images/sky-orion.jpg)

1. 选择「星座目录」，输入星座中文名、拉丁名、缩写、恒星名或 HIP 编号。例如搜「北斗七星」找大熊座，搜「北极星」在小熊座定位它。也可按传统黄道十二星座或含行星系统筛选，后者只统计参与连线且已匹配的宿主星。
2. 点选或指向主星停留，查看视星等和距离。切换「三维纵深」后拖动或张掌旋转，对照不同恒星到太阳的距离。实线是辨认星座用的连线，虚线指向太阳。点选太阳可进入太阳系。按 R 恢复当前星座的取景。
3. 在地球视角点选相邻星座名可转向该星座。左右箭头按目录顺序切换。也可以在「近邻星表」先定位一颗参与连线的恒星，再切换「星座」查看它所在的图案。
4. 试试搜「毕宿五」，点击或用食指停留在金环上，进入金牛座的 alf Tau 系统。返回时保留原来的星座和视角，再返回可继续探索原先的银河星区。

## 其他体验

- **太阳系**。指向金色标记保持 1.5 秒，可查看太阳和八大行星。选择「行星位置」，用 UTC 日期或「此刻」定位并暂停。开启「行星公转」后从该时刻加速演示。「恢复演示」返回便于选择的初始排列。
- **近邻星表**。用标记或下拉列表定位 30 颗命名恒星。和系外档案匹配的恒星可以直接进入系统。青色星点覆盖 1,000 pc 内的 3,913 颗已知行星宿主。其他恒星保留星表查询功能。
- **拆模型**。从「模型选择」切换到聚变核心、轨道卫星或锂原子。点击或指向部件查看说明。指向「拆解模型」停留 1.5 秒可拆开，移开再对准「重新组装」即可合拢。拖动拆解滑块可观察中间状态。
- **本机导入**。选择「导入 GLB」打开自包含的 GLB 2.0。独立刚体节点可分开观察，蒙皮模型按静态姿态查看。文件限 64 MiB、2,000 个网格图元和 200 万三角面，内嵌 PNG、JPEG、WebP 贴图每边不超过 4,096 像素。请勿使用外链资源、Draco、Meshopt 或 KTX 压缩。离开模型后需重新选择文件。

小屏设备的「手势」「模型」「控制」在三维画面下方。全屏时只显示三维视图及其内部工具。

## 五种单手动作

点击「开启摄像头」，允许浏览器访问。让一只手完整进入预览框，手掌朝向镜头，尽量保持光线均匀。预览图经过镜像处理。屏幕内的橙色光标对应食指尖。

| 单手姿势 | 用法 |
| --- | --- |
| 张开手掌 | 上下左右移动手掌，旋转视角 |
| 只伸出食指 | 指向星区定位缩放中心，指向部件高亮，指向系统、返回或拆解按钮保持 1.5 秒确认 |
| 食指和小指伸直 🤘 | 收起中指和无名指，等两个指尖亮起金环后整只手上移放大、下移缩小 |
| 握拳 | 移动拳头平移画面 |
| 同一只手伸出食指与中指 | 保持 0.7 秒复位，关闭自动旋转并合拢已拆开的模型 |

光标周围的进度环表示确认进度。手离开画面或改指其他目标会取消本次计时。成功后先移开食指再选择下一项。摄像头只跟踪一只手。「单手校准」可调指针活动范围、镜头灵敏度、缩放启动距离及停留时间（0.8 至 3 秒，默认 1.5 秒）。设置保存在当前浏览器本地。缩放手势需稳定 0.16 秒，随后手掌上下移动超过画面高度的 2% 才开始缩放。容易误触可调高「缩放启动距离」，动作幅度较小时可调低。触达不了角落时调小指针活动范围，容易误选时调长停留时间。

## 其他操作

| 操作 | 鼠标或触屏 | 键盘 |
| --- | --- | --- |
| 旋转 | 鼠标左键或单指拖动 | 方向键 |
| 平移 | 鼠标右键或触屏双指拖动 | — |
| 缩放 | 滚轮向光标位置放大，点选星区后可拖动刻度条连续缩放，也可点击刻度文字和加减按钮，支持触屏缩放 | + / − |
| 复位 | 画面内的居中图标或「重置视角」 | R |
| 拆解或组装 | 模型右上角按钮 | E |
| 全屏 | 视图顶栏的全屏图标 | F |
| 返回 | 顶部路径或返回按钮 | Esc，优先关闭弹窗或退出全屏 |

选择相机图标会下载一张 PNG，只包含三维渲染内容，界面标记和摄像头预览都不会进入图片。

## 数据边界和署名

- **全天星座**使用 [IAU 列出的 88 个星座](https://iauarchive.eso.org/public/themes/constellations/)和 [Stellarium 现代星空连线](https://github.com/Stellarium/stellarium/tree/daace2add6a1bf886e8ee1934f51e9c69f818d18/skycultures/modern)。695 条线段连接 710 颗 HIP 恒星。连线是一种星图画法，不表示官方天区边界或星体间存在引力联系。661 颗采用中文名。地球视角使用 HYG 4.1 的 J2000 日心方向近似，不模拟所在地、时间或地平线。三维纵深按星表距离估计等比绘制 703 颗有距离的连线星，省略 7 颗距离不可靠的恒星及相关连线。颜色、亮度、星云与银河光带用于视觉示意。
- **星座与行星系统**按完整且唯一的 HIP 编号匹配本地 NASA 快照。当前有 22 个星座的 25 颗连线星匹配到 36 颗行星。未匹配的恒星不代表没有行星。数据按 CC BY-SA 4.0 共享，详见[处理方法、许可与重建命令](public/catalog/constellations.txt)。

- **银河星图**用分层的三维粒子表现银盘、棒核、旋臂、尘埃和星团，太阳位置采用约 2.6 万光年的银心距示意。星际气体和尘埃通过三维噪声和视线采样合成。局部星团为程序化示意，远景星云、手掌全息图和模型封面使用 AI 绘制。只有星表中的目标可进入，装饰星点不参与选择。随倍率和视点变化，星图按相机距离、投影密度与可用空间显示 HYG 恒星、行星宿主和标签。档案覆盖不均，没有可选标记的星区不代表不存在恒星或行星。取景边缘渐隐，刻度不代表严格的数据筛选半径。旧版 M51 参考图单独保留在 [reference](reference/README.md)。
- **方位与坐标**。右上方位图固定为银河俯视方向。金点表示太阳，白点表示银心，青圈表示当前星区，极小范围用最小圆圈标记，盘外位置以边缘方向表示。左上角为取景中心相对银心的近似坐标，单位 pc。X 正方向从银心指向太阳，Y 向银北，Z 朝银经 90°。指向宿主星采用其三维坐标，指向空白区域时默认与当前高度的银盘平行面相交，侧视时平滑过渡到与屏幕平行的取景面。
- **近邻星表**显示 [HYG 4.1](https://github.com/astronexus/HYG-Database/blob/main/hyg/README.md) 中满足 0 < 距离 ≤ 1,000 秒差距的 109,400 条记录和独立的太阳标记。由 J2000 日心赤道坐标转换到银河坐标。星表覆盖不完整，距离有测量误差，亮度及颜色用于辅助观察。David Nash / Astronomy Nexus，CC BY-SA 4.0。见[数据格式与许可](public/catalog/LICENSE.txt)。
- **系外行星**使用 [NASA Exoplanet Archive 的 PSCompPars](https://doi.org/10.26133/NEA13)。2026-12-12 本地快照含 6,477 颗已确认行星，按 hostname 分成 4,868 组，其中 1,073 组含多颗行星。多星系统的不同宿主可能分开归档，画面只绘制选定宿主与其行星。4,840 个宿主使用赤经、赤纬和距离转换为三维坐标。28 个缺距离的宿主只在目录中提供入口。数目来自该快照，后续归档可能变化。详见[快照说明与署名](public/catalog/exoplanets.txt)。
- **系外系统的显示比例**。档案的复合参数可能来自不同论文，部分值为[估算](https://exoplanetarchive.ipac.caltech.edu/docs/pscp_calc.html)，未涵盖完整测量误差。显示轨距压缩并留出选择空间，球体放大，必要时减小偏心率。轨道方位、初始相位和星球表面是示意。按已知公转周期比加速，最快的有效周期对应 38 秒，缺少有效周期时静止。平衡温度不能当成实测表面温度。
- **太阳系**使用 [Solar System Scope / INOVE 的贴图](https://www.solarsystemscope.com/textures/)（CC BY 4.0），采用 JPL 的[近似轨道根数](https://ssd.jpl.nasa.gov/planets/approx_pos.html)和[行星参数](https://ssd.jpl.nasa.gov/planets/phys_par.html)。可按 1800 至 2050 年的 UTC 时刻计算近似位置，地球用地月质心近似。播放时地球公转一周约需 84 秒。轨道间距压缩、半径放大，默认相位和自转速度经展示调整。精密定位请使用 [Horizons](https://ssd.jpl.nasa.gov/horizons/)。见[详细说明](public/solar/credits.txt)。
- **结构模型**中聚变核心和卫星为概念示意，锂-7 原子用轨道环表现电子层。环形路径仅作教学图示。
- 本地 [MediaPipe 资源](public/vision/NOTICE.txt) 与 npm 包 0.10.32 配套。字体、图标及 Three.js 的许可文本在 [public/licenses](public/licenses/)。

## 摄像头与排查

安装依赖后，应用运行所需的手势模型、WASM、字体、贴图和星表都由项目自身提供。点击开启才请求视频和加载识别程序。应用不请求麦克风，不上传或保存摄像头视频。点击关闭或离开页面时释放媒体轨道。需要隐私时，请在切换标签页前先关闭摄像头。

- 摄像头启动失败时，按预览区提示检查地址、浏览器权限和设备占用。点击「重新连接」重试。
- 三维画面不可用时检查浏览器对 WebGL 2 和图形加速的支持。星表读取失败时可重新选择「银河系星图」重试。
- 进入太阳系时会请求本地贴图。初次启动摄像头还会读取较大的模型及 WASM 文件。两者与首屏的 JavaScript 体积单独计算。

## 维护入口

提交改动前请运行 `npm test` 和 `npm run build`。依赖变更时同步提交 `package-lock.json`。运行资源和署名保存在 `public/`，README 截图保存在 `docs/images/`。生成的 `dist/`、本机依赖、环境变量文件与测试报告由 [`.gitignore`](.gitignore) 排除。

| 文件 | 职责 |
| --- | --- |
| `src/main.js`、`src/ui.js`、`src/style.css`、`src/console.css`、`src/viewer.css` | 控件、输入、操作指南、导航和响应式布局 |
| `src/studio.js`、`src/galactic-zoom.js`、`src/targets.js`、`src/navigation.js` | 三维场景、连续缩放、飞入及返回相机路径、动态标注、命中和停留确认 |
| `src/camera.js`、`src/gestures.js`、`src/hand-settings.js` | 视频生命周期、手部识别、动作滤波和校准 |
| `src/galaxy.js`、`src/galaxy-mist.js`、`src/galaxy-detail.js`、`src/stellar-data.js`、`src/named-stars.json` | 银河表现、局部星云与星团、坐标和命名星表 |
| `src/sky.js`、`src/sky-data.js`、`src/sky-scene.js`、`src/sky-directory.js`、`src/constellation-names.js` | 星座相机、三维星空、恒星信息、行星系统匹配与目录检索 |
| `src/exo-data.js`、`src/exo-atlas.js`、`src/explorer.js` | 系外行星加载、空间投影、目录检索与导航 |
| `src/exo-scene.js`、`src/exo-facts.js` | 系外系统轨道、程序化材质、天体数据和参考文献 |
| `src/solar.js`、`src/ephemeris.js` | 太阳系材质、公转和按日期定位 |
| `src/models.js`、`src/model-lighting.js`、`src/parts.js`、`src/local-model.js` | 可拆模型、部件说明和本地 GLB 校验与加载 |
| `tests/` | 手势、星表一致性、导航、行星、模型与资源释放测试 |

更新系外行星快照时，联网运行 `python scripts/pack-exoplanets.py`（Python 3.9+ 与 curl）。脚本分别下载参数和引用，对照独立行数及行星名称后再写入压缩包。应用平时读取本机快照，不需实时请求 NASA。更新后运行 `npm test` 和 `npm run build`，并核对本页快照数量。

更新近邻星表时，用 Python 3 运行 `python scripts/pack-stars.py path/to/hygdata_v41.csv`。脚本使用原始 `src/hyg-stars.json` 逐条核对坐标，生成二进制星表和 30 颗命名恒星。原 JSON 仅供重建与回归测试，不进入应用入口包。更新 MediaPipe 时请同步替换 `public/vision/` 下的两套运行文件并复验。
