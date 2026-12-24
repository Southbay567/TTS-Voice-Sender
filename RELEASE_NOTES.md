# TTS Voice Sender v1.4.1

输入文字 → 任选一家 TTS 服务合成语音 → 通过 OneBot v11 发送到指定群聊 / 私聊。

## 下载哪个版本？

本次 Release 提供两个压缩包，**功能完全相同**，区别只在于是否自带 Node.js：

| 压缩包 | 需要安装 Node.js？ | 适用平台 | 使用方式 |
| --- | --- | --- | --- |
| `tts-voice-sender-v1.4.1-win-x64-with-node.zip` | **不需要**（已内置 Node.js 22 LTS） | 64 位 Windows 10 / 11 | 解压后双击 `start.cmd` 即可使用 |
| `tts-voice-sender-v1.4.1-no-node.zip` | **需要** Node.js 22 或更高版本 | Windows / macOS / Linux | 先安装 Node.js 22+；Windows 双击 `start.cmd`，macOS / Linux 运行 `./start.sh` 或 `npm start` |

- 两个包都已经包含运行所需的 `node_modules` 依赖，**不需要再执行 `npm install`**。
- 不想安装 Node.js 的 Windows 用户，请直接下载 `win-x64-with-node` 版。
- 启动后默认打开 `http://127.0.0.1:5000`；如果 5000 被占用，会自动尝试 5001、5002……实际地址以启动窗口输出的「界面地址」为准。
- 下载后可对照 Release 附件中的 `SHA256SUMS.txt` 校验文件完整性。

## 测试情况（重要）

> **目前仅实际测试过 FishAudio + SnowLuma（OneBot v11 实现）这一种组合。**

- ✅ **已实测**：FishAudio TTS(API) 的测试连接、语音合成、前导静音、试听与发送；SnowLuma（OneBot v11，HTTP API）的连接、读取群聊 / 私聊、发送 `record` 语音段。
- ⚠️ **已适配但尚未用真实账号实测**：OpenAI、StepFun、DeepSeek、MiMo、Genie、Edge、GSV（GPT-SoVITS 本地）、GSVI、阿里云百炼、Azure、MiniMax、火山引擎、Gemini、ElevenLabs 共 14 家服务，以及通用的「自定义 TTS(API)」供应商。它们按各家官方文档与参考实现编写，并通过了模拟请求的自动化测试，但实际可用性可能随官方接口、模型、账号权限或网络环境变化而不同，使用前请先在设置页点击「测试连接」。
- ⚠️ **其他 OneBot v11 协议端未实测**：除 SnowLuma 外的协议端（NapCat、Lagrange、LLOneBot 等）理论上兼容 OneBot v11 的 `record` 语音段，但本项目没有逐一验证。
- ✅ **已通过自动化测试**：SOCKS4 / SOCKS4a / SOCKS5 代理（本地模拟 SOCKS 代理服务器 + HTTP 目标，含用户名密码认证、域名代理解析、重定向、二进制响应、取消中止，以及 FishAudio 经 SOCKS5 代理合成），尚未用真实 SOCKS 代理服务实测。
- 欢迎把实测通过的服务 / 协议端组合反馈到 Issue，帮助完善这份列表。

## 本次内容（v1.4.1）

