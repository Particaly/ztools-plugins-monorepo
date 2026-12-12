/**
 * 录屏与合成工具：
 *  - Screencast：对单个 CDP target 做 Page.startScreencast，按时间戳收集 JPEG 帧
 *  - saveTake / buildConcatList：把帧序列落盘并生成 ffmpeg concat 清单
 *  - compositeTake：把「宿主顶栏」与「插件正文」两条帧流合成为一条 30fps 的 mp4
 *
 * 为什么不用 Electron 的 capturePage：插件是独立的 WebContentsView，
 * 宿主页面的截图/录屏里没有插件像素；两条 CDP screencast 才能同时拿到真实顶栏与真实插件。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";

/** 单路 CDP 录屏。 */
export class Screencast {
  /**
   * @param {import('./cdp.mjs').CdpClient} cdp 已连接的 target
   * @param {{width: number, height: number, quality?: number}} options 期望的像素尺寸
   */
  constructor(cdp, options) {
    this.cdp = cdp;
    this.options = options;
    /** @type {{ts: number, jpeg: Buffer}[]} */
    this.frames = [];
    this.running = false;
  }

  /** 开始录屏；重复调用无副作用。 */
  async start() {
    if (this.running) return;
    this.running = true;
    this.frames = [];
    this.cdp.on("Page.screencastFrame", (p) => {
      if (!this.running) return;
      this.frames.push({
        ts: p.metadata.timestamp,
        jpeg: Buffer.from(p.data, "base64"),
      });
      this.cdp
        .send("Page.screencastFrameAck", { sessionId: p.sessionId })
        .catch(() => {});
    });
    await this.cdp.send("Page.enable");
    // everyNthFrame=2：帧率减半（≈15fps）。鼠标连续移动时每帧都会触发捕获+ack，
    // everyNthFrame=1 会让 ack 洪水挤占 renderer 输入队列——实测 Input.dispatchMouseEvent
    // 挂死 10s 后整个 CDP 连接进入 Internal error 状态（无论 --disable-gpu 开关）。
    // 30fps 成片由 buildConcatList 按 ts 重采样补齐，源帧率 15fps 足够。
    await this.cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: this.options.quality ?? 82,
      maxWidth: this.options.width,
      maxHeight: this.options.height,
      everyNthFrame: 2,
    });
  }

  /**
   * 停止录屏。
   * @returns {Promise<{ts: number, jpeg: Buffer}[]>} 按时间升序的帧
   */
  async stop() {
    if (!this.running) return this.frames;
    this.running = false;
    await this.cdp.send("Page.stopScreencast").catch(() => {});
    this.frames.sort((a, b) => a.ts - b.ts);
    return this.frames;
  }
}

/**
 * 用 Page.captureScreenshot 轮询抓帧（固定元素覆盖层用 screencast 会丢帧时兜底）。
 * captureScreenshot 拿到的是整页合成结果，包含 position:fixed 的键帽层。
 * @param {import('./cdp.mjs').CdpClient} cdp 插件 target
 * @param {{fps: number, signal: {stopped: boolean}, quality?: number}} options
 * @returns {Promise<{ts: number, jpeg: Buffer}[]>}
 */
export async function captureLoop(cdp, options) {
  const frames = [];
  const interval = 1000 / options.fps;
  let failures = 0;
  while (!options.signal.stopped) {
    const started = Date.now();
    try {
      // 窗口隐藏后 captureScreenshot 可能永不返回，必须加超时，否则收尾会卡死
      const r = await Promise.race([
        cdp.send("Page.captureScreenshot", {
          format: "jpeg",
          quality: options.quality ?? 82,
          fromSurface: true,
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("capture timeout")), 2000)),
      ]);
      frames.push({ ts: Date.now() / 1000, jpeg: Buffer.from(r.data, "base64") });
      failures = 0;
    } catch {
      failures++;
      // 连续失败说明窗口已经隐藏，直接收尾
      if (failures >= 2) break;
    }
    const wait = interval - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
  return frames;
}

/**
 * 把帧序列写进目录。
 * @param {string} dir 目标目录
 * @param {{ts: number, jpeg: Buffer}[]} frames 帧
 * @returns {Promise<string[]>} 写出的文件名（升序）
 */
