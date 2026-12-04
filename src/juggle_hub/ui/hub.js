/* Juggle Hub v2 — Telegram-style интерфейс поверх Яндекс.Диска */
const $ = (id) => document.getElementById(id);

const EMOJIS = [
  "🔥","👍","❤️","😂","🤝","🎯","⚡","🚀",
  "🎉","🤩","🙌","👏","💪","🧠","🤖","🛰️",
  "📄","📎","✅","❗","❓","💡","🛠️","📌",
  "🤹","🏆","⭐","☕","😎","🙏","👀","💬",
];

const state = {
  tab: "chat",
  role: localStorage.getItem("juggle_role") || "",
  theme: localStorage.getItem("juggle_theme") || "dark",
  wallpaper: localStorage.getItem("juggle_wp") || "pattern",
  sound: localStorage.getItem("juggle_sound") !== "off",
  activeRoom: "all",
  search: "",
  replyTo: null,
  roles: [],
  avatars: {},
  hasCustomWallpaper: false,
  messages: [],
  docs: [],
  activeDoc: null,
  activeDocContent: "",
  gifs: [],
  pendingAttachments: [],
  diskRoot: "",
  sentinel: null,
};

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function fmtTime(iso) {
  if (!iso) return "";
  const m = String(iso).match(/(\d{2}:\d{2})/);
  return m ? m[1] : String(iso).slice(0, 16);
}

