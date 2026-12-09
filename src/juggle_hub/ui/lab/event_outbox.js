/* Устойчивая очередь событий. Каждая запись имеет свой ключ: вкладки не затирают друг друга. */
"use strict";
globalThis.JagliEventOutbox = class {
  constructor(storage, send, prefix = "jagli_events_v2:") {
    this.storage = storage;
    this.send = send;
    this.prefix = prefix;
    this.inflight = null;
  }
  enqueue(sessionId, event) {
    if (sessionId == null) throw new Error("У события нет сессии");
    // getRandomValues доступен и в HTTP-сети стенда, где randomUUID отсутствует.
    const key = this.prefix + Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, "0")).join("");
    this.storage.setItem(key, JSON.stringify({ sessionId: String(sessionId), event }));
  }
  entries(sessionId = null) {
    const result = [];
    for (let i = 0; i < this.storage.length; i++) {
      const key = this.storage.key(i);
      if (!key?.startsWith(this.prefix)) continue;
      const item = JSON.parse(this.storage.getItem(key));
      if (sessionId == null || item.sessionId === String(sessionId)) result.push({ key, ...item });
    }
    return result;
  }
  async flush(sessionId = null) {
    // После чужого запроса перечитываем очередь: новые события могли поступить в полёте.
    if (this.inflight) await this.inflight;
    const run = async () => {
      const entries = this.entries(sessionId);
      const groups = new Map();
      for (const item of entries) {
        if (!groups.has(item.sessionId)) groups.set(item.sessionId, []);
        groups.get(item.sessionId).push(item);
      }
      for (const [sid, items] of groups) {
        for (let i = 0; i < items.length; i += 200) {
          const batch = items.slice(i, i + 200);
          await this.send(sid, batch.map(x => x.event));
          // Удаляем только подтверждённую порцию; повтор после потери ответа безопасен на сервере.
          for (const item of batch) this.storage.removeItem(item.key);
        }
      }
    };
    const pending = run();
    this.inflight = pending;
    try { await pending; }
    finally { if (this.inflight === pending) this.inflight = null; }
  }
};
