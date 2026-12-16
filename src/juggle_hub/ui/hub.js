/* JUGGLINK v2 — Telegram-style интерфейс поверх Яндекс.Диска */
const $ = (id) => document.getElementById(id);

const EMOJIS = [
  "🔥","👍","❤️","😂","🤝","🎯","⚡","🚀",
  "🎉","🤩","🙌","👏","💪","🧠","🤖","🛰️",
  "📄","📎","✅","❗","❓","💡","🛠️","📌",
  "🤹","🏆","⭐","☕","😎","🙏","👀","💬",
];

const AUTH_STORAGE_KEY = "juggle_auth_v1";

const THEME_ORDER = ["dark", "black", "light"];
const THEME_ICONS = { dark: "moon", black: "contrast", light: "sun" };
const THEME_NAMES = { dark: "Тёмный", black: "Чёрный", light: "Светлый" };

const SVG_PATHS = {
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  unlock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 9-9M17 6l2 2M14.5 8.5l2 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  checks: '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  snowflake: '<path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  "bell-off": '<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A18 18 0 0 1 18 8a6 6 0 0 0-9.33-5"/><path d="M6.26 6.26A6 6 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="m2 2 20 20"/>',
  "volume-2": '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/>',
  "volume-x": '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="m22 9-6 6M16 9l6 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  "arrow-up": '<path d="M12 19V5M5 12l7-7 7 7"/>',
  "arrow-down": '<path d="M12 5v14M5 12l7 7 7-7"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  city: '<path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/><path d="M9 9v.01M9 12v.01M9 15v.01M9 18v.01"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  docs: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  radar: '<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/>',
  "file-text": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  paperclip: '<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.1a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
  reply: '<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  "shield-check": '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  "alert-triangle": '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  audio: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  video: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  "external-link": '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.1-15.1 1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2m-15.1 7.1 1.4-1.4m11.4-11.4 1.4-1.4"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor" stroke="none"/>',
  dna: '<path d="M2 15c6.667-6 13.333 0 20-6"/><path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993"/><path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993"/>',
  school: '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  tv: '<rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/>',
  bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  crown: '<path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7z"/><path d="M5 20h14"/>',
};

