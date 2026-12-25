# TTS Voice Sender · 多 TTS 服务 → OneBot v11

一个本地运行的轻量小工具：**输入文字 → 点确认 → 任选一家 TTS 服务合成语音（默认 WAV）→ 通过 OneBot v11 发到固定群聊或私聊**。

OneBot 协议端由你自己运行，本项目不打包、不安装、不修改它。

## 测试情况（重要）

> **目前仅实际测试过 FishAudio + SnowLuma（OneBot v11 实现）这一种组合。**

- ✅ **已实测**：FishAudio TTS(API) 的语音合成、测试连接、前导静音、试听与发送；SnowLuma（OneBot v11）的 HTTP API 连接、读取群聊 / 私聊、发送 `record` 语音段。
- ⚠️ **已适配但尚未用真实账号实测**：OpenAI、StepFun、DeepSeek、MiMo、Genie、Edge、GSV（GPT-SoVITS 本地）、GSVI、阿里云百炼、Azure、MiniMax、火山引擎、Gemini、ElevenLabs 共 14 家服务，以及通用的「自定义 TTS(API)」供应商。它们按各家官方文档与参考实现编写，并通过了模拟请求的自动化测试，但实际可用性可能随官方接口、模型、账号权限或网络环境变化而不同，使用前请先在设置页点击「测试连接」。
- ✅ **已通过自动化测试**：SOCKS4 / SOCKS4a / SOCKS5 代理（本地模拟 SOCKS 代理服务器 + HTTP 目标，含用户名密码认证、域名解析、重定向、二进制响应、取消中止与 FishAudio 代理合成），尚未用真实 SOCKS 代理服务实测。
- ⚠️ **其他 OneBot v11 协议端未实测**：除 SnowLuma 外的协议端（NapCat、Lagrange、LLOneBot 等）理论上兼容 OneBot v11 的 `record` 语音段，但本项目没有逐一验证。
- 欢迎把自己实测通过的服务 / 协议端组合反馈到 Issue，帮助完善这份列表。

## 功能

- 简单的网页界面：输入文字，点击「确认并发送语音」即可；点击发送后输入框会自动清空，方便直接输入下一条（发送失败时会恢复原文便于重试）。
- **发送前检查 OneBot 连接**：点击「确认并发送语音」前会先测试 OneBot 是否连接成功；失败时给出提示、保留文字且不请求 TTS。
- **发送队列（并发合成 + 顺序发送）**：第一条还在合成 / 发送时，可以继续输入并点击发送，后续消息会自动进入「发送队列」并**立即开始并发合成**，不必等待上一条合成完毕；但 OneBot 发送仍严格按队列顺序，只有上一条确认发送成功才会发送下一条。语音合成失败时会**自动重试 1 次**，仍失败则队列**自动暂停**；OneBot 发送失败**不会自动重试**，会直接报错并暂停队列。点击「重试此条」时，如果语音已经合成好，会直接复用已生成的语音重新发送，不再重复请求语音合成；合成失败后的重试才会重新合成。队列暂停后由你选择「重试此条」或「跳过并继续」。排队中的消息在发出前还可以手动操作：点击「暂停队列」会停止发起新的任务，等待进行中的合成 / 发送完成后暂停；每条排队 / 已合成待发送消息旁有「删除」按钮，也可以「清空排队」，暂停后点「继续发送」即可恢复。正在并发合成或发送的条目旁也会显示「暂停」「删除」按钮：点击后会立即中止其他正在进行的合成 / 发送请求并自动暂停整个发送队列；点「暂停」的条目会保留为「已暂停」，点「继续发送」会重新处理这条消息，点「删除」则从队列移除（若已没有其他排队消息，队列自动回到空闲）。
- **快速发送快捷键**：默认 `Ctrl + Enter`，点击输入框右下角的快捷键按钮即可自定义（至少包含 Ctrl / Alt / ⌘ 之一，例如 `Alt + S`、`Ctrl + Shift + Enter`）；录制时按 `Esc` 取消、按 `Delete` 或 `Backspace` 恢复默认，设置保存在浏览器本地。
- **16 家语音合成服务**：FishAudio、OpenAI、StepFun、DeepSeek、MiMo、Genie、Edge、GSV（GPT-SoVITS 本地）、GSVI、阿里云百炼、Azure、MiniMax、火山引擎、Gemini、ElevenLabs，以及可接入未覆盖第三方接口的「自定义 TTS(API)」。
- **自定义供应商**：在提供商列表选择「自定义 TTS(API)」，填写完整请求地址、API Key（可选）与 JSON 请求体模板（支持 `{{text}}`、`{{model}}`、`{{voice}}`、`{{format}}`、`{{speed}}`、`{{apiKey}}` 占位符），即可接入列表中没有的第三方 HTTP 语音接口；支持直接返回音频，或从 JSON 响应的指定字段读取 Base64 / 音频 URL。
- 每家服务的配置分别保存，切换提供商不会互相覆盖；设置页用卡片选择提供商，下方自动显示对应的配置表单。
- 固定发送目标：一次设置群号（或 QQ 号），以后直接发送；主页目标横幅上可一键切换当前发送的是群聊还是私聊。群聊和私聊会分别记录最近保存 / 使用过的历史会话（每类最多 8 条）：主页目标横幅的「历史」按钮可查看群聊 / 私聊历史并一键切换（弹层整体固定紧凑高度 260px，群聊、私聊列表各自独立下拉滚动，历史再多也不会超出或被页面遮挡），设置页的目标分区也能点击历史标签快速填入，不用每次重新搜索。历史会话保存在本机 `data/config.json` 中，关闭 cmd 窗口重启程序后仍会保留。每条历史记录右上角都有小 ❌ 可单独删除；主页「历史」下拉顶部有「一键删除」可清空全部历史，设置页「历史会话」右侧的「一键删除」会清空当前类型（群聊或私聊）的全部历史。删除当前发送目标的历史记录不会影响当前目标本身，重启或保存其他设置后也不会被自动加回。
- 每个 API 类服务都支持可选的 HTTP / HTTPS / SOCKS4 / SOCKS5 代理、API Base URL 覆盖和请求超时设置；设置页可单独「测试连接」。
- 每次合成自动在语音开头加入固定的 **0.5 秒**前导延迟：WAV 直接写入精确静音；FishAudio 的 MP3 / OPUS 使用停顿标签。
- OneBot v11 连接：支持 **HTTP API** 和 **正向 WebSocket**；可从 OneBot 读取群列表、私聊好友列表并关键词搜索。
- 「仅试听」：只调用所选语音服务，在本机播放，不发送到 QQ。试听后再点「确认并发送语音」时，如果输入文字没有改变，会直接复用刚试听的音频发送，不再重复请求 TTS 合成；修改文字后才会重新合成。关闭试听播放器不影响复用；重新试听或保存设置会刷新 / 清除缓存（发送后试听缓存即用掉）。
- **自动检查更新**：打开页面、切回标签页以及之后每 10 分钟会在后台请求 GitHub Releases 最新版本；如果比当前版本新，右上角显示蓝色「更新↑」，点击前往对应 Release 下载页；没有更新时隐藏。访问顺序固定为：**直连 GitHub → 代理连接 GitHub（环境 / 系统 / 常见本机代理端口，HTTP / HTTPS 与 SOCKS4 / SOCKS5）→ 其他 GitHub 入口（GitHub Raw main 分支 package.json、旧仓库名入口）→ GitHub 加速地址 → 镜像仓库（jsDelivr / Statically / GitMirror 等）**，同一层内并发尝试、单次 5 秒超时、总上限 30 秒。**只有直连或代理连接 GitHub 成功时才会把该方式保存为常用方式**（`data/update-method.json`，不含代理账号密码，下次优先尝试）；如果本次是靠其他 GitHub 入口 / 加速地址 / 镜像仓库获取到版本，不会保存它们，下次仍会从直连开始按上述顺序尝试（旧版本保存过的镜像 / 加速地址记录会在启动时被忽略并清理）。常用方式失效时会按该顺序重新尝试，成功后再更新保存。
- 密钥只保存在本机 `data/config.json`，网页服务默认只监听 `127.0.0.1`。

