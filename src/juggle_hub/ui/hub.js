/* Juggle Hub v2 — Telegram-style интерфейс поверх Яндекс.Диска */
const $ = (id) => document.getElementById(id);

const EMOJIS = [
  "🔥","👍","❤️","😂","🤝","🎯","⚡","🚀",
  "🎉","🤩","🙌","👏","💪","🧠","🤖","🛰️",
  "📄","📎","✅","❗","❓","💡","🛠️","📌",
  "🤹","🏆","⭐","☕","😎","🙏","👀","💬",
];

const AUTH_STORAGE_KEY = "juggle_auth_v1";

const THEME_ORDER = ["dark", "black", "light"];
const THEME_ICONS = { dark: "🌙", black: "🖤", light: "☀️" };
const THEME_NAMES = { dark: "Тёмный", black: "Чёрный", light: "Светлый" };

const state = {
  tab: "chat",
  role: "",
  authKey: "",
  authenticated: false,
  selectedLockRole: "",
  memberModalAutoUnlock: false,
  theme: THEME_ORDER.includes(localStorage.getItem("juggle_theme")) ? localStorage.getItem("juggle_theme") : "dark",
  wallpaper: localStorage.getItem("juggle_wp") || "pattern",
  chatFontSize: localStorage.getItem("juggle_chat_font_size") || "14px",
  reducedMotion: localStorage.getItem("juggle_reduced_motion") === "1",
  weatherIntensity: Math.max(0, Math.min(200, Number(localStorage.getItem("juggle_weather_pct") ?? 100))),
  sound: localStorage.getItem("juggle_sound") !== "off",
  icqVolume: Math.max(0, Math.min(100, Number(localStorage.getItem("juggle_icq_pct") ?? 70))),
  musicEnabled: localStorage.getItem("juggle_city_sound") !== "0",
  musicVolume: Math.max(0, Math.min(100, Number(localStorage.getItem("juggle_music_pct") ?? 70))),
  sfxEnabled: localStorage.getItem("juggle_sfx_enabled") !== "off",
  sfxVolume: Math.max(0, Math.min(100, Number(localStorage.getItem("juggle_sfx_pct") ?? 70))),
  toastsEnabled: localStorage.getItem("juggle_toasts") !== "off",
  browserNotify: localStorage.getItem("juggle_browser_notify") === "1",
  dnd: localStorage.getItem("juggle_dnd") === "1",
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

function loadStoredAuth() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && typeof obj.role === "string" && obj.role.trim()) {
      return { role: obj.role.trim(), key: typeof obj.key === "string" ? obj.key : "" };
    }
  } catch (_) {}
  return null;
}

function saveStoredAuth(roleId, accessKey) {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ role: roleId, key: accessKey || "" }));
}

function clearStoredAuth() {
  localStorage.removeItem(AUTH_STORAGE_KEY);
}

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

function toast(text, force = false) {
  if (!force && (state.dnd || !state.toastsEnabled)) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = text;
  $("toastStack").appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

function sendBrowserNotification(title, body) {
  if (state.dnd || !state.browserNotify) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const n = new Notification(title, { body: String(body || "").slice(0, 140), icon: "./juggle_logo.png" });
    setTimeout(() => n.close(), 5000);
  } catch (_) {}
}

let icqAudio = null;
let audioUnlocked = false;
let knownMsgIds = null;