function iconSvg(name, size = 15) {
  const body = SVG_PATHS[name] || SVG_PATHS["file-text"];
  return `<svg class="ui-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

const SCHOOL_MODULES = [

  {

    id: "finger_fitness",

    title: "Фингер-Фитнес",

    sub: "Грег Ирвин · 11 разделов · 60 FPS",

    headerTitle: "Школа «Джагл» · Фингер-Фитнес",

    headerSub: "Предмет 01 · 11 разделов Грега Ирвина · 60 FPS и метроном",

    badge: "Активен",

    url: "./school/finger_fitness.html?v=267",

    ready: true,

  },

  {

    id: "base_3balls",

    title: "База: 3 мяча",

    sub: "Каскад, ритм и траектории",

    badge: "Скоро",

    ready: false,

  },

  {

    id: "siteswap_lab",

    title: "Сайсвопы и ритм",

    sub: "Нотация и связки жонглирования",

    badge: "Скоро",

    ready: false,

  },

];



const LAB_MODULES = [
  {
    id: "neo_matrix",
    title: "🕶 Нео-Матрица 3D (ДЕМО + LITE)",
    sub: "Готовые видео + 2D скелет + живая камера LITE",
    headerTitle: "Нео-Матрица 3D · Видео и скелет",
    headerSub: "ДЕМО + LITE · видео-пресеты, живая веб-камера LITE в браузере, 3D-физика и сайтсвопы",
    badge: "ДЕМО + LITE",
    url: "./lab/neo_matrix.html?demo=1&v=t87",
  },
  {
    id: "neuroku_lab",
    title: "🧬 Нейроку Лаб (ДЕМО + LITE)",
    sub: "9 ступеней, 3D-инструктор, когнитивные тесты",
    headerTitle: "Нейроку Лаб · Программы и тесты",
    headerSub: "ДЕМО + LITE · 9 ступеней L1–L9, живая камера LITE, 3D-тренер и тесты",
    badge: "ДЕМО + LITE",
    url: "./lab/index.html?demo=1&nosplash=1",
  },
  {
    id: "partner_3d",
    title: "3D-Тренер (ДЕМО)",
    sub: "Автономный инструктор жонглирования",
    headerTitle: "Нейроку · 3D-Тренер",
    headerSub: "Ознакомительное ДЕМО · демонстрация техник и траекторий",
    badge: "ДЕМО",
    url: "./lab/partner3d.html?demo=1",
  },
];

const state = {
  tab: "chat",
  activeLabModule: "neo_matrix",
  labExpanded: false,
  activeSchoolModule: "finger_fitness",

  schoolExpanded: false,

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
  unreadDocsCount: 0,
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
let filePingAudio = null;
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

function _ensureFilePingAudio() {
  if (!filePingAudio) {
    filePingAudio = new Audio("./file_ping.wav?v=264");
    filePingAudio.preload = "auto";
    filePingAudio.volume = Math.max(0, Math.min(1, (state.icqVolume ?? 70) / 100));
  }
  return filePingAudio;
}

function _playFilePingSynthFallback() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    const vol = Math.max(0.02, Math.min(1, (state.icqVolume ?? 70) / 100));
    const ping = (t0, dur, freq) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18 * vol, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    };
    ping(now, 0.075, 587.33);
    ping(now + 0.075, 0.125, 880.0);
  } catch (_) {}
}

function playFilePing(force = false) {
  if (!force && (state.dnd || !state.sound)) return;
  try {
    const a = _ensureFilePingAudio();
    a.volume = Math.max(0, Math.min(1, (state.icqVolume ?? 70) / 100));
    a.currentTime = 0;
    const p = a.play();
    if (p && typeof p.catch === "function") p.catch(() => _playFilePingSynthFallback());
  } catch (_) {
    _playFilePingSynthFallback();
  }
}

function updateDocsUnreadBadge() {
  const cnt = Math.max(0, Number(state.unreadDocsCount || 0));
  const bNew = $("badgeDocsNew");
  const bTot = $("badgeDocs");
  const bCity = $("cityDocsUnreadNum");
  if (bNew) { bNew.textContent = String(cnt); bNew.hidden = cnt === 0; }
  if (bTot) bTot.hidden = cnt > 0;
  if (bCity) { bCity.textContent = String(cnt); bCity.hidden = cnt === 0; }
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
    _ensureFilePingAudio().load();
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
    btn.innerHTML = iconSvg(THEME_ICONS[state.theme], 15);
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
    if (metaEl) metaEl.innerHTML = `${iconSvg("lock", 11)} Заблокировано`;
    if (box) { box.className = "avatar av-sm"; box.innerHTML = iconSvg("lock", 15); }
    return;
  }
  const info = roleInfo(state.role);
  if (nameEl) {
    nameEl.textContent = info.label || state.role;
    nameEl.title = info.label || state.role;
  }
  if (metaEl) {
    const hasKey = info.has_key === "true";
    metaEl.innerHTML = `${esc(info.prefix || state.role.toUpperCase())} · ${iconSvg(hasKey ? "key" : "unlock", 11)} ${hasKey ? "Ключ задан" : "Без ключа"}`;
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
    updateComposerUnreadFab();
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
  updateComposerUnreadFab();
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
    txt.innerHTML = `${iconSvg("arrow-up", 14)} Непрочитанных выше: ${aboveCount}`;
    bar.hidden = false;
  } else {
    bar.hidden = true;
  }
}

function getUnseenOutgoing48h() {
  const cutoffMs = Date.now() - 48 * 3600 * 1000;
  return state.messages.filter((m) => {
    if (!msgMatchesRoom(m, state.activeRoom) || m.sender_role !== state.role) return false;
    if (m.read_by && m.read_by.length > 0) return false;
    const ts = Date.parse(m.timestamp_iso || "");
    return Number.isFinite(ts) && ts >= cutoffMs;
  });
}

function updateComposerUnreadFab() {
  const btn = $("btnComposerUnread");
  const ico = $("composerUnreadIco");
  const badge = $("composerUnreadBadge");
  const feed = $("chatFeed");
  if (!btn || !ico || !badge || !state.authenticated || !state.role || state.tab !== "chat") {
    if (btn) { btn.hidden = true; btn.dataset.fabMode = ""; }
    return;
  }
  const unreadIn = state.messages.filter(
    (m) => msgMatchesRoom(m, state.activeRoom) && m.sender_role !== state.role && !m.is_read
  ).length;
  if (unreadIn > 0) {
    btn.dataset.fabMode = "incoming";
    btn.className = "composer-unread-fab is-incoming";
    ico.innerHTML = iconSvg("mail", 18);
    badge.textContent = String(unreadIn);
    badge.hidden = false;
    btn.title = `Непрочитанные входящие: ${unreadIn} (клик — перейти и прочитать)`;
    btn.hidden = false;
    return;
  }
  const unseenOut = getUnseenOutgoing48h().length;
  if (unseenOut > 0) {
    btn.dataset.fabMode = "out-unseen";
    btn.className = "composer-unread-fab is-out-unseen";
    ico.innerHTML = iconSvg("check", 18);
    badge.textContent = String(unseenOut);
    badge.hidden = false;
    btn.title = `Не прочитано другими: ${unseenOut} (клик — показать)`;
    btn.hidden = false;
    return;
  }
  const distBottom = feed ? (feed.scrollHeight - feed.scrollTop - feed.clientHeight) : 0;
  if (distBottom > 140) {
    btn.dataset.fabMode = "scroll";
    btn.className = "composer-unread-fab is-scroll";
    ico.innerHTML = iconSvg("arrow-down", 18);
    badge.textContent = "";
    badge.hidden = true;
    btn.title = "Вниз к последним сообщениям";
    btn.hidden = false;
    return;
  }
  btn.hidden = true;
  btn.dataset.fabMode = "";
}

function attachReadObserver() {
  if (readObserver) readObserver.disconnect();
  if (!state.authenticated || !state.role || state.tab !== "chat" || document.hidden || !document.hasFocus()) {
    updateUnreadJumpBar();
    return;
  }
  if (!$("authLockOverlay")?.hidden) return;
  const cityEl = $("cityScreen");
  if (cityEl && !cityEl.classList.contains("closed")) return;
  if (typeof IntersectionObserver === "undefined") return;
  const feed = $("chatFeed");
  readObserver = new IntersectionObserver((entries) => {
    if (document.hidden || !document.hasFocus()) return;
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
      <span class="avatar av-sm">${iconSvg("chat", 15)}</span>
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
      <span class="avatar av-sm">${iconSvg(d.section === "active" ? "file-text" : "docs", 15)}</span>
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
  if (state.tab === "school") {

    const mods = SCHOOL_MODULES.filter((m) => !q || m.title.toLowerCase().includes(q) || m.sub.toLowerCase().includes(q));

    list.innerHTML = `<div class="sb-group">Школа · Тренажёры и курсы</div>` + (mods.length ? mods.map((m) => `

      <div class="chat-row ${state.activeSchoolModule === m.id ? "active" : ""}" data-school-mod="${esc(m.id)}">

        <span class="avatar av-sm">${iconSvg("school", 15)}</span>

        <div class="chat-row-body">

          <div class="chat-row-top"><span>${esc(m.title)}</span><span class="badge ${m.ready ? "" : "badge-muted"}">${esc(m.badge)}</span></div>

          <div class="chat-row-sub">${esc(m.sub)}</div>

        </div>

      </div>`).join("") : `<div class="empty">Модули не найдены</div>`);

    return;

  }

  if (state.tab === "lab") {
    const mods = LAB_MODULES.filter((m) => !q || m.title.toLowerCase().includes(q) || m.sub.toLowerCase().includes(q));
    list.innerHTML = `<div class="sb-group">Нейроку Лаб · ДЕМО-модули</div>` + (mods.length ? mods.map((m) => `
      <div class="chat-row ${state.activeLabModule === m.id ? "active" : ""}" data-lab-mod="${esc(m.id)}">
        <span class="avatar av-sm">${iconSvg("dna", 15)}</span>
        <div class="chat-row-body">
          <div class="chat-row-top"><span>${esc(m.title)}</span><span class="badge demo-pill">${esc(m.badge)}</span></div>
          <div class="chat-row-sub">${esc(m.sub)}</div>
        </div>
      </div>`).join("") : `<div class="empty">Модули не найдены</div>`);
    return;
  }
  list.innerHTML = `<div class="sb-group">Контроль моста</div>
    <div class="chat-row active"><span class="avatar av-sm">${iconSvg("radar", 15)}</span><div class="chat-row-body">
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
  if (kind === "audio") return iconSvg("audio", 15);
  if (kind === "video" || kind === "external_video") return iconSvg("video", 15);
  if (kind === "doc" || kind === "markdown" || [".pdf", ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".txt", ".csv", ".rtf", ".odt", ".ods"].includes(ext)) {
    return iconSvg("file-text", 15);
  }
  return iconSvg("paperclip", 15);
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
      ${sub ? `<span class="media-img-caption" title="${esc(item.rel_path || name)}">${iconSvg("image", 12)}<span>${esc(name)} · ${esc(fmtSize(item.size_bytes))}</span></span>` : ""}
    </div>`;
  }

  if (kind === "audio" && url) {
    return `<div class="media-card">
      <div class="media-card-head">
        <span class="media-card-ico">${iconSvg("audio", 15)}</span>
        <div class="media-card-meta">
          <span class="media-card-name" title="${esc(name)}">${esc(name)}</span>
          ${sub ? `<span class="media-card-sub">${esc(sub)}</span>` : ""}
        </div>
      </div>
      <audio class="media-audio-el" controls preload="none" src="${esc(url)}"></audio>
      <div class="media-card-actions">
        ${openPath ? `<button class="media-action-btn" type="button" data-win-open="${esc(openPath)}">${iconSvg("external-link", 13)}<span>В Windows</span></button>` : ""}
        ${dlUrl ? `<a class="media-action-btn" href="${esc(dlUrl)}" download="${esc(name)}">${iconSvg("download", 13)}<span>Скачать</span></a>` : ""}
      </div>
    </div>`;
  }

  if (kind === "video" && url) {
    return `<div class="media-card">
      <div class="media-video-box" data-video-preview="1" title="Наведите для предпросмотра · Клик — воспроизвести со звуком">
        <video class="media-video-el" preload="metadata" muted playsinline src="${esc(url)}"></video>
        <div class="media-video-overlay"><span class="media-video-play">${iconSvg("play", 18)}</span></div>
      </div>
      <div class="media-card-head">
        <span class="media-card-ico">${iconSvg("video", 15)}</span>
        <div class="media-card-meta">
          <span class="media-card-name" title="${esc(name)}">${esc(name)}</span>
          ${sub ? `<span class="media-card-sub">${esc(sub)}</span>` : ""}
        </div>
      </div>
      <div class="media-card-actions">
        ${openPath ? `<button class="media-action-btn" type="button" data-win-open="${esc(openPath)}">${iconSvg("external-link", 13)}<span>В Windows</span></button>` : ""}
        ${dlUrl ? `<a class="media-action-btn" href="${esc(dlUrl)}" download="${esc(name)}">${iconSvg("download", 13)}<span>Скачать</span></a>` : ""}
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
      ${item.doc_rel_path ? `<button class="media-action-btn primary" type="button" data-open-doc="${esc(item.doc_rel_path)}">${iconSvg("docs", 13)}<span>Читать в Доках</span></button>` : ""}
      ${openPath ? `<button class="media-action-btn ${item.doc_rel_path ? "" : "primary"}" type="button" data-win-open="${esc(openPath)}">${iconSvg("external-link", 13)}<span>Открыть в Windows</span></button>` : ""}
      ${dlUrl ? `<a class="media-action-btn" href="${esc(dlUrl)}" download="${esc(name)}">${iconSvg("download", 13)}<span>Скачать</span></a>` : ""}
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
    return `<button class="bubble-att-doc" type="button" data-open-doc="${esc(s)}">${iconSvg("file-text", 13)}<span>${esc(s)}</span></button>`;
  }
  return `<span class="bubble-att-file">${iconSvg("paperclip", 13)}<span>${esc(s)}</span></span>`;
}