## 支持的语音服务

| 提供商 | 类型 | 默认模型 / 音色 | 输出格式 | 备注 |
| --- | --- | --- | --- | --- |
| FishAudio TTS(API) | API | `s3-pro-free` + 音色 Reference ID | WAV / MP3 / OPUS | 默认提供商；可选 `s3-pro`、`drama-3`、`s2.1-pro`、`s2-pro`、`s1` 等；可在音色库复制 32 位 Reference ID |
| OpenAI TTS(API) | API | `tts-1` + `alloy` | WAV / MP3 / OPUS | 支持兼容 `/audio/speech` 的中转地址 |
| StepFun TTS(API) | API | `stepaudio-3-tts` + `wenrounvsheng` | WAV | OpenAI 兼容接口；可选 `stepaudio-2.5-tts`、`step-tts-2`、`step-tts-mini`、`step-tts-vivid` |
| DeepSeek TTS(API) | API | `stella`（女声）/ `tide`（男声） | WAV | 官方 `/v1/tools/tts`，不支持调节语速 |
| MiMo TTS(API) | API | `mimo-v2.5-tts` + `mimo_default`；可选 VoiceClone / VoiceDesign | WAV / MP3 | 支持风格提示、方言与参考文本；模型列表含全部 4 个 V2.5 语音模型（ASR 为语音识别，不用于合成） |
| Genie TTS | 本地 | 角色 `mika` | WAV | 调用本机 Python 中安装的 `genie_tts`，需自行部署模型 |
| Edge TTS | 免费在线 | `zh-CN-XiaoxiaoNeural` | MP3 | 无需 API Key，需要能访问微软在线朗读服务 |
| GSV TTS(Local) | 本地 | GPT-SoVITS `api_v2.py`（默认 `127.0.0.1:9880`） | WAV / MP3 | 需填写参考音频路径与参考文本 |
| GSVI TTS(API) | API | GPT-SoVITS Inference（默认 `127.0.0.1:8000`） | WAV | 按角色、版本、情绪推理并下载音频 |
| 阿里云百炼 TTS(API) | API | `cosyvoice-v3-flash` + `longanyang` | WAV / MP3 / OPUS | 支持 CosyVoice、Qwen-Audio-TTS 等模型与表达指令 |
| Azure TTS | API | `zh-CN-YunxiaNeural`（风格 `cheerful`） | WAV / MP3 / OPUS | 填写订阅密钥与区域即可，走 SSML |
| MiniMax TTS(API) | API | `speech-02-turbo` + `female-shaonv` | WAV / MP3 | 需要 API Key 与 GroupId |
| 火山引擎 TTS(API) | API | 需填写 `voice_type` | WAV / MP3 | V1 HTTP 非流式接口，需要 AppID / Access Token / Cluster |
| Gemini TTS | API | `gemini-3.8-flash-tts` + `Leda` | WAV | 可选 3.8 Flash-Lite / 3.1、2.5 预览模型；3.8 返回 WAV，旧版 PCM 自动封装；国内网络通常需要代理 |
| ElevenLabs TTS(API) | API | `eleven_multilingual_v2` + `JBFqnCBsd6RMkjVDRZzb` | WAV / MP3 / OPUS | WAV 通过 PCM 24kHz 自动封装 |
| 自定义 TTS(API) | API | 自行填写请求地址与 JSON 请求体模板 | WAV / MP3 / OPUS | 接入列表未覆盖的第三方 HTTP 接口；支持自定义鉴权请求头、附加请求头与 JSON 响应音频字段（Base64 / URL） |