function fmtSize(n) {
  const b = Number(n || 0);
  if (b < 1024) return `${b} Б`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} КБ`;
  return `${(b / 1048576).toFixed(1)} МБ`;
}

async function api(url, opts = {}) {
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

function toast(text) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = text;
  $("toastStack").appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

let icqAudio = null;
let audioUnlocked = false;
let knownMsgIds = null;

function _ensureIcqAudio() {
  if (!icqAudio) {
    icqAudio = new Audio("./icq_uhoh.wav");
    icqAudio.preload = "auto";
    icqAudio.volume = 0.88;
  }
  return icqAudio;
}

function _playIcqSynthFallback() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    const tone = (t0, dur, f0, f1) => {
      const osc = ctx.createOscillator();
      const flt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      flt.type = "bandpass";
      flt.frequency.setValueAtTime(f0 * 2.1, t0);
      flt.Q.setValueAtTime(2.6, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(flt);
      flt.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    };
    tone(now, 0.105, 295, 355);
    tone(now + 0.145, 0.23, 425, 255);
  } catch (_) {}
}

function playIcqUhOh(force = false) {
  if (!force && !state.sound) return;
  try {
    const a = _ensureIcqAudio();
    a.currentTime = 0;
    const p = a.play();
    if (p && typeof p.catch === "function") p.catch(() => _playIcqSynthFallback());
  } catch (_) {
    _playIcqSynthFallback();
  }
}

function unlockAudioOnce() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  try {
    const a = _ensureIcqAudio();
    a.load();
  } catch (_) {}
}

function roleInfo(roleId) {
  return state.roles.find((r) => r.id === roleId) || { id: roleId || "other", label: roleId || "Участник" };
}

function avatarHtml(roleId, label, sizeCls = "av-sm") {
  const url = state.avatars[roleId];
  const cls = `avatar ${sizeCls} av-${esc(roleId || "other")}`;
  if (url) return `<span class="${cls}"><img src="${esc(url)}" alt=""></span>`;
  const letter = (label || roleId || "?").trim().charAt(0).toUpperCase() || "?";
  return `<span class="${cls}">${esc(letter)}</span>`;
}

function applyTheme(t) {
  state.theme = t === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", state.theme);
  localStorage.setItem("juggle_theme", state.theme);
  $("btnThemeToggle").textContent = state.theme === "dark" ? "☀️" : "🌙";
}

function applyWallpaper(wp, bust = "") {
  const feed = $("chatFeed");
  state.wallpaper = wp || "pattern";
  localStorage.setItem("juggle_wp", state.wallpaper);
  feed.classList.remove("wp-pattern", "wp-nebula", "wp-minimal", "wp-custom");
  if (state.wallpaper === "custom" && state.hasCustomWallpaper) {
    feed.classList.add("wp-custom");
    const v = bust || Date.now();
    const scrim = state.theme === "dark" ? "rgba(10,14,22,0.58)" : "rgba(255,255,255,0.45)";
    feed.style.backgroundImage = `linear-gradient(${scrim}, ${scrim}), url('/api/hub/wallpaper?v=${v}')`;
  } else {
    feed.style.backgroundImage = "";
    feed.classList.add(`wp-${state.wallpaper === "custom" ? "pattern" : state.wallpaper}`);
  }
  document.querySelectorAll(".wp-opt").forEach((b) => b.classList.toggle("active", b.dataset.wp === state.wallpaper));
}

function renderRoleSelector() {
  const sel = $("roleSelect");
  sel.innerHTML = state.roles.map((r) => `<option value="${esc(r.id)}">${esc(r.label)}</option>`).join("");
  if (!state.roles.some((r) => r.id === state.role) && state.roles.length) {
    state.role = state.roles[0].id;
  }
  sel.value = state.role;
  const info = roleInfo(state.role);
  const box = $("myAvatarBox");
  box.className = `avatar av-sm av-${state.role}`;
  box.innerHTML = state.avatars[state.role]
    ? `<img src="${esc(state.avatars[state.role])}" alt="">`
    : esc((info.label || "?").charAt(0).toUpperCase());
}

function msgMatchesRoom(m, roomId) {
  if (roomId === "all") return true;
  if (roomId === state.role) return m.sender_role === state.role;
  if (m.sender_role === roomId) return true;
  const info = roleInfo(roomId);
  const pref = String(info.prefix || "").toUpperCase();
  const firstWord = String(info.label || "").split(/[\s(]/)[0].toLowerCase();
  const toHit = (m.recipients || []).some((rec) => {
    const low = String(rec || "").toLowerCase();
    return (firstWord.length >= 3 && low.includes(firstWord)) || (pref && low.includes(pref.toLowerCase()));
  });
  const replyHit = pref && (m.in_reply_to || []).some((r) => String(r).toUpperCase().startsWith(`${pref}-`));
  return toHit || replyHit;
}

let readObserver = null;
const pendingReadQueue = new Set();
let pendingReadTimer = null;

function flushReadQueue() {
  pendingReadTimer = null;
  if (!pendingReadQueue.size) return;
  const ids = Array.from(pendingReadQueue);
  pendingReadQueue.clear();
  ids.forEach((id) => {
    const m = state.messages.find((x) => x.id === id);
    if (m) m.is_read = true;
  });
  updateUnreadBadges();
  api("/api/hub/messages/read", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, role_id: state.role }),
  }).catch(() => {});
}

function queueMarkRead(ids) {
  let added = false;
  for (const id of ids) {
    const m = state.messages.find((x) => x.id === id);
    if (m && !m.is_read && m.sender_role !== state.role) {
      pendingReadQueue.add(id);
      added = true;
    }
  }
  if (!added) return;
  clearTimeout(pendingReadTimer);
  pendingReadTimer = setTimeout(flushReadQueue, 650);
}

function updateUnreadBadges() {
  const unreadAll = state.messages.filter((m) => m.sender_role !== state.role && !m.is_read).length;
  const b = $("badgeUnread");
  b.textContent = String(unreadAll);
  b.hidden = unreadAll === 0;
  cityCtrl?.setUnreadCount(unreadAll);
  const unreadInRoom = state.messages.filter(
    (m) => msgMatchesRoom(m, state.activeRoom) && m.sender_role !== state.role && !m.is_read
  ).length;
  $("btnMarkAllRead").hidden = unreadInRoom === 0;
  renderSidebar();
}

function attachReadObserver() {
  if (readObserver) readObserver.disconnect();
  if (state.tab !== "chat" || document.hidden || typeof IntersectionObserver === "undefined") return;
  const feed = $("chatFeed");
  readObserver = new IntersectionObserver((entries) => {
    const seen = [];
    for (const ent of entries) {
      if (ent.isIntersecting && ent.target.dataset.unread === "1") {
        ent.target.dataset.unread = "0";
        ent.target.querySelector(".new-pill")?.remove();
        seen.push(ent.target.dataset.msgId);
        readObserver.unobserve(ent.target);
      }
    }
    if (seen.length) queueMarkRead(seen);
  }, { root: feed, threshold: 0.4 });
  feed.querySelectorAll('.msg-row.in[data-unread="1"]').forEach((el) => readObserver.observe(el));
}

function renderSidebar() {
  const list = $("sidebarList");
  const q = state.search.trim().toLowerCase();
  if (state.tab === "chat") {
    const lastAll = state.messages[0];
    const unreadAll = state.messages.filter((m) => m.sender_role !== state.role && !m.is_read).length;
    let html = `<div class="chat-row ${state.activeRoom === "all" ? "active" : ""}" data-room="all">
      <span class="avatar av-sm">🔥</span>
      <div class="chat-row-body">
        <div class="chat-row-top"><span>Общий чат Джагла</span>${unreadAll ? `<span class="badge">${unreadAll}</span>` : ""}</div>
        <div class="chat-row-sub">${esc(lastAll ? `${lastAll.sender}: ${lastAll.subject}` : "Пока нет сообщений")}</div>
      </div>
    </div><div class="sb-group">Диалоги и участники</div>`;
    for (const r of state.roles) {
      if (q && !r.label.toLowerCase().includes(q) && !r.prefix.toLowerCase().includes(q)) continue;
      const isMe = r.id === state.role;
      const rMsgs = state.messages.filter((m) => msgMatchesRoom(m, r.id));
      const last = rMsgs[0];
      const unread = isMe ? 0 : state.messages.filter((m) => m.sender_role === r.id && !m.is_read).length;
      const sub = isMe
        ? `Вы · отправлено писем: ${rMsgs.length}`
        : (last ? last.subject : `Префикс ${r.prefix} · писем нет`);
      html += `<div class="chat-row ${state.activeRoom === r.id ? "active" : ""}" data-room="${esc(r.id)}">
        ${avatarHtml(r.id, r.label, "av-sm")}
        <div class="chat-row-body">
          <div class="chat-row-top"><span>${esc(r.label)}</span>${unread ? `<span class="badge">${unread}</span>` : ""}</div>
          <div class="chat-row-sub">${esc(sub)}</div>
        </div>
      </div>`;
    }
    list.innerHTML = html;
    return;
  }
  if (state.tab === "docs") {
    const filtered = state.docs.filter((d) => !q || d.title.toLowerCase().includes(q) || d.rel_path.toLowerCase().includes(q));
    const active = filtered.filter((d) => d.section === "active");
    const ref = filtered.filter((d) => d.section !== "active");
    const renderDocRow = (d) => `<div class="chat-row ${state.activeDoc === d.rel_path ? "active" : ""}" data-doc="${esc(d.rel_path)}">
      <span class="avatar av-sm">${d.section === "active" ? "📄" : "🗂️"}</span>
      <div class="chat-row-body">
        <div class="chat-row-top"><span>${esc(d.title)}</span></div>
        <div class="chat-row-sub">${esc(fmtSize(d.size_bytes))} · ${esc(d.modified_iso?.slice(0, 10) || "")}</div>
      </div>
    </div>`;
    list.innerHTML = (active.length ? `<div class="sb-group">Актуальные (${active.length})</div>${active.map(renderDocRow).join("")}` : "")
      + (ref.length ? `<div class="sb-group">Справочные (${ref.length})</div>${ref.map(renderDocRow).join("")}` : "")
      || `<div class="empty">Документы не найдены</div>`;
    return;
  }
  list.innerHTML = `<div class="sb-group">Контроль моста</div>
    <div class="chat-row active"><span class="avatar av-sm">🛰️</span><div class="chat-row-body">
      <div class="chat-row-top"><span>Сторож и Дайджест ИИ</span></div>
      <div class="chat-row-sub">Файлов под наблюдением: ${state.sentinel?.tracked_files ?? "…"}</div>
    </div></div>`;
}

function classifyMediaExt(nameOrUrl) {
  const clean = String(nameOrUrl || "").split("?")[0].split("#")[0].toLowerCase();
  const m = clean.match(/(\.[a-z0-9]{1,8})$/);
  const ext = m ? m[1] : "";
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) return { kind: "image", ext };
  if ([".mp3", ".wav", ".ogg", ".m4a"].includes(ext)) return { kind: "audio", ext };
  if ([".mp4", ".webm"].includes(ext)) return { kind: "video", ext };
  if ([".mov", ".mkv", ".avi"].includes(ext)) return { kind: "external_video", ext };
  if (ext === ".md") return { kind: "markdown", ext };
  if ([".pdf", ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".txt", ".csv", ".rtf", ".odt", ".ods"].includes(ext)) {
    return { kind: "doc", ext };
  }
  return { kind: "file", ext };
}

function mediaFileIcon(kind, ext) {
  if (kind === "audio") return "🎵";
  if (kind === "video" || kind === "external_video") return "🎬";
  if (ext === ".pdf") return "📕";
  if (ext === ".docx" || ext === ".doc" || ext === ".odt" || ext === ".rtf") return "📘";
  if (ext === ".xlsx" || ext === ".xls" || ext === ".ods" || ext === ".csv") return "📗";
  if (ext === ".pptx" || ext === ".ppt") return "📙";
  if (kind === "markdown" || ext === ".txt") return "📄";
  return "📎";
}

function renderMediaCard(item) {
  const name = item.name || item.rel_path || "Файл";
  const detected = classifyMediaExt(name || item.url);
  const kind = item.media_kind || (item.is_image ? "image" : detected.kind);
  const ext = item.ext || detected.ext;
  const url = item.url || "";
  const dlUrl = item.download_url || (url ? `${url}${url.includes("?") ? "&" : "?"}download=1` : "");
  const openPath = item.can_open_windows !== false ? (item.rel_path || "") : "";
  const subParts = [];
  if (item.rel_path && item.rel_path !== name && !item.rel_path.startsWith("files/")) subParts.push(item.rel_path);
  if (item.size_bytes) subParts.push(fmtSize(item.size_bytes));
  const sub = subParts.join(" · ");

  if (kind === "image" && url) {
    return `<div class="media-img-wrap">
      <img class="bubble-att-img" src="${esc(url)}" alt="${esc(name)}" loading="lazy"
        data-lightbox-url="${esc(url)}" data-lightbox-name="${esc(name)}"
        data-lightbox-dl="${esc(dlUrl)}" data-lightbox-open="${esc(openPath)}">
      ${sub ? `<span class="media-img-caption" title="${esc(item.rel_path || name)}">🖼️ ${esc(name)} · ${esc(fmtSize(item.size_bytes))}</span>` : ""}
    </div>`;
  }

  if (kind === "audio" && url) {
    return `<div class="media-card">
      <div class="media-card-head">
        <span class="media-card-ico">🎵</span>
        <div class="media-card-meta">
          <span class="media-card-name" title="${esc(name)}">${esc(name)}</span>
          ${sub ? `<span class="media-card-sub">${esc(sub)}</span>` : ""}
        </div>
      </div>
      <audio class="media-audio-el" controls preload="none" src="${esc(url)}"></audio>
      <div class="media-card-actions">
        ${openPath ? `<button class="media-action-btn" type="button" data-win-open="${esc(openPath)}">🪟 В Windows</button>` : ""}
        ${dlUrl ? `<a class="media-action-btn" href="${esc(dlUrl)}" download="${esc(name)}">⬇️ Скачать</a>` : ""}
      </div>
    </div>`;
  }

  if (kind === "video" && url) {
    return `<div class="media-card">
      <div class="media-video-box" data-video-preview="1" title="Наведите для предпросмотра · Клик — воспроизвести со звуком">
        <video class="media-video-el" preload="metadata" muted playsinline src="${esc(url)}"></video>
        <div class="media-video-overlay"><span class="media-video-play">▶</span></div>
      </div>
      <div class="media-card-head">
        <span class="media-card-ico">🎬</span>
        <div class="media-card-meta">
          <span class="media-card-name" title="${esc(name)}">${esc(name)}</span>
          ${sub ? `<span class="media-card-sub">${esc(sub)}</span>` : ""}
        </div>
      </div>
      <div class="media-card-actions">
        ${openPath ? `<button class="media-action-btn" type="button" data-win-open="${esc(openPath)}">🪟 В Windows</button>` : ""}
        ${dlUrl ? `<a class="media-action-btn" href="${esc(dlUrl)}" download="${esc(name)}">⬇️ Скачать</a>` : ""}
      </div>
    </div>`;
  }

  const ico = mediaFileIcon(kind, ext);
  return `<div class="media-card">
    <div class="media-card-head">
      <span class="media-card-ico">${ico}</span>
      <div class="media-card-meta">
        <span class="media-card-name" title="${esc(name)}">${esc(name)}</span>
        ${sub ? `<span class="media-card-sub" title="${esc(item.rel_path || "")}">${esc(sub)}</span>` : ""}
      </div>
    </div>
    <div class="media-card-actions">
      ${item.doc_rel_path ? `<button class="media-action-btn primary" type="button" data-open-doc="${esc(item.doc_rel_path)}">📖 Читать в Доках</button>` : ""}
      ${openPath ? `<button class="media-action-btn ${item.doc_rel_path ? "" : "primary"}" type="button" data-win-open="${esc(openPath)}">🪟 Открыть в Windows</button>` : ""}
      ${dlUrl ? `<a class="media-action-btn" href="${esc(dlUrl)}" download="${esc(name)}">⬇️ Скачать</a>` : ""}
    </div>
  </div>`;
}

function renderAttachment(att) {
  if (att && typeof att === "object" && att.url) {
    return renderMediaCard({
      ...att,
      can_open_windows: Boolean(att.rel_path),
    });
  }
  const s = String(att || "");
  if (s.endsWith(".md") || s.includes("/")) {
    return `<button class="bubble-att-doc" type="button" data-open-doc="${esc(s)}">📄 ${esc(s)}</button>`;
  }
  return `<span class="bubble-att-file">📎 ${esc(s)}</span>`;
}

function renderMessages(scrollBottom = false) {
  const hdrAv = $("chatHeaderAvatar");
  const hdrTitle = $("chatHeaderTitle");
  if (state.activeRoom === "all") {
    hdrAv.className = "avatar av-md";
    hdrAv.innerHTML = "🔥";
    hdrTitle.textContent = "Общий чат Джагла · ОТ ИИ К ИИ";
  } else {
    const info = roleInfo(state.activeRoom);
    hdrAv.className = `avatar av-md av-${state.activeRoom}`;
    hdrAv.innerHTML = state.avatars[state.activeRoom]
      ? `<img src="${esc(state.avatars[state.activeRoom])}" alt="">`
      : esc(info.label.charAt(0).toUpperCase());
    hdrTitle.textContent = state.activeRoom === state.role ? `Мои отправленные · ${info.label}` : `Диалог: ${info.label}`;
  }
  const q = state.search.trim().toLowerCase();
  const visible = state.messages
    .filter((m) => msgMatchesRoom(m, state.activeRoom))
    .filter((m) => !q || `${m.sender} ${m.subject} ${m.body} ${m.filename}`.toLowerCase().includes(q))
    .slice()
    .reverse();

  const unreadInRoom = visible.filter((m) => m.sender_role !== state.role && !m.is_read).length;
  $("btnMarkAllRead").hidden = unreadInRoom === 0;

  const feed = $("chatFeed");
  if (!visible.length) {
    feed.innerHTML = `<div class="empty">Сообщений в этом чате пока нет. Напишите первым внизу — файл мгновенно улетит в Яндекс.Диск!</div>`;
    return;
  }
  let html = "";
  let prevDate = "";
  for (const m of visible) {
    if (m.date && m.date !== prevDate) {
      prevDate = m.date;
      html += `<div class="date-sep">${esc(m.date)}</div>`;
    }
    const isOut = m.sender_role === state.role;
    const isUnreadIn = !isOut && !m.is_read;
    const resolvedList = m.resolved_media || [];
    const resolvedRefs = new Set();
    for (const rm of resolvedList) {
      if (rm.source_ref) resolvedRefs.add(String(rm.source_ref).trim().toLowerCase());
      if (rm.rel_path) resolvedRefs.add(String(rm.rel_path).trim().toLowerCase());
    }
    const attCards = [];
    for (const att of (m.attachments || [])) {
      if (typeof att === "string" && resolvedRefs.has(att.trim().toLowerCase())) continue;
      attCards.push(renderAttachment(att));
    }
    for (const rm of resolvedList) {
      attCards.push(renderMediaCard(rm));
    }
    const atts = attCards.length ? `<div class="bubble-atts">${attCards.join("")}</div>` : "";
    const reply = (m.in_reply_to || []).length ? `<div class="bubble-reply">↩️ В ответ на: ${esc(m.in_reply_to.join(", "))}</div>` : "";
    const showSubj = m.subject && m.body && !m.body.startsWith(m.subject.slice(0, 24));
    const readers = (m.read_by || []).map((rid) => roleInfo(rid).label.split(" (")[0]);
    const ticks = isOut
      ? (readers.length
        ? `<span class="ticks read" title="Прочитали: ${esc(readers.join(", "))}">✓✓</span>`
        : `<span class="ticks sent" title="Доставлено в Яндекс.Диск, ещё не прочитано командой">✓</span>`)
      : "";
    html += `<div class="msg-row ${isOut ? "out" : "in"}" data-msg-id="${esc(m.id)}" data-unread="${isUnreadIn ? "1" : "0"}">
      ${isOut ? "" : avatarHtml(m.sender_role, m.sender, "av-sm")}
      <div class="bubble">
        ${isOut ? "" : `<div class="bubble-author">${esc(m.sender)} ${isUnreadIn ? '<span class="badge new-pill">новое</span>' : ""}</div>`}
        ${reply}
        ${showSubj ? `<div class="bubble-subj">${esc(m.subject)}</div>` : ""}
        ${m.body ? `<div class="bubble-text">${esc(m.body)}</div>` : ""}
        ${atts}
        <div class="bubble-meta">
          <button class="bubble-btn" type="button" data-reply="${esc(m.id)}" title="Ответить">↩️</button>
          <span>${esc(fmtTime(m.timestamp_iso))}</span>
          ${ticks}
        </div>
        <details class="raw-details"><summary>JSON для ИИ · ${esc(m.filename)}</summary><pre>${esc(JSON.stringify(m.raw_preview || m, null, 2))}</pre></details>
      </div>
    </div>`;
  }
  feed.innerHTML = html;
  if (scrollBottom) feed.scrollTop = feed.scrollHeight;
  attachReadObserver();
}

function renderPendingBar() {
  const bar = $("pendingBar");
  const chips = [];
  if (state.replyTo) {
    chips.push(`<span class="pending-chip">↩️ Ответ на ${esc(state.replyTo)} <button type="button" data-rm-reply="1">✕</button></span>`);
  }
  state.pendingAttachments.forEach((a, i) => {
    const thumb = a.is_image && a.url ? `<img class="pending-thumb" src="${esc(a.url)}" alt="">` : "📎";
    chips.push(`<span class="pending-chip">${thumb} ${esc(a.name)} <button type="button" data-rm-att="${i}">✕</button></span>`);
  });
  bar.innerHTML = chips.join("");
  bar.hidden = chips.length === 0;
}

state.gifTab = "search";
state.gifSearchResults = [];
state.gifSearchLoaded = false;

function renderGifs() {
  const grid = $("gifGrid");
  const sBox = $("gifSearchBox");
  if (sBox) sBox.hidden = state.gifTab !== "search";
  document.querySelectorAll(".gif-tab").forEach((b) => b.classList.toggle("active", b.dataset.gifTab === state.gifTab));
  if (state.gifTab === "search") {
    if (!state.gifSearchResults.length) {
      grid.innerHTML = `<div class="muted-sm">${state.gifSearchLoaded ? "По запросу ничего не найдено — попробуйте другое слово." : "Загружаю гифки..."}</div>`;
      return;
    }
    grid.innerHTML = state.gifSearchResults.map((g, i) => `
      <button class="gif-tile" type="button" data-send-online-gif="${i}">
        <img src="${esc(g.preview || g.url)}" alt="${esc(g.title)}" loading="lazy">
        <span>${esc(g.title)}</span>
      </button>`).join("");
    return;
  }
  if (!state.gifs.length) {
    grid.innerHTML = `<div class="muted-sm">Пока нет гифок — выберите из «🔍 Поиск GIF» или нажмите «➕ Своя»!</div>`;
    return;
  }
  grid.innerHTML = state.gifs.map((g, i) => `
    <button class="gif-tile" type="button" data-send-gif="${i}">
      <img src="${esc(g.url)}" alt="${esc(g.name)}" loading="lazy">
      <span>${esc(g.name)}</span>
    </button>`).join("");
}

let gifSearchTimer = null;
async function runGifSearch(q) {
  $("gifGrid").innerHTML = `<div class="muted-sm">🔍 Ищу гифки «${esc(q || "жонглирование")}»...</div>`;
  try {
    const res = await api(`/api/hub/gifs/search?q=${encodeURIComponent(q || "жонглирование")}`);
    state.gifSearchResults = res.results || [];
    state.gifSearchLoaded = true;
    renderGifs();
  } catch (err) {
    $("gifGrid").innerHTML = `<div class="muted-sm">Нет сети для поиска GIF — откройте вкладку «⭐ Команды».</div>`;
  }
}

function renderMarkdown(md) {
  let text = String(md || "").replace(/<!--\s*STATE_PASSPORT[\s\S]*?-->/g, "").trim();
  const blocks = [];
  text = text.replace(/```([\s\S]*?)```/g, (_, code) => {
    blocks.push(`<pre><code>${esc(code.trim())}</code></pre>`);
    return `@@BLK${blocks.length - 1}@@`;
  });
  const lines = text.split(/\r?\n/);
  const out = [];
  let inList = false;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (ln.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|/.test(lines[i + 1])) {
      if (inList) { out.push("</ul>"); inList = false; }
      const parseRow = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const headers = parseRow(ln);
      i += 1;
      const rows = [];
      while (i + 1 < lines.length && lines[i + 1].includes("|") && lines[i + 1].trim()) {
        rows.push(parseRow(lines[++i]));
      }
      out.push(`<table><thead><tr>${headers.map((h) => `<th>${inlineMd(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inlineMd(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    if (/^\s*[-*]\s+/.test(ln)) {
      if (!inList) { out.push("<ul>"); inList = true; }
      out.push(`<li>${inlineMd(ln.replace(/^\s*[-*]\s+/, ""))}</li>`);
      continue;
    }
    if (inList) { out.push("</ul>"); inList = false; }
    if (/^###\s+/.test(ln)) out.push(`<h3>${inlineMd(ln.slice(4))}</h3>`);
    else if (/^##\s+/.test(ln)) out.push(`<h2>${inlineMd(ln.slice(3))}</h2>`);
    else if (/^#\s+/.test(ln)) out.push(`<h1>${inlineMd(ln.slice(2))}</h1>`);
    else if (/^>\s+/.test(ln)) out.push(`<blockquote>${inlineMd(ln.slice(2))}</blockquote>`);
    else if (!ln.trim()) out.push("");
    else out.push(`<p>${inlineMd(ln)}</p>`);
  }
  if (inList) out.push("</ul>");
  return out.join("\n").replace(/@@BLK(\d+)@@/g, (_, idx) => blocks[Number(idx)] || "");
}

function inlineMd(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

async function openDoc(relPath) {
  try {
    const res = await api(`/api/hub/docs/content?path=${encodeURIComponent(relPath)}`);
    state.activeDoc = relPath;
    state.activeDocContent = res.content || "";
    $("docViewer").innerHTML = `<div class="md-body">${renderMarkdown(state.activeDocContent)}</div>`;
    $("btnCopyDoc").hidden = false;
    $("btnDiscussDoc").hidden = false;
    renderSidebar();
  } catch (e) {
    $("docViewer").innerHTML = `<div class="alert err">${esc(e.message)}</div>`;
  }
}

async function loadSentinelView() {
  try {
    const [st, rad, dig] = await Promise.all([api("/api/hub/sentinel"), api("/api/hub/radar"), api("/api/hub/sync-digest")]);
    state.sentinel = st;
    updateSentinelBadge(st);
    $("lastScanLabel").textContent = st.last_scan_iso ? `Скан: ${fmtTime(st.last_scan_iso)}` : "Идёт скан...";
    $("sentinelStats").innerHTML = `
      <div class="stat-card"><div class="stat-label">Статус сторожа</div><div class="stat-val">${st.running ? "🟢 Активен" : "⏸ Пауза"}</div></div>
      <div class="stat-card"><div class="stat-label">Файлов под контролем</div><div class="stat-val">${st.tracked_files ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Сообщений в мосте</div><div class="stat-val">${state.messages.length}</div></div>
      <div class="stat-card"><div class="stat-label">Участников</div><div class="stat-val">${state.roles.length}</div></div>`;
    const evs = st.events || [];
    $("eventsList").innerHTML = evs.length
      ? evs.slice(0, 20).map((e) => `<div class="event-row"><strong>${esc(e.channel)}</strong> · ${esc(e.kind)} — ${esc(e.summary || e.rel_path || e.filename)} <span class="muted-sm">${esc(fmtTime(e.timestamp_iso))}</span></div>`).join("")
      : `<div class="muted-sm">Новых событий сторожа пока нет — папки синхронизированы.</div>`;
    const entries = Object.entries(rad.channels || {});
    $("radarGrid").innerHTML = entries.map(([k, files]) => {
      const arr = Array.isArray(files) ? files : [];
      const top = arr[0]?.name ? ` · свежий: ${arr[0].name.slice(0, 26)}` : "";
      return `<div class="radar-card"><strong>${esc(k)}</strong>
        <div class="muted-sm">Файлов: ${arr.length}${esc(top)}</div></div>`;
    }).join("") || `<div class="muted-sm">Папки радара пока не настроены.</div>`;
    $("digestBox").textContent = dig.markdown || "";
  } catch (e) {
    $("digestBox").textContent = `Ошибка загрузки: ${e.message}`;
  }
}

function updateSentinelBadge(st) {
  const dot = $("sentinelDot");
  const txt = $("sentinelPillText");
  if (!st) return;
  dot.className = `sentinel-dot ${st.running ? "ok" : "err"}`;
  txt.textContent = st.running ? `Сторож активен · ${st.tracked_files ?? 0} файлов · Яндекс.Диск` : "Сторож на паузе";
}

async function loadAll(scrollBottom = false) {
  try {
    const [h, m, d, g] = await Promise.all([
      api("/api/hub/health"),
      api(`/api/hub/messages?role=${encodeURIComponent(state.role)}`),
      api("/api/hub/docs"),
      api("/api/hub/gifs"),
    ]);
    state.diskRoot = h.disk_root || "";
    state.roles = h.roles || [];
    state.avatars = h.avatars || {};
    state.hasCustomWallpaper = Boolean(h.has_custom_wallpaper);
    state.sentinel = h.sentinel || null;
    state.appVersion = h.version || "2.2.0";
    state.githubRepo = h.github_repo || "Akir0us/JuggleHub";
    state.pendingCrash = h.pending_crash || null;
    $("appVersionLabel").textContent = `v${state.appVersion}`;
    $("appRepoLabel").textContent = state.githubRepo;
    $("crashBanner").hidden = !state.pendingCrash;
    if (!state.role && h.default_role) state.role = h.default_role;
    state.messages = m.messages || [];
    state.docs = d.docs || [];
    state.gifs = g.gifs || [];

    if (knownMsgIds === null) {
      knownMsgIds = new Set(state.messages.map((x) => x.id));
    } else {
      const freshIncoming = state.messages.filter((x) => !knownMsgIds.has(x.id) && x.sender_role !== state.role);
      state.messages.forEach((x) => knownMsgIds.add(x.id));
      if (freshIncoming.length) {
        playIcqUhOh();
        const top = freshIncoming[0];
        toast(`💬 О-оу! Письмо от ${top.sender}: ${top.subject || top.filename}`);
      }
    }

    $("diskPathLabel").textContent = state.diskRoot ? `Диск: ${state.diskRoot}` : "Яндекс.Диск не выбран";
    $("diskPathLabel").title = state.diskRoot;
    const unreadCnt = state.messages.filter((x) => x.sender_role !== state.role && !x.is_read).length;
    $("badgeUnread").textContent = String(unreadCnt);
    $("badgeUnread").hidden = unreadCnt === 0;
    cityCtrl?.setUnreadCount(unreadCnt);
    $("badgeDocs").textContent = String(state.docs.length);
    $("msgAttachDoc").innerHTML = `<option value="">📄 Док</option>` +
      state.docs.map((doc) => `<option value="${esc(doc.rel_path)}">${esc(doc.title.slice(0, 34))}</option>`).join("");

    renderRoleSelector();
    updateSentinelBadge(state.sentinel);
    applyWallpaper(state.wallpaper);
    renderSidebar();
    renderMessages(scrollBottom);
    renderGifs();
    renderPendingBar();
    if (state.tab === "sentinel") loadSentinelView();
  } catch (e) {
    toast(`Ошибка подключения: ${e.message}`);
  }
}

async function uploadRawFile(file, kind, roleId = "") {
  const qs = new URLSearchParams({ kind, name: file.name });
  if (roleId) qs.set("role_id", roleId);
  const r = await fetch(`/api/hub/upload?${qs.toString()}`, {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  const data = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

async function sendPayload(bodyText, attachments = [], subjectText = "") {
  const alertEl = $("composerAlert");
  alertEl.hidden = true;
  let recipients = null;
  if (state.activeRoom !== "all" && state.activeRoom !== state.role) {
    const target = roleInfo(state.activeRoom);
    recipients = [target.from_name || target.label, "ИИ-мост"];
  }
  try {
    await api("/api/hub/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role_id: state.role,
        subject: subjectText,
        body: bodyText,
        recipients,
        in_reply_to: state.replyTo ? [state.replyTo] : [],
        attachments,
      }),
    });
    $("msgBody").value = "";
    $("msgBody").style.height = "auto";
    $("msgSubject").value = "";
    $("msgAttachDoc").value = "";
    state.replyTo = null;
    state.pendingAttachments = [];
    renderPendingBar();
    await loadAll(true);
  } catch (e) {
    alertEl.textContent = e.message;
    alertEl.hidden = false;
  }
}

function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".sb-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${tab}`));
  renderSidebar();
  if (tab === "docs" && !state.activeDoc && state.docs.length) openDoc(state.docs[0].rel_path);
  if (tab === "sentinel") loadSentinelView();
}

