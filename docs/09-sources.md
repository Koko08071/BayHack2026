# 9　来源、授权与发布范围

## 9.1　工程组成

**表 20　工程资料与来源索引**

| 内容 | 来源与用途 | 仓库依据 |
| --- | --- | --- |
| R18 台体、反射罩 | 团队提供的九份独立 3MF。FreeCAD 由网格生成正投影视图，ezdxf 写入尺寸，保留源模型、DXF 和 PDF。 | [图纸清单](05-records.md)、[结构尺寸](02-mechanical.md) |
| 灯控与电路 | P4 控制器使用成品 ESP32-S3 开发板和扩展板，固件基于 ESP-IDF 与 cJSON。灯控图描述模块外接电路。 | [固件](../07_Hardware/p4/README.md)、[信号定义](../07_Hardware/p4/main/strip.h)、[RMT 输出](../07_Hardware/p4/main/lights.c) |
| 装配模型与视觉 | 手柄、黄翼飞机的几何、动作来自项目已有工程与现场集成。训练使用模型多角度渲染、木纹背景、合成遮挡和团队提供的样例。 | [模型与脚本](../06_Engineering/AssemblyStation/Workbench/)、[识别程序及权重](../06_Engineering/AssemblyStation/Camera/live/)、[离线评估](../04_Evaluation/R18/README.md) |
| 手机界面 | 由团队提供的手机工程改造。手柄与飞机封面按现有 GLB 渲染，赛车由脚本构造。其他图纸、图标、字体切片、语音与预览素材沿用手机工程资源。 | [封面生成脚本](../06_Engineering/EntryMobile/scripts/render-live.mjs)、[资源目录](../06_Engineering/EntryMobile/public/)、[联动应用](../06_Engineering/EntryMobile/README.md) |
| 说明与截图 | [根目录封面](../cover.png)与[路演稿](../deck.pdf)由参赛方提供，赛车画面为产品概念展示。[组装台截图](figures/workstation.png)来自合成输入测试。本目录三幅小搭截图由 1.2.1-preview 页面测试在独立浏览环境中生成。 | [图纸库](figures/library.png)、[飞机入口](figures/plane.png)、[我的图纸](figures/saved.png)、[开发记录](../05_Decisions/R18.md) |

**表 21　随附硬件文件的复核结果**

| 文件 | 本次核对内容 | 使用时需注意 |
| --- | --- | --- |
| R18-3MF.zip | 外层压缩包和九个 3MF 的完整性校验均通过。各工程的长度单位为毫米，配置为 PLA、层高 0.20 mm。 | 应用组件和打印平台变换后，01 至 08 的外廓与表 3 一致。09 按背面朝下打印。 |
| R18-drawings.pdf | 共 10 页。第 1 页为总装图，第 2 至 10 页依次对应九个结构件。 | 零件外廓包含局部伸出量。总装不能直接累加各件最大外廓。 |
| R18-views.dxf | 图纸中可查到 R18-00 至 R18-09 十个图号，长度单位设置为毫米。 | 导入后用总宽 415 mm 复查比例。 |
| P4-circuit.pdf | 1 页，含两片缓冲器、八路数据信号和外置供电支路。 | 核对实装器件后再接线。 |
| wiring-8.svg | 双 USB-C 朝上，从下向上核对两侧各四根信号针，与表 5 的 GPIO 配对相符。 | 板上针脚位置和台面料格位置分别核对。 |

[A2 图册](../07_Hardware/report/附件/R18/R18-drawings.pdf)按总装、01 至 09 号件排列，图册第 2 至 10 页对应表 3 中的九行。可编辑标注见 [DXF](../07_Hardware/report/附件/R18/R18-views.dxf)，打印源文件见 [3MF 压缩包](../07_Hardware/report/附件/R18/R18-3MF.zip)。

[查看扩展板排针接线图](../07_Hardware/report/附件/wiring-8.svg) · [下载原理图 PDF](../07_Hardware/report/附件/P4-circuit.pdf)

## 9.2　软件和外部服务