- **代理支持 SOCKS4 / SOCKS5**：所有 HTTP 类 TTS 服务（含自定义 TTS）与自动更新检查现在除了 HTTP / HTTPS 代理，还支持 `socks4://`、`socks4a://`、`socks5://`、`socks5h://`、`socks://` 代理（可带 `用户名:密码@`）。`socks4://` 由本机解析目标域名，`socks4a://` 与 SOCKS5 系列由代理解析域名；SOCKS5 支持无认证与用户名密码认证。自动更新候选也会读取环境变量中的 SOCKS 代理。Edge TTS 使用 WebSocket，仍只支持 HTTP / HTTPS 代理。
- 支持 **16 家语音合成服务**：FishAudio、OpenAI、StepFun、DeepSeek、MiMo、Genie、Edge、GSV、GSVI、阿里云百炼、Azure、MiniMax、火山引擎、Gemini、ElevenLabs，以及用于接入未覆盖第三方接口的 **自定义 TTS(API)**。
- **新增自定义供应商**：在提供商列表选择「自定义 TTS(API)」，填写完整请求地址、API Key（可选）与 JSON 请求体模板（支持 `{{text}}`、`{{model}}`、`{{voice}}`、`{{format}}`、`{{speed}}`、`{{apiKey}}` 占位符），并按需设置鉴权请求头、API Key 前缀与附加请求头，即可接入列表中没有的第三方 HTTP 语音接口；支持直接返回音频，或从 JSON 响应的指定字段读取 Base64（含 data URL）/ 音频 URL，WAV 输出同样自动加入 0.5 秒前导静音。
- **MiMo 模型补全**：MiMo TTS(API) 的模型列表加入全部 V2.5 语音模型：`mimo-v2.5-tts`、`mimo-v2.5-tts-voiceclone`、`mimo-v2.5-tts-voicedesign`、`mimo-v2.5-asr`。其中 VoiceClone 支持填写本机 wav / mp3 音色样本文件（读取后转成 data URL，≤ 10 MB）；VoiceDesign 在「参考文本 / 音色描述」中填写音色设计描述；`mimo-v2.5-asr` 是语音识别模型，仅列入模型列表，不能用于语音合成。
- **模型列表按官方文档更新**：StepFun 新增 `stepaudio-2.5-tts`、`step-tts-2`；阿里云百炼新增 `qwen-audio-3.0-tts-flash`、`qwen-audio-3.0-tts-plus`；MiniMax 新增 `speech-2.6-hd`、`speech-2.6-turbo`；Gemini 新增 `gemini-3.8-flash-lite-tts`、`gemini-3.1-flash-tts-preview`；ElevenLabs 新增 `eleven_v4`、`eleven_v4_turbo`、`eleven_v3_conversational`。FishAudio 移除官方文档中不存在的 `drama`（保留 `drama-3`、`s2.1-pro-free`、`s1` 等仍可调用的旧模型）。同时修复 Gemini 3.8 返回完整 WAV 时被二次封装的问题。
- **发送队列支持强制暂停 / 删除当前语音**：正在合成 / 发送 / 等待重试的条目旁新增「暂停」与「删除」按钮。点击后会立即中止当前合成或发送请求（上游 TTS 请求、Edge WebSocket、Genie 子进程、OneBot HTTP / WebSocket 请求都会随之取消），并自动暂停整个发送队列，后面的排队消息不会继续发出。点「暂停」的条目保留为「已暂停」，点「继续发送」会重新处理这条消息；点「删除」则从队列移除（若后面还有排队项则队列保持暂停，没有剩余则自动回到空闲）。
- **修复重启后历史会话丢失**：之前关闭 cmd 窗口重启程序时，配置文件里的群聊 / 私聊历史会话没有被重新加载，只保留了当前正在使用的目标。现在启动时会正确合并 `targetHistory`，重启后之前的群聊 / 私聊历史记录仍会保留。
- **历史记录支持删除与一键清空**：主页「历史」下拉中每条历史记录右上角新增小 ❌ 可单独删除，顶部新增「一键删除」清空全部历史；设置页「历史会话」标签同样支持小 ❌ 与「一键删除」（清空当前群聊 / 私聊类型的全部历史）；❌ 按钮在条目右侧垂直居中显示。删除当前发送目标的历史记录不会影响当前目标本身，重启或保存其他设置后也不会被自动加回。
- **试听音频可复用发送**：点击「仅试听」后再点「确认并发送语音」，如果输入文字没有改变，会直接把刚试听的音频发给 OneBot，不再重复请求 TTS 合成（省一次调用）；文字改动后才重新合成。关闭试听播放器后仍可复用，重新试听或保存设置会刷新 / 清除缓存；复用发送时进度条会跳过「语音合成」直接进入「OneBot 发送」，成功提示显示「使用试听音频」。
- **自动检查 GitHub Release 更新**：打开页面 / 切回标签页 / 每 10 分钟后台请求最新 Release；有新版本时右上角显示蓝色「更新↑」，点击打开对应 Release 下载页；没有更新或全部获取失败时隐藏。直连失败会自动尝试系统 / 环境 HTTP 代理、常见本机代理端口（7890 / 7897 / 10809 / 1087）、GitHub 加速地址与 jsDelivr 等镜像仓库读取版本；成功的方式会保存为常用方式（`data/update-method.json`，只含方式标识、不含代理账号密码），下次优先使用；若常用方式失效，会从头尝试全部方式并用新的成功方式替换保存。
- 设置页使用提供商卡片切换，每家服务的配置独立保存、互不覆盖；每家服务均可单独「测试连接」。
- 每个 API 服务支持自定义 API Base URL、HTTP / HTTPS / SOCKS4 / SOCKS5 代理与请求超时。
- 每次合成自动在语音开头加入固定的 **0.5 秒**前导延迟：WAV 写入精确静音；FishAudio 的 MP3 / OPUS 使用停顿标签。
- OneBot v11：支持 **HTTP API** 与 **正向 WebSocket**；可读取群聊 / 私聊列表并关键词搜索；群聊与私聊目标分开保存；主页横幅可一键切换当前发送类型。
- **发送队列**：第一条还在合成 / 发送时，可以继续输入并点击发送，后续消息自动进入「发送队列」，按顺序逐条合成并发送，无需等待第一条结束；每条消息的实时状态（排队中 / 合成中 / 发送中 / 重试中 / 已发送 / 失败 / 已跳过）都会显示在页面上。发送失败时自动重试 1 次；重试仍失败则自动暂停队列，并可在队列面板中选择「重试此条」或「跳过并继续」。排队中的消息在发出前可手动「暂停队列」（当前条目完成后生效）、单条「删除」或「清空排队」，手动暂停后可点「继续发送」恢复。
- **快速发送快捷键可自定义**：默认 `Ctrl + Enter`，点击输入框右下角的快捷键按钮后直接按下新的组合键即可（需包含 Ctrl / Alt / ⌘ 之一，如 `Alt + S`、`Ctrl + Shift + Enter`）；录制时 `Esc` 取消、`Delete` / `Backspace` 恢复默认，设置保存在浏览器本地。
- **群聊 / 私聊历史会话**：分别记录最近保存 / 使用过的目标会话（每类最多 8 条，按最近使用排序）。主页目标横幅新增「历史」按钮，可查看群聊 / 私聊历史并一键切换；设置页目标分区也会显示历史标签，点击即可快速填入，不用重新搜索。
- 点击发送后输入框自动清空，方便直接输入下一条；发送失败且尚未输入新内容时自动恢复原文。
- 旧版 Fish Audio 配置（`data/config.json` 中的 `fish` 字段）会自动迁移，无需手动修改。
- 默认起始端口 5000，被占用时自动顺延。

