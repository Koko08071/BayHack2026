# BayHack 视觉辅助组装台硬件设计报告

硬件负责人　金峰　　结构版本　R18　　联动应用　v1.1

[Word 原件](../07_Hardware/report/hardware_report_R18.docx) · [A2 尺寸图册](../07_Hardware/report/附件/R18/R18-drawings.pdf) · [可编辑 DXF](../07_Hardware/report/附件/R18/R18-views.dxf) · [九件 3MF](../07_Hardware/report/附件/R18/R18-3MF.zip) · [电路原理图](../07_Hardware/report/附件/P4-circuit.pdf) · [排针接线图](../07_Hardware/report/附件/wiring-8.svg)

前五章对应 Word 原件的章节、八张表和四幅图。第 6 至 9 章说明当前代码的部署、装配判定和复测方法。第 5 章保留原试验条件，v1.1 的结果另见第 8 章。

| 章节 | 内容 |
| --- | --- |
| [1　设计概述](01-overview.md) | 工位分区、硬件配置、识别依据 |
| [2　结构设计与主要尺寸](02-mechanical.md) | 参考总装三视图、九件外廓、榫槽及反射罩配合 |
| [3　电气设计](03-electrical.md) | 灯控原理图、信号分组、接线表、电源与元器件清单 |
| [4　加工、装配与调试](04-assembly.md) | 打印、试装、通电检查、灯板回读与停机 |
| [5　试验记录与交付文件](05-records.md) | 手柄联调、原始图纸、结构文件与技术依据 |
| [6　软件构建与设备接入](06-deployment.md) | Windows 环境、相机、Android v1.1、P4 固件、USB 与局域网 |
| [7　装配流程与通信接口](07-operation.md) | 两套装配工序、状态转换、识别条件、选模、恢复与纠错 |
| [8　回归测试与现场验收](08-verification.md) | 复测命令、结果边界、实物检查及故障排查 |
| [9　来源、授权与发布范围](09-sources.md) | 模型、图片、软件依赖、外部服务、AI 辅助与脱敏范围 |

## 查阅顺序

- 复现演示时，先按[第 6 章](06-deployment.md)构建服务。无实物可选合成取流，验证显示、选模和通信。实物识别另接俯拍设备。
- 打印前对照表 3 核对零件。总装外廓 **415 × 305 × 178 mm** 采用 0.50 mm 拼缝假设。验收时实测拼缝、手机支承和反射片配合。
- 接线以表 5 的组号为准。八路数据线分成四组，中央识别区不接灯带。图 4 中的缓冲和保护器件属于推荐方案。

[工程入口](../README.md) · [组装台](../06_Engineering/AssemblyStation/README.md) · [展示手机](../06_Engineering/EntryMobile/README.md) · [灯控固件](../07_Hardware/p4/README.md) · [开发记录](../05_Decisions/R18.md)