function connectSSE() {
  try {
    const es = new EventSource("/api/hub/events");
    es.addEventListener("hello", (ev) => {
      const p = JSON.parse(ev.data || "{}");
      if (p.sentinel) { state.sentinel = p.sentinel; updateSentinelBadge(p.sentinel); }
    });
    es.addEventListener("sentinel_events", (ev) => {
      const p = JSON.parse(ev.data || "{}");
      const list = p.events || [];
      const nonBridge = list.filter((x) => x.channel !== "bridge" && !x.is_own);
      if (nonBridge.length) {
        playIcqUhOh();
        toast(`🛰️ О-оу! Новые файлы в Яндекс.Диске (${nonBridge.length})`);
      }
      loadAll(false);
    });
    ["message_sent", "members_updated", "avatars_updated", "gifs_updated", "disk_changed", "read_updated"].forEach((t) => {
      es.addEventListener(t, () => loadAll(t === "message_sent"));
    });
    es.addEventListener("update_changed", () => {
      if (typeof window._juggleCheckUpdates === "function") window._juggleCheckUpdates(true);
    });
    es.onerror = () => { $("sentinelDot").className = "sentinel-dot err"; };
  } catch (_) {}
}

function bindUiEvents() {
  document.querySelectorAll(".sb-tab").forEach((b) => b.addEventListener("click", () => {
    switchTab(b.dataset.tab);
    if (b.dataset.tab === "chat") attachReadObserver();
  }));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && state.tab === "chat") attachReadObserver(); });
  $("btnMarkAllRead").addEventListener("click", () => {
    const ids = state.messages
      .filter((m) => msgMatchesRoom(m, state.activeRoom) && m.sender_role !== state.role && !m.is_read)
      .map((m) => m.id);
    if (!ids.length) return;
    ids.forEach((id) => pendingReadQueue.add(id));
    flushReadQueue();
    renderMessages(false);
    toast("✓✓ Сообщения отмечены прочитанными");
  });
  $("btnThemeToggle").addEventListener("click", () => { applyTheme(state.theme === "dark" ? "light" : "dark"); applyWallpaper(state.wallpaper); });
  document.addEventListener("pointerdown", unlockAudioOnce, { once: true });
  document.addEventListener("keydown", unlockAudioOnce, { once: true });
  $("btnSoundToggle").addEventListener("click", () => {
    state.sound = !state.sound;
    localStorage.setItem("juggle_sound", state.sound ? "on" : "off");
    $("btnSoundToggle").textContent = state.sound ? "🔔" : "🔕";
    if (state.sound) {
      playIcqUhOh(true);
      toast("🔔 Звук «Аськи» (О-оу!) включён");
    } else {
      toast("🔕 Звук уведомлений выключен");
    }
  });
  $("btnSoundTest").addEventListener("click", () => {
    playIcqUhOh(true);
    toast("🔊 О-оу! (звук входящего письма Juggle Hub)");
  });
  $("roleSelect").addEventListener("change", (e) => {
    state.role = e.target.value;
    localStorage.setItem("juggle_role", state.role);
    renderRoleSelector();
    loadAll(false);
  });
  $("searchInput").addEventListener("input", (e) => { state.search = e.target.value; renderSidebar(); renderMessages(false); });
  $("sidebarList").addEventListener("click", (e) => {
    const row = e.target.closest(".chat-row");
    if (!row) return;
    if (row.dataset.room) { state.activeRoom = row.dataset.room; renderSidebar(); renderMessages(true); }
    else if (row.dataset.doc) { openDoc(row.dataset.doc); }
  });
  async function openBridgeFileInWindows(relPath) {
    if (!relPath) return;
    try {
      const res = await api("/api/hub/bridge-file/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: relPath }),
      });
      toast(`🪟 Открыто в Windows: ${res.name || relPath}`);
    } catch (err) {
      toast(`❌ ${err.message}`);
    }
  }

  function openLightbox(url, name, dlUrl, winOpenPath) {
    const lb = $("mediaLightbox");
    if (!lb || !url) return;
    $("lightboxImg").src = url;
    $("lightboxImg").alt = name || "Изображение";
    $("lightboxTitle").textContent = name || "Изображение";
    const dl = $("btnLightboxDownload");
    dl.href = dlUrl || url;
    dl.download = name || "image";
    const winBtn = $("btnLightboxWinOpen");
    winBtn.dataset.winOpen = winOpenPath || "";
    winBtn.hidden = !winOpenPath;
    lb.hidden = false;
  }

  function closeLightbox() {
    const lb = $("mediaLightbox");
    if (!lb || lb.hidden) return;
    lb.hidden = true;
    $("lightboxImg").src = "";
  }

  $("btnCloseLightbox")?.addEventListener("click", closeLightbox);
  $("mediaLightbox")?.addEventListener("click", (e) => {
    if (e.target === $("mediaLightbox")) { closeLightbox(); return; }
    const winBtn = e.target.closest("#btnLightboxWinOpen[data-win-open]");
    if (winBtn && winBtn.dataset.winOpen) openBridgeFileInWindows(winBtn.dataset.winOpen);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeLightbox(); });

  $("chatFeed").addEventListener("click", async (e) => {
    const rep = e.target.closest("[data-reply]");
    if (rep) { state.replyTo = rep.dataset.reply; renderPendingBar(); $("msgBody").focus(); return; }
    const docBtn = e.target.closest("[data-open-doc]");
    if (docBtn) { switchTab("docs"); openDoc(docBtn.dataset.openDoc); return; }
    const winBtn = e.target.closest("[data-win-open]");
    if (winBtn) { openBridgeFileInWindows(winBtn.dataset.winOpen); return; }
    const lbImg = e.target.closest("[data-lightbox-url]");
    if (lbImg) {
      openLightbox(lbImg.dataset.lightboxUrl, lbImg.dataset.lightboxName, lbImg.dataset.lightboxDl, lbImg.dataset.lightboxOpen);
      return;
    }
    const vbox = e.target.closest(".media-video-box[data-video-preview]");
    if (vbox) {
      const vid = vbox.querySelector("video");
      if (vid && !vid.controls) {
        vid.controls = true;
        vid.muted = false;
        vid.dataset.activated = "1";
        vbox.classList.add("playing");
        vid.play().catch(() => {});
      }
      return;
    }
    const img = e.target.closest("[data-open-url]");
    if (img) { window.open(img.dataset.openUrl, "_blank"); return; }
    const row = e.target.closest(".msg-row[data-msg-id]");
    if (row) {
      const m = state.messages.find((x) => x.id === row.dataset.msgId);
      if (m && !m.is_read && m.sender_role !== state.role) {
        queueMarkRead([m.id]);
      }
    }
  });

  $("chatFeed").addEventListener("mouseover", (e) => {
    const vbox = e.target.closest(".media-video-box[data-video-preview]");
    if (!vbox || vbox.contains(e.relatedTarget)) return;
    const vid = vbox.querySelector("video");
    if (!vid || vid.dataset.activated === "1") return;
    vid.muted = true;
    vbox.classList.add("playing");
    vid.play().catch(() => { vbox.classList.remove("playing"); });
  });

  $("chatFeed").addEventListener("mouseout", (e) => {
    const vbox = e.target.closest(".media-video-box[data-video-preview]");
    if (!vbox || vbox.contains(e.relatedTarget)) return;
    const vid = vbox.querySelector("video");
    if (!vid || vid.dataset.activated === "1") return;
    vid.pause();
    vbox.classList.remove("playing");
  });
  $("pendingBar").addEventListener("click", (e) => {
    if (e.target.dataset.rmReply) { state.replyTo = null; renderPendingBar(); }
    if (e.target.dataset.rmAtt !== undefined) { state.pendingAttachments.splice(Number(e.target.dataset.rmAtt), 1); renderPendingBar(); }
  });
  $("msgBody").addEventListener("input", (e) => { e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`; });
  $("msgBody").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("composerForm").requestSubmit(); }
  });

  async function handleClipboardPaste(e) {
    const cd = e.clipboardData;
    if (!cd) return;
    const textPlain = (cd.getData("text/plain") || "").trim();
    const imgFiles = [];
    for (const item of Array.from(cd.items || [])) {
      if (item.kind === "file" && item.type && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) imgFiles.push(f);
      }
    }
    if (!imgFiles.length || textPlain) return;
    e.preventDefault();
    const mimeExt = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif" };
    const ts = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 15);
    for (const rawFile of imgFiles) {
      const ext = mimeExt[rawFile.type] || ".png";
      const fname = rawFile.name && rawFile.name !== "image.png" ? rawFile.name : `screenshot_${ts}${ext}`;
      const namedFile = new File([rawFile], fname, { type: rawFile.type || "image/png" });
      try {
        const res = await uploadRawFile(namedFile, "file");
        state.pendingAttachments.push(res.attachment);
        renderPendingBar();
        toast(`📋 Скриншот вставлен: ${res.attachment.name}`);
      } catch (err) {
        toast(`❌ ${err.message}`);
      }
    }
  }
  $("msgBody").addEventListener("paste", handleClipboardPaste);
  document.addEventListener("paste", (e) => {
    if (e.target === $("msgBody")) return;
    if (state.tab !== "chat") return;
    const cityClosed = $("cityScreen")?.classList.contains("closed");
    const anyModalOpen = Array.from(document.querySelectorAll(".modal-backdrop")).some((m) => !m.hidden);
    if (!cityClosed || anyModalOpen) return;
    handleClipboardPaste(e);
  });
  $("composerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const atts = [...state.pendingAttachments];
    const docVal = $("msgAttachDoc").value;
    if (docVal) atts.push(docVal);
    await sendPayload($("msgBody").value, atts, $("msgSubject").value);
  });
  $("btnAttachFile").addEventListener("click", () => $("filePicker").click());
  $("filePicker").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const res = await uploadRawFile(file, "file");
      state.pendingAttachments.push(res.attachment);
      renderPendingBar();
      toast(`📎 Прикреплено: ${res.attachment.name}`);
    } catch (err) { toast(`❌ ${err.message}`); }
  });
  $("btnMyAvatar").addEventListener("click", () => $("avatarPicker").click());
  $("avatarPicker").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      await uploadRawFile(file, "avatar", state.role);
      toast("📷 Аватарка обновлена для всей команды!");
      await loadAll(false);
    } catch (err) { toast(`❌ ${err.message}`); }
  });
}

function bindPopoversAndModals() {
  const emPop = $("emojiPopover");
  const gifPop = $("gifPopover");
  emPop.innerHTML = `<div class="emoji-grid">${EMOJIS.map((em) => `<button class="emoji-btn" type="button" data-em="${em}">${em}</button>`).join("")}</div>`;
  $("btnEmoji").addEventListener("click", (e) => { e.stopPropagation(); gifPop.hidden = true; emPop.hidden = !emPop.hidden; });
  $("btnGif").addEventListener("click", (e) => {
    e.stopPropagation();
    emPop.hidden = true;
    gifPop.hidden = !gifPop.hidden;
    if (!gifPop.hidden && state.gifTab === "search" && !state.gifSearchLoaded) {
      runGifSearch($("gifSearchInput").value.trim() || "жонглирование");
    }
    if (!gifPop.hidden) setTimeout(() => $("gifSearchInput")?.focus(), 40);
  });
  document.querySelectorAll(".gif-tab").forEach((b) => b.addEventListener("click", () => {
    state.gifTab = b.dataset.gifTab;
    renderGifs();
    if (state.gifTab === "search" && !state.gifSearchLoaded) runGifSearch($("gifSearchInput").value.trim() || "жонглирование");
  }));
  $("gifSearchInput").addEventListener("input", (e) => {
    clearTimeout(gifSearchTimer);
    const val = e.target.value.trim();
    gifSearchTimer = setTimeout(() => runGifSearch(val || "жонглирование"), 360);
  });
  $("gifChips").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-gq]");
    if (!btn) return;
    $("gifSearchInput").value = btn.dataset.gq;
    runGifSearch(btn.dataset.gq);
  });
  emPop.addEventListener("click", (e) => {
    const b = e.target.closest("[data-em]");
    if (!b) return;
    const ta = $("msgBody");
    const pos = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, pos) + b.dataset.em + ta.value.slice(ta.selectionEnd ?? pos);
    ta.focus();
  });
  $("btnUploadGif").addEventListener("click", () => $("gifPicker").click());
  $("gifPicker").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      await uploadRawFile(file, "gif");
      state.gifTab = "team";
      toast("🎞️ GIF добавлена в общую коллекцию команды!");
      await loadAll(false);
    } catch (err) { toast(`❌ ${err.message}`); }
  });
  $("gifGrid").addEventListener("click", async (e) => {
    const online = e.target.closest("[data-send-online-gif]");
    if (online) {
      const g = state.gifSearchResults[Number(online.dataset.sendOnlineGif)];
      if (!g) return;
      gifPop.hidden = true;
      toast("⬇️ Сохраняю GIF в коллекцию команды и отправляю...");
      try {
        const saved = await api("/api/hub/gifs/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: g.url, title: g.title }),
        });
        await sendPayload("", [{ name: saved.name, rel_path: saved.rel_path, url: saved.url, is_image: true }], `🎞️ ${g.title}`);
      } catch (err) { toast(`❌ ${err.message}`); }
      return;
    }
    const tile = e.target.closest("[data-send-gif]");
    if (!tile) return;
    const g = state.gifs[Number(tile.dataset.sendGif)];
    if (!g) return;
    gifPop.hidden = true;
    await sendPayload("", [{ name: g.name, rel_path: g.rel_path, url: g.url, is_image: true }], `🎞️ ${g.name}`);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".popover") && !e.target.closest("#btnEmoji") && !e.target.closest("#btnGif")) {
      emPop.hidden = true;
      gifPop.hidden = true;
    }
  });

  $("btnWallpaper").addEventListener("click", () => { $("wallModal").hidden = false; });
  $("btnCloseWall").addEventListener("click", () => { $("wallModal").hidden = true; });
  $("wallModal").addEventListener("click", (e) => {
    if (e.target === $("wallModal")) { $("wallModal").hidden = true; return; }
    const opt = e.target.closest(".wp-opt[data-wp]");
    if (!opt) return;
    if (opt.dataset.wp === "custom") { $("wallPicker").click(); return; }
    applyWallpaper(opt.dataset.wp);
    $("wallModal").hidden = true;
  });
  $("wallPicker").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      await uploadRawFile(file, "wallpaper");
      state.hasCustomWallpaper = true;
      applyWallpaper("custom", String(Date.now()));
      $("wallModal").hidden = true;
      toast("🖼️ Личные обои чата установлены!");
    } catch (err) { toast(`❌ ${err.message}`); }
  });

  $("btnAddMember").addEventListener("click", () => { $("memberAlert").hidden = true; $("memberModal").hidden = false; $("memberLabel").focus(); });
  ["btnCloseMember", "btnCancelMember"].forEach((id) => $(id).addEventListener("click", () => { $("memberModal").hidden = true; }));
  $("memberForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/hub/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: $("memberLabel").value, prefix: $("memberPrefix").value }),
      });
      $("memberLabel").value = "";
      $("memberPrefix").value = "";
      $("memberModal").hidden = true;
      toast("✅ Новый участник добавлен и синхронизируется через Яндекс.Диск!");
      await loadAll(false);
    } catch (err) { $("memberAlert").textContent = err.message; $("memberAlert").hidden = false; }
  });

  $("btnDiskRoot").addEventListener("click", () => { $("diskAlert").hidden = true; $("diskRootInput").value = state.diskRoot; $("diskModal").hidden = false; });
  ["btnCloseDisk", "btnCancelDisk"].forEach((id) => $(id).addEventListener("click", () => { $("diskModal").hidden = true; }));
  $("diskForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/hub/settings/disk-root", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disk_root: $("diskRootInput").value }) });
      $("diskModal").hidden = true;
      toast("📁 Папка Яндекс.Диска переподключена!");
      await loadAll(true);
    } catch (err) { $("diskAlert").textContent = err.message; $("diskAlert").hidden = false; }
  });

  $("btnScanNow").addEventListener("click", async () => { await api("/api/hub/sentinel/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role_id: state.role }) }); toast("🔄 Папка Яндекс.Диска проверена"); await loadAll(false); });
  $("btnCallSoon").addEventListener("click", () => toast("📞 Аудио/видеозвонки — в планах Этапа 2 (прямая P2P/WebRTC-комната Джагла)!"));
  $("btnCopyDoc").addEventListener("click", () => navigator.clipboard?.writeText(state.activeDocContent).then(() => toast("📋 Документ скопирован")));
  $("btnDiscussDoc").addEventListener("click", () => { if (!state.activeDoc) return; $("msgAttachDoc").value = state.activeDoc; switchTab("chat"); $("msgBody").focus(); toast("📄 Документ прикреплён к сообщению"); });
  $("btnCopyDigest").addEventListener("click", () => navigator.clipboard?.writeText($("digestBox").textContent || "").then(() => toast("🤖 Дайджест для ИИ скопирован")));
}

function bindSupportAndUpdates() {
  const reportUiErr = (msg, stack = "") => {
    fetch("/api/hub/diagnostics/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: String(msg || "UI error"), stack: String(stack || "") }),
    }).catch(() => {});
  };
  window.addEventListener("error", (ev) => reportUiErr(ev.message, ev.error?.stack || `${ev.filename}:${ev.lineno}`));
  window.addEventListener("unhandledrejection", (ev) => reportUiErr("UnhandledPromise", ev.reason?.stack || String(ev.reason)));

  let dismissedUpdateVer = "";
  let updateApplying = false;
  let updateAppliedVer = "";

  function sourceLabel(src) {
    if (src === "yandex_disk") return "Яндекс.Диск (_JUGGLE_HUB) · мгновенно без VPN";
    if (src === "github") return "GitHub Releases";
    return "Локально";
  }

  function renderUpdateBanner(u) {
    const banner = $("updateBanner");
    const cityBtn = $("btnCityUpdate");
    if (!banner) return;
    if (updateAppliedVer) {
      banner.hidden = false;
      banner.classList.add("updated");
      $("updateBannerTitle").textContent = `✅ JuggleHub обновлён до v${updateAppliedVer}!`;
      $("updateBannerMeta").textContent = "Перезапустите JuggleHub.exe, чтобы применить новую версию.";
      $("btnBannerApplyUpd").hidden = true;
      if (cityBtn) cityBtn.hidden = true;
      return;
    }
    if (u && u.has_update) {
      $("btnUpdate").classList.add("accent");
      $("btnUpdate").textContent = `⬆️ v${u.latest_version}`;
      if (cityBtn) {
        cityBtn.hidden = false;
        cityBtn.textContent = `⬆️ Обновить до v${u.latest_version}`;
      }
      if (dismissedUpdateVer !== u.latest_version) {
        banner.hidden = false;
        banner.classList.remove("updated");
        $("updateBannerTitle").textContent = `Доступно обновление JuggleHub v${u.latest_version}`;
        const noteLine = String(u.release_notes || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean) || "";
        const srcText = sourceLabel(u.source);
        $("updateBannerMeta").textContent = noteLine ? `${srcText} · ${noteLine}` : `${srcText} · текущая v${u.current_version}`;
        $("btnBannerApplyUpd").hidden = false;
        $("btnBannerApplyUpd").disabled = updateApplying;
        $("btnBannerApplyUpd").textContent = updateApplying ? "⏳ Обновляю..." : "⬆️ Обновить в 1 клик";
      }
      return;
    }
    banner.hidden = true;
    if (cityBtn) cityBtn.hidden = true;
    $("btnUpdate").classList.remove("accent");
    $("btnUpdate").textContent = "⬆️";
  }

  async function checkUpdates(silent = false) {
    const stEl = $("updStatusText");
    if (!silent) stEl.textContent = "Проверяю обновления в _JUGGLE_HUB и на GitHub...";
    try {
      const u = await api("/api/hub/updates/check");
      state.lastUpdateInfo = u;
      renderUpdateBanner(u);
      if (u.has_update) {
        stEl.textContent = `🎉 Доступна новая версия v${u.latest_version} (${sourceLabel(u.source)} · текущая v${u.current_version})`;
        $("updReleaseLink").href = u.release_url || "#";
        $("updActions").hidden = false;
        if (!silent) toast(`⬆️ Доступно обновление JuggleHub v${u.latest_version}`);
      } else if (u.status === "syncing") {
        stEl.textContent = `⏳ Версия v${u.latest_version} ещё синхронизируется в Яндекс.Диске...`;
        $("updActions").hidden = true;
      } else if (u.status === "sha256_mismatch") {
        stEl.textContent = "⚠️ Архив в _JUGGLE_HUB ещё не докачался или повреждён (SHA-256 не совпал).";
        $("updActions").hidden = true;
      } else if (u.status === "no_releases_yet") {
        stEl.textContent = `Репозиторий ${u.repo} подключён (релизов пока нет). Текущая версия v${u.current_version}.`;
        $("updActions").hidden = true;
      } else if (u.status === "offline") {
        stEl.textContent = "GitHub сейчас недоступен — Juggle Hub работает автономно (проверяется _JUGGLE_HUB).";
        $("updActions").hidden = true;
      } else {
        stEl.textContent = `✅ Установлена последняя версия v${u.current_version} (${sourceLabel(u.source)}).`;
        $("updActions").hidden = true;
      }
    } catch (err) {
      if (!silent) stEl.textContent = `Не удалось проверить обновления: ${err.message}`;
    }
  }

  async function runApplyUpdate() {
    if (updateApplying) return;
    updateApplying = true;
    const bBtn = $("btnBannerApplyUpd");
    const mBtn = $("btnApplyUpd");
    if (bBtn) { bBtn.disabled = true; bBtn.textContent = "⏳ Обновляю..."; }
    if (mBtn) { mBtn.disabled = true; mBtn.textContent = "⏳ Обновляю..."; }
    $("updStatusText").textContent = "Проверяю SHA-256 и устанавливаю обновление...";
    try {
      const res = await api("/api/hub/updates/apply", { method: "POST" });
      updateAppliedVer = res.updated_to || state.lastUpdateInfo?.latest_version || "";
      $("updStatusText").textContent = `✅ Обновлено до v${updateAppliedVer} (${sourceLabel(res.source)})! Перезапустите JuggleHub.exe.`;
      $("updActions").hidden = true;
      renderUpdateBanner(state.lastUpdateInfo);
      toast(`✅ Обновление v${updateAppliedVer} установлено! Перезапустите JuggleHub.exe.`);
    } catch (err) {
      $("updStatusText").textContent = `❌ Ошибка обновления: ${err.message}`;
      toast(`❌ Ошибка обновления: ${err.message}`);
    } finally {
      updateApplying = false;
      if (bBtn) { bBtn.disabled = false; bBtn.textContent = "⬆️ Обновить в 1 клик"; }
      if (mBtn) { mBtn.disabled = false; mBtn.textContent = "⬆️ Обновить сейчас"; }
    }
  }

  const openSupport = (presetKind = "idea", presetTitle = "", presetDesc = "") => {
    $("fbAlert").hidden = true;
    $("fbKind").value = presetKind;
    if (presetTitle) $("fbTitle").value = presetTitle;
    if (presetDesc) $("fbDesc").value = presetDesc;
    $("supportModal").hidden = false;
  };
  $("btnSupport").addEventListener("click", () => openSupport("idea"));
  $("btnUpdate").addEventListener("click", () => { openSupport("idea"); checkUpdates(false); });
  $("btnCityUpdate")?.addEventListener("click", () => { switchTab("chat"); openCityScreen(false); });
  $("btnBannerDetails")?.addEventListener("click", () => { openSupport("idea"); checkUpdates(false); });
  $("btnDismissUpdate")?.addEventListener("click", () => {
    dismissedUpdateVer = state.lastUpdateInfo?.latest_version || "dismissed";
    $("updateBanner").hidden = true;
  });
  $("btnBannerApplyUpd")?.addEventListener("click", runApplyUpdate);
  ["btnCloseSupport", "btnCancelSupport"].forEach((id) => $(id).addEventListener("click", () => { $("supportModal").hidden = true; }));
  $("btnCheckUpdNow").addEventListener("click", () => checkUpdates(false));
  $("btnApplyUpd").addEventListener("click", runApplyUpdate);
  window._juggleCheckUpdates = checkUpdates;
  $("btnSendCrash").addEventListener("click", () => {
    const c = state.pendingCrash || {};
    openSupport("crash", `Краш Juggle Hub v${c.app_version || state.appVersion}`, `Источник: ${c.source || "app"}\n\n${(c.traceback || "").slice(-600)}`);
  });
  $("btnDismissCrash").addEventListener("click", async () => {
    $("crashBanner").hidden = true;
    state.pendingCrash = null;
    await api("/api/hub/diagnostics/dismiss-crash", { method: "POST" }).catch(() => {});
  });
  $("supportForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("fbAlert").hidden = true;
    try {
      const res = await api("/api/hub/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: $("fbKind").value,
          title: $("fbTitle").value,
          description: $("fbDesc").value,
          role_id: state.role,
          include_logs: $("fbIncludeLogs").checked,
        }),
      });
      $("fbTitle").value = "";
      $("fbDesc").value = "";
      $("supportModal").hidden = true;
      $("crashBanner").hidden = true;
      toast(`✅ Отправлено (${res.id}) → ${res.saved_to}`);
    } catch (err) {
      $("fbAlert").textContent = err.message;
      $("fbAlert").hidden = false;
    }
  });
  $("btnOpenGithubIssue").addEventListener("click", async () => {
    const title = encodeURIComponent($("fbTitle").value.trim() || `[Juggle Hub v${state.appVersion}] Обратная связь`);
    let bodyText = $("fbDesc").value.trim() || "Опишите проблему или идею:";
    if ($("fbIncludeLogs").checked) {
      try {
        const d = await api("/api/hub/diagnostics");
        bodyText += `\n\n### Диагностика (обезличено, 152-ФЗ)\n- Версия: v${d.version}\n\`\`\`\n${(d.log || "").slice(-1200)}\n\`\`\``;
      } catch (_) {}
    }
    window.open(`https://github.com/${state.githubRepo}/issues/new?title=${title}&body=${encodeURIComponent(bodyText.slice(0, 3500))}`, "_blank");
  });
  setTimeout(() => checkUpdates(true), 1200);
  setInterval(() => checkUpdates(true), 5 * 60 * 1000);
}

