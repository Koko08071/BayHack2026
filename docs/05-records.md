# 5　试验记录与交付文件

## 5.1　手柄装配试验

2026 年 12 月 19 日的 19507D 手柄联调中，9 件零件分 8 批录入。自 22 时 54 分 35 秒至 23 时 05 分 40 秒，8 个动作均自动通过，历时 11 分 5 秒。结束时库存为 1 件成品，显示端确认最终版本，四组灯色回读均为零。

试验记录有 11 段拿错告警，部分由遮挡和反光引起。后续浅木纹桌面试验也完成了 8 步，但结束时手机已断开，未核对末帧。以上记录用于说明装配流程和通信状态，R18 打印件的实际尺寸、装配间隙及负载温升尚待测量。

## 5.2　图纸与设计文件

**表 8　附件清单**

| 附件目录下的相对路径 | 内容及用途 |
| --- | --- |
| [R18/R18-3MF.zip](../07_Hardware/report/附件/R18/R18-3MF.zip) | 原始九件独立打印工程，按文件编号对应表 3。 |
| [R18/R18-views.dxf](../07_Hardware/report/附件/R18/R18-views.dxf) | 可编辑图纸，模型空间以毫米为单位，含总装及九张零件图。 |
| [R18/R18-drawings.pdf](../07_Hardware/report/附件/R18/R18-drawings.pdf) | A2 图册，R18-00 为参考总装图，R18-01 至 09 为零件图。 |
| [P4-circuit.pdf](../07_Hardware/report/附件/P4-circuit.pdf) | 八路灯控模块外接电路及供电图。 |
| [wiring-8.svg](../07_Hardware/report/附件/wiring-8.svg) | 扩展板排针原图，料格位置以表 5 为准。 |

## 5.3　设计来源及授权

R18 图纸由所提供的九份 3MF 模型投影生成。开发板、扩展板、灯带、手机和相机均为成品模块，项目资料中未见自研 PCB 文件。仓库公开前需确认结构文件、演示模型与原图的再分发授权，并移除设备密钥、闪存备份和私有影像。

Three.js 采用 MIT 许可，MediaPipe 采用 Apache 2.0 许可。许可文本见 App 下的 Workbench/LICENSE、Camera/licenses 和 NOTICES.txt。DroidCam 单独安装。实物按现场指引展示，赛后留存以团队自愿为前提，补偿及后续使用另行协商。

## 5.4　技术依据

［1］Matter-Integration/App 目录下的《现场联调》、Source/queue.go 及项目 .agents/skills 中的装配、拆解与说明书引导资料。

［2］HandTest-20261219-224058《手柄联调报告》、OrderedPickup-20261220-0031《木纹识别验证》。

［3］p4/main/strip.h、lights.c 及 P4-handoff-20261218/01-hardware.md。

［4］[TI SN74AHCT125 数据手册](https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf)，Adafruit [接线指南](https://learn.adafruit.com/adafruit-neopixel-uberguide/best-practices)、[供电估算](https://learn.adafruit.com/adafruit-neopixel-uberguide/powering-neopixels)。

## 当前版本说明

原记录中的 App 对应仓库内的[组装台源码](../06_Engineering/AssemblyStation/)，包括[现场联调说明](../06_Engineering/AssemblyStation/现场联调.md)和[队列逻辑](../06_Engineering/AssemblyStation/Source/queue.go)。可对照[手柄联调报告](../04_Evaluation/R18/手柄联调报告.md)、[木纹识别结果](../04_Evaluation/R18/木纹识别验证.md)及[当前发布范围](09-sources.md)。

---

[4　加工、装配与调试](04-assembly.md) · [目录](README.md) · [Word 原件](../07_Hardware/report/hardware_report_R18.docx) · [6　软件构建与设备接入](06-deployment.md)
