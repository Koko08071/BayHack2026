# 硬件资料与来源

[完整 Markdown 报告与当前软件说明](../docs/README.md) · [电路与物料](../docs/03-electrical.md) · [装配与调试](../docs/04-assembly.md)

[硬件设计报告](report/hardware_report_R18.docx)　[电路图](report/附件/P4-circuit.pdf)　[A2 图册](report/附件/R18/R18-drawings.pdf)　[DXF](report/附件/R18/R18-views.dxf)　[原始 3MF](report/附件/R18/R18-3MF.zip)　[P4 固件](p4/)

## 设计依据

R18 模型来自团队提供的九份独立打印工程。使用 FreeCAD 将网格转换为实体并作正投影，用 ezdxf 写入尺寸。R18-00 采用 0.50 mm 参考拼缝及后缘齐平的安装假设。单件外廓来自网格，整机尺寸需在打印后复核。开发板及扩展板采用成品模块。

## 来源与授权范围

- 既有提案、手柄与黄翼飞机模型、组装动作和识别特征来自项目既有资料及现场开发。训练使用三维多角度渲染、合成遮挡及团队实拍样例。封面取自合成输入的工位测试。原始拍摄数据不在本次提交内。
- 视觉程序使用 NumPy、OpenCV 和 MediaPipe，含手部关键点任务模型。三维显示使用 Three.js，主机服务使用 Go、gorilla/websocket、go-qrcode，移动端使用 React、Zustand 和 Zod。P4 基于 ESP-IDF 与 cJSON。构建依赖以各模块清单和锁文件为准。
- [Three.js MIT 声明](../06_Engineering/AssemblyStation/Workbench/LICENSE)、[MediaPipe Apache 2.0 文本](../06_Engineering/AssemblyStation/Camera/licenses/MediaPipe-LICENSE.txt)及[其他依赖声明](../06_Engineering/AssemblyStation/NOTICES.txt)随项目保存。DroidCam、ADB、切片软件与工具链由使用者另行安装。
- OpenAI Codex 辅助编写及联调代码、生成训练和验证脚本、整理报告、生成工程投影和交叉检查尺寸。报告中的实物结果取自联调记录，合成或增强回放分别标明。
- 本版保留各组件随附的授权文件，尚未声明统一的项目级开源许可。涉及第三方模型、演示图纸、训练数据及衍生权重的使用和再分发，请分别核对原权利人的授权范围。