function _ensureIcqAudio() {
  if (!icqAudio) {
    icqAudio = new Audio("./icq_uhoh.wav?v=240");
    icqAudio.preload = "auto";
    icqAudio.volume = Math.max(0, Math.min(1, (state.icqVolume ?? 70) / 100));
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
      const vol = Math.max(0.02, Math.min(1, (state.icqVolume ?? 70) / 100));
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.22 * vol, t0 + 0.014);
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
  if (!force && (state.dnd || !state.sound)) return;
  try {
    const a = _ensureIcqAudio();
    a.volume = Math.max(0, Math.min(1, (state.icqVolume ?? 70) / 100));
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
  state.theme = THEME_ORDER.includes(t) ? t : "dark";
  document.documentElement.setAttribute("data-theme", state.theme);
  localStorage.setItem("juggle_theme", state.theme);
  const btn = $("btnThemeToggle");
  if (btn) {
    btn.textContent = THEME_ICONS[state.theme];
    const next = THEME_ORDER[(THEME_ORDER.indexOf(state.theme) + 1) % THEME_ORDER.length];
    btn.title = `Скин: ${THEME_NAMES[state.theme]} (клик — ${THEME_NAMES[next]})`;
  }
  document.querySelectorAll(".skin-card[data-skin]").forEach((el) => {
    el.classList.toggle("active", el.dataset.skin === state.theme);
  });
}

function applyChatFontSize(sz) {
  const valid = ["13px", "14px", "15.5px"].includes(sz) ? sz : "14px";
  state.chatFontSize = valid;
  localStorage.setItem("juggle_chat_font_size", valid);
  document.documentElement.style.setProperty("--chat-font-size", valid);
  document.querySelectorAll("#settingsFontRow [data-font-size]").forEach((b) => {
    b.classList.toggle("active", b.dataset.fontSize === valid);
  });
}

function applyReducedMotion(on) {
  state.reducedMotion = Boolean(on);
  localStorage.setItem("juggle_reduced_motion", state.reducedMotion ? "1" : "0");
  document.documentElement.classList.toggle("reduced-motion", state.reducedMotion);
  window.JuggleCity3D?.setReducedMotion?.(state.reducedMotion);
  cityCtrl?.setReducedMotion?.(state.reducedMotion);
  window._juggleSyncIslands?.();
  syncSidebarSnow();
}

function applyWallpaper(wp, bust = "") {
  const feed = $("chatFeed");
  state.wallpaper = wp || "pattern";
  localStorage.setItem("juggle_wp", state.wallpaper);
  feed.classList.remove("wp-pattern", "wp-nebula", "wp-minimal", "wp-custom");
  if (state.wallpaper === "custom" && state.hasCustomWallpaper) {
    feed.classList.add("wp-custom");
    const v = bust || Date.now();
    const scrim = state.theme === "light" ? "rgba(255,255,255,0.45)" : (state.theme === "black" ? "rgba(8,9,12,0.62)" : "rgba(10,14,22,0.58)");
    feed.style.backgroundImage = `linear-gradient(${scrim}, ${scrim}), url('/api/hub/wallpaper?v=${v}')`;
  } else {
    feed.style.backgroundImage = "";
    feed.classList.add(`wp-${state.wallpaper === "custom" ? "pattern" : state.wallpaper}`);
  }
  document.querySelectorAll(".wp-opt").forEach((b) => b.classList.toggle("active", b.dataset.wp === state.wallpaper));
  document.querySelectorAll("#settingsWpRow [data-set-wp]").forEach((b) => b.classList.toggle("active", b.dataset.setWp === state.wallpaper));
}

function renderRoleSelector() {
  const nameEl = $("myProfileName");
  const metaEl = $("myProfileMeta");
  const box = $("myAvatarBox");
  if (!state.authenticated || !state.role) {
    if (nameEl) nameEl.textContent = "Профиль не выбран";
    if (metaEl) metaEl.textContent = "🔒 Заблокировано";
    if (box) { box.className = "avatar av-sm"; box.textContent = "🔒"; }
    return;
  }
  const info = roleInfo(state.role);
  if (nameEl) {
    nameEl.textContent = info.label || state.role;
    nameEl.title = info.label || state.role;
  }
  if (metaEl) {
    const hasKey = info.has_key === "true";
    metaEl.textContent = `${info.prefix || state.role.toUpperCase()} · ${hasKey ? "🔑 Ключ задан" : "🔓 Без ключа"}`;
  }
  if (box) {
    box.className = `avatar av-sm av-${state.role}`;
    box.innerHTML = state.avatars[state.role]
      ? `<img src="${esc(state.avatars[state.role])}" alt="">`
      : esc((info.label || "?").charAt(0).toUpperCase());
  }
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
const recentlyMarkedRead = new Map();
let pendingReadTimer = null;
let readPostInFlight = 0;

function rememberReadLocally(ids) {
  const now = Date.now();
  for (const [k, ts] of recentlyMarkedRead.entries()) {
    if (now - ts > 12000) recentlyMarkedRead.delete(k);
  }
  ids.forEach((id) => {
    recentlyMarkedRead.set(id, now);
    const m = state.messages.find((x) => x.id === id);
    if (m) m.is_read = true;
    const row = $("chatFeed")?.querySelector(`.msg-row.in[data-msg-id="${CSS.escape(id)}"]`);
    if (row) {
      row.dataset.unread = "0";
      row.querySelector(".new-pill")?.remove();
    }
  });
}

async function flushReadQueue() {
  pendingReadTimer = null;
  if (!pendingReadQueue.size || !state.authenticated || !state.role) return;
  const ids = Array.from(pendingReadQueue);
  pendingReadQueue.clear();
  rememberReadLocally(ids);
  updateUnreadBadges();
  updateUnreadJumpBar();
  readPostInFlight += 1;
  try {
    await api("/api/hub/messages/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, role_id: state.role }),
    });
  } catch (_) {
  } finally {
    readPostInFlight = Math.max(0, readPostInFlight - 1);
  }
}

async function markAllInRoomRead() {
  if (!state.authenticated || !state.role) return;
  const ids = state.messages
    .filter((m) => msgMatchesRoom(m, state.activeRoom) && m.sender_role !== state.role && !m.is_read)
    .map((m) => m.id);
  if (!ids.length) {
    updateUnreadBadges();
    updateUnreadJumpBar();
    return;
  }
  clearTimeout(pendingReadTimer);
  pendingReadTimer = null;
  ids.forEach((id) => pendingReadQueue.delete(id));
  rememberReadLocally(ids);
  updateUnreadBadges();
  updateUnreadJumpBar();
  readPostInFlight += 1;
  try {
    await api("/api/hub/messages/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, role_id: state.role }),
    });
    toast("✓✓ Сообщения отмечены прочитанными");
  } catch (err) {
    toast(`❌ Не удалось отметить прочитанными: ${err.message}`);
  } finally {
    readPostInFlight = Math.max(0, readPostInFlight - 1);
  }
}

function queueMarkRead(ids) {
  if (!state.authenticated || !state.role) return;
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
  pendingReadTimer = setTimeout(flushReadQueue, 450);
}

function updateUnreadBadges() {
  if (!state.authenticated || !state.role) {
    $("badgeUnread").hidden = true;
    $("btnMarkAllRead").hidden = true;
    return;
  }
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

function updateUnreadJumpBar() {
  const bar = $("unreadJumpBar");
  const txt = $("unreadJumpText");
  const feed = $("chatFeed");
  if (!bar || !feed || !state.authenticated || state.tab !== "chat") {
    if (bar) bar.hidden = true;
    return;
  }
  const rows = Array.from(feed.querySelectorAll('.msg-row.in[data-unread="1"]'));
  if (!rows.length) {
    bar.hidden = true;
    return;
  }
  const feedRect = feed.getBoundingClientRect();
  let aboveCount = 0;
  for (const el of rows) {
    const r = el.getBoundingClientRect();
    if (r.bottom <= feedRect.top + 12) aboveCount += 1;
  }
  if (aboveCount > 0) {
    txt.textContent = `⬆️ Непрочитанных выше: ${aboveCount}`;
    bar.hidden = false;
  } else {
    bar.hidden = true;
  }
}

function attachReadObserver() {
  if (readObserver) readObserver.disconnect();
  if (!state.authenticated || !state.role || state.tab !== "chat" || document.hidden) return;
  if (!$("authLockOverlay")?.hidden) return;
  const cityEl = $("cityScreen");
  if (cityEl && !cityEl.classList.contains("closed")) return;
  if (typeof IntersectionObserver === "undefined") return;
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
    if (seen.length) {
      queueMarkRead(seen);
      updateUnreadJumpBar();
    }
  }, { root: feed, threshold: 0.05 });
  feed.querySelectorAll('.msg-row.in[data-unread="1"]').forEach((el) => readObserver.observe(el));
  updateUnreadJumpBar();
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
    const sigBadge = m.integrity_status === "verified"
      ? `<span class="sig-badge ok" title="Подпись отправителя подтверждена (оригинал)">🛡️</span>`
      : (m.integrity_status === "tampered"
        ? `<span class="sig-badge warn" title="Внимание: файл сообщения был изменён вручную после отправки!">⚠️ изменено вручную</span>`
        : "");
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
          ${sigBadge}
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
  updateUnreadJumpBar();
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

