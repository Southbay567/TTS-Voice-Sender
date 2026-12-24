import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AppError } from "../errors.mjs";
import { requireConfigValue, timeoutMsFrom } from "./common.mjs";

const LABEL = "Genie TTS";

const GENIE_SCRIPT = `
import sys, os, json
try:
    import genie_tts as genie
except Exception as exc:
    print(json.dumps({"ok": False, "error": "未安装 genie_tts: %s" % exc}))
    sys.exit(2)
character, language, model_dir, refer_audio, refer_text, text, out_path = sys.argv[1:8]
try:
    kwargs = {"character_name": character, "language": language}
    if model_dir.strip():
        kwargs["onnx_model_dir"] = model_dir
    genie.load_character(**kwargs)
    if refer_audio.strip():
        genie.set_reference_audio(character_name=character, audio_path=refer_audio, audio_text=refer_text, language=language)
    genie.tts(character_name=character, text=text, save_path=out_path)
    if not os.path.exists(out_path) or os.path.getsize(out_path) == 0:
        raise RuntimeError("Genie TTS 没有生成音频文件")
    print(json.dumps({"ok": True}))
except Exception as exc:
    print(json.dumps({"ok": False, "error": str(exc)}))
    sys.exit(1)
`;

function spawnError(error, python) {
  if (error?.code === "ENOENT") {
    return new AppError(`找不到 Python 可执行文件「${python}」，请检查 Python 命令或安装 Genie TTS 的虚拟环境路径`, {
      status: 400,
      code: "TTS_CONFIG_INCOMPLETE",
      cause: error,
    });
  }
  return new AppError(`无法启动 Genie TTS（Python）：${error?.message || error}`, {
    status: 500,
    code: "GENIE_SPAWN_FAILED",
    cause: error,
  });
}

function parseLastJsonLine(stdout) {
  const lines = String(stdout ?? "").trim().split(/\r?\n/).reverse();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && "ok" in parsed) return parsed;
    } catch {
      // 继续尝试上一行。
    }
  }
  return null;
}

export async function synthesizeGenie({ config, text, spawnImpl = spawn, timeoutMs, signal }) {
  const python = String(config.pythonPath ?? "").trim() || "python";
  const characterName = requireConfigValue(config, "characterName", " Genie TTS 角色名称");
  const language = String(config.language ?? "").trim() || "Japanese";
  const outDir = path.join(os.tmpdir(), "tts-voice-sender");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `genie-${randomUUID()}.wav`);
  const limitMs = timeoutMs ?? timeoutMsFrom(config, 180);
  const args = [
    "-c",
    GENIE_SCRIPT,
    characterName,
    language,
    String(config.onnxModelDir ?? ""),
    String(config.referAudioPath ?? ""),
    String(config.referText ?? ""),
    text,
    outPath,
  ];

  try {
    return await new Promise((resolve, reject) => {
      let child;
      try {
        child = spawnImpl(python, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      } catch (error) {
        reject(spawnError(error, python));
        return;
      }

      let stdout = "";
      let stderr = "";
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        try {
          fs.rmSync(outPath, { force: true });
        } catch {
          // 忽略临时文件清理失败。
        }
      };
      const finish = (error, result) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (error) reject(error);
        else resolve(result);
      };
      const onAbort = () => {
        try {
          child.kill?.();
        } catch {
          // 忽略结束进程失败。
        }
        finish(new AppError("Genie TTS 合成已取消", { status: 499, code: "TTS_ABORTED" }));
      };
      const timer = setTimeout(() => {
        try {
          child.kill?.();
        } catch {
          // 忽略结束进程失败。
        }
        finish(
          new AppError(`Genie TTS 合成超时（超过 ${Math.round(limitMs / 1000)} 秒）`, {
            status: 504,
            code: "TTS_TIMEOUT",
          }),
        );
      }, limitMs);

      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });

      child.stdout?.on("data", (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr?.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      child.on?.("error", (error) => finish(spawnError(error, python)));
      child.on?.("close", (code) => {
        const parsed = parseLastJsonLine(stdout);
        if (code === 0 && parsed?.ok) {
          let audio = Buffer.alloc(0);
          try {
            audio = fs.readFileSync(outPath);
          } catch {
            audio = Buffer.alloc(0);
          }
          if (audio.length > 12 && audio.toString("ascii", 0, 4) === "RIFF") {
            finish(null, { audio, mimeType: "audio/wav", format: "wav" });
            return;
          }
          finish(
            new AppError("Genie TTS 没有生成有效的 WAV 音频", {
              status: 502,
              code: "TTS_INVALID_AUDIO",
            }),
          );
          return;
        }
        const detail =
          parsed?.error ||
          stderr.trim().split(/\r?\n/).slice(-3).join(" ").trim() ||
          `Python 退出码 ${code}`;
        finish(
          new AppError(`Genie TTS 合成失败：${detail}`.slice(0, 500), {
            status: 502,
            code: "TTS_UPSTREAM_ERROR",
          }),
        );
      });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(`Genie TTS 合成失败：${error?.message || error}`, {
      status: 502,
      code: "TTS_UPSTREAM_ERROR",
      cause: error,
    });
  }
}
