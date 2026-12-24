import { AppError } from "./errors.mjs";

function invalidWav(message = "语音服务返回的 WAV 音频格式无效") {
  return new AppError(message, { status: 502, code: "TTS_INVALID_WAV" });
}

function parseWav(audio) {
  if (!Buffer.isBuffer(audio) || audio.length < 12) throw invalidWav();
  if (audio.toString("ascii", 0, 4) !== "RIFF" || audio.toString("ascii", 8, 12) !== "WAVE") {
    throw invalidWav();
  }

  let offset = 12;
  let fmt = null;
  let data = null;
  while (offset + 8 <= audio.length) {
    const id = audio.toString("ascii", offset, offset + 4);
    const size = audio.readUInt32LE(offset + 4);
    const payloadOffset = offset + 8;
    const remaining = audio.length - payloadOffset;

    if (id === "data" && !data) {
      // 流式 WAV 常把 RIFF/data 长度写成 0xFFFFFFxx 占位值或 0，实际数据一直到文件末尾。
      const streaming = size > remaining || (size === 0 && remaining > 0);
      data = {
        sizeOffset: offset + 4,
        payloadOffset,
        size: streaming ? remaining : size,
        streaming,
      };
      offset = streaming ? audio.length : payloadOffset + data.size + (data.size % 2);
      continue;
    }

    if (size > remaining) throw invalidWav();

    if (id === "fmt " && !fmt) {
      if (size < 16) throw invalidWav();
      let audioFormat = audio.readUInt16LE(payloadOffset);
      const channels = audio.readUInt16LE(payloadOffset + 2);
      const sampleRate = audio.readUInt32LE(payloadOffset + 4);
      const bitsPerSample = audio.readUInt16LE(payloadOffset + 14);
      if (audioFormat === 0xfffe) {
        if (size < 40) throw invalidWav();
        audioFormat = audio.readUInt16LE(payloadOffset + 24);
      }
      fmt = { audioFormat, channels, sampleRate, bitsPerSample };
    }

    offset = payloadOffset + size + (size % 2);
  }

  if (!fmt || !data) throw invalidWav();
  if (fmt.audioFormat !== 1 && fmt.audioFormat !== 3) {
    throw invalidWav("语音服务返回了不支持的 WAV 编码格式");
  }
  if (fmt.channels < 1 || fmt.sampleRate < 1 || ![8, 16, 24, 32].includes(fmt.bitsPerSample)) {
    throw invalidWav("语音服务返回了不支持的 WAV 参数");
  }
  if (fmt.audioFormat === 3 && fmt.bitsPerSample !== 32) {
    throw invalidWav("语音服务返回了不支持的浮点 WAV 格式");
  }
  return { fmt, data };
}

export function prependLeadingSilenceToWav(audio, delayMs) {
  const { fmt, data } = parseWav(audio);
  const bytesPerSample = fmt.bitsPerSample / 8;
  const frameSize = fmt.channels * bytesPerSample;
  const frames = Math.max(0, Math.round((fmt.sampleRate * Number(delayMs || 0)) / 1000));
  const silenceBytes = frames * frameSize;
  if (silenceBytes === 0) return Buffer.from(audio);

  const oldPad = data.streaming ? 0 : data.size % 2;
  const newDataSize = data.size + silenceBytes;
  const newPad = newDataSize % 2;
  const tail = audio.subarray(data.payloadOffset + data.size + oldPad);
  const result = Buffer.alloc(data.payloadOffset + newDataSize + newPad + tail.length);
  const fill = fmt.audioFormat === 1 && fmt.bitsPerSample === 8 ? 0x80 : 0;

  audio.copy(result, 0, 0, data.payloadOffset);
  result.fill(fill, data.payloadOffset, data.payloadOffset + silenceBytes);
  audio.copy(
    result,
    data.payloadOffset + silenceBytes,
    data.payloadOffset,
    data.payloadOffset + data.size,
  );
  if (newPad) result[data.payloadOffset + newDataSize] = 0;
  tail.copy(result, data.payloadOffset + newDataSize + newPad);

  result.writeUInt32LE(newDataSize, data.sizeOffset);
  result.writeUInt32LE(result.length - 8, 4);
  return result;
}

// 把原始 PCM（16 位有符号小端）封装为标准 WAV，供 Gemini / ElevenLabs 等返回 PCM 的服务使用。
export function pcmToWav(pcm, { sampleRate = 24000, channels = 1, bitsPerSample = 16 } = {}) {
  const data = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm ?? []);
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
