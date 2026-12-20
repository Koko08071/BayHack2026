# 小搭 1.2.1-preview

[图纸库预览](../../docs/figures/library.png) · [我的图纸预览](../../docs/figures/saved.png) · [联动接口](../../docs/07-operation.md) · [回归测试](../../docs/08-verification.md)

手柄和黄翼飞机可在手机端选模，由电脑维护当前任务。其他图纸只提供原有浏览或演示功能。应用包名为 com.bayhack.matter.live，独立于早期拼搭台应用。

## 构建

Windows 上使用 PowerShell 7、Node.js 22、JDK 21 和 Android SDK。设置 JAVA_HOME 和 ANDROID_HOME，安装 Android Platform 35、Build Tools 35.0.0 与 Platform Tools，将 adb 加入 PATH。其他 SDK 布局可设置 MATTER_TOOLS 指向构建工具目录、MATTER_PLATFORM 指向 android.jar。

    npm ci
    ./Build-Live.ps1 -Web

脚本先用 Vite 构建 React 页面，再编译 native 下的 WebView 应用并校验资源路径。输出文件为 release/Matter-Live.apk。首次构建会在当前 Windows 用户的本地应用数据目录 Matter-Live-Dev 下创建开发签名，覆盖安装需要原签名。不要提交签名文件、私有配置或已配对设备日志。

## 接入与核验

1. 根据[组装台说明](../AssemblyStation/)启动电脑服务。USB 联动要求主服务使用 8000 端口，保留控制台页面。准备展示手机，开启并授权 USB 调试，运行 adb devices 确认展示机与摄像机各自的序列号。
2. 在本目录执行下面的命令，将变量替换为本机值。仅在首次安装或更新时加 -Install。USB 重新连接后重新建立端口映射。

       ./Connect-Live.ps1 -Serial $displaySerial -CameraSerial $cameraSerial -Install -Open

3. 点击手柄或黄翼飞机，核对电脑任务和手机步骤。取件时以电脑识别和灯板为准。轻触投影页可查看提示、切换镜像或返回。切换模型前先确认当前任务可以结束。
4. 无线模式下将两端接入同一可信局域网，在连接设置中填写电脑的实际地址、端口和当前会话选模密钥。仅在本机向 http://127.0.0.1:8000/api/model-key 发送带 X-Matter 请求头（值为 1）的 GET 请求读取密钥，不要将其写入代码。开发者 AI 密钥可留空，模型选择及实时步骤同步无需调用云端 AI。

## 版本范围

应用沿用联动版的包名。首页可左右滑动选择手柄或飞机。语音结算须额外配套电脑服务、播放器和视频，仓库的电脑端仅支持基础联动。详见[装配流程与接口](../../docs/07-operation.md)。

## 来源与依赖

手机图纸页、封面、语音、字体及演示资源来自团队提供的移动端工程。联动功能使用 React、TypeScript、Vite、Android WebView 和电脑端 WebSocket 实现。工程含 Three.js、Capacitor、Noto Serif SC 字体切片和可选的第三方 AI 接口。依赖版本以 package-lock.json 为准，图纸及媒体遵循原作者授权。开发时使用 Codex 辅助集成、调试和整理说明。

## 图纸库复测

安装依赖后，运行 npm run build 和 node scripts/test-library.mjs。脚本会检查图纸搜索、收藏、最近打开、列表切换及四种屏幕尺寸，预览存放在 release/previews。可使用 BROWSER_BIN 指定 Chrome 可执行文件。图纸库内的手柄和飞机直达联动任务，从「我的图纸」进入时先打开详情页。
