# Matter 智能组装台

BayHack 现场版以桌面俯拍识别零件，四个料格通过灯光提示取件，手机同步显示当前三维装配动作。支持 19507D 手柄和黄翼飞机。

![组装台合成输入演示，摇杆座已核对，等待取出摇杆帽](cover.png)

[技术文档目录](docs/README.md) · [硬件尺寸及图纸](docs/02-mechanical.md) · [部署与接入](docs/06-deployment.md) · [装配工序及接口](docs/07-operation.md) · [测试与验收](docs/08-verification.md) · [来源与授权](docs/09-sources.md)

## 运行现场版

Windows x64 使用 Python 3.11 和 Go 1.24.6 或更高版本。首次安装依赖需要联网。以下命令在仓库根目录的 PowerShell 中执行。

```powershell
Set-Location 06_Engineering/AssemblyStation
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r Camera/requirements.txt
Set-Location Source
go build -buildvcs=false -o ../Matter-Server.exe .
Set-Location ..
.\Start-Demo.cmd
```

演示模式使用合成画面，适合检查页面和取流，无需相机、手机或灯板。请勿在演示时开启实体灯控。真实拍摄请退出演示服务，再运行 `Start-DroidCam-USB.cmd`。选择本机窗口给出的地址，用手机访问 `/holo` 查看反射显示，直视用 `/display?clean=1&relay=1`。只在可信局域网使用。

## Android 展示端 v1.1

[图纸库](docs/figures/library.png)支持搜索手柄、飞机和其他预览图纸。[我的图纸](docs/figures/saved.png)可收藏、查看最近打开的项目，支持列表与网格切换。只有手柄和黄翼飞机接入实物装配任务。

[拼搭台·联动源码与安装说明](06_Engineering/EntryMobile/)包含独立 Android 应用、网页源码和构建脚本。手柄 8 步、黄翼飞机 15 步。手机选模后，电脑同步当前步骤和动画。USB 模式要求主服务占用 8000 端口，并通过 ADB 转发本机 18081 端口。无线模式需手动填写服务器地址和会话密钥。

## 工程与验收

| 目录 | 内容 |
| --- | --- |
| [现场组装台](06_Engineering/AssemblyStation/) | 主机服务、视觉识别和训练脚本、手机端源码、模型、测试及启动说明 |
| [现场联调](06_Engineering/AssemblyStation/现场联调.md) | 设备连接、分框、顺序取件、纠错、装配判定和验收 |
| [硬件设计报告](07_Hardware/report/hardware_report_R18.docx) | 九件结构、尺寸计算、接线、电气元器件及实物联调结果 |
| [R18 工程图和模型](07_Hardware/report/附件/R18/) | 10 页 A2 图册、可编辑 DXF 和九件原始 3MF。总装图采用 0.50 mm 参考拼缝 |
| [灯控固件](07_Hardware/p4/) | ESP32-S3、八条灯带、配网和本地 HTTP 接口 |
| [验收记录](04_Evaluation/R18/) | 区分实物试验、模拟输入、合成图和增强回放 |
| [来源、授权及配置](07_Hardware/) | 依赖声明、模型与数据范围、AI 辅助使用说明 |
| [开发记录](05_Decisions/R18.md) | 既有工程与本轮新增工作 |

## 使用说明

本仓库收录参赛版本及开发记录。安装前请查看[依赖与素材来源](07_Hardware/)和各组件随附的许可文件。请在本机配置热点名和口令，配网时使用串口显示的网关地址。自动控灯使用设备联网后的局域网地址，先回读灯板状态，再发送颜色。仓库不含现场密钥、原始相片和运行会话。
