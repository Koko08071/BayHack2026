# 小搭 · AI For Making

[路演 Deck（8 页）](deck.pdf) · [硬件设计报告 PDF（16 页）](07_Hardware/report/hardware_report_R18.pdf) · [可编辑 Word](07_Hardware/report/hardware_report_R18.docx) · [硬件图纸与清单](07_Hardware/README.md) · [九件 3MF 打印文件](07_Hardware/report/附件/R18/R18-3MF.zip) · [技术文档](docs/README.md)

![小搭智能拼搭工作台产品概念图](cover.png)

小搭帮助操作者解决判断去哪个料格取件、零件朝哪个方向装，以及这一步是否装好。后置相机俯拍中央操作区，电脑识别零件并记录进度。灯带指示取件位置，手机同步播放三维安装动作。手机横放在 45° 透明反射片上方时，操作者可以一边看演示，一边在台面上拼装。

封面为产品概念图。当前能与台面联动的是 **19507D 手柄**和**黄翼飞机**。手柄有 9 件、8 步，飞机有 15 件、15 步。赛车等其他图纸用于浏览或原有引导。

## 作品演示

https://github.com/user-attachments/assets/1ce0521b-5c0e-4575-98b7-73acecb70510

[下载原版演示视频（MP4，约 1 分 53 秒）](docs/media/bayhack-demo.mp4)

## 一次拼搭怎样完成

1. **分框**　将 1 至 5 件零件放在中央 5 号区。核对电脑显示的种类和数量，再把整批移入亮灯的料格。四个料格每格最多 5 件。分框时投影保持黑屏。
2. **取件**　按暖黄灯取件。若两件分属不同料格，先取编号小的。电脑认出第一件后再提示下一件。拿错时四格亮红灯，电脑说明原因。
3. **安装**　按动画安装，把接合处朝向镜头并保持约 1 秒。手持或平放都可以。电脑确认后自动进入下一步，仍要使用的合件可以留在手中。
4. **复核**　例如两片壳并排放好只说明取件正确。扣合后要露出侧面接缝，卡扣牢固度仍需用手检查。

[手柄实物联调](04_Evaluation/R18/手柄联调报告.md)中，8 步均自动通过，从首批入框到完成共 11 分 5 秒，期间记录了 11 段告警，包含误报。飞机已完成模拟流程和合成图检查，整套实物仍待复测。[测试结果与限制](docs/08-verification.md)

## 在电脑上试运行

使用 Windows x64、PowerShell 7、Python 3.11 和 Go 1.24.6 或更高版本。下载完整仓库，打开根目录，首次安装依赖时需联网。以下演示使用合成画面，无需相机、手机、灯板或云端密钥。

```powershell
Set-Location 06_Engineering/AssemblyStation
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r Camera/requirements.txt
Set-Location Source
go build -buildvcs=false -o ../Matter-Server.exe .
Set-Location ..
.\Start-Demo.cmd
```

打开终端显示的 PC console 地址，点击“开始”或“开启相机”。看到画面更新和四个料格即可检查取流。演示时保持实体灯控关闭。下图是合成输入下的控制台，摇杆座已核对，接下来取摇杆帽。

![组装台在合成输入下的取件界面](docs/figures/workstation.png)

## 连接实物

| 设备 | 操作 | 确认方式 |
| --- | --- | --- |
| 俯拍手机 | 退出演示服务，用数据线连接已授权 USB 调试的 Android 手机，打开 DroidCam 后置镜头。在组装台目录运行 `Start-DroidCam-USB.cmd` | 移动一件散件，确认中央识别框随之移动 |
| 展示手机 | 手机和电脑接入同一可信局域网，使用启动窗口提供的地址。直视用 `/display?clean=1&relay=1`，单片反射用 `/holo`。也可安装[小搭应用](06_Engineering/EntryMobile/README.md)选模 | 电脑和手机显示相同的模型和步骤。小搭 USB 联动要求电脑主服务使用 8000 端口 |
| P4 灯板 | 按[接线和电路说明](docs/03-electrical.md)装配，接入 2.4 GHz 无线网络，在电脑控制台填写灯板当前地址 | 依次点亮 1 左上、2 左下、3 右上、4 右下，每组两条同色。控制器回读与实际灯光分别检查 |

设备的构建、配对和停机顺序见[部署说明](docs/06-deployment.md)。基础装配在本地运行。手机上的可选 AI 功能需要单独配置外部服务。标准版完成后停在成品画面，语音播放结算视频需要另配电脑端扩展和视频。

## 工程目录

| 目录 | 内容 |
| --- | --- |
| [04_Evaluation](04_Evaluation/R18/) | 实物联调、木纹桌面识别、顺序取件和遮挡回放 |
| [05_Decisions](05_Decisions/R18.md) | 既有原型、现场新增工作和提交记录 |
| [06_Engineering / AssemblyStation](06_Engineering/AssemblyStation/) | 主机服务、相机程序、模型权重、三维动画、浏览器展示页、[脱敏配置](06_Engineering/AssemblyStation/config.example.ps1)和测试 |
| [06_Engineering / EntryMobile](06_Engineering/EntryMobile/) | 小搭 Android 源码、原生联动、图纸库与构建脚本 |
| [07_Hardware](07_Hardware/README.md) | 结构源文件、装配说明、原理图、接线图、元器件清单、灯板固件和[配网示例](07_Hardware/p4/main/setup_key.example.h) |
| [docs](docs/README.md) | 从设计、部署到装配和故障排查的九章说明 |

## 许可和来源

团队原创程序代码使用 [MIT License](LICENSE)。第三方代码保留原许可。硬件图纸、模型、数据、字体和影音素材单独列明来源，未随代码统一授权。详见[第三方组件、素材与 AI 工具说明](docs/09-sources.md)。本机配网口令、签名文件、实拍原图和运行会话不随项目分发。