function applyHealthState(h) {
  state.diskRoot = h.disk_root || "";
  state.roles = h.roles || [];
  state.avatars = h.avatars || {};
  state.hasCustomWallpaper = Boolean(h.has_custom_wallpaper);
  state.sentinel = h.sentinel || null;
  state.appVersion = h.version || "2.3.2";
  state.githubRepo = h.github_repo || "Akir0us/JuggleHub";
  state.pendingCrash = h.pending_crash || null;
  $("appVersionLabel").textContent = `v${state.appVersion}`;
  if ($("settingsVersionLabel")) $("settingsVersionLabel").textContent = `v${state.appVersion}`;
  $("appRepoLabel").textContent = state.githubRepo;
  $("crashBanner").hidden = !state.pendingCrash;
  $("diskPathLabel").textContent = state.diskRoot ? `Диск: ${state.diskRoot}` : "Яндекс.Диск не выбран";
  $("diskPathLabel").title = state.diskRoot;
  updateSentinelBadge(state.sentinel);
}

async function loadAll(scrollBottom = false) {
  if (!state.authenticated || !state.role) return;
  try {
    const [h, m, d, g] = await Promise.all([
      api("/api/hub/health"),
      api(`/api/hub/messages?role=${encodeURIComponent(state.role)}`),
      api("/api/hub/docs"),
      api("/api/hub/gifs"),
    ]);
    applyHealthState(h);
    const now = Date.now();
    state.messages = (m.messages || []).map((msg) => {
      const markedTs = recentlyMarkedRead.get(msg.id);
      if (markedTs && now - markedTs < 12000) return { ...msg, is_read: true };
      return msg;
    });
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
        const preview = top.subject || top.filename || "Новое сообщение";
        toast(`💬 О-оу! Письмо от ${top.sender}: ${preview}`);
        sendBrowserNotification(`Juggle Hub · ${top.sender}`, preview);
      }
    }

    $("badgeDocs").textContent = String(state.docs.length);
    $("msgAttachDoc").innerHTML = `<option value="">📄 Док</option>` +
      state.docs.map((doc) => `<option value="${esc(doc.rel_path)}">${esc(doc.title.slice(0, 34))}</option>`).join("");

    renderRoleSelector();
    applyWallpaper(state.wallpaper);
    updateUnreadBadges();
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
      if (!state.authenticated) return;
      const p = JSON.parse(ev.data || "{}");
      const list = p.events || [];
      const nonBridge = list.filter((x) => x.channel !== "bridge" && !x.is_own);
      if (nonBridge.length) {
        playIcqUhOh();
        const msg = `Новые файлы в Яндекс.Диске (${nonBridge.length})`;
        toast(`🛰️ О-оу! ${msg}`);
        sendBrowserNotification("Juggle Hub · Сторож", msg);
      }
      loadAll(false);
    });
    ["message_sent", "members_updated", "avatars_updated", "gifs_updated", "disk_changed", "read_updated"].forEach((t) => {
      es.addEventListener(t, () => {
        if (!state.authenticated) {
          if (t === "members_updated" || t === "avatars_updated" || t === "disk_changed") {
            refreshLockScreenMembers();
          }
          return;
        }
        if (t === "read_updated" && readPostInFlight > 0) return;
        loadAll(t === "message_sent");
      });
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
  $("btnMarkAllRead").addEventListener("click", () => { markAllInRoomRead(); });
  $("btnJumpMarkAllRead")?.addEventListener("click", () => { markAllInRoomRead(); });
  $("btnJumpFirstUnread")?.addEventListener("click", () => {
    const first = $("chatFeed")?.querySelector('.msg-row.in[data-unread="1"]');
    if (!first) { updateUnreadJumpBar(); return; }
    first.scrollIntoView({ behavior: "smooth", block: "center" });
    first.classList.remove("unread-flash");
    void first.offsetWidth;
    first.classList.add("unread-flash");
    setTimeout(() => first.classList.remove("unread-flash"), 1900);
  });
  $("chatFeed")?.addEventListener("scroll", () => updateUnreadJumpBar(), { passive: true });
  $("btnThemeToggle").addEventListener("click", () => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(state.theme) + 1) % THEME_ORDER.length];
    applyTheme(next);
    applyWallpaper(state.wallpaper);
  });
  document.addEventListener("pointerdown", unlockAudioOnce, { once: true });
  document.addEventListener("keydown", unlockAudioOnce, { once: true });
  $("btnSoundToggle").addEventListener("click", () => {
    state.sound = !state.sound;
    localStorage.setItem("juggle_sound", state.sound ? "on" : "off");
    $("btnSoundToggle").textContent = state.sound ? "🔔" : "🔕";
    if ($("setIcqSound")) $("setIcqSound").checked = state.sound;
    if (state.sound) {
      playIcqUhOh(true);
      toast("🔔 Звук «Аськи» (О-оу!) включён", true);
    } else {
      toast("🔕 Звук уведомлений выключен", true);
    }
  });
  $("btnSoundTest").addEventListener("click", () => {
    playIcqUhOh(true);
    toast("🔊 О-оу! (звук входящего письма Juggle Hub)", true);
  });
  $("btnLockSwitch")?.addEventListener("click", () => {
    clearStoredAuth();
    state.authenticated = false;
    state.role = "";
    state.authKey = "";
    state.messages = [];
    knownMsgIds = null;
    pendingReadQueue.clear();
    recentlyMarkedRead.clear();
    if (readObserver) readObserver.disconnect();
    renderRoleSelector();
    updateUnreadBadges();
    updateUnreadJumpBar();
    openAuthLockOverlay("");
    toast("🔒 Профиль заблокирован — выберите аккаунт");
  });
  $("btnChangeKey")?.addEventListener("click", () => openChangeKeyModal());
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

  $("btnAddMember").addEventListener("click", () => {
    state.memberModalAutoUnlock = false;
    $("memberAlert").hidden = true;
    $("memberAccessKey").value = "";
    $("memberAccessKey").type = "password";
    $("memberModal").hidden = false;
    $("memberLabel").focus();
  });
  $("btnToggleMemberKey")?.addEventListener("click", () => {
    const inp = $("memberAccessKey");
    inp.type = inp.type === "password" ? "text" : "password";
  });
  ["btnCloseMember", "btnCancelMember"].forEach((id) => $(id).addEventListener("click", () => { $("memberModal").hidden = true; }));
  $("memberForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawKey = $("memberAccessKey").value;
    try {
      const res = await api("/api/hub/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: $("memberLabel").value,
          prefix: $("memberPrefix").value,
          access_key: rawKey,
        }),
      });
      $("memberLabel").value = "";
      $("memberPrefix").value = "";
      $("memberAccessKey").value = "";
      $("memberModal").hidden = true;
      if (state.memberModalAutoUnlock && res.member?.id) {
        state.memberModalAutoUnlock = false;
        await finishUnlockSession(res.member.id, rawKey.trim(), res.member.label);
        return;
      }
      toast("✅ Новый участник добавлен и синхронизируется через Яндекс.Диск!");
      if (state.authenticated) await loadAll(false);
      else await refreshLockScreenMembers();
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
      if (state.authenticated) await loadAll(true);
      else await refreshLockScreenMembers();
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
    const setUpdBtn = $("btnSettingsApplyUpd");
    const setUpdTxt = $("settingsUpdStatus");
    if (updateAppliedVer) {
      banner.hidden = false;
      banner.classList.add("updated");
      $("updateBannerTitle").textContent = `✅ JuggleHub обновлён до v${updateAppliedVer}!`;
      $("updateBannerMeta").textContent = "Перезапустите JuggleHub.exe, чтобы применить новую версию.";
      $("btnBannerApplyUpd").hidden = true;
      if (cityBtn) cityBtn.hidden = true;
      if (setUpdBtn) setUpdBtn.hidden = true;
      if (setUpdTxt) setUpdTxt.textContent = `✅ Обновлено до v${updateAppliedVer}. Перезапустите приложение.`;
      return;
    }
    if (u && u.has_update) {
      $("btnUpdate").classList.add("accent");
      $("btnUpdate").textContent = `⬆️ v${u.latest_version}`;
      if (cityBtn) {
        cityBtn.hidden = false;
        cityBtn.textContent = `⬆️ Обновить до v${u.latest_version}`;
      }
      if (setUpdBtn) {
        setUpdBtn.hidden = false;
        setUpdBtn.disabled = updateApplying;
        setUpdBtn.textContent = updateApplying ? "⏳ Обновляю..." : `⬆️ Обновить до v${u.latest_version}`;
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
    if (setUpdBtn) setUpdBtn.hidden = true;
    $("btnUpdate").classList.remove("accent");
    $("btnUpdate").textContent = "⬆️";
  }

  async function checkUpdates(silent = false) {
    const stEl = $("updStatusText");
    const setUpdTxt = $("settingsUpdStatus");
    if (!silent) {
      stEl.textContent = "Проверяю обновления в _JUGGLE_HUB и на GitHub...";
      if (setUpdTxt) setUpdTxt.textContent = stEl.textContent;
    }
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
    } finally {
      if (setUpdTxt && stEl) setUpdTxt.textContent = stEl.textContent;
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
      $("updStatusText").textContent = `⏳ Обновлено до v${updateAppliedVer} (${sourceLabel(res.source)}) — перезапускаю сервер...`;
      $("updActions").hidden = true;
      renderUpdateBanner(state.lastUpdateInfo);
      toast(`⏳ Обновление v${updateAppliedVer} установлено — перезапуск...`);
      await new Promise((r) => setTimeout(r, 900));
      let restarted = false;
      for (let i = 0; i < 16; i += 1) {
        try {
          const r = await fetch(`/api/hub/health?t=${Date.now()}`, { cache: "no-store" });
          if (r.ok) {
            const h = await r.json();
            if (!updateAppliedVer || h.version === updateAppliedVer) {
              restarted = true;
              window.location.reload();
              return;
            }
          }
        } catch (_) {}
        await new Promise((r) => setTimeout(r, 500));
      }
      if (!restarted) {
        $("updStatusText").textContent = `✅ Обновлено до v${updateAppliedVer}! Перезапустите JuggleHub.exe.`;
      }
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
  window._juggleApplyUpdate = runApplyUpdate;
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
let sidebarSnowCtrl = null;

function createSidebarSnow() {
  const cv = $("sidebarSnowCanvas");
  const ctx = cv ? cv.getContext("2d") : null;
  let raf = 0;
  let running = false;
  let w = 310;
  let h = 760;
  let lastTs = 0;
  let intensity = Math.max(0, Math.min(2, (state.weatherIntensity ?? 100) / 100));
  const flakes = Array.from({ length: 76 }, (_, i) => ({
    x: (i * 47.3) % 310,
    y: (i * 61.7) % 760,
    r: 1.2 + (i % 5) * 0.45,
    vy: 14 + (i % 7) * 4.5,
    vx: ((i % 3) - 1) * 5,
    phase: i * 0.85,
    alpha: 0.28 + (i % 4) * 0.14,
    star: i % 5 === 0,
  }));

  function resize() {
    if (!cv || !cv.parentElement) return;
    const nw = Math.max(120, Math.round(cv.parentElement.clientWidth));
    const nh = Math.max(240, Math.round(cv.parentElement.clientHeight));
    if (nw !== w || nh !== h || cv.width !== nw || cv.height !== nh) {
      w = nw;
      h = nh;
      cv.width = nw;
      cv.height = nh;
    }
  }

  function frame(ts) {
    if (!running || !ctx) return;
    const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0.016;
    lastTs = ts;
    resize();
    ctx.clearRect(0, 0, w, h);
    const activeCount = Math.min(flakes.length, Math.round(38 * intensity));
    const speedScale = 0.55 + 0.45 * intensity;
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    for (let i = 0; i < activeCount; i += 1) {
      const f = flakes[i];
      f.phase += dt * 1.1;
      f.y += f.vy * speedScale * dt;
      f.x += (f.vx + Math.sin(f.phase) * 9) * dt;
      if (f.y > h + 8) { f.y = -8; f.x = ((f.x % w) + w) % w; }
      if (f.x < -8) f.x = w + 8;
      if (f.x > w + 8) f.x = -8;
      const col = isLight
        ? `rgba(100, 165, 232, ${(f.alpha * 0.92).toFixed(2)})`
        : `rgba(218, 240, 255, ${f.alpha.toFixed(2)})`;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
      if (f.star) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 0.85;
        const s = f.r * 2.1;
        ctx.beginPath();
        ctx.moveTo(f.x - s, f.y); ctx.lineTo(f.x + s, f.y);
        ctx.moveTo(f.x, f.y - s); ctx.lineTo(f.x, f.y + s);
        ctx.stroke();
      }
    }
    raf = requestAnimationFrame(frame);
  }

  return {
    setIntensity(mult) {
      intensity = Math.max(0, Math.min(2, Number(mult) || 0));
      if (intensity <= 0 && ctx) ctx.clearRect(0, 0, w, h);
    },
    setActive(on) {
      const want = Boolean(on && ctx && !state.reducedMotion && intensity > 0);
      if (want === running) return;
      running = want;
      if (running) {
        lastTs = 0;
        resize();
        raf = requestAnimationFrame(frame);
      } else {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        if (ctx) ctx.clearRect(0, 0, w, h);
      }
    },
  };
}

function syncSidebarSnow() {
  const scr = $("cityScreen");
  const authLocked = !$("authLockOverlay")?.hidden;
  const inChatShell = Boolean((!scr || scr.classList.contains("closed")) && !authLocked);
  const isWinter = document.documentElement.classList.contains("winter-mode");
  sidebarSnowCtrl?.setActive(inChatShell && isWinter && !state.reducedMotion && state.weatherIntensity > 0);
}

function syncCityAudioVisibility() {
  const scr = $("cityScreen");
  const authLocked = !$("authLockOverlay")?.hidden;
  const visible = Boolean(scr && !scr.classList.contains("closed") && !authLocked);
  window.JuggleCityAudio?.setCityVisible(visible);
  syncSidebarSnow();
  window._juggleSyncIslands?.();
}

function openCityScreen(show) {
  const scr = $("cityScreen");
  if (!scr) return;
  scr.classList.toggle("closed", !show);
  cityCtrl?.setActive(show);
  syncCityAudioVisibility();
  if (!show && state.tab === "chat") attachReadObserver();
}

function initJuggleIslands() {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const pt = (t) => {
    const s = Math.sin(t);
    const c = Math.cos(t);
    const d = 1 + s * s;
    return [124 + (68 * c) / d, 25.5 + (38 * s * c) / d];
  };
  let pathD = "";
  for (let i = 0; i <= 80; i += 1) {
    const [x, y] = pt((i / 80) * Math.PI * 2);
    pathD += `${i === 0 ? "M" : "L"} ${x.toFixed(2)},${y.toFixed(2)} `;
  }
  pathD += "Z";

  const ballSpecs = [
    { glow: "#f3921e", core: "#fff7dc" },
    { glow: "#eb412b", core: "#ffffff" },
    { glow: "#38e8ff", core: "#f0fcff" },
  ];
  const islands = [
    { el: $("cityJuggleIsland"), mode: "city", balls: [] },
    { el: $("stageJuggleIsland"), mode: "stage", balls: [] },
  ].filter((x) => x.el);

  islands.forEach((isl) => {
    isl.el.querySelectorAll(".island-inf-glow, .island-inf-groove, .island-inf-track").forEach((p) => p.setAttribute("d", pathD));
    const grp = isl.el.querySelector(".island-balls");
    if (!grp) return;
    grp.innerHTML = "";
    isl.balls = ballSpecs.map((spec) => {
      const g = document.createElementNS(SVG_NS, "g");
      const trail = document.createElementNS(SVG_NS, "circle");
      trail.setAttribute("r", "3.0");
      trail.setAttribute("fill", spec.glow);
      trail.setAttribute("fill-opacity", "0.55");
      const aura = document.createElementNS(SVG_NS, "circle");
      aura.setAttribute("r", "8.2");
      aura.setAttribute("fill", spec.glow);
      aura.setAttribute("fill-opacity", "0.48");
      const core = document.createElementNS(SVG_NS, "circle");
      core.setAttribute("r", "4.5");
      core.setAttribute("fill", spec.core);
      core.setAttribute("stroke", spec.glow);
      core.setAttribute("stroke-width", "1.6");
      g.appendChild(trail);
      g.appendChild(aura);
      g.appendChild(core);
      grp.appendChild(g);
      return { g, trail, aura, core };
    });
    isl.el.addEventListener("click", () => {
      isl.el.classList.remove("is-pulsing");
      void isl.el.offsetWidth;
      isl.el.classList.add("is-pulsing");
      if (isl.mode === "city") {
        switchTab("chat");
        openCityScreen(false);
      } else {
        openCityScreen(true);
      }
    });
  });

  let phase = 0;
  let lastTs = 0;
  let raf = 0;
  function placeAt(p) {
    islands.forEach((isl) => {
      isl.balls.forEach((b, idx) => {
        const ang = p + (idx * Math.PI * 2) / 3;
        const [bx, by] = pt(ang);
        const [tx, ty] = pt(ang - 0.19);
        b.g.setAttribute("transform", `translate(${bx.toFixed(2)}, ${by.toFixed(2)})`);
        b.trail.setAttribute("cx", (tx - bx).toFixed(2));
        b.trail.setAttribute("cy", (ty - by).toFixed(2));
      });
    });
  }
  function tick(ts) {
    if (state.reducedMotion || document.hidden) { raf = 0; return; }
    const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0.016;
    lastTs = ts;
    phase += dt * 1.95;
    placeAt(phase);
    raf = requestAnimationFrame(tick);
  }
  function sync() {
    if (state.reducedMotion || document.hidden) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      placeAt(0.45);
      return;
    }
    if (!raf) {
      lastTs = 0;
      raf = requestAnimationFrame(tick);
    }
  }
  document.addEventListener("visibilitychange", sync);
  window._juggleSyncIslands = sync;
  sync();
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

  const winterBtn = $("cityWinterToggle");
  const chatWinterBtn = $("btnChatWinter");
  sidebarSnowCtrl = createSidebarSnow();
  const applyWinterMode = (on) => {
    const flag = Boolean(on);
    document.documentElement.classList.toggle("winter-mode", flag);
    localStorage.setItem("juggle_city_winter", flag ? "1" : "0");
    if (cityCtrl && cityCtrl.isWinterMode() !== flag) cityCtrl.setWinterMode(flag);
    else window.JuggleCityAudio?.setWinterMode(flag);
    if (winterBtn) {
      winterBtn.classList.toggle("is-on", flag);
      winterBtn.textContent = flag ? "❄️ Зима" : "🌃 Ночь";
      winterBtn.setAttribute("aria-pressed", String(flag));
    }
    if (chatWinterBtn) {
      chatWinterBtn.classList.toggle("is-on", flag);
      chatWinterBtn.textContent = flag ? "❄️ Зима" : "❄️";
      chatWinterBtn.setAttribute("aria-pressed", String(flag));
    }
    if ($("setWinterMode")) $("setWinterMode").checked = flag;
    syncSidebarSnow();
  };
  window._juggleApplyWinterMode = applyWinterMode;
  const initialWinter = cityCtrl ? cityCtrl.isWinterMode() : (localStorage.getItem("juggle_city_winter") !== "0");
  applyWinterMode(initialWinter);
  winterBtn?.addEventListener("click", () => applyWinterMode(!document.documentElement.classList.contains("winter-mode")));
  chatWinterBtn?.addEventListener("click", () => applyWinterMode(!document.documentElement.classList.contains("winter-mode")));

  const soundBtn = $("citySoundToggle");
  const syncSoundBtn = (snap) => {
    if (!soundBtn || !snap) return;
    soundBtn.classList.toggle("is-on", snap.enabled);
    soundBtn.classList.toggle("is-waiting", snap.enabled && !snap.unlocked);
    soundBtn.textContent = snap.enabled ? "🔔 Звук" : "🔇 Тихо";
    soundBtn.title = snap.enabled
      ? (snap.unlocked ? "Музыка «Щелкунчик» и звуки города включены (клик — выключить)" : "Кликните в любом месте для запуска музыки «Щелкунчик»")
      : "Звуки города выключены (клик — включить)";
    soundBtn.setAttribute("aria-pressed", String(snap.enabled));
    state.musicEnabled = Boolean(snap.enabled);
    if ($("setCityMusic")) $("setCityMusic").checked = state.musicEnabled;
  };
  window.JuggleCityAudio?.onChange(syncSoundBtn);
  window.JuggleCityAudio?.setWinterMode(cityCtrl ? cityCtrl.isWinterMode() : true);
  soundBtn?.addEventListener("click", () => { window.JuggleCityAudio?.toggle(); });
  syncCityAudioVisibility();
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

function selectAuthMemberCard(roleId) {
  state.selectedLockRole = roleId;
  document.querySelectorAll(".auth-member-card").forEach((el) => {
    el.classList.toggle("selected", el.dataset.authRole === roleId);
  });
  const form = $("authKeyForm");
  const info = state.roles.find((r) => r.id === roleId);
  if (!info || !form) {
    if (form) form.hidden = true;
    return;
  }
  const hasKey = info.has_key === "true";
  $("authSelectedInfo").innerHTML = `${avatarHtml(info.id, info.label, "av-sm")} <span>${esc(info.label)}</span> <span class="auth-prefix-pill">${esc(info.prefix)}</span>`;
  $("authKeyLabel").textContent = hasKey
    ? "🔑 Ключ доступа (PIN или кодовое слово)"
    : "🔓 У профиля пока нет ключа — нажмите «Открыть замок», чтобы войти";
  $("authKeyInput").placeholder = hasKey ? "Введите ключик..." : "Ключ пока не задан (необязательно)";
  $("authKeyInput").value = info.prefill_key || "";
  $("authKeyInput").type = "password";
  $("authError").hidden = true;
  form.hidden = false;
  $("authKeyInput").focus();
}

function renderAuthLockOverlay() {
  const grid = $("authMemberGrid");
  if (!grid) return;
  if (!state.roles.length) {
    grid.innerHTML = `<div class="muted-sm">Участники не найдены — проверьте папку Яндекс.Диска или добавьте первого участника.</div>`;
    $("authKeyForm").hidden = true;
    return;
  }
  grid.innerHTML = state.roles.map((r) => {
    const hasKey = r.has_key === "true";
    const sel = state.selectedLockRole === r.id ? " selected" : "";
    return `<button type="button" class="auth-member-card${sel}" data-auth-role="${esc(r.id)}">
      ${avatarHtml(r.id, r.label, "av-sm")}
      <div class="auth-card-body">
        <div class="auth-card-name" title="${esc(r.label)}">${esc(r.label)}</div>
        <div class="auth-card-meta"><span class="auth-prefix-pill">${esc(r.prefix)}</span><span>${hasKey ? "С ключом" : "Без ключа"}</span></div>
      </div>
      <span class="auth-lock-badge" title="${hasKey ? "Защищён ключом" : "Открытый профиль"}">${hasKey ? "🔑" : "🔓"}</span>
    </button>`;
  }).join("");
  if (state.selectedLockRole && state.roles.some((r) => r.id === state.selectedLockRole)) {
    selectAuthMemberCard(state.selectedLockRole);
  } else {
    $("authKeyForm").hidden = true;
  }
}

function openAuthLockOverlay(preselectRole = "") {
  state.selectedLockRole = preselectRole || "";
  $("authError").hidden = true;
  renderAuthLockOverlay();
  $("authLockOverlay").hidden = false;
  syncCityAudioVisibility();
}

async function refreshLockScreenMembers() {
  try {
    const h = await api("/api/hub/health");
    applyHealthState(h);
    renderAuthLockOverlay();
  } catch (_) {}
}

async function finishUnlockSession(roleId, accessKey, label = "") {
  saveStoredAuth(roleId, accessKey);
  state.role = roleId;
  state.authKey = accessKey;
  state.authenticated = true;
  state.selectedLockRole = "";
  knownMsgIds = null;
  $("authLockOverlay").hidden = true;
  syncCityAudioVisibility();
  renderRoleSelector();
  await loadAll(true);
  const shortName = (label || roleInfo(roleId).label || roleId).split(" (")[0];
  toast(`🔓 Добро пожаловать, ${shortName}!`);
}

function openChangeKeyModal() {
  if (!state.authenticated || !state.role) return;
  const info = roleInfo(state.role);
  const hasKey = info.has_key === "true";
  $("changeKeyProfileLabel").textContent = `Профиль: ${info.label} (${info.prefix})`;
  $("currentKeyWrap").hidden = !hasKey;
  $("currentKeyInput").value = "";
  $("currentKeyInput").required = hasKey;
  $("newKeyInput").value = "";
  $("confirmKeyInput").value = "";
  $("changeKeyAlert").hidden = true;
  ["currentKeyInput", "newKeyInput", "confirmKeyInput"].forEach((id) => { $(id).type = "password"; });
  $("changeKeyModal").hidden = false;
  (hasKey ? $("currentKeyInput") : $("newKeyInput")).focus();
}

function bindAuthAndKeyEvents() {
  $("authMemberGrid")?.addEventListener("click", (e) => {
    const card = e.target.closest(".auth-member-card");
    if (card?.dataset.authRole) selectAuthMemberCard(card.dataset.authRole);
  });
  $("btnToggleAuthKey")?.addEventListener("click", () => {
    const inp = $("authKeyInput");
    inp.type = inp.type === "password" ? "text" : "password";
  });
  $("authKeyForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const roleId = state.selectedLockRole;
    if (!roleId) return;
    const keyVal = $("authKeyInput").value;
    $("authError").hidden = true;
    try {
      const res = await api("/api/hub/auth/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role_id: roleId, access_key: keyVal }),
      });
      await finishUnlockSession(roleId, keyVal.trim(), res.role?.label || "");
    } catch (err) {
      $("authError").textContent = err.message || "Неверный ключ доступа 🔑";
      $("authError").hidden = false;
      const panel = $("authKeyForm");
      panel.classList.remove("shake");
      void panel.offsetWidth;
      panel.classList.add("shake");
      $("authKeyInput").select();
      $("authKeyInput").focus();
    }
  });
  $("btnAuthNewMember")?.addEventListener("click", () => {
    state.memberModalAutoUnlock = true;
    $("memberAlert").hidden = true;
    $("memberAccessKey").value = "";
    $("memberAccessKey").type = "password";
    $("memberModal").hidden = false;
    $("memberLabel").focus();
  });
  $("btnAuthDiskRoot")?.addEventListener("click", () => {
    $("diskAlert").hidden = true;
    $("diskRootInput").value = state.diskRoot;
    $("diskModal").hidden = false;
  });
  ["btnCloseChangeKey", "btnCancelChangeKey"].forEach((id) => {
    $(id)?.addEventListener("click", () => { $("changeKeyModal").hidden = true; });
  });
  document.querySelectorAll("[data-toggle-pw]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = $(btn.dataset.togglePw);
      if (inp) inp.type = inp.type === "password" ? "text" : "password";
    });
  });
  $("changeKeyForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    $("changeKeyAlert").hidden = true;
    const cur = $("currentKeyInput").value;
    const nw = $("newKeyInput").value.trim();
    const cf = $("confirmKeyInput").value.trim();
    if (nw !== cf) {
      $("changeKeyAlert").textContent = "Новые ключи доступа не совпадают.";
      $("changeKeyAlert").hidden = false;
      return;
    }
    try {
      await api("/api/hub/auth/change-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role_id: state.role, current_key: cur, new_key: nw }),
      });
      state.authKey = nw;
      saveStoredAuth(state.role, nw);
      $("changeKeyModal").hidden = true;
      await loadAll(false);
      toast("🔑 Ключ доступа успешно обновлён!");
    } catch (err) {
      $("changeKeyAlert").textContent = err.message;
      $("changeKeyAlert").hidden = false;
    }
  });
}