> 各服务的可用模型、音色和接口字段可能随官方调整而变化；界面中所有模型、音色、Base URL 均可在高级选项或输入框中手动修改。

## 环境要求

- Windows / macOS / Linux
- Node.js **22 或更高版本**（使用内置 `fetch`、`WebSocket` 与 `undici`，并通过 `ws` 连接 Edge TTS / OneBot WebSocket）
- 已运行并登录的 OneBot v11 协议端，并开启 HTTP 或正向 WebSocket 服务
- 所选语音服务对应的 API Key，或本地部署的 GSV / GSVI / Genie TTS 环境

## 下载与 Release 版本

GitHub Releases 中每个版本提供两个压缩包，按需选择：

| 压缩包 | 是否需要安装 Node.js | 适用平台 | 说明 |
| --- | --- | --- | --- |
| `tts-voice-sender-vX.Y.Z-no-node.zip` | 需要（Node.js 22 或更高版本） | Windows / macOS / Linux | **不含 Node.js 运行时**，体积较小；已内置 `node_modules` 依赖，装好 Node.js 后即可直接运行 |
| `tts-voice-sender-vX.Y.Z-win-x64-with-node.zip` | **不需要** | 64 位 Windows 10 / 11 | **已内置 Node.js 22 LTS**（`runtime\node.exe`）与 `node_modules` 依赖，解压后双击 `start.cmd` 即可使用，适合不想安装 Node.js 的用户 |

- 两个版本的功能完全相同，区别只在于是否自带 Node.js 运行时。
- macOS / Linux 用户请下载「不含 Node.js」版本，安装 Node.js 22+ 后运行 `npm start`（或 `./start.sh`）。
- 下载后可对照 Release 中的 `SHA256SUMS.txt` 校验文件完整性。
- 如果选择自己克隆源码运行，则先执行 `npm install` 安装依赖。

## 快速开始

### Windows（推荐使用 Release 压缩包）

- 下载 `*-win-x64-with-node.zip`：解压后直接双击目录里的 `start.cmd`，无需安装 Node.js。
- 下载 `*-no-node.zip`：先安装 Node.js 22 或更高版本，再双击目录里的 `start.cmd`。

也可以在本目录打开终端：

```powershell
npm install
npm start
```

启动后会自动打开：

```text
http://127.0.0.1:5000
```

如果 `5000` 已被占用，程序会自动依次尝试 `5001`、`5002`……直到找到可用端口，实际地址以启动窗口输出的「界面地址」为准。

### 首次配置

点击页面右上角「设置」。三个分区各有独立的保存按钮，可以分别保存，保存后立即生效，不必一次全部填完：

1. **语音合成服务**
   - 在「提供商」卡片中点选要使用的服务（共 16 家，最后一张卡片「自定义 TTS(API)」可接入未覆盖的第三方接口）。
   - 下方会自动显示该服务的配置项；每家服务的配置分别保存，来回切换不会丢失。
   - 每个 API 服务都有「测试连接」：会用当前表单内容生成一小段测试语音（可能计入用量，不会自动保存或发送到 QQ）。
   - 点击本区「保存语音设置」即可启用该服务；之后再切换提供商，只需点选并保存。
   - 带 `API Key` 的服务：已保存时输入框留空即保持不变，也可以勾选「清除已保存的 API Key」。
   - 「高级设置」中通常包含 API Base URL、代理地址和请求超时。代理支持 HTTP / HTTPS 与 SOCKS4 / SOCKS5：`http://用户名:密码@主机:端口`、`socks5://主机:端口`（可带 `用户名:密码@`，支持无认证与用户名密码认证）、`socks5h://`、`socks://`、`socks4://`（由本机解析目标域名）、`socks4a://`（域名交给代理解析）。
2. **OneBot v11**
   - 连接方式选 `HTTP API` 或 `正向 WebSocket`。
   - HTTP 默认地址：`http://127.0.0.1:3000`
   - 正向 WS 默认地址：`ws://127.0.0.1:3001`
   - Access Token：与 OneBot 协议端的网络配置保持一致，没有就留空。
   - 填好后点击本区「保存 OneBot 设置」；也可以点击「保存并测试 OneBot」，保存后立即检查连接。
