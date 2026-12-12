/**
 * 把录好的 take 复制到 Remotion 的 public/ 目录，并汇总元数据供合成使用。
 * 用法：node scripts/prepare-assets.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import ffmpegPath from "ffmpeg-static";

const REC_DIR = path.resolve("out/rec");
const PUBLIC_DIR = path.resolve("public/rec");
const DATA_FILE = path.resolve("src/data/takes.json");

const TAKES = ["01-home", "02-search", "03-paste", "04-quick", "05-fill"];

fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });

const data = [];
for (const id of TAKES) {
  const dir = path.join(REC_DIR, id);
  const metaFile = path.join(dir, "meta.json");
  const videoFile = path.join(dir, "take.mp4");
  if (!fs.existsSync(metaFile) || !fs.existsSync(videoFile)) {
    throw new Error(`缺少素材: ${id}`);
  }
  const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
  // 预缩放到 1080x860（Lanczos），Remotion 里 1:1 显示，避免浏览器缩放把文字糊掉。
  // setsar=1 必须加：1200x957 -> 1080x860 不是严格等比，ffmpeg 会写入 SAR 2150:2151，
  // Remotion 的合成器遇到非方像素会报 "No frame found at position ..."。
  const outVideo = path.join(PUBLIC_DIR, `${id}.mp4`);
  const result = spawnSync(ffmpegPath, [
    "-y",
    "-i",
    videoFile,
    "-vf",
    // fps=30 强制恒定帧率：源素材是 concat 拉伸的重复帧视频，帧稀疏时 x264 产出
    // 时间戳不均匀的流，Remotion 合成器按位置取帧会报 "No frame found at position"。
    "fps=30,scale=1080:860:flags=lanczos,setsar=1",
    "-c:v",
    "libx264",
    "-crf",
    "16",
    "-preset",
    "slow",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    outVideo,
  ]);
  if (result.status !== 0) throw new Error(`缩放失败: ${id}`);
  data.push({
    id: meta.id,
    title: meta.title,
    duration: meta.duration,
    width: meta.width,
    height: meta.height,
    header: meta.header,
    fps: meta.fps,
    actions: meta.actions.map((a) => ({
      ...a,
      at: Number((a.t - meta.t0).toFixed(3)),
    })),
  });
  console.log(`[asset] ${id} ${meta.duration.toFixed(2)}s`);
}

fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
console.log("wrote", DATA_FILE);
