import test from "node:test";
import assert from "node:assert/strict";
import { pcmToWav, prependLeadingSilenceToWav } from "../src/wav.mjs";
import { AppError } from "../src/errors.mjs";
import { getWavData, makeWav } from "./wav-fixture.mjs";

test("WAV 前导静音会更新 RIFF 与 data 大小并保留原音频数据", () => {
  const source = makeWav(Buffer.from([1, 2, 3, 4]));
  const result = prependLeadingSilenceToWav(source, 500);
  const wav = getWavData(result);
  assert.equal(wav.size, 4 + 8000);
  assert.ok(wav.data.subarray(0, 8000).every((byte) => byte === 0));
  assert.deepEqual([...wav.data.subarray(-4)], [1, 2, 3, 4]);
  assert.equal(result.readUInt32LE(4), result.length - 8);
});

test("8 位 PCM 的前导静音使用 0x80 填充", () => {
  const source = makeWav(Buffer.from([1, 2]), { sampleRate: 1000, bitsPerSample: 8 });
  const result = prependLeadingSilenceToWav(source, 500);
  const wav = getWavData(result);
  assert.equal(wav.size, 502);
  assert.ok(wav.data.subarray(0, 500).every((byte) => byte === 0x80));
  assert.deepEqual([...wav.data.subarray(-2)], [1, 2]);
});

test("支持流式 WAV 的占位长度字段", () => {
  const fmt = Buffer.alloc(24);
  fmt.write("fmt ", 0);
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(1, 8);
  fmt.writeUInt16LE(1, 10);
  fmt.writeUInt32LE(8000, 12);
  fmt.writeUInt32LE(16000, 16);
  fmt.writeUInt16LE(2, 20);
  fmt.writeUInt16LE(16, 22);

  const custom = Buffer.alloc(8 + 94, 0);
  custom.write("fshw", 0);
  custom.writeUInt32LE(94, 4);

  const payload = Buffer.from(Array.from({ length: 100 }, (_, index) => index));
  const dataHeader = Buffer.alloc(8);
  dataHeader.write("data", 0);
  dataHeader.writeUInt32LE(0xffffff00, 4);

  const riff = Buffer.alloc(12);
  riff.write("RIFF", 0);
  riff.writeUInt32LE(0xffffff8a, 4);
  riff.write("WAVE", 8);
  const streaming = Buffer.concat([riff, fmt, custom, dataHeader, payload]);

  const result = prependLeadingSilenceToWav(streaming, 500);
  const wav = getWavData(result);
  assert.equal(wav.size, 100 + 8000);
  assert.ok(wav.data.subarray(0, 8000).every((byte) => byte === 0));
  assert.deepEqual([...wav.data.subarray(-100)], [...payload]);
  assert.equal(result.readUInt32LE(4), result.length - 8);
  assert.equal(result.subarray(36, 40).toString("ascii"), "fshw");
});
test("无效 WAV 会抛出 TTS_INVALID_WAV", () => {
  assert.throws(
    () => prependLeadingSilenceToWav(Buffer.from("RIFF-fake-wav-audio-data"), 500),
    (error) => error instanceof AppError && error.code === "TTS_INVALID_WAV",
  );
});

test("data 长度为 0 的流式 WAV 也能写入前导静音", () => {
  const fmt = Buffer.alloc(24);
  fmt.write("fmt ", 0);
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(1, 8);
  fmt.writeUInt16LE(1, 10);
  fmt.writeUInt32LE(8000, 12);
  fmt.writeUInt32LE(16000, 16);
  fmt.writeUInt16LE(2, 20);
  fmt.writeUInt16LE(16, 22);

  const payload = Buffer.from(Array.from({ length: 40 }, (_, index) => index));
  const dataHeader = Buffer.alloc(8);
  dataHeader.write("data", 0);
  dataHeader.writeUInt32LE(0, 4);

  const riff = Buffer.alloc(12);
  riff.write("RIFF", 0);
  riff.writeUInt32LE(0, 4);
  riff.write("WAVE", 8);

  const result = prependLeadingSilenceToWav(Buffer.concat([riff, fmt, dataHeader, payload]), 500);
  const wav = getWavData(result);
  assert.equal(wav.size, 40 + 8000);
  assert.deepEqual([...wav.data.subarray(-40)], [...payload]);
  assert.equal(result.readUInt32LE(4), result.length - 8);
});

test("pcmToWav 会生成标准 RIFF/WAVE 头并保留 PCM 数据", () => {
  const pcm = Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]);
  const wav = pcmToWav(pcm, { sampleRate: 24000, channels: 1, bitsPerSample: 16 });
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.readUInt32LE(40), pcm.length);
  assert.deepEqual([...wav.subarray(44)], [...pcm]);
  assert.equal(getWavData(wav).size, pcm.length);
});