## 启动后怎么用

1. 解压后双击 `start.cmd`（macOS / Linux 运行 `./start.sh`），浏览器会自动打开页面。
2. 打开右上角「设置」→ 选择语音服务（默认 FishAudio）→ 填写 API Key 等配置 → 点「测试连接」→ 点「保存语音设置」。
3. 配置 OneBot v11 连接（默认 `http://127.0.0.1:3000`），点「保存并测试 OneBot」。
4. 设置固定发送目标（群聊或私聊）。
5. 回到主页输入文字 → 点「确认并发送语音」。

更详细的配置说明与常见问题见仓库中的 `README.md`。

## 已知限制

- 单用户本地工具，无登录鉴权；服务默认只监听 `127.0.0.1`，密钥明文保存在本机 `data/config.json`，请勿提交或分享该文件。
- 单次最多 100 个字符；发送队列按顺序逐条合成并发送（同一时刻只处理一条，避免 OneBot 并发冲突）；每条消息失败后自动重试 1 次，重试仍失败会自动暂停队列等待手动处理；排队中的消息在发出前可手动暂停、删除或清空；队列保存在当前页面内存中，刷新页面会清空未发送的排队项。
- Edge TTS 固定输出 MP3（不写入前导静音）；火山引擎使用 V1 HTTP 接口，不支持豆包语音合成模型 2.0 音色。
- Genie TTS 需要本机 Python 与 `genie_tts` 包；GSV / GSVI 需要自行运行对应的本地服务。
- 代理支持 HTTP / HTTPS 与 SOCKS4 / SOCKS4a / SOCKS5 / SOCKS5h / SOCKS；Edge TTS（WebSocket）仅支持 HTTP / HTTPS 代理。`socks4://` 由本机解析目标域名，`socks4a://` 与 SOCKS5 系列由代理解析域名。
- 自定义 TTS 供应商固定使用 `POST` 发送 JSON 请求体；JSON 响应中的音频 URL 会直接下载（不携带 API Key）；GET / 表单 / WebSocket 等协议需使用专门适配或自建转发。
