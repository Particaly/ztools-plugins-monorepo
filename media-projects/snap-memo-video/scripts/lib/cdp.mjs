/**
 * 极简 CDP 客户端：基于 Node 内置 WebSocket，直连某个 target 的调试 URL。
 * 只实现录屏脚本需要的能力：命令调用、事件订阅、target 发现。
 * 相比 Playwright 的封装，这里能直接对插件 WebContentsView 的 target 做
 * Page.startScreencast / Input.dispatch*，不受「只有 BrowserWindow 才是 page」的限制。
 */

/** 单个 CDP target 的连接。 */
export class CdpClient {
  /**
   * @param {WebSocket} ws 已打开的 WebSocket
   */
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    /** @type {Map<number, {resolve: Function, reject: Function}>} */
    this.pending = new Map();
    /** @type {Map<string, Function[]>} */
    this.handlers = new Map();
    ws.addEventListener("close", () => {
      if (process.env.CDP_DEBUG) console.log("[cdp close]", ws.url.slice(-40));
    });
    ws.addEventListener("error", (e) => {
      if (process.env.CDP_DEBUG) console.log("[cdp error]", e?.message);
    });
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (timer) clearTimeout(timer);
        if (msg.error) reject(new Error(`${msg.method ?? "cdp"}: ${JSON.stringify(msg.error)}`));
        else resolve(msg.result);
        return;
      }
      if (msg.method) {
        for (const fn of this.handlers.get(msg.method) ?? []) fn(msg.params, msg.sessionId);
      }
    });
  }

  /**
   * 连接一个 target。
   * @param {string} wsUrl webSocketDebuggerUrl
   * @returns {Promise<CdpClient>}
   */
  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    return new CdpClient(ws);
  }

  /**
   * 发送命令并等待结果。
   * 默认 10s 超时：宿主 CDP 管线挂死时调用会永久不返回。
   * `retry` 选项：超时后自动重发（Chromium 的 evaluate 在 renderer 主线程繁忙时
   * 可能永久丢失该次调用，但新 id 的新调用能重新排队拿到结果——实测有效）。
   * @param {string} method CDP 方法名
   * @param {object} [params] 参数
   * @param {{timeoutMs?: number, retries?: number}} [opts] timeoutMs=0 表示不限时
   * @returns {Promise<any>}
   */
  send(method, params = {}, opts = {}) {
    const timeoutMs = opts.timeoutMs ?? 6_000;
    const retries = opts.retries ?? 0;
    if (retries <= 0) return this.#sendOnce(method, params, timeoutMs);
    return this.#sendOnce(method, params, timeoutMs).catch((e) => {
      if (!/超时/.test(String(e?.message ?? e))) throw e;
      console.log(`[cdp] ${method} 超时，重试（剩 ${retries}）`);
      return this.send(method, params, { ...opts, retries: retries - 1 });
    });
  }

  /** 单次发送（内部）。 */
  #sendOnce(method, params, timeoutMs) {
    const id = ++this.nextId;
    const started = Date.now();
    this.ws.send(JSON.stringify({ id, method, params }));
    if (process.env.REC_CDP_TRACE) {
      console.log(`[cdp] #${id} > ${method}`);
    }
    return new Promise((resolve, reject) => {
      const entry = {
        resolve: (v) => {
          if (process.env.REC_CDP_TRACE) console.log(`[cdp] #${id} < ${method} ${Date.now() - started}ms`);
          resolve(v);
        },
        reject,
      };
      if (timeoutMs > 0) {
        entry.timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error(`CDP 超时(${timeoutMs}ms): ${method}`));
        }, timeoutMs);
      }
      this.pending.set(id, entry);
    });
  }

  /**
   * 订阅事件。
   * @param {string} method 事件名
   * @param {(params: any) => void} fn 回调
   */
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }

  /** 关闭连接。 */
  close() {
    try {
      this.ws.close();
    } catch {
      /* 已关闭 */
    }
  }

  /** 拒绝所有 pending 调用（会话强制结束时清理，避免悬挂的 Promise）。 */
  flushPending(reason = "连接关闭") {
    for (const [, entry] of this.pending) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.reject(new Error(`CDP 调用被中止: ${reason}`));
    }
    this.pending.clear();
  }
}

/**
 * 列出 Electron 远程调试端口上的所有 target。
 * @param {number} port 调试端口
 * @returns {Promise<Array<{id: string, type: string, title: string, url: string, webSocketDebuggerUrl: string}>>}
 */
export async function listTargets(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  if (!res.ok) throw new Error(`CDP /json/list ${res.status}`);
  return res.json();
}

/**
 * 轮询等待指定条件的 target 出现。
 * @param {number} port 调试端口
 * @param {(t: any) => boolean} predicate 匹配条件
 * @param {number} [timeoutMs] 超时时间
 * @returns {Promise<any>} 命中的 target
 */
export async function waitForTarget(port, predicate, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const targets = await listTargets(port);
    const hit = targets.find((t) => t.type === "page" && predicate(t));
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("等待 CDP target 超时");
}