3. **固定发送目标**
   - 群聊和私聊目标分别保存，切换「群聊 / 私聊」不会互相覆盖；发送时使用当前选中的会话类型。
   - 主页目标横幅右侧的「切换到群聊 / 切换到私聊」按钮可以直接切换已保存的两种目标，无需打开设置；如果另一类型还没保存过目标，会打开设置并定位到该类型。
   - 私聊填入 QQ 号后，会自动通过 OneBot 查询并填入会话昵称。
   - 私聊也可以从 OneBot 读取好友列表，并支持按 QQ 号、昵称或备注搜索后选择。
   - 保持「群聊」，点击「保存并读取」读取群列表（会先保存 OneBot 设置），从下拉框选择目标群；也可以直接手填群号。
   - 选择或填写完成后，点击本区「保存发送目标」。已保存过的群聊 / 私聊会自动进入「历史会话」（每类最多保留 8 条），设置页可点击历史标签快速填入；主页目标横幅右侧的「历史」按钮可一键切换到任意历史群聊 / 私聊。

全部设置完成后，点击底部「保存并关闭」关闭设置窗口即可。

之后只需要：输入文字 → 点击「确认并发送语音」。点击发送时会先实际检测 OneBot 是否连接：若未连接会提示「OneBot 未连接」，保留输入框内容，不加入发送队列，也不会请求语音合成；恢复连接后可直接再次点击发送。合成和发送进度会依次显示在步骤条上；点击发送后输入框会自动清空，可直接输入下一条。如果上一条还在合成 / 发送，新消息会自动进入页面上的「发送队列」并立即并发合成（不再等待上一条合成完成），但发送严格按先后顺序、上一条发送成功后才会发送下一条，每条消息的状态（排队中 / 合成中 / 待发送 / 发送中 / 重试中 / 已发送 / 失败 / 已跳过）都可以在队列列表中看到。语音合成失败会自动重试 1 次，仍失败时队列自动暂停；OneBot 发送失败不会自动重试，直接报错并暂停。暂停后显示「重试此条」「跳过并继续」按钮：发送失败后点「重试此条」会直接使用已经生成的语音重新发送，不再请求语音合成；合成失败后重试才会重新合成。处理完后才会继续发送后面的消息。队列处理过程中也可以随时点击「暂停队列」（等待进行中的合成 / 发送完成后生效；已合成好的音频会保留，继续后直接发送），排队中的消息可在发出前单独「删除」或「清空排队」，手动暂停后可点「继续发送」恢复。正在合成 / 发送中的条目也可以直接点旁边的「暂停」或「删除」：会立即中止所有正在进行的合成 / 发送请求并自动暂停发送队列；点「继续发送」可恢复（被暂停的条目会重新处理）。

在输入框里也可以直接按快速发送快捷键（默认 Ctrl + Enter）；想换按键时，点击输入框右下角的 Ctrl + Enter 快速发送 按钮，按下新的组合键即可立即生效并记住。

## 各语音服务配置要点

