# 6　软件构建与设备接入

## 6.1　工程边界与环境

现场系统由电脑端组装台、俯拍相机、展示端和灯板组成。最小演示仅需电脑。浏览器展示与 Android 联动应用共用电脑服务。相机手机负责采集，展示手机负责投影。安装前先区分两部手机，避免将相机的 ADB 连接用于投影。

**表 9　运行环境与模块分工**

| 位置 | 依赖及用途 |
| --- | --- |
| [AssemblyStation](../06_Engineering/AssemblyStation/README.md) | Windows x64、Go 1.24.6 或更高版本、Python 3.11。Go 服务管理装配状态，Python 处理相机及推理。 |
| [Camera](../06_Engineering/AssemblyStation/Camera/requirements.txt) | MediaPipe 0.10.32、NumPy 2.4.6、opencv-contrib-python 5.1.0.95。模型与推理入口在 Camera/live。 |
| [Workbench](../06_Engineering/AssemblyStation/Workbench/build.py) 与 [Source/mobile](../06_Engineering/AssemblyStation/Source/mobile/package.json) | 分别生成电脑控制页与浏览器展示页。仓库已随附可嵌入 Go 服务的页面。重建前端使用 Node.js 22.12+ 和 npm。 |
| [EntryMobile](../06_Engineering/EntryMobile/README.md) | 小搭 1.2.1-preview，versionCode 3。使用 PowerShell 7、Node.js 22、JDK 21、Android Platform 35、Build Tools 35.0.0、Platform Tools。最低 API 26，目标 API 34。 |
| [p4](../07_Hardware/p4/README.md) | ESP-IDF 5.5.5，目标芯片 ESP32-S3。灯板通过 2.4 GHz Wi-Fi 接入。 |

首次安装依赖需要访问包仓库。下载完成后，手柄与飞机的基本识别、步骤显示和灯控在本地运行。可选 AI 功能另见[第 9 章](09-sources.md)。

## 6.2　主机构建与演示

从代码仓库根目录启动 PowerShell 7。以下命令不要求激活虚拟环境。

```powershell
Set-Location 06_Engineering/AssemblyStation
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r Camera/requirements.txt
Set-Location Source
go build -buildvcs=false -o ../Matter-Server.exe .
Set-Location ..
.\Start-Demo.cmd
```

浏览器打开终端打印的 PC console 地址。点「开始」或「开启相机」，确认合成画面更新。该模式只检查启动和显示链路，不能代替真实工位验收。关闭服务后再改用实拍入口。只开一个控制页，避免多个页面同时处理相机观测。

**表 10　相机启动入口与适用条件**

| 入口 | 准备工作 | 使用范围 |
| --- | --- | --- |
| [Start-Demo.cmd](../06_Engineering/AssemblyStation/Start-Demo.cmd) | 无需相机和灯板 | 合成画面。保持实体灯控关闭。 |
| [Start-DroidCam-USB.cmd](../06_Engineering/AssemblyStation/Start-DroidCam-USB.cmd) | 手机授权 USB 调试，DroidCam 前台运行，选择后置摄像头 | USB 转发手机 4747 端口，取流路径为 `/video/1280x720`。 |
| [Start-Local-Maix.cmd](../06_Engineering/AssemblyStation/Start-Local-Maix.cmd) | 设置 `MAIX_SSH_HOST` 为已验证的 SSH 主机别名，板端提供 maix.camera 和 maix.image | 松果 MaixCAM2 备选入口。启用前单独检查取流、画幅和识别区域。 |

三个入口均通过 [Camera/start.py](../06_Engineering/AssemblyStation/Camera/start.py) 启动相机，再启动主机。相机脚本默认用 18769，直接运行 Python 入口时默认用 18765。主机依次尝试 8000 至 8009，以终端打印的端口为准。

使用[配置示例](../06_Engineering/AssemblyStation/config.example.ps1)时先在本机另存。`DROIDCAM_SERIAL` 优先于 `Camera/live/droidcam-serial.local`。两者都未设置时只允许一部符合条件的 DroidCam 手机。`MAIX_SAVE_FRAMES` 默认为 0，显式开启后保留约 150 秒的滚动缓存，退出后检查并清理残留帧。`MAIX_MANAGE_LAUNCHER` 仅在设置为 1 时管理松果板端启动程序。

## 6.3　展示手机

**浏览器方式**　将电脑和展示手机接入同一可信局域网，使用启动窗口列出的主机地址和端口，加上 `/display?clean=1&relay=1` 直视，或使用 `/holo` 供单片反射。图像轴向不符时试用 `/holo?flip=x`。打开浏览器地址只显示工序，切换模型须经选模入口。

**Android 方式**　配置 `JAVA_HOME`、`ANDROID_HOME`，将 adb 加入 PATH。另开 PowerShell 7，从仓库根目录执行以下命令。首次配对前先在电脑端打开组装台，确认主服务使用 8000 端口。

```powershell
Set-Location 06_Engineering/EntryMobile
npm ci
.\Build-Live.ps1 -Web
adb devices
$displaySerial = Read-Host '展示手机序列号'
$cameraSerial = Read-Host '相机手机序列号'
.\Connect-Live.ps1 -Serial $displaySerial -CameraSerial $cameraSerial `
  -Install -Open