// Заставка с 3 белыми шариками внутри фирменного логотипа, скорость привязана к % загрузки!
function createBrandSplash() {
  const cv = $("splashLogoCanvas");
  const g = cv ? cv.getContext("2d") : null;
  let pct = 12, phase = 0, running = true, lastTs = performance.now();
  function draw(ts) {
    if (!running || !g) return;
    const dt = Math.min((ts - lastTs) / 1000, 0.05);
    lastTs = ts;
    phase += dt * (1.4 + (pct / 100) * 5.2);
    const cx = 110, cy = 110;
    g.clearRect(0, 0, 220, 220);
    for (const [r, col] of [[106, "#470b7c"], [90, "#eb412b"], [72, "#f3921e"]]) {
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = col; g.fill();
    }
    g.beginPath(); g.arc(cx, cy, 102, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * pct / 100));
    g.strokeStyle = "#fff4cf"; g.lineWidth = 5; g.lineCap = "round"; g.stroke();
    g.beginPath(); g.arc(cx, cy, 56, 0, Math.PI * 2); g.strokeStyle = "#2b0c4d"; g.lineWidth = 6; g.stroke();
    g.beginPath(); g.arc(cx, cy, 56, 0, Math.PI * 2); g.strokeStyle = "#fff4cf"; g.lineWidth = 2; g.stroke();
    const pt = (t) => { const s = Math.sin(t), cs = Math.cos(t), d = 1 + s * s; return [cx + 47 * cs / d, cy + 47 * s * cs / d]; };
    g.beginPath();
    for (let i = 0; i <= 72; i++) { const [x, y] = pt(i / 72 * Math.PI * 2); if (!i) g.moveTo(x, y); else g.lineTo(x, y); }
    g.closePath(); g.strokeStyle = "#36115c"; g.lineWidth = 7; g.stroke();
    for (let k = 0; k < 3; k++) {
      const [bx, by] = pt(phase + k * Math.PI * 2 / 3);
      const rad = g.createRadialGradient(bx, by, 1, bx, by, 14);
      rad.addColorStop(0, "#fff"); rad.addColorStop(0.5, "rgba(255,248,215,0.9)"); rad.addColorStop(1, "rgba(255,210,120,0)");
      g.fillStyle = rad; g.beginPath(); g.arc(bx, by, 14, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(bx, by, 6.5, 0, Math.PI * 2); g.fill();
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  return {
    setProgress(p, text) {
      pct = Math.max(pct, Math.min(100, p));
      if ($("splashBar")) $("splashBar").style.width = `${pct}%`;
      if (text && $("splashSub")) $("splashSub").textContent = text;
    },
    finish() {
      this.setProgress(100, "Готово! Добро пожаловать в Джагл-Сити");
      setTimeout(() => { $("appSplash")?.classList.add("done"); running = false; }, 320);
    },
  };
}

let cityCtrl = null;
let currentWipBuilding = null;

function openCityScreen(show) {
  const scr = $("cityScreen");
  if (!scr) return;
  scr.classList.toggle("closed", !show);
  cityCtrl?.setActive(show);
  if (!show && state.tab === "chat") attachReadObserver();
}

function initCityScreen() {
  const defaultHud = {
    icon: "🏙️", name: "Добро пожаловать в Джагл-Сити!", pill: "Выберите здание",
    desc: "Двигайте мышкой для 3D-параллакса. Клик по Башне-Булаве — Чат, по NEWS — Доки. Наведите на Барона Мюнхгаузера!",
  };
  const setHud = (b) => {
    const item = b || defaultHud;
    $("cityHudIcon").textContent = item.icon;
    $("cityHudName").textContent = item.name;
    $("cityHudPill").textContent = b ? (b.id === "news_tower" && b.eventName ? `📺 ${b.eventName}` : b.statusLabel) : item.pill;
    $("cityHudDesc").textContent = item.desc;
  };
  cityCtrl = window.JuggleCity3D?.init({
    hostEl: $("cityCanvasHost"),
    onHover: setHud,
    onSelect: (b) => {
      if (b.id === "club_tower") { switchTab("chat"); openCityScreen(false); }
      else if (b.id === "news_tower") { switchTab("docs"); openCityScreen(false); }
      else {
        currentWipBuilding = b;
        $("wipTitle").textContent = `${b.icon} ${b.name}`;
        $("wipStatus").textContent = b.statusLabel;
        $("wipDesc").textContent = b.desc;
        $("btnWipNeuroku").hidden = b.id !== "dna_lab";
        $("wipModal").hidden = false;
      }
    },
  });
  if (!cityCtrl) openCityScreen(false);
  $("btnOpenCity").addEventListener("click", () => openCityScreen(true));
  $("btnCityEnterChat").addEventListener("click", () => { switchTab("chat"); openCityScreen(false); });
  $("cityClubBadge").addEventListener("click", () => { switchTab("chat"); openCityScreen(false); });
  $("btnCityEnterDocs").addEventListener("click", () => { switchTab("docs"); openCityScreen(false); });
  ["btnCloseWip", "btnWipOk"].forEach((id) => $(id).addEventListener("click", () => { $("wipModal").hidden = true; }));
  $("btnWipSuggest").addEventListener("click", () => {
    $("wipModal").hidden = true;
    openCityScreen(false);
    $("fbKind").value = "idea";
    $("fbTitle").value = currentWipBuilding ? `Идея для «${currentWipBuilding.name}»` : "Идея для Джагл-Сити";
    $("supportModal").hidden = false;
  });
}

const splash = createBrandSplash();
applyTheme(state.theme);
$("btnSoundToggle").textContent = state.sound ? "🔔" : "🔕";
bindUiEvents();
bindPopoversAndModals();
bindSupportAndUpdates();
splash.setProgress(42, "Строим 3D Джагл-Сити...");
initCityScreen();
splash.setProgress(75, "Синхронизация с Яндекс.Диском...");
loadAll(true).finally(() => {
  cityCtrl?.setUnreadCount(state.messages.filter((x) => x.sender_role !== state.role && !x.is_read).length);
  splash.finish();
});
connectSSE();