- **FishAudio TTS(API)**：在 <https://fish.audio/app/api-keys> 创建 API Key；在 <https://fish.audio/discovery> 选音色并复制页面地址中的 32 位 Reference ID。默认模型 `s3-pro-free`，可选 `s3-pro`、`drama-3`（表现力模型，官方没有单独的 `drama` 模型）、`s2.1-pro`、`s2-pro`；`s2.1-pro-free` 为旧版免费模型、`s1` 将于 2026-12-31 退役，目前仍可调用。
- **OpenAI TTS(API)**：在 <https://platform.openai.com/api-keys> 创建 API Key。Base URL 需包含版本路径（默认 `https://api.openai.com/v1`），兼容 `/audio/speech` 的中转服务也可以直接使用。
- **StepFun TTS(API)**：在阶跃星辰开放平台创建 API Key，默认模型 `stepaudio-3-tts`、音色 `wenrounvsheng`，接口返回 WAV。模型还可选 `stepaudio-2.5-tts`、`step-tts-2`、`step-tts-mini`；`step-tts-vivid` 官方不再推荐但历史请求仍兼容。
- **DeepSeek TTS(API)**：在 <https://platform.deepseek.com/api_keys> 创建 API Key，音色为 `stella`（女声）或 `tide`（男声），可选是否过滤 Markdown；接口不支持语速调节。
- **MiMo TTS(API)**：在小米 MiMo 开放平台创建 API Key。模型下拉列表包含 `mimo-v2.5-tts`（默认，需要音色，如 `mimo_default` / `default_zh` / `default_en`）、`mimo-v2.5-tts-voiceclone`（音色克隆，需在「音色样本文件」填写本机 wav / mp3 文件路径，Base64 后不超过 10 MB，工具会读取并转成 `data:audio/…;base64,…` 作为 `audio.voice`）、`mimo-v2.5-tts-voicedesign`（音色设计，不需要音色，需在「参考文本 / 音色描述」中填写音色设计描述，如「温柔的年轻女声」）；列表里同时列出了 `mimo-v2.5-asr`，它是语音识别模型，不能用于本工具的语音合成。风格提示与方言会写入开头的 `<style>…</style>`。
- **Genie TTS**：需要本机 Python 环境已安装 `genie_tts` 包并准备好角色模型。在设置中填写 Python 命令（如 `python` 或虚拟环境里的 `python.exe`）、角色名称、语言、可选的 ONNX 模型目录 / 参考音频 / 参考文本。合成时由本工具启动 Python 子进程生成 WAV。
- **Edge TTS**：免费、无需 API Key，默认音色 `zh-CN-XiaoxiaoNeural`，原生输出 MP3（所以该服务的格式固定为 MP3）。需要能访问 `speech.platform.bing.com`；网络不通时可在该服务里填写 HTTP / HTTPS 代理（Edge 使用 WebSocket，暂不支持 SOCKS 代理）。
- **GSV TTS(Local)**：先启动 GPT-SoVITS 的 `api_v2.py`（默认端口 9880），填写 API 地址、参考音频路径、参考音频文本与语言；可选填写 GPT / SoVITS 权重路径，工具会在合成前调用 `/set_gpt_weights`、`/set_sovits_weights` 切换模型。
- **GSVI TTS(API)**：先启动 GPT-SoVITS Inference（GSVI）服务（默认 `http://127.0.0.1:8000`），填写角色 / 模型名称（`model_name`）、版本、语言与情绪；如果服务开启了 Bearer 鉴权再填写 API Key。工具会调用 `/infer_single` 并下载返回的 `audio_url`。
- **阿里云百炼 TTS(API)**：在 <https://bailian.console.aliyun.com/> 创建 API Key。默认使用非实时 HTTP 接口 `POST /api/v1/services/audio/tts/SpeechSynthesizer`，默认模型 `cosyvoice-v3-flash`、音色 `longanyang`；可选 CosyVoice（`cosyvoice-v3.5-flash` / `cosyvoice-v3.5-plus` / `cosyvoice-v3-flash` / `cosyvoice-v3-plus` / `cosyvoice-v2`）、Qwen-Audio-TTS（`qwen-audio-3.1-tts-flash` / `qwen-audio-3.1-tts-plus` / `qwen-audio-3.0-tts-flash` / `qwen-audio-3.0-tts-plus`）与 `qwen3-tts-flash`。若控制台要求业务空间域名，可在「高级设置」填写业务空间 ID，工具会改用 `https://{业务空间ID}.cn-beijing.maas.aliyuncs.com`。
- **Azure TTS**：在 Azure 门户创建 Speech 资源，填写「密钥」与「区域」（如 `eastus`、`eastasia`）。默认音色 `zh-CN-YunxiaNeural`、风格 `cheerful`、角色 `Boy`；部分音色不支持风格或角色，留空即可。
- **MiniMax TTS(API)**：填写 API Key、GroupId（控制台「账户管理 → 基本信息」）、模型（默认 `speech-02-turbo`；可选 `speech-2.8-hd` / `speech-2.8-turbo`、`speech-2.6-hd` / `speech-2.6-turbo`、`speech-02-hd`、`speech-01-hd` / `speech-01-turbo`）和音色 ID（默认 `female-shaonv`）。国际站可把 API 地址改为 `https://api.minimaxi.com/v1/t2a_v2`。
- **火山引擎 TTS(API)**：在火山引擎豆包语音控制台创建应用，填写 AppID、Access Token、Cluster（默认 `volcano_tts`）和音色类型 `voice_type`。当前适配的是 V1 HTTP 非流式接口（`https://openspeech.bytedance.com/api/v1/tts`），不支持「豆包语音合成模型 2.0」的音色。
- **Gemini TTS**：在 <https://aistudio.google.com/apikey> 创建 API Key，默认模型 `gemini-3.8-flash-tts`、音色 `Leda`，可填写风格提示词。模型还可选 `gemini-3.8-flash-lite-tts`；`gemini-3.1-flash-tts-preview`、`gemini-2.5-pro-preview-tts`、`gemini-2.5-flash-preview-tts` 为旧版预览模型（官方计划 2027-01-30 关停，目前仍可调用）。Gemini 3.8 返回完整 WAV，工具会直接使用并添加前导静音；旧版预览模型返回 PCM 时会自动封装为标准 WAV。国内网络通常需要填写代理。
- **ElevenLabs TTS(API)**：在 <https://elevenlabs.io/app/settings/api-keys> 创建 API Key，填写 Voice ID（默认 `JBFqnCBsd6RMkjVDRZzb`，即 George），默认模型 `eleven_multilingual_v2`。模型还可选 `eleven_v4`、`eleven_v4_turbo`、`eleven_v3`、`eleven_v3_conversational`、`eleven_flash_v2_5`、`eleven_turbo_v2_5`、`eleven_flash_v2`、`eleven_turbo_v2`（Turbo 系列官方建议改用 Flash 系列，目前仍可用）。WAV 通过 PCM 24kHz 自动封装；也可选 MP3 / OPUS。
- **自定义 TTS(API)**：用于接入列表中没有覆盖的第三方 HTTP 语音接口（请求方式固定为 `POST`）。填写完整的请求地址；按第三方接口文档修改 JSON 请求体模板，模板中可使用占位符：`{{text}}`（合成文字）、`{{model}}`、`{{voice}}`、`{{format}}`（wav / mp3 / opus）、`{{speed}}`（数字，可不加引号）、`{{apiKey}}`。字符串占位符需要保留双引号，例如 `{"text": "{{text}}", "voice": "{{voice}}"}`。默认以 `Authorization: Bearer <API Key>` 鉴权，可在「高级设置」中改为其他请求头名称 / 前缀（例如请求头填 `X-API-Key`、前缀留空），或填写附加请求头 JSON。接口直接返回音频二进制时，「响应音频字段」留空即可；如果接口返回 JSON，则填写音频所在字段路径（如 `data.audio`、`data.url`、`data[0].url`），支持 Base64（可带 `data:audio/wav;base64,` 前缀）或音频 URL。默认模板对应 OpenAI 兼容的 `/audio/speech` 请求体。

## OneBot 需要怎样配置

在 OneBot 协议端的网络配置中开启下面任意一种服务：

