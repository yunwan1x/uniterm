# Fork 功能回归

当前范围来自本地 `main` 与 `upstream/main` 的差异。本轮基线为 `ddd57ed9`。自动套件聚焦 fork 新增、修改的行为，以及和上游接口交接的地方。

## 运行

使用 Go 1.26.3 和 Node 24。首次运行或合并了新的 Go bindings 后，先生成 bindings 并安装前端依赖。

```sh
CGO_ENABLED=0 wails3 generate bindings -f '-tags server,purego,production' -clean=true
npm --prefix frontend ci --no-audit --no-fund
./scripts/test-fork.sh
```

可以用 `NODE_BIN` 指定 Node 可执行文件的绝对路径。脚本会重建前端产物，Go 测试使用 `server,purego`。默认设备测试使用回环连接和模拟协议端。Redroid 实机用例需要显式设置 `UNITERM_ANDROID_LIVE=1`，并准备 [独立测试设备](../tools/android/README.md)。

## 自动覆盖的功能

| 功能 | 回归点 |
| --- | --- |
| Android 投屏 | 连接表单到会话的启动顺序、ADB 密钥隔离与配对校验、画质与动态码率、分辨率与 DPI 回退、控制消息、音视频 Worker、浮窗还原、关闭标签时清理会话、最终断开与重连时发送不同的媒体指令。 |
| RDP 渲染与重连 | GFX 和 AVC 队列、滑动与脏区域、GPU 合成和 Canvas 回退、首帧和 xrdp DPI、分辨率变化、过期连接清理、代理握手和标准 RDP 通道。 |
| xrdp 远端桌面缩放 | Retina 帧缓冲尺寸在远端 100% 与 200% 间保持一致，RandR DPI 达到 XFCE 2× 阈值，连接偏好保存和恢复为跟随屏幕。 |
| RDP 音频与设备 | PCM 缓冲、Worklet 与主线程回退、重连保留静音、迟到的 Worker 音频端口清理、麦克风与摄像头权限和桥接。 |
| RDP 剪贴板和浮窗 | 文本和图片、浏览器批量文件、传输取消、剪贴板确认与按键顺序、断开后停止待确认粘贴、弹出和还原时复用 canvas。 |
| RDP 浮动键盘 | 104 个独立键位、数字和标点的 Shift 双层键帽、左右修饰键、一次性和锁定修饰键、导航键及小键盘扫描码。IronRDP 的输入测试覆盖 Pause 的四段按键序列。 |
| 远程桌面公共界面 | RDP、VNC、Android 的帧率和接收码率计算，VNC 画面与剪贴板编码，共享全屏工具条、快捷键和标签关闭。 |
| 代理和网关 | RDP、VNC、SPICE 和 Android 的心跳、WebSocket 生命周期、HTTP 代理和 SSH 跳板，长连接与文件传输的工作进程保活，TLS 和隔离头。 |
| Mosh | UDP 复用 SSH 实际连接的地址、等待认证响应、超时与取消。 |
| 凭据和服务器边界 | 服务重启识别凭据模式、同步凭据存储、Android RPC 分类、服务端本机抓包限制、写文件路径防护。 |
| 数据和界面 | 表格列偏好和旧键兼容、查询工具栏到网格的可见列传递、选区重新索引、Kubernetes Owner 和 Secret、面板换行、AI 消息复制、fork 翻译覆盖与回退。 |
| 构建 | 生产 Vite 构建加载 fork 的 WASM 和 Worker，KoolCenter 安装、启动、配置及卸载脚本的 shell 语法。 |

## 实机补测

| 环境 | 检查项 |
| --- | --- |
| Android 真机或独立 redroid | 投屏及音频、Home/Back 和触控、断开时按设置暂停媒体、文件往返、摄像头切换、Wi-Fi 配对和原生 PiP。Wi-Fi 配对需要 Android 真机。 |
| Windows RDP 和 xrdp | 原生 GFX/AVC、旧标准安全模式、伸缩分辨率后音频继续播放、远端壁纸、图片双向剪贴板、实际麦克风与摄像头。可用 [RDP 实机脚本](../tools/ironrdp/live/README.md)。 |
| 桌面浏览器与 macOS | VNC 长连接和画面统计、全屏工具条的悬停与触控、macOS 原生红黄绿按钮的位置与操作。 |
| Docker 与 KoolCenter | 在测试环境构建镜像和 ARM64 离线包，核对前端版本、WASM 和启动健康检查。在测试路由器上检查原生设置页、保存、TLS 切换和升级后数据保留。 |
