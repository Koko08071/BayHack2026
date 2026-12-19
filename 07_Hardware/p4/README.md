# P4 四组灯控

使用 ESP-IDF 5.5.5，目标为 ESP32-S3 N16R8。复制 main/setup_key.example.h 为 main/setup_key.h，用 1 至 32 字节的自定义热点名定义 AP_NAME，用本机专用的 8 至 63 字节热点口令定义 SETUP_KEY，去掉示例中的编译阻断行。不要提交该文件。在已初始化的 ESP-IDF 环境中执行以下命令。

```powershell
idf.py -DIDF_TARGET=esp32s3 build
node tests/test_pages.cjs
```

核对设备型号与串口后再烧录。可使用 setup.html 经 USB 串口配网，也可连接设备的配置热点，用 HTTP 打开串口启动日志中的热点网关地址。配网后读取设备在当前可信局域网内的实际地址。控制 API 未配置公网认证。

扩展板双 USB-C 朝上，详见 [排针图](wiring-8.svg) 和 [报告第 3 节](../report/hardware_report_R18.docx)。1 至 4 组 GPIO 依次为 4/6、15/17、1/42、40/38。每组两条，各 10 颗。断电接线，外接稳压 5 V，灯带与主控共地。装配后逐组目视核对料格位置。

将 `{"1":[255,180,80]}` 作为 application/json 发往 `POST /api`，仅改变第 1 组。使用 `GET /api/state` 回读四组输入颜色。关闭时发送 `{"1":[0,0,0],"2":[0,0,0],"3":[0,0,0],"4":[0,0,0]}`。读数代表控制器状态，灯珠发光仍须目视检查。