- **HTTP 服务**：例如监听 `127.0.0.1:3000`，然后在本工具里选「HTTP API」，地址填 `http://127.0.0.1:3000`。
- **正向 WebSocket 服务（服务端）**：例如监听 `127.0.0.1:3001`，然后在本工具里选「正向 WebSocket」，地址填 `ws://127.0.0.1:3001`。不要把 OneBot 的「反向 WebSocket 客户端」目标地址填到这里——反向客户端和本工具都是客户端，两边不会建立连接。

本工具会调用这些 OneBot 动作：

- `get_login_info`：连接测试、显示机器人账号。
- `get_group_list` / `get_friend_list`：读取群聊 / 私聊列表。
- `get_stranger_info`：私聊填入 QQ 号后自动查询昵称。
- `get_group_info`：连接测试时尝试显示目标群名称（不支持也不影响发送）。
- `send_group_msg` / `send_private_msg`：发送 `record` 语音段。

> 本项目只实现 **HTTP 客户端** 和 **正向 WebSocket 客户端**。如果 OneBot 目前只配置了「反向 WebSocket」，请改为开启 HTTP 服务或正向 WS 服务，或者把 OneBot 的反向 WS 目标指向别的支持反向 WS 的程序。

确认 OneBot 协议端支持 OneBot v11 的 `record` 消息段，并且语音转码正常。本工具会把音频以 `base64://…` 放进 `record` 段发送；大多数服务默认输出 WAV，Edge TTS 输出 MP3，OneBot 协议端会自动转成 QQ 语音条。

## 常见问题

### 页面能打开，但 OneBot 测试失败

- 确认 OneBot 协议端已登录 QQ，且服务确实在运行。
- 确认端口与工具里填写的一致，地址填写的是服务根地址，例如 `http://127.0.0.1:3000`，不要带 `/send_group_msg`。
- 如果提示 401 / 403，检查 Access Token；清除旧 Token 后重新填写。
- 如果 OneBot 在其他机器或容器里，`127.0.0.1` 需要换成本工具所在机器能访问到的地址。

### 语音服务测试失败

- `401 / 403`：API Key / Token 无效或没有该模型、音色的权限。
- `402`：账户余额或额度不足（FishAudio、OpenAI 等可能出现）。
- `429`：请求过于频繁或并发超限，稍后再试。
- `400 / 422`：模型名、音色 ID、参数或 Base URL 不正确，可对照对应服务的控制台与文档检查。
- 提示超时或无法连接：检查网络；OpenAI、Gemini、ElevenLabs、Azure 等服务在国内通常需要配置代理（HTTP / HTTPS 或 SOCKS4 / SOCKS5），代理填写在对应服务自己的设置里。
- Edge TTS 失败：确认能访问 `speech.platform.bing.com`，必要时填写代理；Edge TTS 原生只输出 MP3。
- 火山引擎提示不支持音色：V1 接口不支持豆包语音合成模型 2.0 的音色，请换用 V1 支持的 `voice_type`。
- GSV / GSVI 失败：确认本地服务已启动、端口一致，参考音频路径是运行 GPT-SoVITS 的机器上的有效路径。
- Genie TTS 失败：确认填写的 Python 命令能正常执行、已安装 `genie_tts`，且角色模型与参考音频路径正确。
- 阿里云百炼提示工作空间相关错误：在高级设置里填写业务空间 ID，或把 API Base URL 改为控制台给出的地址。

### 发送成功但 QQ 里不是语音条

确认 OneBot 协议端支持 OneBot v11 的 `record` 消息段，并且语音转码正常。若某个服务输出的格式在你的 OneBot 协议端无法转码，可以尝试在该服务设置里切换为 WAV（默认）或 MP3。

### 前导延迟说明

每次合成会自动在开头加入固定的 0.5 秒（500 毫秒）延迟：

- 输出为 WAV 时，工具会解析 WAV 并在开头写入真实静音（适用于 FishAudio、OpenAI、StepFun、DeepSeek、MiMo、Genie、GSV、GSVI、百炼、Azure、MiniMax、火山引擎、Gemini、ElevenLabs 以及自定义 TTS 的 WAV 输出）。
- FishAudio 输出 MP3 / OPUS 时，使用模型的停顿标签 `[break]`（S1 模型使用 `(break)`）。
- Edge TTS 固定输出 MP3，其他服务的 MP3 / OPUS 输出不额外写入静音，由接口直接返回。

### 端口被占用 / 修改起始端口

默认从 `5000` 开始。如果端口已被占用，程序会自动依次尝试 `5001`、`5002`……直到绑定成功，不需要手动处理；请以启动窗口输出的实际「界面地址」为准。

如需改变起始端口，例如从 `6000` 开始尝试：

```powershell
$env:PORT = 6000
npm start
```

### 配置文件位置与环境变量

支持这些环境变量：

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `5000` | 起始端口；被占用时自动加 1 直到找到可用端口 |
| `HOST` | `127.0.0.1` | 监听地址；默认仅本机 |
| `NO_OPEN` | 空 | 设为 `1` 时不自动打开浏览器 |
| `TTS_SENDER_CONFIG` | `data/config.json` | 自定义配置文件路径 |
| `FISH_SENDER_CONFIG` | 空 | 旧版环境变量名，仍作为 `TTS_SENDER_CONFIG` 的后备兼容 |
| `ALLOW_REMOTE` | 空 | 如确需监听非本机地址，同时设置 `ALLOW_REMOTE=1`（不推荐，界面没有登录鉴权） |
| `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` | 空 | 可选：自动更新检查优先使用的代理，支持 HTTP / HTTPS 与 SOCKS4 / SOCKS4a / SOCKS5 / SOCKS5h / SOCKS；也会自动读取系统代理并探测常见本机 HTTP 代理端口 |