export async function saveFrames(dir, frames) {
  fs.mkdirSync(dir, { recursive: true });
  const names = [];
  for (let i = 0; i < frames.length; i++) {
    const name = `${String(i).padStart(4, "0")}.jpg`;
    await fs.promises.writeFile(path.join(dir, name), frames[i].jpeg);
    names.push(name);
  }
  return names;
}

/**
 * 生成 ffmpeg concat 清单：按目标帧率重采样，每个输出帧一条记录（同一张图可重复）。
 * 直接写「每帧 duration」在图片序列上会被 concat demuxer 吞掉末帧时长，
 * 这里改成固定 1/fps 的等长帧，时长与音画同步都可控。
 * @param {string} dir 帧目录（清单放在同目录，file 用相对文件名）
 * @param {{ts: number, jpeg: Buffer}[]} frames 帧（按时间升序）
 * @param {number} t0 录制起点（epoch 秒）
 * @param {number} tEnd 录制终点（epoch 秒）
 * @param {string} listFile 清单输出路径
 * @param {number} fps 目标帧率
 */
export function buildConcatList(dir, frames, t0, tEnd, listFile, fps = 30) {
  if (!frames.length) throw new Error("没有采集到任何帧");
  const step = 1 / fps;
  const total = Math.max(1, Math.round((tEnd - t0) * fps));
  const lines = ["ffconcat version 1.0"];

  let cursor = 0;
  for (let i = 0; i < total; i++) {
    const t = t0 + i * step;
    while (cursor + 1 < frames.length && frames[cursor + 1].ts <= t) cursor++;
    const name = `${String(cursor).padStart(4, "0")}.jpg`;
    lines.push(`file '${name}'`);
    lines.push(`duration ${step.toFixed(6)}`);
  }
  // 末尾再补一帧，确保最后一帧的 duration 被 demuxer 采纳
  const last = `${String(cursor).padStart(4, "0")}.jpg`;
  lines.push(`file '${last}'`);
  lines.push(`duration ${step.toFixed(6)}`);

  fs.writeFileSync(listFile, lines.join("\n") + "\n", "utf8");
}

/**
 * 执行 ffmpeg。
 * @param {string[]} args 参数
 * @returns {Promise<void>}
 */
function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => {
      stderr += String(d);
      if (stderr.length > 20000) stderr = stderr.slice(-10000);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg 退出码 ${code}\n${stderr.slice(-4000)}`));
    });
  });
}

/**
 * 把两路帧流合成为一条视频：顶栏取宿主帧的上方 headerHeight 像素，正文铺插件帧。
 * @param {object} opts
 * @param {string} opts.takeDir take 目录（含 host/ 与 plugin/ 帧目录）
 * @param {number} opts.width 输出宽度（物理像素）
 * @param {number} opts.height 输出高度（物理像素）
 * @param {number} opts.headerHeight 顶栏高度（物理像素）
 * @param {number} opts.fps 输出帧率
 * @param {number} opts.duration 时长（秒）
 * @param {string} opts.outFile 输出 mp4
 * @returns {Promise<void>}
 */
export async function compositeTake(opts) {
  const { takeDir, width, height, headerHeight, fps, duration, outFile } = opts;
  const args = [
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    path.join(takeDir, "host", "list.txt"),
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    path.join(takeDir, "plugin", "list.txt"),
    "-filter_complex",
    [
      `[0:v]crop=${width}:${headerHeight}:0:0,pad=${width}:${height}:0:0:color=white,fps=${fps},setpts=PTS-STARTPTS[top]`,
      `[1:v]fps=${fps},setpts=PTS-STARTPTS[body]`,
      `[top][body]overlay=0:${headerHeight}:shortest=1,format=yuv420p[v]`,
    ].join(";"),
    "-map",
    "[v]",
    "-r",
    String(fps),
    "-t",
    duration.toFixed(3),
    "-c:v",
    "libx264",
    "-crf",
    "18",
    "-preset",
    "veryfast",
    "-movflags",
    "+faststart",
    outFile,
  ];
  await runFfmpeg(args);
}