function renderMessages(scrollBottom = false) {
  const hdrAv = $("chatHeaderAvatar");
  const hdrTitle = $("chatHeaderTitle");
  if (state.activeRoom === "all") {
    hdrAv.className = "avatar av-md";
    hdrAv.innerHTML = iconSvg("chat", 18);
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
    updateComposerUnreadFab();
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
    const reply = (m.in_reply_to || []).length ? `<div class="bubble-reply">${iconSvg("reply", 12)}<span>В ответ на: ${esc(m.in_reply_to.join(", "))}</span></div>` : "";
    const showSubj = m.subject && m.body && !m.body.startsWith(m.subject.slice(0, 24));
    const readers = (m.read_by || []).map((rid) => roleInfo(rid).label.split(" (")[0]);
    const ticks = isOut
      ? (readers.length
        ? `<span class="ticks read" title="Прочитали: ${esc(readers.join(", "))}">${iconSvg("checks", 14)}<span class="read-state-lbl is-read">прочитано</span></span>`
        : `<span class="ticks sent" title="Доставлено в Яндекс.Диск, ещё не прочитано командой">${iconSvg("check", 14)}<span class="read-state-lbl unread">не прочитано</span></span>`)
      : "";
    const sigBadge = m.integrity_status === "verified"
      ? `<span class="sig-badge ok" title="Подпись отправителя подтверждена (оригинал)">${iconSvg("shield-check", 13)}</span>`
      : (m.integrity_status === "tampered"
        ? `<span class="sig-badge warn" title="Внимание: файл сообщения был изменён вручную после отправки!">${iconSvg("alert-triangle", 13)}<span>изменено вручную</span></span>`
        : "");
    const tgBadge = m.bridge_source === "telegram"
      ? `<span class="badge tg-bridge-pill">TG-мост</span>${m.bridge_dept ? `<span class="badge tg-dept-pill">${esc(m.bridge_dept)}</span>` : ""}`
      : "";
    html += `<div class="msg-row ${isOut ? "out" : "in"}" data-msg-id="${esc(m.id)}" data-unread="${isUnreadIn ? "1" : "0"}" data-out-unseen="${isOut && !readers.length ? "1" : "0"}">
      ${isOut ? "" : avatarHtml(m.sender_role, m.sender, "av-sm")}
      <div class="bubble">
        ${isOut ? "" : `<div class="bubble-author">${esc(m.sender)} ${tgBadge} ${isUnreadIn ? '<span class="badge new-pill">новое</span>' : ""}</div>`}
        ${reply}
        ${showSubj ? `<div class="bubble-subj">${esc(m.subject)}</div>` : ""}
        ${m.body ? `<div class="bubble-text">${esc(m.body)}</div>` : ""}
        ${atts}
        <div class="bubble-meta">
          <button class="bubble-btn" type="button" data-reply="${esc(m.id)}" title="Ответить">${iconSvg("reply", 13)}</button>
          ${sigBadge}
          <span>${esc(fmtTime(m.timestamp_iso))}</span>
          ${ticks}
          <button class="bubble-btn bubble-json-btn" type="button" data-toggle-raw="${esc(m.id)}" title="JSON для ИИ">{}</button>
        </div>
        <details class="raw-details" hidden><summary>JSON для ИИ · ${esc(m.filename)}</summary><pre>${esc(JSON.stringify(m.raw_preview || m, null, 2))}</pre></details>
      </div>
    </div>`;
  }
  feed.innerHTML = html;
  if (scrollBottom) feed.scrollTop = feed.scrollHeight;
  attachReadObserver();
  updateUnreadJumpBar();
  updateComposerUnreadFab();
}

