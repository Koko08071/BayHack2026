# 9　来源、授权与发布范围

## 9.1　工程组成

| 内容 | 来源与用途 | 仓库依据 |
| --- | --- | --- |
| R18 台体、反射罩 | 团队提供的九份独立 3MF。FreeCAD 由网格生成正投影视图，ezdxf 写入尺寸，保留源模型、DXF 和 PDF。 | [图纸清单](05-records.md)、[结构尺寸](02-mechanical.md) |
| 灯控与电路 | P4 控制器使用成品 ESP32-S3 开发板和扩展板，固件基于 ESP-IDF 与 cJSON。灯控图描述模块外接电路。 | [固件](../07_Hardware/p4/README.md)、[信号定义](../07_Hardware/p4/main/strip.h)、[RMT 输出](../07_Hardware/p4/main/lights.c) |
| 装配模型与视觉 | 手柄、黄翼飞机的几何、动作来自项目已有工程与现场集成。训练使用模型多角度渲染、木纹背景、合成遮挡和团队提供的样例。 | [模型与脚本](../06_Engineering/AssemblyStation/Workbench/)、[识别程序及权重](../06_Engineering/AssemblyStation/Camera/live/)、[离线评估](../04_Evaluation/R18/README.md) |
| 手机界面 | 由团队提供的手机工程改造。手柄与飞机封面按现有 GLB 渲染，赛车由脚本构造。其他图纸、图标、字体切片、语音与预览素材沿用手机工程资源。 | [封面生成脚本](../06_Engineering/EntryMobile/scripts/render-live.mjs)、[资源目录](../06_Engineering/EntryMobile/public/)、[联动应用](../06_Engineering/EntryMobile/README.md) |
| 说明与截图 | 主仓库封面为合成输入的组装台画面。本目录的图纸库、我的图纸截图由 v1.1 页面测试在独立浏览环境中生成。 | [图纸库](figures/library.png)、[我的图纸](figures/saved.png)、[开发记录](../05_Decisions/R18.md) |

## 9.2　软件和外部服务

- 主机使用 Go、gorilla/websocket 与 go-qrcode，依赖见 [go.mod](../06_Engineering/AssemblyStation/Source/go.mod)。相机使用 Python、NumPy、OpenCV 和 MediaPipe，版本见 [requirements.txt](../06_Engineering/AssemblyStation/Camera/requirements.txt)。手部关键点任务模型与项目识别权重均随推理目录交付。
- 电脑和展示页使用 Three.js。浏览器端使用 React、Zustand 和 Zod，见[浏览器锁文件](../06_Engineering/AssemblyStation/Source/mobile/package-lock.json)。Android 图纸入口使用 React、TypeScript、Vite、原生 Java 与 WebView。原工程还含 Capacitor 依赖，见[手机锁文件](../06_Engineering/EntryMobile/package-lock.json)。联动版通过 [Build-Live.ps1](../06_Engineering/EntryMobile/Build-Live.ps1) 打包。
- DroidCam、ADB、Android SDK、JDK、ESP-IDF、Chrome 和切片软件由使用者自行安装。相机取流、步骤判定及模型同步无需云端账户。工程中的资料查证能力在需要外部资料时依赖相应联网工具。
- 手机可选 AI 接口见 [ai.ts](../06_Engineering/EntryMobile/src/ai.ts) 和 [Main.java](../06_Engineering/EntryMobile/native/Main.java)。配置开发者密钥后，相关功能可调用 `api.openai-next.com` 的对话、语音或媒体接口，可能产生外部请求和费用。仅在获得数据使用许可后启用。应用通过本机设置保存配置，发布工程不提供真实密钥。
- 开发过程中使用 OpenAI Codex 辅助代码编写、回归测试、界面优化、模型投影处理和文档整理。实机记录、离线回放和几何推算分别列明，未将生成图像作为实物验收证据。

## 9.3　授权与资料管理

保留 [Three.js MIT 声明](../06_Engineering/AssemblyStation/Workbench/LICENSE)、[MediaPipe Apache 2.0 许可文本](../06_Engineering/AssemblyStation/Camera/licenses/MediaPipe-LICENSE.txt) 和[依赖声明](../06_Engineering/AssemblyStation/NOTICES.txt)。仓库未声明统一的项目级开源许可证。第三方组件许可不能代替结构模型、原始图纸、媒体、字体、训练数据或衍生权重的授权。再分发前需逐项核对权利范围。

工程交付包括运行代码、必要模型、构建脚本、脱敏配置示例、开发记录与硬件附件。公开仓库独立记录公开版本的变更。原始实拍帧、完整训练集、设备配对信息、签名库、会话状态、实际 Wi-Fi 参数和本机编译目录不纳入发布。重训和原图回放需另备获授权的输入。硬件实物按现场指引展示，是否留存、补偿和后续使用另行协商。

---

[8　回归测试与现场验收](08-verification.md) · [目录](README.md) · [Word 原件](../07_Hardware/report/hardware_report_R18.docx)