- 主机使用 Go、gorilla/websocket 与 go-qrcode，依赖见 [go.mod](../06_Engineering/AssemblyStation/Source/go.mod)。相机使用 Python、NumPy、OpenCV 和 MediaPipe，版本见 [requirements.txt](../06_Engineering/AssemblyStation/Camera/requirements.txt)。手部关键点任务模型与项目识别权重均随推理目录交付。
- 电脑和展示页使用 Three.js。浏览器端使用 React、Zustand 和 Zod，见[浏览器锁文件](../06_Engineering/AssemblyStation/Source/mobile/package-lock.json)。Android 图纸入口使用 React、TypeScript、Vite、原生 Java 与 WebView。原工程还含 Capacitor 依赖，见[手机锁文件](../06_Engineering/EntryMobile/package-lock.json)。联动版通过 [Build-Live.ps1](../06_Engineering/EntryMobile/Build-Live.ps1) 打包。
- DroidCam、ADB、Android SDK、JDK、ESP-IDF、Chrome 和切片软件由使用者自行安装。相机取流、步骤判定及模型同步无需云端账户。工程中的资料查证能力在需要外部资料时依赖相应联网工具。
- 手机可选 AI 接口见 [ai.ts](../06_Engineering/EntryMobile/src/ai.ts) 和 [Main.java](../06_Engineering/EntryMobile/native/Main.java)。配置开发者密钥后，相关功能可调用 `api.openai-next.com` 的对话、语音或媒体接口，可能产生外部请求和费用。仅在获得数据使用许可后启用。应用通过本机设置保存配置，发布工程不提供真实密钥。
- 开发过程中使用 OpenAI Codex 辅助代码编写、回归测试、界面优化、模型投影处理和文档整理。实机记录、离线回放和几何推算分别列明，未将生成图像作为实物验收证据。

- 小搭语音结算使用 Android 系统语音识别服务，优先请求离线识别。是否完全离线由设备和系统服务决定。小搭向现场结算接口只发送模型和完成标识。

## 9.3　授权与资料管理

| 类别 | 许可或来源 | 分发范围 |
| --- | --- | --- |
| 团队原创代码 | [MIT](../LICENSE) | 包括团队原创的视觉程序、服务、联动界面和固件代码，保留版权及许可声明。 |
| 电脑与浏览器端 | [组件声明](../06_Engineering/AssemblyStation/NOTICES.txt)、[Three.js](../06_Engineering/AssemblyStation/Workbench/LICENSE) | Go、Gorilla WebSocket 保留 BSD 声明，go-qrcode、Three.js、React、Zustand 和 Zod 等保留各自的 MIT 声明。 |
| 手机端 | [移动端依赖声明](../06_Engineering/EntryMobile/public/NOTICES.txt)、[字体许可](../06_Engineering/EntryMobile/public/fonts/OFL.txt) | React、React DOM、Scheduler 和 Three.js 按各自 MIT 声明分发。Noto Serif SC 字体切片随附 SIL OFL 1.1 文本，来源为 Fontsource 的 @fontsource/noto-serif-sc 字体包。 |
| 视觉与灯控依赖 | [MediaPipe 许可文本](../06_Engineering/AssemblyStation/Camera/licenses/MediaPipe-LICENSE.txt)、[相机依赖清单](../06_Engineering/AssemblyStation/Camera/requirements.txt)、[灯控工程](../07_Hardware/p4/) | 软件依赖沿用上游条款。手部关键点模型、团队训练权重与训练素材分别核对来源，不能仅据开发框架的许可认定模型权利。 |
| 实物和数字素材 | 团队提供的 R18 打印工程、手柄与飞机模型、手机工程内的图纸、语音、封面和路演稿 | 代码授权不包括模型、结构图、数据、影音与演示资料。使用第三方设计或再分发素材时须取得对应权利人的许可。 |

核对依据为工程内的许可文件、依赖锁文件和已安装包的声明。模型、图纸及媒体的单独授权凭证未随仓库提供。

仓库交付包括基础装配运行代码、必要模型、构建脚本、脱敏配置示例、开发记录与硬件附件。公开仓库独立记录公开版本的变更。原始实拍帧、完整训练集、设备配对信息、签名库、会话状态、实际 Wi-Fi 参数和本机编译目录不纳入发布。语音结算所需的电脑端扩展和两段 MP4 也未纳入此提交。重训和原图回放需另备获授权的输入。硬件实物按现场指引展示，是否留存、补偿和后续使用另行协商。

**交付前核对**　用表 8 逐项打开附件，核对表 21 中的页数、图号和单位。若更改 3MF 的打印朝向，以安装姿态重新核对表 3 的宽、深、高。09 号反射罩的打印外廓为 176 × 139 × 114 mm，安装外廓为 176 × 114 × 139 mm。

**复测资料**　将测点照片、样机编号、实物复测结果与测试日志按轮次保存。对外发布前复查图像授权，并遮盖相机画面中的人员、终端地址和配对信息。

---

[8　回归测试与现场验收](08-verification.md) · [目录](README.md) · [Word 完整版](../07_Hardware/report/hardware_report_R18.docx)