function renderPendingBar() {
  const bar = $("pendingBar");
  const chips = [];
  if (state.replyTo) {
    chips.push(`<span class="pending-chip">${iconSvg("reply", 13)}<span>Ответ на ${esc(state.replyTo)}</span><button type="button" data-rm-reply="1">${iconSvg("x", 12)}</button></span>`);
  }
  state.pendingAttachments.forEach((a, i) => {
    const thumb = a.is_image && a.url ? `<img class="pending-thumb" src="${esc(a.url)}" alt="">` : iconSvg("paperclip", 13);
    chips.push(`<span class="pending-chip">${thumb}<span>${esc(a.name)}</span><button type="button" data-rm-att="${i}">${iconSvg("x", 12)}</button></span>`);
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
        sendBrowserNotification(`JUGGLINK · ${top.sender}`, preview);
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

function syncIcqSoundBtn() {
  const btn = $("btnSoundToggle");
  if (!btn) return;
  btn.innerHTML = iconSvg(state.sound ? "bell" : "bell-off", 15);
  btn.classList.toggle("is-on", state.sound);
  btn.setAttribute("aria-pressed", String(state.sound));
}

function setComposerSubject(value = "", focus = false) {
  const inp = $("msgSubject");
  const btn = $("btnToggleSubject");
  if (!inp) return;
  inp.value = value;
  const show = Boolean(String(value).trim());
  inp.hidden = !show;
  if (btn) btn.classList.toggle("is-on", show);
  if (show && focus) inp.focus();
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
    setComposerSubject("");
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

function loadSchoolModule(modId, forceReload = false) {

  const mod = SCHOOL_MODULES.find((m) => m.id === modId && m.ready) || SCHOOL_MODULES.find((m) => m.ready);

  if (!mod) return;

  state.activeSchoolModule = mod.id;

  if ($("schoolHeaderTitle")) $("schoolHeaderTitle").textContent = mod.headerTitle || mod.title;

  if ($("schoolHeaderSub")) $("schoolHeaderSub").textContent = mod.headerSub || mod.sub;

  if ($("btnSchoolNewTab")) $("btnSchoolNewTab").href = mod.url;

  const frame = $("schoolTrainerFrame");

  if (!frame) return;

  if (forceReload || frame.dataset.loadedMod !== mod.id) {

    frame.src = forceReload ? `${mod.url}${mod.url.includes("?") ? "&" : "?"}t=${Date.now()}` : mod.url;

    frame.dataset.loadedMod = mod.id;

  }

}



function setSchoolExpanded(flag) {

  state.schoolExpanded = Boolean(flag);

  document.querySelector(".app-shell")?.classList.toggle("school-expanded", state.schoolExpanded);

  const btn = $("btnSchoolExpand");

  if (btn) {

    const sp = btn.querySelector("span");

    if (sp) sp.textContent = state.schoolExpanded ? "Показать меню" : "Во весь экран";

    else btn.textContent = state.schoolExpanded ? "Показать меню" : "Во весь экран";

  }

}



function loadLabModule(modId, forceReload = false) {
  const mod = LAB_MODULES.find((m) => m.id === modId) || LAB_MODULES[0];
  if (!mod) return;
  state.activeLabModule = mod.id;
  if ($("labHeaderTitle")) $("labHeaderTitle").textContent = mod.headerTitle || mod.title;
  if ($("labHeaderSub")) $("labHeaderSub").textContent = mod.headerSub || mod.sub;
  if ($("btnLabNewTab")) $("btnLabNewTab").href = mod.url;
  $("btnLabQuickNeo")?.classList.toggle("accent", mod.id === "neo_matrix");
  $("btnLabQuickProg")?.classList.toggle("accent", mod.id === "neuroku_lab");
  const frame = $("labDemoFrame");
  if (!frame) return;
  if (forceReload || frame.dataset.loadedMod !== mod.id) {
    frame.src = forceReload ? `${mod.url}${mod.url.includes("?") ? "&" : "?"}t=${Date.now()}` : mod.url;
    frame.dataset.loadedMod = mod.id;
  }
}

function setLabExpanded(flag) {
  state.labExpanded = Boolean(flag);
  document.querySelector(".app-shell")?.classList.toggle("lab-expanded", state.labExpanded);
  const btn = $("btnLabExpand");
  if (btn) {
    const sp = btn.querySelector("span");
    if (sp) sp.textContent = state.labExpanded ? "Показать меню" : "Во весь экран";
    else btn.textContent = state.labExpanded ? "Показать меню" : "Во весь экран";
  }
}

function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".sb-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${tab}`));
  if (tab === "docs") {
    state.unreadDocsCount = 0;
    updateDocsUnreadBadge();
  }
  if (tab !== "school" && state.schoolExpanded) setSchoolExpanded(false);
  if (tab !== "lab" && state.labExpanded) setLabExpanded(false);

  renderSidebar();
  updateComposerUnreadFab();
  if (tab === "docs" && !state.activeDoc && state.docs.length) openDoc(state.docs[0].rel_path);
  if (tab === "school") loadSchoolModule(state.activeSchoolModule, false);
  if (tab === "lab") loadLabModule(state.activeLabModule, false);

  if (tab === "sentinel") loadSentinelView();
}

let bootServerVersion = "";

function connectSSE() {
  try {
    const es = new EventSource("/api/hub/events");
    es.addEventListener("hello", (ev) => {
      const data = JSON.parse(ev.data || "{}");
      if (data.sentinel) { state.sentinel = data.sentinel; updateSentinelBadge(data.sentinel); }
      if (data.version) {
        if (!bootServerVersion) {
          bootServerVersion = data.version;
        } else if (data.version !== bootServerVersion) {
          sessionStorage.setItem("juggle_just_updated", data.version);
          window.location.replace(window.location.pathname + "?v=" + encodeURIComponent(data.version));
          return;
        }
      }
    });
    es.addEventListener("update_installed", () => {
      toast("🔄 Обновление устанавливается, окно перезагрузится автоматически...", true);
    });
    es.addEventListener("bridges_updated", () => {
      if (!$("settingsModal")?.hidden) window._juggleRefreshBridges?.();
    });
    es.addEventListener("sentinel_events", (ev) => {
      if (!state.authenticated) return;
      const p = JSON.parse(ev.data || "{}");
      const list = p.events || [];
      const nonBridge = list.filter((x) => x.channel !== "bridge" && !x.is_own);
      if (nonBridge.length) {
        playFilePing();
        const cityClosed = $("cityScreen")?.classList.contains("closed");
        if (!(state.tab === "docs" && cityClosed)) {
          state.unreadDocsCount = (state.unreadDocsCount || 0) + nonBridge.length;
          updateDocsUnreadBadge();
        }
        const msg = `Новый файл на Диске (${nonBridge.length}): ${nonBridge[0].rel_path || ""}`;
        toast(`📄 ${msg}`);
        sendBrowserNotification("JUGGLINK · Сторож", msg);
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
  const recheckActiveRead = () => {
    if (!document.hidden && document.hasFocus() && state.tab === "chat") attachReadObserver();
  };
  document.addEventListener("visibilitychange", recheckActiveRead);
  window.addEventListener("focus", () => { if (state.tab === "chat") attachReadObserver(); });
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
  $("btnComposerUnread")?.addEventListener("click", () => {
    const btn = $("btnComposerUnread");
    const feed = $("chatFeed");
    const mode = btn?.dataset.fabMode || "";
    const flashRow = (row) => {
      row.scrollIntoView({ behavior: "smooth", block: "center" });
      row.classList.remove("unread-flash");
      void row.offsetWidth;
      row.classList.add("unread-flash");
      setTimeout(() => row.classList.remove("unread-flash"), 1900);
    };
    if (mode === "incoming") {
      const first = feed?.querySelector('.msg-row.in[data-unread="1"]');
      if (first) {
        flashRow(first);
        if (first.dataset.msgId) {
          first.dataset.unread = "0";
          first.querySelector(".new-pill")?.remove();
          queueMarkRead([first.dataset.msgId]);
        }
      }
      updateComposerUnreadFab();
    } else if (mode === "out-unseen") {
      const unseenIds = new Set(getUnseenOutgoing48h().map((m) => m.id));
      const target = Array.from(feed?.querySelectorAll('.msg-row.out[data-out-unseen="1"]') || [])
        .find((el) => unseenIds.has(el.dataset.msgId));
      if (target) flashRow(target);
      toast("Ещё не прочитано другими участниками (ждёт открытия чата)", true);
    } else if (mode === "scroll" && feed) {
      feed.scrollTo({ top: feed.scrollHeight, behavior: "smooth" });
    }
  });
  $("chatFeed")?.addEventListener("scroll", () => {
    updateUnreadJumpBar();
    updateComposerUnreadFab();
  }, { passive: true });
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
    syncIcqSoundBtn();
    if ($("setIcqSound")) $("setIcqSound").checked = state.sound;
    if (state.sound) {
      playIcqUhOh(true);
      toast("Звук «Аськи» (О-оу!) включён", true);
    } else {
      toast("Звук уведомлений выключен", true);
    }
  });
  $("btnSoundTest").addEventListener("click", () => {
    playIcqUhOh(true);
    toast("О-оу! (звук входящего письма JUGGLINK)", true);
  });
  $("btnToggleSubject")?.addEventListener("click", () => {
    const inp = $("msgSubject");
    if (!inp) return;
    inp.hidden = !inp.hidden;
    $("btnToggleSubject")?.classList.toggle("is-on", !inp.hidden);
    if (!inp.hidden) inp.focus();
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
    else if (row.dataset.schoolMod) {

      const mod = SCHOOL_MODULES.find((m) => m.id === row.dataset.schoolMod);

      if (mod?.ready) {

        state.activeSchoolModule = mod.id;

        loadSchoolModule(mod.id, false);

        renderSidebar();

      } else {

        toast("Этот модуль Школы в разработке — скоро откроем!");
      }
    } else if (row.dataset.labMod) {
      state.activeLabModule = row.dataset.labMod;
      loadLabModule(row.dataset.labMod, false);
      renderSidebar();
    }
  });

  $("btnSchoolReload")?.addEventListener("click", () => loadSchoolModule(state.activeSchoolModule, true));

  $("btnSchoolExpand")?.addEventListener("click", () => setSchoolExpanded(!state.schoolExpanded));
  $("btnLabReload")?.addEventListener("click", () => loadLabModule(state.activeLabModule, true));
  $("btnLabExpand")?.addEventListener("click", () => setLabExpanded(!state.labExpanded));
  $("btnLabQuickNeo")?.addEventListener("click", () => { loadLabModule("neo_matrix", false); renderSidebar(); });
  $("btnLabQuickProg")?.addEventListener("click", () => { loadLabModule("neuroku_lab", false); renderSidebar(); });
  $("btnLabNewTab")?.addEventListener("click", (e) => {
    const mod = LAB_MODULES.find((m) => m.id === state.activeLabModule) || LAB_MODULES[0];
    if (!mod) return;
    const w = window.open(mod.url, "NeurokuLabAppWindow", "popup=yes,width=1480,height=920,resizable=yes,scrollbars=yes");
    if (w) { e.preventDefault(); w.focus(); }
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
    const rawBtn = e.target.closest("[data-toggle-raw]");
    if (rawBtn) {
      const det = rawBtn.closest(".bubble")?.querySelector(".raw-details");
      if (det) {
        const opening = det.hidden;
        det.hidden = !opening;
        det.open = opening;
        rawBtn.classList.toggle("is-on", opening);
        rawBtn.classList.toggle("is-open", opening);
      }
      return;
    }
    const rep = e.target.closest("[data-reply]");
    if (rep) {
      state.replyTo = rep.dataset.reply;
      if ($("msgSubject")?.value.trim()) {
        $("msgSubject").hidden = false;
        $("btnToggleSubject")?.classList.add("is-on");
      }
      renderPendingBar();
      $("msgBody").focus();
      return;
    }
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
  $("btnDiscussDoc").addEventListener("click", () => {
    if (!state.activeDoc) return;
    $("msgAttachDoc").value = state.activeDoc;
    if ($("msgSubject")?.value.trim()) {
      $("msgSubject").hidden = false;
      $("btnToggleSubject")?.classList.add("is-on");
    }
    switchTab("chat");
    $("msgBody").focus();
    toast("Документ прикреплён к сообщению");
  });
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
      $("updateBannerTitle").textContent = `JUGGLINK обновлён до v${updateAppliedVer}`;
      $("updateBannerMeta").textContent = "Перезапустите JuggleHub.exe, чтобы применить новую версию.";
      $("btnBannerApplyUpd").hidden = true;
      if (cityBtn) cityBtn.hidden = true;
      if (setUpdBtn) setUpdBtn.hidden = true;
      if (setUpdTxt) setUpdTxt.textContent = `Обновлено до v${updateAppliedVer}. Перезапустите приложение.`;
      return;
    }
    if (u && u.has_update) {
      $("btnUpdate").classList.add("accent");
      $("btnUpdate").innerHTML = `${iconSvg("arrow-up", 15)}`;
      $("btnUpdate").title = `Обновить до v${u.latest_version}`;
      if (cityBtn) {
        cityBtn.hidden = false;
        cityBtn.innerHTML = `${iconSvg("arrow-up", 15)}<span>Обновить до v${esc(u.latest_version)}</span>`;
      }
      if (setUpdBtn) {
        setUpdBtn.hidden = false;
        setUpdBtn.disabled = updateApplying;
        setUpdBtn.innerHTML = `${iconSvg("arrow-up", 14)}<span>${updateApplying ? "Обновляю..." : `Обновить до v${esc(u.latest_version)}`}</span>`;
      }
      if (dismissedUpdateVer !== u.latest_version) {
        banner.hidden = false;
        banner.classList.remove("updated");
        $("updateBannerTitle").textContent = `Доступно обновление JUGGLINK v${u.latest_version}`;
        const noteLine = String(u.release_notes || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean) || "";
        const srcText = sourceLabel(u.source);
        $("updateBannerMeta").textContent = noteLine ? `${srcText} · ${noteLine}` : `${srcText} · текущая v${u.current_version}`;
        $("btnBannerApplyUpd").hidden = false;
        $("btnBannerApplyUpd").disabled = updateApplying;
        $("btnBannerApplyUpd").innerHTML = `${iconSvg("arrow-up", 15)}<span>${updateApplying ? "Обновляю..." : "Обновить в 1 клик"}</span>`;
      }
      return;
    }
    banner.hidden = true;
    if (cityBtn) cityBtn.hidden = true;
    if (setUpdBtn) setUpdBtn.hidden = true;
    $("btnUpdate").classList.remove("accent");
    $("btnUpdate").innerHTML = iconSvg("arrow-up", 15);
    $("btnUpdate").title = "Обновления (Яндекс.Диск / GitHub)";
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
        if (!silent) toast(`⬆️ Доступно обновление JUGGLINK v${u.latest_version}`);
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
        stEl.textContent = "GitHub сейчас недоступен — JUGGLINK работает автономно (проверяется _JUGGLE_HUB).";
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
    const cBtn = $("btnCityUpdate");
    const sBtn = $("btnSettingsApplyUpd");
    if (bBtn) { bBtn.disabled = true; bBtn.textContent = "⏳ Обновляю..."; }
    if (mBtn) { mBtn.disabled = true; mBtn.textContent = "⏳ Обновляю..."; }
    if (cBtn) { cBtn.disabled = true; cBtn.innerHTML = `${iconSvg("arrow-up", 15)}<span>Обновляю...</span>`; }
    if (sBtn) { sBtn.disabled = true; sBtn.textContent = "⏳ Обновляю..."; }
    $("updStatusText").textContent = "🔄 Обновление устанавливается, окно перезагрузится автоматически...";
    if ($("settingsUpdStatus")) $("settingsUpdStatus").textContent = $("updStatusText").textContent;
    toast("🔄 Обновление устанавливается, окно перезагрузится автоматически...", true);
    try {
      const res = await api("/api/hub/updates/apply", { method: "POST" });
      updateAppliedVer = res.updated_to || state.lastUpdateInfo?.latest_version || "";
      $("updStatusText").textContent = `🔄 Обновлено до v${updateAppliedVer} (${sourceLabel(res.source)}) — перезагрузка окна...`;
      if ($("settingsUpdStatus")) $("settingsUpdStatus").textContent = $("updStatusText").textContent;
      $("updActions").hidden = true;
      renderUpdateBanner(state.lastUpdateInfo);
      await new Promise((r) => setTimeout(r, 700));
      let restarted = false;
      for (let i = 0; i < 30; i += 1) {
        try {
          const r = await fetch(`/api/hub/health?t=${Date.now()}`, { cache: "no-store" });
          if (r.ok) {
            const h = await r.json();
            if (h && h.ok && h.version && (updateAppliedVer ? h.version === updateAppliedVer : h.version !== state.appVersion)) {
              restarted = true;
              sessionStorage.setItem("juggle_just_updated", h.version);
              window.location.replace(window.location.pathname + "?v=" + encodeURIComponent(h.version));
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
      toast(`❌ Ошибка обновления: ${err.message}`, true);
    } finally {
      updateApplying = false;
      if (bBtn) { bBtn.disabled = false; bBtn.textContent = "⬆️ Обновить в 1 клик"; }
      if (mBtn) { mBtn.disabled = false; mBtn.textContent = "⬆️ Обновить сейчас"; }
      if (cBtn) { cBtn.disabled = false; }
      if (sBtn) { sBtn.disabled = false; }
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
  $("btnCityUpdate")?.addEventListener("click", runApplyUpdate);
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
    openSupport("crash", `Краш JUGGLINK v${c.app_version || state.appVersion}`, `Источник: ${c.source || "app"}\n\n${(c.traceback || "").slice(-600)}`);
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
    const title = encodeURIComponent($("fbTitle").value.trim() || `[JUGGLINK v${state.appVersion}] Обратная связь`);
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

// Крупная копия верхнего круга juggle-island (кольцо + ∞ + 3 равных белых шара на константной скорости 1.95 рад/с)
function renderTrademarkCrest(g, size, phase, pct, showRing) {
  const cx = size / 2, cy = size / 2;
  const S = (size * 0.38) / 19;
  g.clearRect(0, 0, size, size);
  g.save();

  // 1. Тёмный медальон-подложка (#090b17) без лишних внешних колец — 1:1 с juggle-island
  g.beginPath(); g.arc(cx, cy, 20.6 * S, 0, Math.PI * 2);
  g.fillStyle = "#090b17"; g.fill();

  // 2. Смещённое тонкое светлое кольцо (.island-ring-sub)
  g.beginPath(); g.arc(cx, cy - 0.8 * S, 19.5 * S, 0, Math.PI * 2);
  g.strokeStyle = "rgba(255, 245, 232, 0.35)"; g.lineWidth = 0.9 * S; g.stroke();

  // 3. Основное градиентное кольцо (.island-ring: #5b189a -> #d95b26 -> #f3921e)
  const ringGrad = g.createLinearGradient(cx, cy - 19 * S, cx, cy + 19 * S);
  ringGrad.addColorStop(0, "#5b189a");
  ringGrad.addColorStop(0.52, "#d95b26");
  ringGrad.addColorStop(1, "#f3921e");
  g.beginPath(); g.arc(cx, cy, 19.0 * S, 0, Math.PI * 2);
  g.strokeStyle = ringGrad; g.lineWidth = 2.1 * S; g.stroke();

  // 4. Траектория бесконечности ∞ (.island-inf-track: 14.4 × 30.8)
  const pt = (t) => {
    const s = Math.sin(t), cs = Math.cos(t), d = 1 + s * s;
    return [cx + (14.4 * S * cs) / d, cy + (30.8 * S * s * cs) / d];
  };
  const infGrad = g.createLinearGradient(cx, cy - 12 * S, cx, cy + 12 * S);
  infGrad.addColorStop(0, "#5b189a");
  infGrad.addColorStop(0.52, "#d95b26");
  infGrad.addColorStop(1, "#f3921e");
  g.beginPath();
  for (let i = 0; i <= 120; i++) {
    const [x, y] = pt((i / 120) * Math.PI * 2);
    if (!i) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
  g.strokeStyle = infGrad; g.lineWidth = 2.75 * S;
  g.lineCap = "round"; g.lineJoin = "round"; g.stroke();

  // 5. Три равных чётких белых шара (.island-ball, r = 3.2 * S)
  for (let k = 0; k < 3; k++) {
    const [bx, by] = pt(phase + (k * Math.PI * 2) / 3);
    g.beginPath(); g.arc(bx, by, 3.2 * S, 0, Math.PI * 2);
    g.fillStyle = "#ffffff"; g.fill();
    g.strokeStyle = "rgba(24, 18, 38, 0.45)"; g.lineWidth = 1.0 * S; g.stroke();
  }
  g.restore();
}

function createBrandSplash() {
  const cv = $("splashLogoCanvas");
  const g = cv ? cv.getContext("2d") : null;
  let pct = 12, phase = 0, running = true, lastTs = performance.now();
  function draw(ts) {
    if (!running || !g) return;
    const dt = Math.min((ts - lastTs) / 1000, 0.05);
    lastTs = ts;
    phase += dt * 1.95;
    renderTrademarkCrest(g, cv.width || 640, phase, pct, true);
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
  scr?.classList.toggle("city-entered", visible);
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
  if (!show && state.tab === "docs") {
    state.unreadDocsCount = 0;
    updateDocsUnreadBadge();
  }
}

function initJuggleIslands() {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const pt = (t) => {
    const s = Math.sin(t);
    const c = Math.cos(t);
    const d = 1 + s * s;
    return [62 + (14.4 * c) / d, 25 + (30.8 * s * c) / d];
  };
  let pathD = "";
  for (let i = 0; i <= 80; i += 1) {
    const [x, y] = pt((i / 80) * Math.PI * 2);
    pathD += `${i === 0 ? "M" : "L"} ${x.toFixed(2)},${y.toFixed(2)} `;
  }
  pathD += "Z";

  const islands = Array.from(document.querySelectorAll(".juggle-island")).map((el) => ({
    el,
    mode: el.dataset.islandMode || (el.id === "cityJuggleIsland" ? "city" : "stage"),
    balls: [],
  }));

  islands.forEach((isl) => {
    isl.el.querySelectorAll(".island-inf-track").forEach((p) => p.setAttribute("d", pathD));
    const grp = isl.el.querySelector(".island-balls");
    if (!grp) return;
    grp.innerHTML = "";
    isl.balls = [0, 1, 2].map(() => {
      const g = document.createElementNS(SVG_NS, "g");
      const ball = document.createElementNS(SVG_NS, "circle");
      ball.setAttribute("r", "3.2");
      ball.setAttribute("fill", "#ffffff");
      ball.setAttribute("stroke", "rgba(24,18,38,0.45)");
      ball.setAttribute("stroke-width", "1");
      g.appendChild(ball);
      grp.appendChild(g);
      return { g, ball };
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
        b.g.setAttribute("transform", `translate(${bx.toFixed(2)}, ${by.toFixed(2)})`);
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
  const CITY_ICONS = {
    club_tower: "city",
    dna_lab: "dna",
    school_tower: "school",

    academy: "school",
    news_tower: "tv",
    store_tower: "bag",

    shop: "bag",
    baron_monument: "crown",

    baron: "crown",
  };
  const defaultHud = {
    iconName: "city", name: "Добро пожаловать в Джагл-Сити!", pill: "Выберите здание",
    desc: "Двигайте мышкой для 3D-параллакса. Клик по Башне-Булаве — Чат, по NEWS — Доки, клик по Барону — танец с музыкой!",
  };
  const setHud = (b) => {
    $("cityHud").hidden = !b;
    const item = b || defaultHud;
    const iconName = b ? (CITY_ICONS[b.id] || "city") : defaultHud.iconName;
    $("cityHudIcon").innerHTML = iconSvg(iconName, 15);
    $("cityHudName").textContent = item.name;
    $("cityHudPill").textContent = b ? (b.id === "news_tower" && b.eventName ? b.eventName : b.statusLabel) : item.pill;
    $("cityHudDesc").textContent = item.desc;
  };
  cityCtrl = window.JuggleCity3D?.init({
    hostEl: $("cityCanvasHost"),
    onHover: setHud,
    onSelect: (b) => {
      if (b.id === "baron_monument") return;
      if (b.id === "club_tower") { switchTab("chat"); openCityScreen(false); }
      else if (b.id === "news_tower") { switchTab("docs"); openCityScreen(false); }
      else if (b.id === "school_tower") { switchTab("school"); openCityScreen(false); }
      else if (b.id === "dna_lab") { switchTab("lab"); openCityScreen(false); }

      else {
        currentWipBuilding = b;
        $("wipTitle").innerHTML = `${iconSvg(CITY_ICONS[b.id] || "city", 16)}<span>${esc(b.name)}</span>`;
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
    [winterBtn, chatWinterBtn].forEach((btn) => {
      if (!btn) return;
      btn.classList.toggle("is-on", flag);
      btn.innerHTML = `${iconSvg("snowflake", 15)}<span>Зима</span>`;
      btn.setAttribute("aria-pressed", String(flag));
    });
    if ($("setWinterMode")) $("setWinterMode").checked = flag;
    syncSidebarSnow();
  };
  window._juggleApplyWinterMode = applyWinterMode;
  const initialWinter = cityCtrl ? cityCtrl.isWinterMode() : (localStorage.getItem("juggle_city_winter") !== "0");
  applyWinterMode(initialWinter);
  winterBtn?.addEventListener("click", () => applyWinterMode(!document.documentElement.classList.contains("winter-mode")));
  chatWinterBtn?.addEventListener("click", () => applyWinterMode(!document.documentElement.classList.contains("winter-mode")));

  const soundBtn = $("citySoundToggle");
  const trackSelects = [$("cityTrackSelect"), $("setMusicTrack")].filter(Boolean);
  let renderedTrackCatalogSig = "";
  const syncSoundBtn = (snap) => {
    if (!snap) return;
    const trName = snap.currentTrack?.title || "Радио города";
    const shortTitle = snap.currentTrack?.title ? snap.currentTrack.title.split(" · ")[0] : "";
    const autoLabel = shortTitle ? `Авто (${shortTitle})` : "Авто: все по очереди";
    if (soundBtn) {
      soundBtn.classList.toggle("is-on", snap.enabled);
      soundBtn.classList.toggle("is-waiting", snap.enabled && !snap.unlocked);
      soundBtn.innerHTML = `${iconSvg(snap.enabled ? "volume-2" : "volume-x", 15)}<span>Звук</span>`;
      soundBtn.title = snap.enabled
        ? (snap.unlocked ? `${trName} и звуки города включены (клик — выключить)` : `Кликните в любом месте для запуска радио: ${trName}`)
        : "Звуки города выключены (клик — включить)";
      soundBtn.setAttribute("aria-pressed", String(snap.enabled));
    }
    state.musicEnabled = Boolean(snap.enabled);
    if ($("setCityMusic")) $("setCityMusic").checked = state.musicEnabled;
    const cat = snap.catalog || window.JuggleCityAudio?.getCatalog?.() || [];
    const sig = cat.map((t) => `${t.id}:${t.title}:${t.available ? 1 : 0}`).join("|");
    if (sig && sig !== renderedTrackCatalogSig) {
      let allSynced = true;
      trackSelects.forEach((sel) => {
        const expectedIds = ["auto"].concat(cat.map((t) => t.id));
        const curIds = Array.from(sel.options).map((o) => o.value);
        const sameShape = expectedIds.length === curIds.length && expectedIds.every((id, idx) => id === curIds[idx]);
        if (sameShape) {
          cat.forEach((t, idx) => {
            const opt = sel.options[idx + 1];
            if (opt && opt.textContent !== t.title) opt.textContent = t.title;
          });
        } else if (document.activeElement !== sel) {
          sel.innerHTML = [`<option value="auto">${esc(autoLabel)}</option>`].concat(
            cat.map((t) => `<option value="${esc(t.id)}">${esc(t.title)}</option>`)
          ).join("");
        } else {
          allSynced = false;
        }
      });
      if (allSynced) renderedTrackCatalogSig = sig;
    }
    const mode = snap.bgmMode || window.JuggleCityAudio?.getMode?.() || "auto";
    trackSelects.forEach((sel) => {
      const autoOpt = sel.querySelector('option[value="auto"]');
      if (autoOpt && autoOpt.textContent !== autoLabel) autoOpt.textContent = autoLabel;
      if (document.activeElement !== sel && sel.value !== mode) sel.value = mode;
      sel.title = `Сейчас: ${trName}`;
    });
    [$("btnCityNextTrack"), $("btnSettingsNextTrack")].forEach((btn) => {
      if (btn) btn.title = `Следующий трек (сейчас: ${trName})`;
    });
  };
  window.JuggleCityAudio?.onChange(syncSoundBtn);
  window.JuggleCityAudio?.setWinterMode(cityCtrl ? cityCtrl.isWinterMode() : true);
  soundBtn?.addEventListener("click", () => {
    const audio = window.JuggleCityAudio;
    if (audio?.isEnabled() && !audio.isUnlocked()) audio.setEnabled(true);
    else audio?.toggle();
  });
  trackSelects.forEach((sel) => {
    sel.addEventListener("change", (e) => {
      window.JuggleCityAudio?.setMode?.(e.target.value);
      const cur = window.JuggleCityAudio?.getCurrentTrack?.();
      if (cur?.title) toast(`Мелодия: ${cur.title}`, true);
    });
  });
  ["btnCityNextTrack", "btnSettingsNextTrack"].forEach((id) => {
    $(id)?.addEventListener("click", () => {
      const next = window.JuggleCityAudio?.nextTrack?.();
      if (next?.title) toast(`Мелодия: ${next.title}`, true);
    });
  });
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
  $("authKeyLabel").innerHTML = hasKey
    ? `<span class="row-inline">${iconSvg("key", 14)}<span>Ключ доступа (PIN или кодовое слово)</span></span>`
    : `<span class="row-inline">${iconSvg("unlock", 14)}<span>У профиля пока нет ключа — нажмите «Открыть замок», чтобы войти</span></span>`;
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
      <span class="auth-lock-badge" title="${hasKey ? "Защищён ключом" : "Открытый профиль"}">${iconSvg(hasKey ? "key" : "unlock", 14)}</span>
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
  if (filePingAudio) filePingAudio.volume = Math.max(0, Math.min(1, state.icqVolume / 100));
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
  if ($("setMusicTrack") && window.JuggleCityAudio?.getMode) $("setMusicTrack").value = window.JuggleCityAudio.getMode();
  if ($("setMusicVolume")) $("setMusicVolume").value = String(state.musicVolume);
  if ($("setMusicVolumeVal")) $("setMusicVolumeVal").textContent = `${state.musicVolume}%`;
  if ($("setCitySfx")) $("setCitySfx").checked = state.sfxEnabled;
  if ($("setSfxVolume")) $("setSfxVolume").value = String(state.sfxVolume);
  if ($("setSfxVolumeVal")) $("setSfxVolumeVal").textContent = `${state.sfxVolume}%`;
  if ($("setIcqSound")) $("setIcqSound").checked = state.sound;
  syncIcqSoundBtn();
  if ($("setIcqVolume")) $("setIcqVolume").value = String(state.icqVolume);
  if ($("setIcqVolumeVal")) $("setIcqVolumeVal").textContent = `${state.icqVolume}%`;
  if ($("setToastsEnabled")) $("setToastsEnabled").checked = state.toastsEnabled;
  if ($("setBrowserNotify")) $("setBrowserNotify").checked = state.browserNotify;
  if ($("setDndMode")) $("setDndMode").checked = state.dnd;
}

function initSettingsModal() {
  const modal = $("settingsModal");
  if (!modal) return;
  const loadBridgesStatus = async () => {
    const busEl = $("bridgeBusStatus");
    const tgEl = $("bridgeTgStatus");
    const deskEl = $("bridgeDeskStatus");
    const cntEl = $("bridgeTgCount");
    if (!busEl || !tgEl) return;
    try {
      const st = await api("/api/hub/bridges/status");
      const busOk = Boolean(st.bus?.active);
      busEl.textContent = busOk ? "Активна" : "Папка не найдена";
      busEl.className = `bridge-pill ${busOk ? "is-online" : "is-standby"}`;
      const tgOnline = Boolean(st.telegram_bot?.online);
      tgEl.textContent = tgOnline ? "Активен" : "Ожидание подключения бота в зале";
      tgEl.className = `bridge-pill ${tgOnline ? "is-online" : "is-standby"}`;
      if (deskEl) {
        const deskOk = Boolean(st.updates_channel?.active);
        deskEl.textContent = deskOk ? "Готов" : "Ожидание";
        deskEl.className = `bridge-pill ${deskOk ? "is-online" : "is-standby"}`;
      }
      if (cntEl) cntEl.textContent = `Сообщений из Telegram: ${Number(st.tg_messages_count || 0)}`;
    } catch (_) {
      busEl.textContent = "Ошибка опроса";
      tgEl.textContent = "Нет связи";
    }
  };
  window._juggleRefreshBridges = loadBridgesStatus;
  $("btnRefreshBridges")?.addEventListener("click", loadBridgesStatus);

  const openSettings = () => {
    syncSettingsUi();
    modal.hidden = false;
    loadBridgesStatus();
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
    syncIcqSoundBtn();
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
  $("btnTestFilePingSettings")?.addEventListener("click", () => {
    playFilePing(true);
    toast("📄 Короткий сигнал нового файла на Диске", true);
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
    new Notification("JUGGLINK · Тест уведомлений", { body: "О-оу! Системные уведомления работают отлично.", icon: "./juggle_logo.png" });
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
syncIcqSoundBtn();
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
  const justUpdatedVer = sessionStorage.getItem("juggle_just_updated");
  if (justUpdatedVer) {
    sessionStorage.removeItem("juggle_just_updated");
    toast(`✅ Мессенджер автоматически обновлён до v${justUpdatedVer}!`, true);
  }
});
connectSSE();