## 数据与安全

- 配置文件：`data/config.json`
- 里面会以明文保存各语音服务的 API Key、OneBot Access Token 等本机配置，请不要把该文件发给别人或提交到 Git。
- 从旧版（仅 Fish Audio）升级时，旧配置里的 `fish` 字段会在读取时自动迁移为 `tts.providers.fishaudio`，无需手动修改；下次保存后会写入新结构。
- 页面服务只监听 `127.0.0.1`，不会把密钥发送到前端；设置接口返回的只是「是否已保存」状态。
- 自动更新检查只会向 GitHub / 代理 / 加速地址 / 镜像 CDN 请求公开版本信息，不上传任何本地配置或密钥；常用获取方式保存在 `data/update-method.json`（只含方式标识，不含代理账号密码；只有直连 GitHub 或代理连接 GitHub 成功才会写入）。
- 本项目不会保存发送历史，也不会把输入文字写入日志；日志只记录目标、服务商、字数、音频大小和耗时。
- 要重置全部配置：停止程序后删除 `data/config.json`。

## 开发与测试

```powershell
npm install
npm run ci
```

### 发布新版本（自动）

推送到 `main` 后，`.github/workflows/auto-release.yml` 会自动判断版本并发布（无需手动改版本号或打标签）：

- **小改动 → patch 版本 +1**：例如 `1.0.0 → 1.0.1`（普通提交默认按小改动处理）
- **大改动 → minor 版本 +1**：提交信息包含 `feat:`、`feat(` 或 `[minor]` 时，例如 `1.0.1 → 1.1.0`
- 提交信息包含 `[skip release]` 时不会触发自动发版（例如只改文档时可用）
- 也可以在 GitHub Actions 页面手动运行 `Auto Release` 工作流，选择 `patch` 或 `minor`

工作流会用 `scripts/bump-version.mjs` 自动更新 `package.json`、`package-lock.json` 与 `RELEASE_NOTES.md`，提交 `chore(release): vX.Y.Z [skip release]`、打上 `vX.Y.Z` 标签，然后：

- 打包不含 Node.js 的 `tts-voice-sender-vX.Y.Z-no-node.zip`；
- 下载 Node.js 22 LTS Windows x64 运行时，打包 `tts-voice-sender-vX.Y.Z-win-x64-with-node.zip`；
- 生成 `SHA256SUMS.txt`，创建 GitHub Release 并在说明中列出本次更新。

发布完成后本地执行 `git pull` 同步自动提交的版本号即可。

手动推送 `v*` 标签仍会触发 `.github/workflows/release.yml`，用于重新打包或更新某个已存在的 Release。

本地也可以提前打包（不会提交到仓库）：

```powershell
node scripts/build-release.mjs --node-exe "C:\path\to\node.exe"
```

两个压缩包会生成在 `dist/` 目录（已加入 `.gitignore`）。只更新版本号文件可执行 `node scripts/bump-version.mjs patch` 或 `minor`。

`npm run ci` 会依次执行语法检查和全部自动化测试。仓库内的 GitHub Actions 会在 Node.js 22 / 24 上运行同样的检查。

测试覆盖：

- 配置保存、旧版 Fish 配置迁移、密钥不回显、清除密钥、各服务配置互不覆盖、URL 与参数校验
- 16 家语音服务目录与适配器一一对应（含自定义 TTS 模板渲染、JSON 响应解析）
- 每家服务的请求地址、请求头 / 请求体、响应解析与错误映射（含 Edge WebSocket 协议、Genie Python 子进程）
- 代理请求（HTTP / HTTPS 与 SOCKS4 / SOCKS4a / SOCKS5 / SOCKS 握手、认证、重定向、取消）、/api/synthesize 并发合成与取消、前导静音、PCM 封装 WAV、流式 WAV 占位长度处理
- OneBot HTTP 调用、Bearer Token 回退、WebSocket 调用
- `record` 语音段与 `base64://` 音频数据（默认 WAV）编码
- 从保存配置到测试连接、试听、发送、切换服务商的端到端链路（含试听音频复用直接发送）
- 自动更新：版本比较、直连 → 代理 → 其他 GitHub 入口 → GitHub 加速地址 → 镜像仓库逐层回退、仅直连 / 代理保存常用方式、旧非直连记录清理、缓存与并发去重

## 目录结构

