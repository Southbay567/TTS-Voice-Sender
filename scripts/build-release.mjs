import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const NAME = pkg.name;
const VERSION = pkg.version;

function parseArgs(argv) {
  const args = { outDir: path.join(ROOT, "dist"), nodeExe: "", nodeLicense: "", skipWithNode: false };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === "--node-exe") args.nodeExe = argv[++i] ?? "";
    else if (key === "--node-license") args.nodeLicense = argv[++i] ?? "";
    else if (key === "--out") args.outDir = path.resolve(argv[++i] ?? args.outDir);
    else if (key === "--skip-with-node") args.skipWithNode = true;
    else throw new Error(`未知参数：${key}`);
  }
  return args;
}

function copyInto(destDir, entries) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of entries) {
    const src = path.join(ROOT, entry);
    if (!fs.existsSync(src)) continue;
    fs.cpSync(src, path.join(destDir, entry), { recursive: true, dereference: true });
  }
}

function zipDirectory(sourceParent, folderName, zipPath) {
  fs.rmSync(zipPath, { force: true });
  let result;
  if (process.platform === "win32") {
    const tar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
    result = spawnSync(fs.existsSync(tar) ? tar : "tar", ["-a", "-c", "-f", zipPath, "-C", sourceParent, folderName], { stdio: "inherit" });
  } else {
    result = spawnSync("zip", ["-rq", zipPath, folderName], { cwd: sourceParent, stdio: "inherit" });
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`压缩失败（退出码 ${result.status}）：${zipPath}`);
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function formatSize(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const args = parseArgs(process.argv.slice(2));
const outDir = args.outDir;
const stageRoot = path.join(outDir, ".stage");
fs.rmSync(stageRoot, { recursive: true, force: true });
fs.mkdirSync(stageRoot, { recursive: true });

const entries = [
  "public",
  "src",
  "server.mjs",
  "start.cmd",
  "start.sh",
  "package.json",
  "package-lock.json",
  "README.md",
  "RELEASE_NOTES.md",
  "LICENSE",
  "SECURITY.md",
  "node_modules",
];

const outputs = [];

// 1) 不含 Node.js 的通用版本（Windows / macOS / Linux，需自行安装 Node.js 22+）
const noNodeStageParent = path.join(stageRoot, "no-node");
const noNodeDir = path.join(noNodeStageParent, NAME);
copyInto(noNodeDir, entries);
const noNodeZip = path.join(outDir, `${NAME}-v${VERSION}-no-node.zip`);
zipDirectory(noNodeStageParent, NAME, noNodeZip);
outputs.push(noNodeZip);

// 2) 自带 Node.js 的 Windows x64 版本（解压后双击 start.cmd 即可）
if (!args.skipWithNode) {
  if (!args.nodeExe || !fs.existsSync(args.nodeExe)) {
    throw new Error("缺少 Node.js 运行时：请通过 --node-exe <node.exe 路径> 指定 Windows x64 的 node.exe");
  }
  const withNodeStageParent = path.join(stageRoot, "with-node");
  const withNodeDir = path.join(withNodeStageParent, NAME);
  copyInto(withNodeDir, entries);
  const runtimeDir = path.join(withNodeDir, "runtime");
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.copyFileSync(args.nodeExe, path.join(runtimeDir, "node.exe"));
  const licenseCandidates = [args.nodeLicense, path.join(path.dirname(args.nodeExe), "LICENSE")].filter(Boolean);
  const licensePath = licenseCandidates.find((file) => fs.existsSync(file));
  if (licensePath) {
    fs.copyFileSync(licensePath, path.join(runtimeDir, "NODE-LICENSE.txt"));
  } else {
    fs.writeFileSync(
      path.join(runtimeDir, "NODE-LICENSE.txt"),
      "This package bundles Node.js (https://nodejs.org/).\nNode.js is licensed under the MIT License.\nSee https://github.com/nodejs/node/blob/main/LICENSE for the full license text.\n",
      "utf8",
    );
  }
  const withNodeZip = path.join(outDir, `${NAME}-v${VERSION}-win-x64-with-node.zip`);
  zipDirectory(withNodeStageParent, NAME, withNodeZip);
  outputs.push(withNodeZip);
}

fs.rmSync(stageRoot, { recursive: true, force: true });

const sums = outputs.map((file) => `${sha256(file)}  ${path.basename(file)}`);
fs.writeFileSync(path.join(outDir, "SHA256SUMS.txt"), `${sums.join("\n")}\n`, "utf8");

console.log(`\n发布包已生成（v${VERSION}）：`);
for (const file of outputs) {
  console.log(`  - ${path.basename(file)} (${formatSize(fs.statSync(file).size)})`);
}
console.log(`  - SHA256SUMS.txt`);