async function bootApp() {
  try {
    const h = await api("/api/hub/health");
    applyHealthState(h);
    const saved = loadStoredAuth();
    if (saved && state.roles.some((r) => r.id === saved.role)) {
      try {
        const res = await api("/api/hub/auth/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role_id: saved.role, access_key: saved.key }),
        });
        if (res.ok) {
          state.role = saved.role;
          state.authKey = saved.key;
          state.authenticated = true;
          $("authLockOverlay").hidden = true;
          syncCityAudioVisibility();
          await loadAll(true);
          return;
        }
      } catch (_) {
        clearStoredAuth();
      }
      openAuthLockOverlay(saved.role);
      return;
    }
    clearStoredAuth();
    renderRoleSelector();
    openAuthLockOverlay("");
  } catch (err) {
    toast(`Ошибка подключения: ${err.message}`);
    openAuthLockOverlay("");
  }
}

function applyWeatherIntensity(val) {
  const pct = Math.max(0, Math.min(200, Math.round(Number(val) ?? 100)));
  state.weatherIntensity = pct;
  localStorage.setItem("juggle_weather_pct", String(pct));
  if ($("setWeatherIntensity")) $("setWeatherIntensity").value = String(pct);
  if ($("setWeatherIntensityVal")) $("setWeatherIntensityVal").textContent = `${pct}%`;
  const mult = pct / 100;
  sidebarSnowCtrl?.setIntensity?.(mult);
  cityCtrl?.setWeatherIntensity?.(mult);
  window.JuggleCity3D?.setWeatherIntensity?.(mult);
  syncSidebarSnow();
}

