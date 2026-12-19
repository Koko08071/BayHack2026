# 现场组装台

从仓库根目录按 [快速启动](../../README.md) 安装。Go 服务内嵌网页、两套模型及步骤，摄像头程序在本机运行，运行时无需云端推理或 API 密钥。Windows 以外的系统须调整可执行文件名和启动命令。

## 运行配置

- `Start-Demo.cmd` 仅产生合成图像。完整装配需要对应的实物或测试输入。
- `Start-DroidCam-USB.cmd` 需要 Android 后置摄像头、已授权的 USB 调试、DroidCam 和 ADB。准备独立显示端可避免摄像与显示争用。
- `Start-Local-Maix.cmd` 使用 SSH 适配器。先在本机配置并校验 SSH 主机别名，将其写入环境变量 `MAIX_SSH_HOST`，板端需支持 maix.camera 和 maix.image。默认不管理板端 launcher。
- [示例配置](config.example.ps1) 只展示环境变量，启动脚本不会读取私有配置文件。相机服务默认回环端口 18769，主机从 8000 至 8009 选择空闲端口。默认不写相机帧。需要调试时才设置 MAIX_SAVE_FRAMES=1，缓存约 150 秒，停机后需另行清理。
- 创建一次性会话密钥的逻辑在 Source 中。勿向公网转发控制端口、提交真实口令、手机序列号、抓帧或运行状态。手机端和电脑端只启用一方控灯。

## 重建与验证

使用 Python 3.11、Go 1.24.6+ 和 Node.js 22.12+。主要依赖见 Camera/requirements.txt、Source/go.mod 与 Source/mobile/package-lock.json。首次构建电脑页面和手机端需安装依赖，已有的嵌入文件可直接用于 Go 构建。

```powershell
.\.venv\Scripts\python.exe Workbench/build.py
Set-Location Source/mobile
npm ci
npm test
npm run offline
Set-Location ..
go test -buildvcs=false .
go build -buildvcs=false -o ../Matter-Server.exe .
Set-Location ..
.\.venv\Scripts\python.exe -B -m unittest discover -s Tests -p "test_*.py"
.\.venv\Scripts\python.exe -B Tests/agent_skills.py
node Tests/subject.cjs
```

Workbench 存放三维资产、视图与前端构建脚本。Source/mobile 生成浏览器展示页，对应服务器的 /ws 和模型接口。Android 联动应用在独立的 [EntryMobile](../EntryMobile/README.md) 目录。完整步骤及恢复条件见[运行说明](../../docs/07-operation.md)。Camera/live 包含推理代码与运行所需模型。Tests 中的独立训练、截图回放和浏览器脚本另需对应素材或 Playwright，不属于上面的离线单元测试。训练原始照片、实拍缓存、机器专用工具链和完整训练集不随仓库分发。复训前另行准备已获授权、符合各脚本输入格式的样本，保留原权重副本。

[装配步骤与联调操作](现场联调.md)　[硬件与资料来源](../../07_Hardware/)　[验证记录](../../04_Evaluation/R18/)
