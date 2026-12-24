import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const kind = String(process.argv[2] ?? "").trim().toLowerCase();
if (!["patch", "minor"].includes(kind)) {
  console.error("用法：node scripts/bump-version.mjs <patch|minor>");
  process.exit(1);
}

const pkgPath = path.join(ROOT, "package.json");
const lockPath = path.join(ROOT, "package-lock.json");
const notesPath = path.join(ROOT, "RELEASE_NOTES.md");
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const oldVersion = String(pkg.version ?? "");
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(oldVersion);
if (!match) {
  console.error(`无法解析当前版本号：${oldVersion}`);
  process.exit(1);
}

const [major, minor, patch] = match.slice(1).map(Number);
const nextVersion = kind === "minor" ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
lock.version = nextVersion;
if (lock.packages && lock.packages[""]) lock.packages[""].version = nextVersion;
fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");

if (fs.existsSync(notesPath)) {
  let notes = fs.readFileSync(notesPath, "utf8");
  notes = notes.split(oldVersion).join(nextVersion);
  fs.writeFileSync(notesPath, notes, "utf8");
}

console.log(nextVersion);