function applyAudioSettings() {
  localStorage.setItem("juggle_music_pct", String(state.musicVolume));
  localStorage.setItem("juggle_sfx_enabled", state.sfxEnabled ? "on" : "off");
  localStorage.setItem("juggle_sfx_pct", String(state.sfxVolume));
  localStorage.setItem("juggle_icq_pct", String(state.icqVolume));
  window.JuggleCityAudio?.setMusicVolume?.(state.musicVolume / 100);
  window.JuggleCityAudio?.setSfxEnabled?.(state.sfxEnabled);
  window.JuggleCityAudio?.setSfxVolume?.(state.sfxVolume / 100);
  if (icqAudio) icqAudio.volume = Math.max(0, Math.min(1, state.icqVolume / 100));
}

function syncSettingsUi() {
  applyTheme(state.theme);
  applyWallpaper(state.wallpaper);
  applyChatFontSize(state.chatFontSize);
  applyReducedMotion(state.reducedMotion);
  applyWeatherIntensity(state.weatherIntensity);
  applyAudioSettings();
  if ($("setEcoMode")) $("setEcoMode").checked = state.reducedMotion;
  if ($("setWinterMode")) $("setWinterMode").checked = document.documentElement.classList.contains("winter-mode");
  if ($("setCityMusic")) $("setCityMusic").checked = window.JuggleCityAudio ? window.JuggleCityAudio.isEnabled() : state.musicEnabled;
  if ($("setMusicVolume")) $("setMusicVolume").value = String(state.musicVolume);
  if ($("setMusicVolumeVal")) $("setMusicVolumeVal").textContent = `${state.musicVolume}%`;
  if ($("setCitySfx")) $("setCitySfx").checked = state.sfxEnabled;
  if ($("setSfxVolume")) $("setSfxVolume").value = String(state.sfxVolume);
  if ($("setSfxVolumeVal")) $("setSfxVolumeVal").textContent = `${state.sfxVolume}%`;
  if ($("setIcqSound")) $("setIcqSound").checked = state.sound;
  if ($("btnSoundToggle")) $("btnSoundToggle").textContent = state.sound ? "🔔" : "🔕";
  if ($("setIcqVolume")) $("setIcqVolume").value = String(state.icqVolume);
  if ($("setIcqVolumeVal")) $("setIcqVolumeVal").textContent = `${state.icqVolume}%`;
  if ($("setToastsEnabled")) $("setToastsEnabled").checked = state.toastsEnabled;
  if ($("setBrowserNotify")) $("setBrowserNotify").checked = state.browserNotify;
  if ($("setDndMode")) $("setDndMode").checked = state.dnd;
}