```

[构建脚本](../06_Engineering/EntryMobile/Build-Live.ps1)编译网页与原生 WebView，校验入口脚本和封面资源，再对 APK 签名并验证。输出为 `release/Matter-Live.apk`，包名 `com.bayhack.matter.live`。本地开发签名保存在当前 Windows 用户的应用数据目录 Matter-Live-Dev。

[连接脚本](../06_Engineering/EntryMobile/Connect-Live.ps1)核对设备及选模服务，通过 ADB reverse 把展示机的 18081 端口接到电脑本机同一端口。此端口只在主服务使用 8000 时启用。重新插线或重启 ADB 后再执行连接命令，已安装时去掉 `-Install`。相机的 USB 转发与展示手机的反向转发各自独立。

**无线选模**　电脑与手机接入同一可信局域网，点击首页右上角的滑杆图标，在「连接设置」填写电脑 IPv4 地址、端口和局域网选模密钥。用电脑本机 PowerShell 7 读取当前密钥，若端口变化先修改端口号。

```powershell
$keyUri = 'http://127.0.0.1:8000/api/model-key'
Invoke-RestMethod $keyUri -NoProxy -Headers @{'X-Matter'='1'} |
  Set-Clipboard
```

将密钥只交给可信展示端，使用后清理剪贴板。未指定 `MATTER_MODEL_KEY` 时，服务重启会生成新密钥。更换电脑地址时应重新配对。Android 应用优先尝试 USB，失败后可使用已配置的局域网地址。无线选模密钥与开发者 AI 密钥用途不同。只使用装配功能时，后者留空。

**更新与回退**　旧版「拼搭台·联动」1.2 与新版「小搭」1.2.1-preview 的版本号均为 3。两份现场 APK 已核对签名一致。回退前核对旧包来源与签名，使用原包覆盖安装，避免卸载导致收藏及配对信息丢失。不同签名无法直接覆盖安装。

## 6.4　P4 灯控

先按[电气设计](03-electrical.md)核对灯组、供电和共地。从仓库根目录进入 `07_Hardware/p4`，将 [setup_key.example.h](../07_Hardware/p4/main/setup_key.example.h) 复制成同目录的 `setup_key.h`。在此文件中定义 1 至 32 字节的热点名 `AP_NAME` 和 8 至 63 字节的口令 `SETUP_KEY`。去掉示例中的编译阻断行。已有本地配置时保留原文件。

在已初始化的 ESP-IDF 环境中运行 `idf.py -DIDF_TARGET=esp32s3 build`。核对目标板与串口后再按现场烧录流程操作。可通过 [setup.html](../07_Hardware/p4/setup.html) 使用 USB 串口配网，也可连接灯板热点，使用串口给出的网关地址打开配置页。配网后，电脑控制台填写灯板接入局域网后取得的地址。先读状态、再分组试灯。仅由一个控制端发送颜色。

**表 11　从操作者一侧核对四组灯带**

| 控制组 | 料格 | 信号针 | 灯带 | 单组试亮请求体 |
| --- | --- | --- | --- | --- |
| 1 | 左上 | GPIO4、6 | L1、L3 | `{"1":[255,180,80]}` |
| 2 | 左下 | GPIO15、17 | L5、L7 | `{"2":[255,180,80]}` |
| 3 | 右上 | GPIO1、42 | L2、L4 | `{"3":[255,180,80]}` |
| 4 | 右下 | GPIO40、38 | L6、L8 | `{"4":[255,180,80]}` |

单组写入只更新指定组。逐组测试前先停用电脑自动控灯，向灯板发送全灭指令。每核对一组就清零一次，防止上一组的颜色干扰判断。下面的示例只点亮第 1 组，回读后等待人工观察，最后清零。

```powershell
$ip = Read-Host '灯板当前 IPv4'
$api = "http://$ip/api"
$off = '{"1":[0,0,0],"2":[0,0,0],"3":[0,0,0],"4":[0,0,0]}'
function Send-BinColors([string]$json) {
  Invoke-RestMethod $api -Method Post -ContentType 'application/json' `
    -Body $json -TimeoutSec 4 -NoProxy | Out-Null
}
try {
  Send-BinColors $off
  Send-BinColors '{"1":[255,180,80]}'
  $state = Invoke-RestMethod "$api/state" -NoProxy -TimeoutSec 4
  ConvertTo-Json -InputObject $state.groups -Depth 3 -Compress
  Read-Host '核对左上两条灯带后按回车'
} finally { Send-BinColors $off }
```

状态字段 `groups` 按组号返回原始 RGB。固件对每个分量取 (分量 × 16 + 127) ÷ 255 的整数商，再依 GRB 排列。例如暖黄指令的 RGB 为 (255, 180, 80)，实际发送给灯带的 GRB 为 (11, 16, 5)。回读正常时仍需目视检查两条灯带。

## 6.5　正常停机

先在控制台选择「熄灯并停用」，核对四组回读和实物均已灭灯。停止相机，关闭展示端，再退出主机服务。任务若需恢复，保留主服务生成的本地进度文件。不要把该文件、USB 序列号、会话凭据或手机签名提交到仓库。

---

[5　试验记录与交付文件](05-records.md) · [目录](README.md) · [Word 完整版](../07_Hardware/report/hardware_report_R18.docx) · [7　装配流程与通信接口](07-operation.md)