```text
tts-voice-sender/
├─ .github/workflows/
│  ├─ ci.yml            GitHub Actions 测试
│  └─ release.yml       推送 v* 标签时自动打包并发布 Release
├─ public/
│  ├─ index.html         页面
│  ├─ styles.css         样式
│  ├─ app.js             前端交互（含动态提供商表单）
│  ├─ group-filter.js    群聊 / 私聊搜索过滤
│  └─ favicon.svg        图标
├─ src/
│  ├─ config.mjs         配置读写、校验与旧配置迁移
│  ├─ tts.mjs            语音合成统一入口与调度
│  ├─ providers/
│  │  ├─ catalog.mjs     16 家服务目录（默认值与表单字段）
│  │  ├─ common.mjs      代理、HTTP、错误与音频读取公共工具
│  │  ├─ fishaudio.mjs   FishAudio
│  │  ├─ openai.mjs      OpenAI / StepFun
│  │  ├─ deepseek.mjs    DeepSeek
│  │  ├─ mimo.mjs        MiMo
│  │  ├─ genie.mjs       Genie TTS（本地 Python）
│  │  ├─ edge.mjs        Edge TTS（WebSocket）
│  │  ├─ gsv.mjs         GSV TTS(Local) / GSVI TTS(API)
│  │  ├─ bailian.mjs     阿里云百炼
│  │  ├─ azure.mjs       Azure
│  │  ├─ minimax.mjs     MiniMax
│  │  ├─ volcengine.mjs  火山引擎
│  │  ├─ gemini.mjs      Gemini
│  │  ├─ elevenlabs.mjs  ElevenLabs
│  │  └─ custom.mjs      自定义 TTS（通用 HTTP 模板）
│  ├─ wav.mjs            WAV 前导静音与 PCM 封装
│  ├─ onebot.mjs         OneBot HTTP / WebSocket 客户端
│  ├─ update.mjs         自动更新检测（直连 → 代理 → 其他 GitHub 入口 → 加速 → 镜像；仅直连 / 代理保存常用方式）
│  ├─ socks.mjs          SOCKS4 / SOCKS5 代理 HTTP 传输与 socksFetch
│  └─ errors.mjs         统一错误结构
├─ test/                 Node 内置测试
├─ scripts/
│  └─ build-release.mjs  生成「不含 Node.js」与「自带 Node.js」两个发布包
├─ server.mjs            本地 HTTP 服务与 API
├─ start.cmd             Windows 一键启动（优先使用 runtime\\node.exe）
├─ start.sh              macOS / Linux 启动脚本
├─ RELEASE_NOTES.md      GitHub Release 说明模板
├─ package.json          npm 脚本与项目元数据
├─ package-lock.json     依赖锁定文件
├─ .editorconfig         编辑器规范
├─ .gitattributes        换行规范
├─ SECURITY.md           安全说明
├─ LICENSE               MIT 许可证
├─ README.md             使用说明
└─ data/                 首次保存后生成（整个 data/ 已忽略；config.json 保存配置，update-method.json 记录常用更新获取方式）
```

## 已知边界

- 单用户本地工具，无登录鉴权；不保存语音发送记录（发送队列只存在当前页面内存中），仅在本机 `data/config.json` 中保存群聊 / 私聊的历史目标会话（每类最多 8 条，重启程序后仍保留）。
- 发送队列会并发合成多条消息（不等待上一条合成完毕），但 OneBot 发送严格按队列顺序逐条进行（同一时刻只发送一条，上一条成功后才会发送下一条）；仅语音合成失败会自动重试 1 次，仍失败则自动暂停队列；OneBot 发送失败不自动重试，直接报错并暂停。暂停后需手动点击「重试此条」或「跳过并继续」：发送失败后重试会直接复用已生成的语音发送，不再次请求合成（语音合成失败后的重试才重新合成）；排队中的消息在发出前可手动暂停（当前条目完成后生效）、单条删除或清空排队；正在合成 / 发送中的当前条目也可点「暂停」或「删除」强制中止（自动暂停整个队列，暂停条目保留为「已暂停」，继续发送时重新处理）。队列只保存在当前页面内存中，刷新页面会清空尚未发送的排队项。
- 快速发送快捷键保存在浏览器 `localStorage` 中（按地址 + 端口区分），更换端口、浏览器或清空站点数据后会恢复默认 `Ctrl + Enter`。
- 单次文本最多 100 个字符；默认提供商为 FishAudio，默认输出 WAV。
- 仅支持 OneBot v11 的 HTTP 与正向 WebSocket，不支持反向 WebSocket 服务端模式。
- 代理支持 HTTP / HTTPS 与 SOCKS4 / SOCKS4a / SOCKS5 / SOCKS5h / SOCKS（适用于所有 HTTP 类 TTS 服务、自定义 TTS 与自动更新检查）；Edge TTS 使用 WebSocket，仅支持 HTTP / HTTPS 代理。`socks4://` 由本机解析目标域名，`socks4a://` 与 SOCKS5 系列由代理解析域名。
- 自动更新目前只负责检测新版本并在右上角提示（点击打开 Release 下载页），不会静默替换正在运行的程序文件；所有获取方式都失败时不显示提示，失败缓存 1 分钟后再次检查会自动重试。
- WAV 的前导静音是精确音频静音；FishAudio 的 MP3 / OPUS 依赖停顿标签；Edge TTS 固定输出 MP3，不写入静音；其他服务的 MP3 / OPUS 输出直接返回。
- 火山引擎使用 V1 HTTP 非流式接口，不支持豆包语音合成模型 2.0 音色。
- Genie TTS 需要本机 Python 环境与 `genie_tts` 包；GSV / GSVI 需要自行运行对应的本地服务。
- 各服务的模型列表、音色 ID 与接口参数以其官方文档为准；本项目只做请求转发与错误提示，不内置任何 API Key。
- **测试范围有限**：目前仅实际测试过 FishAudio + SnowLuma（OneBot v11）组合；其余 14 家 TTS 服务、自定义 TTS 供应商和 OneBot 协议端仅完成适配与模拟测试，尚未逐一真实环境验证。
- 自定义 TTS 供应商固定使用 `POST` 发送 JSON 请求体；如果 JSON 响应给出的是音频 URL，会直接下载该地址（不附带 API Key）；GET 请求、表单上传、WebSocket 等协议不在通用模板支持范围内，需要专门的供应商适配或自建转发。

## 许可证

本项目采用 [MIT License](LICENSE)。