function initSettingsModal() {
  const modal = $("settingsModal");
  if (!modal) return;
  const openSettings = () => {
    syncSettingsUi();
    modal.hidden = false;
  };
  const closeSettings = () => { modal.hidden = true; };

  ["btnCitySettings", "btnSidebarSettings", "btnChatSettings"].forEach((id) => {
    $(id)?.addEventListener("click", openSettings);
  });
  $("btnCloseSettings")?.addEventListener("click", closeSettings);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeSettings(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeSettings(); });

  $("settingsSkinGrid")?.addEventListener("click", (e) => {
    const card = e.target.closest("[data-skin]");
    if (!card) return;
    applyTheme(card.dataset.skin);
    applyWallpaper(state.wallpaper);
  });
  $("settingsWpRow")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-set-wp]");
    if (!btn) return;
    if (btn.dataset.setWp === "custom") { $("wallPicker")?.click(); return; }
    applyWallpaper(btn.dataset.setWp);
  });
  $("settingsFontRow")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-font-size]");
    if (!btn) return;
    applyChatFontSize(btn.dataset.fontSize);
  });
  $("setEcoMode")?.addEventListener("change", (e) => applyReducedMotion(e.target.checked));
  $("setWinterMode")?.addEventListener("change", (e) => window._juggleApplyWinterMode?.(e.target.checked));
  $("setWeatherIntensity")?.addEventListener("input", (e) => applyWeatherIntensity(e.target.value));

  $("setCityMusic")?.addEventListener("change", (e) => {
    state.musicEnabled = e.target.checked;
    window.JuggleCityAudio?.setEnabled?.(state.musicEnabled);
  });
  $("setMusicVolume")?.addEventListener("input", (e) => {
    state.musicVolume = Number(e.target.value);
    if ($("setMusicVolumeVal")) $("setMusicVolumeVal").textContent = `${state.musicVolume}%`;
    applyAudioSettings();
  });
  $("setCitySfx")?.addEventListener("change", (e) => {
    state.sfxEnabled = e.target.checked;
    applyAudioSettings();
  });
  $("setSfxVolume")?.addEventListener("input", (e) => {
    state.sfxVolume = Number(e.target.value);
    if ($("setSfxVolumeVal")) $("setSfxVolumeVal").textContent = `${state.sfxVolume}%`;
    applyAudioSettings();
  });
  $("setIcqSound")?.addEventListener("change", (e) => {
    state.sound = e.target.checked;
    localStorage.setItem("juggle_sound", state.sound ? "on" : "off");
    if ($("btnSoundToggle")) $("btnSoundToggle").textContent = state.sound ? "🔔" : "🔕";
  });
  $("setIcqVolume")?.addEventListener("input", (e) => {
    state.icqVolume = Number(e.target.value);
    if ($("setIcqVolumeVal")) $("setIcqVolumeVal").textContent = `${state.icqVolume}%`;
    applyAudioSettings();
  });
  $("btnTestIcqSettings")?.addEventListener("click", () => {
    playIcqUhOh(true);
    toast("🔊 О-оу! Тест звука входящих писем", true);
  });
  $("setToastsEnabled")?.addEventListener("change", (e) => {
    state.toastsEnabled = e.target.checked;
    localStorage.setItem("juggle_toasts", state.toastsEnabled ? "on" : "off");
  });
  $("setBrowserNotify")?.addEventListener("change", async (e) => {
    if (!("Notification" in window)) {
      e.target.checked = false;
      toast("⚠️ Системные уведомления не поддерживаются этим окном", true);
      return;
    }
    if (e.target.checked) {
      const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      state.browserNotify = perm === "granted";
      e.target.checked = state.browserNotify;
      if (!state.browserNotify) toast("🚫 Доступ к системным уведомлениям запрещён в браузере", true);
    } else {
      state.browserNotify = false;
    }
    localStorage.setItem("juggle_browser_notify", state.browserNotify ? "1" : "0");
  });
  $("btnTestNotifySettings")?.addEventListener("click", async () => {
    if (!("Notification" in window)) {
      toast("⚠️ Уведомления браузера не поддерживаются", true);
      return;
    }
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm !== "granted") {
      toast("🚫 Разрешите уведомления для этого окна", true);
      return;
    }
    new Notification("Juggle Hub · Тест уведомлений", { body: "О-оу! Системные уведомления работают отлично.", icon: "./juggle_logo.png" });
  });
  $("setDndMode")?.addEventListener("change", (e) => {
    state.dnd = e.target.checked;
    localStorage.setItem("juggle_dnd", state.dnd ? "1" : "0");
    toast(state.dnd ? "🌙 Режим «Не беспокоить» включён" : "🔔 Уведомления снова активны", true);
  });
  $("btnSettingsCheckUpd")?.addEventListener("click", () => window._juggleCheckUpdates?.(false));
  $("btnSettingsApplyUpd")?.addEventListener("click", () => window._juggleApplyUpdate?.());
  $("btnSettingsDiskRoot")?.addEventListener("click", () => {
    closeSettings();
    $("diskAlert").hidden = true;
    $("diskRootInput").value = state.diskRoot;
    $("diskModal").hidden = false;
  });
  $("btnSettingsReset")?.addEventListener("click", () => {
    [
      "juggle_theme", "juggle_wp", "juggle_chat_font_size", "juggle_reduced_motion",
      "juggle_weather_intensity", "juggle_weather_pct", "juggle_sound", "juggle_icq_vol", "juggle_icq_pct",
      "juggle_music_vol", "juggle_music_pct", "juggle_city_music_gain", "juggle_city_sfx_gain",
      "juggle_sfx_enabled", "juggle_sfx_vol", "juggle_sfx_pct", "juggle_toasts", "juggle_browser_notify", "juggle_dnd",
    ].forEach((k) => localStorage.removeItem(k));
    state.theme = "dark";
    state.wallpaper = "pattern";
    state.chatFontSize = "14px";
    state.reducedMotion = false;
    state.weatherIntensity = 100;
    state.sound = true;
    state.icqVolume = 70;
    state.musicEnabled = true;
    state.musicVolume = 70;
    state.sfxEnabled = true;
    state.sfxVolume = 70;
    state.toastsEnabled = true;
    state.browserNotify = false;
    state.dnd = false;
    window.JuggleCityAudio?.setEnabled?.(true);
    window._juggleApplyWinterMode?.(true);
    syncSettingsUi();
    toast("↺ Настройки сброшены по умолчанию", true);
  });
}

const splash = createBrandSplash();
applyTheme(state.theme);
applyChatFontSize(state.chatFontSize);
applyReducedMotion(state.reducedMotion);
$("btnSoundToggle").textContent = state.sound ? "🔔" : "🔕";
bindUiEvents();
bindPopoversAndModals();
bindAuthAndKeyEvents();
bindSupportAndUpdates();
splash.setProgress(42, "Строим 3D Джагл-Сити...");
initCityScreen();
initJuggleIslands();
initSettingsModal();
applyAudioSettings();
applyWeatherIntensity(state.weatherIntensity);
syncSettingsUi();
splash.setProgress(75, "Синхронизация с Яндекс.Диском...");
bootApp().finally(() => {
  if (state.authenticated) {
    cityCtrl?.setUnreadCount(state.messages.filter((x) => x.sender_role !== state.role && !x.is_read).length);
  }
  splash.finish();
});
connectSSE();
