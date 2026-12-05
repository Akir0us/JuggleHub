/* Живой «Джагл-Сити» v2.3.3 (Akira × Blade Runner) — Новогодний снег 2.5D, гирлянды, шапка Санты Барону, звук */
(function () {
  const W = 1600;
  const H = 900;
  const PAR_X = 0.020;
  const PAR_Y = 0.014;
  const LS_WEATHER_INTENSITY = "juggle_weather_intensity";
  const LS_REDUCED_MOTION = "juggle_reduced_motion";

  let weatherIntensity = (() => {
    const raw = localStorage.getItem(LS_WEATHER_INTENSITY);
    if (raw === null || raw === "") return 1.0;
    const v = Number(raw);
    return Number.isFinite(v) ? Math.max(0, Math.min(2, v)) : 1.0;
  })();
  let reducedMotion = localStorage.getItem(LS_REDUCED_MOTION) === "1";
  const stageRefs = new Set();

  function setWeatherIntensity(v) {
    const num = Number(v);
    if (!Number.isFinite(num)) return weatherIntensity;
    weatherIntensity = Math.max(0, Math.min(2, num));
    localStorage.setItem(LS_WEATHER_INTENSITY, String(weatherIntensity));
    return weatherIntensity;
  }

  function getWeatherIntensity() {
    return weatherIntensity;
  }

  function setReducedMotion(flag) {
    reducedMotion = Boolean(flag);
    localStorage.setItem(LS_REDUCED_MOTION, reducedMotion ? "1" : "0");
    stageRefs.forEach((st) => st.classList.toggle("city-reduced-motion", reducedMotion));
    return reducedMotion;
  }

  function getReducedMotion() {
    return reducedMotion;
  }

  // Все 6 зданий в системе координат city_akira_base.webp (1600×900), порядок z от дальних к ближним
  const BUILDINGS = [
    {
      id: "club_tower",
      depth: 0.13,
      icon: "🗼",
      name: "Башня-Булава · Командный Чат",
      statusLabel: "Открыть Чат",
      color: "#f3921e",
      tip: [804, 118],
      desc: "Главная штаб-квартира Джагла! Клик по Башне-Булаве откроет командный чат, почту и ИИ-мост поверх Яндекс.Диска.",
      hitPath: "M774 52 L834 52 L840 76 L876 218 L876 286 L860 374 L832 515 L776 515 L748 374 L732 286 L732 218 L768 76 Z",
      path: "M774 52 L834 52 L840 76 L876 218 L876 286 L860 374 L836 545 L772 545 L748 374 L732 286 L732 218 L768 76 Z",
      strokePath: "M772 545 L748 374 L732 286 L732 218 L768 76 L774 52 L834 52 L840 76 L876 218 L876 286 L860 374 L836 545",
      fogMask: "clubFogMask",
    },
    {
      id: "dna_lab",
      depth: 0.41,
      icon: "🧬",
      name: "Нейро-лаборатория (ДНК)",
      statusLabel: "Бета · Нейроку",
      color: "#47d7ff",
      tip: [1078, 184],
      desc: "Компьютерное зрение MediaPipe, 9 ступеней жонглирования, когнитивные тесты и телеметрия прогресса.",
      path: "M1018 194 Q1084 196 1144 222 Q1132 238 1126 270 Q1112 308 1094 334 Q1116 376 1106 418 Q1092 454 1072 472 L1018 470 Q1004 426 1018 378 Q1038 336 1054 316 Q1030 282 1034 248 Q1048 220 1084 214 Q1050 206 1018 194 Z",
    },
    {
      id: "school_tower",
      depth: 0.54,
      icon: "🎓",
      name: "Школа жонглирования",
      statusLabel: "В работе · Расписание",
      color: "#ff6eb4",
      tip: [1256, 174],
      desc: "Весь комплекс Школы (главный корпус 学, левое крыло с куполом и парные золотые купола): курсы, уроки и расписание.",
      path: "M1256 182 L1278 242 L1304 268 L1318 286 L1342 308 L1342 344 L1362 350 L1362 406 L1404 410 L1404 510 L1432 512 L1448 492 Q1476 480 1504 494 L1516 468 Q1546 456 1578 470 L1598 496 L1598 898 L1412 898 L1412 752 L1068 624 L1068 584 L882 588 L882 500 L908 494 L908 466 Q948 440 990 466 L996 482 L1068 474 L1068 412 L1142 404 L1142 350 L1164 344 L1164 308 L1196 276 L1234 242 Z",
    },
    {
      id: "news_tower",
      depth: 0.60,
      icon: "📺",
      name: "Башня NEWS · Хроника",
      statusLabel: "Живая лента · Доки",
      color: "#38e8ff",
      tip: [556, 168],
      desc: "Светодиодный экран с хрониками мероприятий с Яндекс.Диска и сквер «ЗЮ». Клик откроет Документы и Сторож ИИ.",
      path: "M425 190 L498 175 L641 190 L641 236 L651 239 L633 414 L650 418 L650 482 L714 486 L730 502 L730 526 L695 542 L695 592 Q746 602 778 632 L812 648 L812 818 L758 848 L702 820 L654 832 L592 800 L592 848 L502 886 L420 842 L420 622 L386 520 L424 498 Z",
    },
    {
      id: "store_tower",
      depth: 0.78,
      icon: "🛍️",
      name: "Магазин Джагла",
      statusLabel: "В работе · Витрина",
      color: "#ff5cf0",
      tip: [264, 206],
      desc: "Фирменные булавы, контактные шары, кольца, диаболо и мерч — витрина скоро откроет свои двери!",
      path: "M128 424 L256 412 L374 426 L374 584 L424 612 L424 898 L96 898 L96 588 L128 532 Z",
    },
    {
      id: "baron_monument",
      depth: 0.89,
      icon: "🎩",
      name: "Шоу Барона Мюнхгаузера",
      statusLabel: "В работе · Афиша",
      color: "#ffd166",
      tip: [990, 336],
      desc: "Памятник Барону Мюнхгаузеру! Наведите курсор — Барон пустится в зажигательный мемный танец-жигу-дрыгу!",
      hitPath: "M916 346 L1066 346 L1066 586 L1108 778 L1116 898 L866 898 L874 778 L914 588 Z",
      path: "M914 592 Q990 568 1068 592 Q1074 606 1054 636 Q1034 668 1018 682 Q1064 730 1102 786 Q1124 832 1126 898 L856 898 Q858 832 880 786 Q918 730 962 682 Q946 668 926 636 Q906 606 914 592 Z",
    },
  ];

  // Точные 4 угла LED-экрана NEWS на city_akira_base.webp (1600×900)
  const NEWS_QUAD = [[481, 232], [640, 244], [623, 405], [462, 415]];

  // Точные координаты обеих спиралей памятника ДНК (снизу вверх)
  const DNA_A = [[1024,462],[1014,424],[1024,382],[1052,344],[1096,306],[1124,268],[1122,232],[1092,208],[1034,196]];
  const DNA_B = [[1066,464],[1082,424],[1106,384],[1098,344],[1062,306],[1036,268],[1052,232],[1092,216],[1142,226]];

  // Маячки на антеннах и тарелках крыши переднего плана fg_roof.webp (%)
  const ROOF_BEACONS = [
    [13.8, 63.2, "cyan"], [91.4, 65.8, "red"], [95.8, 62.6, "red"],
  ];

  // Новогодние гирлянды строго по контуру крыши и антенн fg_roof.webp (без сугробов!)
  const ROOF_GARLAND_SPANS = [
    [[0, 584], [34, 574], [66, 518]],
    [[66, 518], [134, 474], [198, 366]],
    [[198, 366], [254, 548], [330, 652]],
    [[330, 652], [394, 748], [462, 804]],
    [[1192, 764], [1258, 728], [1322, 650]],
    [[1322, 650], [1388, 636], [1453, 590]],
    [[1453, 590], [1524, 632], [1596, 624]],
  ];

  function buildRoofGarlandSvg() {
    const palette = ["#ffd478", "#ff9e4a", "#6bf2ff", "#ffe9a8", "#ff7ec8"];
    const wires = ROOF_GARLAND_SPANS.map(
      ([p0, pc, p1]) => `<path class="garland-wire" d="M${p0[0]} ${p0[1]} Q${pc[0]} ${pc[1]} ${p1[0]} ${p1[1]}"/>`
    ).join("");
    const bulbs = [];
    let idx = 0;
    ROOF_GARLAND_SPANS.forEach(([p0, pc, p1], sIdx) => {
      const steps = sIdx === 0 ? 4 : 6;
      for (let i = 1; i < steps; i++) {
        const u = i / steps;
        const mu = 1 - u;
        const x = mu * mu * p0[0] + 2 * mu * u * pc[0] + u * u * p1[0];
        const y = mu * mu * p0[1] + 2 * mu * u * pc[1] + u * u * p1[1];
        const col = palette[idx % palette.length];
        const delay = ((idx * 0.37) % 2.4).toFixed(2);
        bulbs.push(
          `<g class="garland-bulb" style="color:${col};animation-delay:${delay}s">` +
          `<circle class="garland-halo" cx="${x.toFixed(1)}" cy="${(y + 4).toFixed(1)}" r="10.5" fill="${col}"/>` +
          `<circle cx="${x.toFixed(1)}" cy="${(y + 4).toFixed(1)}" r="3.4" fill="${col}"/>` +
          `<circle cx="${(x - 0.8).toFixed(1)}" cy="${(y + 3.0).toFixed(1)}" r="1.2" fill="#ffffff"/>` +
          `</g>`
        );
        idx += 1;
      }
    });
    return `<svg class="city-roof-garland" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${wires}${bulbs.join("")}</svg>`;
  }

  function buildSantaHatSvg() {
    return `
      <svg class="city-baron-santa-hat" viewBox="0 0 120 84" aria-hidden="true">
        <defs>
          <linearGradient id="santaVelvet" x1="0.15" y1="0.05" x2="0.88" y2="0.95">
            <stop offset="0%" stop-color="#e83548"/>
            <stop offset="48%" stop-color="#b8162c"/>
            <stop offset="100%" stop-color="#690819"/>
          </linearGradient>
          <linearGradient id="santaFur" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ffffff"/>
            <stop offset="65%" stop-color="#edf4ff"/>
            <stop offset="100%" stop-color="#c3d4ec"/>
          </linearGradient>
          <radialGradient id="santaPomGrad" cx="0.35" cy="0.32" r="0.68">
            <stop offset="0%" stop-color="#ffffff"/>
            <stop offset="72%" stop-color="#e8f1ff"/>
            <stop offset="100%" stop-color="#b7cae4"/>
          </radialGradient>
        </defs>
        <path d="M12 66 C13 32, 26 9, 54 7 C77 5, 95 20, 105 48 C96 46, 86 44, 77 50 C77 56, 78 62, 78 66 Z"
              fill="url(#santaVelvet)" stroke="#4c0612" stroke-width="2" stroke-linejoin="round"/>
        <path d="M26 54 C28 31, 39 16, 56 14 C69 13, 81 20, 91 34"
              fill="none" stroke="rgba(255,190,190,0.34)" stroke-width="4.2" stroke-linecap="round"/>
        <path d="M12 61 Q45 55 78 61" fill="none" stroke="#ffd478" stroke-width="2.1" stroke-linecap="round" opacity="0.88"/>
        <g class="santa-pom">
          <circle cx="105" cy="51" r="10.5" fill="url(#santaPomGrad)" stroke="#a8bdd9" stroke-width="1.3"/>
          <circle cx="101.5" cy="47.5" r="3.4" fill="#ffffff" opacity="0.9"/>
        </g>
        <path d="M8 66 C8 59, 17 56, 28 58 C39 55, 52 55, 63 58 C73 56, 82 60, 82 67 C82 74, 73 78, 62 76 C51 79, 38 79, 27 76 C16 78, 8 74, 8 66 Z"
              fill="url(#santaFur)" stroke="#9fb5d4" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M16 64 Q45 60 74 64" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" opacity="0.85"/>
      </svg>`;
  }

  function samplePolyline(pts, u) {
    const t = Math.max(0, Math.min(0.9999, u)) * (pts.length - 1);
    const i = Math.floor(t);
    const f = t - i;
    const p0 = pts[i];
    const p1 = pts[Math.min(pts.length - 1, i + 1)];
    return [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f];
  }

  function solveLinear8(A, b) {
    const n = 8;
    const M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let maxR = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[maxR][i])) maxR = k;
      [M[i], M[maxR]] = [M[maxR], M[i]];
      const piv = M[i][i] || 1e-12;
      for (let j = i; j <= n; j++) M[i][j] /= piv;
      for (let k = 0; k < n; k++) {
        if (k === i) continue;
        const f = M[k][i];
        for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j];
      }
    }
    return M.map((r) => r[n]);
  }

  function quadMatrix3d(srcW, srcH, dst) {
    const src = [[0, 0], [srcW, 0], [srcW, srcH], [0, srcH]];
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i];
      const [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
      b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
      b.push(v);
    }
    const h = solveLinear8(A, b);
    return `matrix3d(${h[0]},${h[3]},0,${h[6]}, ${h[1]},${h[4]},0,${h[7]}, 0,0,1,0, ${h[2]},${h[5]},0,1)`;
  }

  function createDepthRenderer(canvas, baseUrl, depthUrl) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) { canvas.style.display = "none"; return null; }
    const vsSrc = "attribute vec2 p;varying vec2 vUv;void main(){vUv=vec2(p.x*0.5+0.5,0.5-p.y*0.5);gl_Position=vec4(p,0.0,1.0);}";
    const fsSrc = `precision mediump float;
      uniform sampler2D uBase; uniform sampler2D uDepth;
      uniform vec2 uMouse; uniform vec2 uStr; varying vec2 vUv;
      void main(){
        float d1 = texture2D(uDepth, vUv).r;
        vec2 off1 = (d1 - 0.5) * uMouse * uStr;
        float d2 = texture2D(uDepth, clamp(vUv + off1 * 0.5, 0.002, 0.998)).r;
        float d = mix(d1, d2, 0.5);
        vec2 uv = clamp(vUv + (d - 0.5) * uMouse * uStr, 0.002, 0.998);
        gl_FragColor = texture2D(uBase, uv);
      }`;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) { canvas.style.display = "none"; return null; }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.style.display = "none"; return null; }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const locP = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(locP);
    gl.vertexAttribPointer(locP, 2, gl.FLOAT, false, 0, 0);

    const loadTex = (unit, url, onReady) => {
      const tex = gl.createTexture();
      const img = new Image();
      img.onload = () => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        onReady();
      };
      img.src = url;
    };
    let readyCount = 0;
    const uMouse = gl.getUniformLocation(prog, "uMouse");
    const uStr = gl.getUniformLocation(prog, "uStr");
    gl.uniform1i(gl.getUniformLocation(prog, "uBase"), 0);
    gl.uniform1i(gl.getUniformLocation(prog, "uDepth"), 1);
    gl.uniform2f(uStr, PAR_X, PAR_Y);
    const onTexReady = () => { readyCount += 1; if (readyCount === 2) api.render(0, 0); };
    loadTex(0, baseUrl, onTexReady);
    loadTex(1, depthUrl, onTexReady);

    const api = {
      render(mx, my) {
        if (readyCount < 2) return;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(uMouse, mx, my);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
    };
    return api;
  }

  // 3 медленных контактных шара над крышей STORE / магазин (строгий контакт dist == 2*R)
  function drawContactBalls(ctx, cx, roofY, R, t, boost) {
    const rC = (2 * R) / Math.sqrt(3);
    const baseAngle = t * 0.34 + Math.sin(t * 0.68) * 0.24;
    const cy = roofY - 102 + Math.sin(t * 0.68) * 6;
    const tints = [
      { hi: "#ffffff", mid: "#e8c8ff", rim: "#ff5cf0", refl: "rgba(56,232,255,0.48)" },
      { hi: "#ffffff", mid: "#ccf6ff", rim: "#38e8ff", refl: "rgba(255,92,240,0.45)" },
      { hi: "#ffffff", mid: "#ffe8cc", rim: "#ff9e44", refl: "rgba(180,110,255,0.45)" },
    ];
    // Мягкий неон-блик от шаров на крыше магазина
    const pool = ctx.createRadialGradient(cx, roofY + 2, 6, cx, roofY + 2, 130);
    pool.addColorStop(0, `rgba(255, 110, 240, ${(0.28 + boost * 0.16).toFixed(2)})`);
    pool.addColorStop(0.55, `rgba(56, 232, 255, ${(0.14 + boost * 0.08).toFixed(2)})`);
    pool.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(cx, roofY + 2, 128, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    const balls = [0, 1, 2].map((i) => {
      const a = baseAngle + (i * Math.PI * 2) / 3;
      return { x: cx + Math.cos(a) * rC, y: cy + Math.sin(a) * rC, a, tint: tints[i] };
    });

    balls.forEach((b) => {
      ctx.save();
      const aura = ctx.createRadialGradient(b.x, b.y, R * 0.72, b.x, b.y, R * 1.48);
      aura.addColorStop(0, boost ? "rgba(255,120,245,0.28)" : "rgba(160,210,255,0.16)");
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(b.x, b.y, R * 1.48, 0, Math.PI * 2);
      ctx.fill();

      const g = ctx.createRadialGradient(b.x - R * 0.34, b.y - R * 0.36, R * 0.08, b.x, b.y, R);
      g.addColorStop(0, b.tint.hi);
      g.addColorStop(0.32, b.tint.mid);
      g.addColorStop(0.76, "#282b5a");
      g.addColorStop(0.94, b.tint.rim);
      g.addColorStop(1, "rgba(20, 16, 48, 0.92)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, R, 0, Math.PI * 2);
      ctx.fill();

      // Внутренний перекатывающийся блик кристалла (показывает медленное качение)
      const rollX = b.x + Math.cos(b.a * 1.6) * R * 0.28;
      const rollY = b.y + Math.sin(b.a * 1.6) * R * 0.24;
      const caust = ctx.createRadialGradient(rollX, rollY, 2, rollX, rollY, R * 0.55);
      caust.addColorStop(0, b.tint.refl);
      caust.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = caust;
      ctx.beginPath();
      ctx.arc(b.x, b.y, R * 0.96, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.beginPath();
      ctx.ellipse(b.x - R * 0.34, b.y - R * 0.36, R * 0.22, R * 0.13, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Тонкие искры в 3 точках идеального касания шаров
    for (let i = 0; i < 3; i++) {
      const p1 = balls[i], p2 = balls[(i + 1) % 3];
      const mx = (p1.x + p2.x) * 0.5, my = (p1.y + p2.y) * 0.5;
      const kg = ctx.createRadialGradient(mx, my, 1, mx, my, 13);
      kg.addColorStop(0, "rgba(255,255,255,0.78)");
      kg.addColorStop(1, "rgba(255,92,240,0)");
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.arc(mx, my, 13, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBeam(ctx, x1, y1, x2, y2, rgbaTpl, width) {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, rgbaTpl.replace("A", String(width)));
    g.addColorStop(1, rgbaTpl.replace("A", "0"));
    ctx.strokeStyle = g;
    ctx.lineWidth = 42;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function init({ hostEl, onHover, onSelect }) {
    if (!hostEl) return null;
    hostEl.innerHTML = "";

    const stage = document.createElement("div");
    stage.className = "city-stage";
    const beaconsHtml = ROOF_BEACONS.map(([x, y, c]) =>
      `<span class="city-roof-beacon ${c}" style="left:${x}%;top:${y}%"></span>`
    ).join("");
    stage.innerHTML = `
      <img class="city-base-img" src="./city/city_akira_base.webp?v=237" alt="Джагл-Сити" draggable="false">
      <canvas class="city-depth-canvas" width="${W}" height="${H}"></canvas>
      <div class="city-news-wrap" id="cityNewsWrap">
        <div class="city-news-screen" id="cityNewsScreen">
          <img class="city-news-img active" id="cityNewsImgA" alt="">
          <img class="city-news-img" id="cityNewsImgB" alt="">
          <div class="city-news-scan"></div>
          <div class="city-news-tag"><span class="city-news-live">LIVE</span><span id="cityNewsTitle">NEWS</span></div>
        </div>
      </div>
      <canvas class="city-fx-canvas" width="${W}" height="${H}"></canvas>
      <div class="city-baron-wrap" id="cityBaronWrap">
        <div class="city-baron-actor" id="cityBaronActor">
          <img class="city-baron-sprite" src="./city/baron_roman.webp?v=237" alt="Барон Мюнхгаузер" draggable="false">
          ${buildSantaHatSvg()}
        </div>
      </div>
      <svg class="city-hit-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs>
          <filter id="citySoftGlow" x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="7" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
          <linearGradient id="clubFogFadeGrad" x1="0" y1="316" x2="0" y2="462" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#ffffff"/>
            <stop offset="20%" stop-color="#e2e2e2"/>
            <stop offset="42%" stop-color="#a8a8a8"/>
            <stop offset="64%" stop-color="#565656"/>
            <stop offset="84%" stop-color="#161616"/>
            <stop offset="100%" stop-color="#000000"/>
          </linearGradient>
          <mask id="clubFogMask" maskUnits="userSpaceOnUse" x="620" y="0" width="370" height="580">
            <rect x="620" y="0" width="370" height="580" fill="url(#clubFogFadeGrad)"/>
          </mask>
        </defs>
      </svg>
      <div class="city-fg-roof-wrap" id="cityFgRoofWrap">
        <img class="city-fg-roof" src="./city/fg_roof.webp?v=237" alt="" draggable="false">
        ${buildRoofGarlandSvg()}
        ${beaconsHtml}
      </div>
      <div class="city-hover-tip" id="cityHoverTip"></div>
    `;
    hostEl.appendChild(stage);

    const depthCanvas = stage.querySelector(".city-depth-canvas");
    const newsWrap = stage.querySelector("#cityNewsWrap");
    const newsScreen = stage.querySelector("#cityNewsScreen");
    const newsImgA = stage.querySelector("#cityNewsImgA");
    const newsImgB = stage.querySelector("#cityNewsImgB");
    const newsTitleEl = stage.querySelector("#cityNewsTitle");
    const fxCanvas = stage.querySelector(".city-fx-canvas");
    const fxCtx = fxCanvas.getContext("2d");
    const baronWrap = stage.querySelector("#cityBaronWrap");
    const fgRoofWrap = stage.querySelector("#cityFgRoofWrap");
    const hitSvg = stage.querySelector(".city-hit-svg");
    const hoverTip = stage.querySelector("#cityHoverTip");
    const clubBadge = document.getElementById("cityClubBadge");

    const depthRenderer = createDepthRenderer(
      depthCanvas,
      "./city/city_akira_base.webp?v=232",
      "./city/city_depth.webp?v=232",
    );

    const newsMeta = BUILDINGS.find((b) => b.id === "news_tower");
    let hoveredId = null;
    let active = true;
    let winterMode = localStorage.getItem("juggle_city_winter") !== "0";
    let pointerX = 0;
    let pointerY = 0;
    let smoothX = 0;
    let smoothY = 0;
    const ripples = [];
    stage.classList.toggle("city-winter", winterMode);
    stage.classList.toggle("city-reduced-motion", reducedMotion);
    stageRefs.add(stage);

    function layoutOverlays() {
      const sw = stage.offsetWidth;
      const sh = stage.offsetHeight;
      if (!sw || !sh) return;
      const dst = NEWS_QUAD.map(([x, y]) => [x * (sw / W), y * (sh / H)]);
      newsScreen.style.transform = quadMatrix3d(200, 200, dst);
      const r = stage.getBoundingClientRect();
      if (clubBadge && r.width && r.height) {
        clubBadge.hidden = false;
        clubBadge.style.left = `${r.left + 804 * (r.width / W)}px`;
        clubBadge.style.top = `${r.top + 148 * (r.height / H)}px`;
      }
    }

    const svgNS = "http://www.w3.org/2000/svg";
    const bldgGroups = [];
    BUILDINGS.forEach((b) => {
      const g = document.createElementNS(svgNS, "g");
      g.setAttribute("class", "city-bldg");
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      g.setAttribute("aria-label", b.name);
      g.style.setProperty("--b-glow", b.color);
      if (b.hitPath || b.fogMask) {
        const hit = document.createElementNS(svgNS, "path");
        hit.setAttribute("d", b.hitPath || b.path);
        hit.setAttribute("fill", "transparent");
        hit.setAttribute("stroke", "none");
        g.appendChild(hit);
      }
      let fxTarget = g;
      if (b.fogMask) {
        fxTarget = document.createElementNS(svgNS, "g");
        fxTarget.setAttribute("class", "city-bldg-fx");
        fxTarget.setAttribute("mask", `url(#${b.fogMask})`);
        g.appendChild(fxTarget);
      }
      ["b-glow", "b-fill", "b-dash", "b-edge"].forEach((cls) => {
        const p = document.createElementNS(svgNS, "path");
        p.setAttribute("class", cls);
        p.setAttribute("d", cls === "b-fill" ? b.path : (b.strokePath || b.path));
        fxTarget.appendChild(p);
      });
      const enter = () => {
        hoveredId = b.id;
        g.classList.add("is-hover");
        const isBaron = b.id === "baron_monument";
        stage.classList.toggle("baron-dance", isBaron);
        hoverTip.textContent = `${b.icon} ${b.name}`;
        hoverTip.style.setProperty("--tip-color", b.color);
        hoverTip.style.left = `${(b.tip[0] / W) * 100}%`;
        hoverTip.style.top = `${(b.tip[1] / H) * 100}%`;
        hoverTip.classList.add("show");
        window.JuggleCityAudio?.setBaronHover(isBaron);
        window.JuggleCityAudio?.playBuildingFx(b.id, "hover");
        onHover?.(b);
      };
      const leave = () => {
        g.classList.remove("is-hover");
        if (hoveredId === b.id) {
          hoveredId = null;
          stage.classList.remove("baron-dance");
          hoverTip.classList.remove("show");
          window.JuggleCityAudio?.setBaronHover(false);
          onHover?.(null);
        }
      };
      const triggerClick = (ev) => {
        const r = stage.getBoundingClientRect();
        const cx = ev && ev.clientX ? ((ev.clientX - r.left) / r.width) * W : b.tip[0];
        const cy = ev && ev.clientY ? ((ev.clientY - r.top) / r.height) * H : b.tip[1] + 80;
        ripples.push({ x: cx, y: cy, color: b.color, age: 0 });
        window.JuggleCityAudio?.playBuildingFx(b.id, "click");
        g.classList.add("is-clicked");
        setTimeout(() => { g.classList.remove("is-clicked"); onSelect?.(b); }, 210);
      };
      g.addEventListener("pointerenter", enter);
      g.addEventListener("pointerleave", leave);
      g.addEventListener("focus", enter);
      g.addEventListener("blur", leave);
      g.addEventListener("click", triggerClick);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); triggerClick(null); } });
      hitSvg.appendChild(g);
      bldgGroups.push({ g, depth: b.depth });
    });

    // Фотографии с последнего мероприятия на приглушённом LED-экране NEWS
    let newsPhotos = [];
    let newsIdx = 0;
    let useImgA = true;
    function showNewsSlide(idx) {
      if (!newsPhotos.length) return;
      const item = newsPhotos[idx % newsPhotos.length];
      const target = useImgA ? newsImgA : newsImgB;
      const other = useImgA ? newsImgB : newsImgA;
      target.onload = () => { target.classList.add("active"); other.classList.remove("active"); newsScreen.classList.add("ready"); };
      target.src = item.url;
      useImgA = !useImgA;
    }
    fetch("/api/hub/news/photos")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !d.photos || !d.photos.length) return;
        newsPhotos = d.photos;
        newsMeta.eventName = d.event_name || "Мероприятие";
        newsTitleEl.textContent = (d.event_name || "NEWS").slice(0, 18);
        showNewsSlide(0);
        setInterval(() => {
          if (active && newsPhotos.length > 1) { newsIdx = (newsIdx + 1) % newsPhotos.length; showNewsSlide(newsIdx); }
        }, 4200);
      })
      .catch(() => {});

    // Генерация окружения 2-го и 3-го слоёв: звёзды, микро-окна дальних небоскрёбов, летающий трафик, деревья и фонари
    const stars = Array.from({ length: 60 }, (_, i) => ({
      x: ((i * 239 + 47) % (W - 40)) + 20, y: ((i * 97 + 19) % 195) + 8,
      r: 0.7 + (i % 3) * 0.5, ph: i * 0.9, sp: 1.1 + (i % 5) * 0.4,
    }));
    const farZones = [
      { x0: 135, x1: 420, y0: 268, y1: 432, d: 0.24 },
      { x0: 684, x1: 1068, y0: 320, y1: 420, d: 0.18 },
      { x0: 1378, x1: 1582, y0: 320, y1: 438, d: 0.24 },
    ];
    const microWins = Array.from({ length: 84 }, (_, i) => {
      const z = farZones[i % farZones.length];
      const colors = ["#7de8ff", "#ffd584", "#ff7ec8", "#d6f5ff", "#ffb35c"];
      return {
        x: z.x0 + ((i * 67 + 19) % (z.x1 - z.x0)),
        y: z.y0 + ((i * 43 + 11) % (z.y1 - z.y0)),
        d: z.d, c: colors[i % colors.length], ph: i * 1.37, sp: 0.8 + (i % 4) * 0.45,
      };
    });
    const flyers = Array.from({ length: 9 }, (_, i) => ({
      x: (i * 197) % W, y: 158 + (i * 27) % 218,
      vx: (i % 2 ? 1 : -1) * (24 + (i % 4) * 14),
      len: 18 + (i % 3) * 10, d: 0.16 + (i % 3) * 0.08,
      c: i % 3 === 0 ? "#ff5268" : i % 3 === 1 ? "#4be8ff" : "#ffe29a",
    }));
    const treeLeaves = [
      ...Array.from({ length: 16 }, (_, i) => ({
        x: 598 + ((i * 37 + 9) % 152), y: 602 + ((i * 19 + 7) % 62),
        r: 7 + (i % 4) * 3, d: 0.62, ph: i * 0.8, c: i % 2 ? "rgba(62,218,235,0.22)" : "rgba(182,110,255,0.18)",
      })),
      ...Array.from({ length: 24 }, (_, i) => ({
        x: 1092 + ((i * 53 + 13) % 282), y: 670 + ((i * 31 + 11) % 162),
        r: 9 + (i % 4) * 3.5, d: 0.78, ph: i * 0.65, c: i % 2 ? "rgba(56,225,210,0.20)" : "rgba(120,185,255,0.16)",
      })),
    ];
    const LAMPS = [[650, 782, 0.64], [866, 736, 0.74], [1248, 832, 0.80]];
    const SHOW_BULBS = [[918,596],[930,610],[944,598],[958,610],[972,598],[986,610],[1000,598],[1012,612]];
    const SCHOOL_DOMES = [[1256, 182], [948, 456], [1476, 488], [1546, 464]];
    const notes = Array.from({ length: 7 }, (_, i) => ({ ph: i * 0.9, sym: i % 2 ? "♪" : "♫", c: i % 3 === 0 ? "#ffd166" : i % 3 === 1 ? "#ff5cf0" : "#38e8ff" }));

    // 3-слойный 2.5D снегопад (дальний, средний, передний с параллаксом) — БЕЗ сугробов!
    const snowLayers = [
      { count: 68, d: 0.20, rMin: 0.9, rMax: 1.7, vyMin: 22, vyMax: 38, vx: -7, sway: 10, alpha: 0.48, glow: false },
      { count: 56, d: 0.66, rMin: 1.8, rMax: 3.0, vyMin: 44, vyMax: 70, vx: -13, sway: 18, alpha: 0.72, glow: false },
      { count: 28, d: 1.28, rMin: 3.1, rMax: 4.9, vyMin: 74, vyMax: 112, vx: -20, sway: 26, alpha: 0.86, glow: true },
    ];
    const snowFlakes = [];
    snowLayers.forEach((L, li) => {
      const maxCount = L.count * 2;
      for (let i = 0; i < maxCount; i++) {
        const s = (i * 9301 + li * 49297 + 233) % 233280;
        const f1 = s / 233280;
        const f2 = ((s * 7 + 131) % 233280) / 233280;
        const f3 = ((s * 13 + 71) % 233280) / 233280;
        snowFlakes.push({
          x: f1 * W,
          y: f2 * H,
          r: L.rMin + f3 * (L.rMax - L.rMin),
          vy: L.vyMin + f1 * (L.vyMax - L.vyMin),
          vx: L.vx + (f2 - 0.5) * 14,
          sway: L.sway * (0.6 + f3 * 0.7),
          sp: 0.7 + f2 * 1.1,
          ph: f1 * Math.PI * 2,
          d: L.d,
          alpha: L.alpha * (0.68 + f3 * 0.32),
          glow: L.glow,
          threshold: i / L.count,
        });
      }
    });
    // Деликатные праздничные огонёчки на башнях и в сквере «ЗЮ» (только при зимнем режиме)
    const winterTwinkles = [
      // Сквер «ЗЮ» и парк у пруда
      ...Array.from({ length: 14 }, (_, i) => ({
        x: 604 + ((i * 41 + 11) % 144), y: 606 + ((i * 23 + 9) % 58), d: 0.62,
        c: i % 3 === 0 ? "#ffd478" : i % 3 === 1 ? "#6ef2ff" : "#ffe8b0", ph: i * 1.1, sp: 2.2 + (i % 4) * 0.6,
      })),
      ...Array.from({ length: 16 }, (_, i) => ({
        x: 1102 + ((i * 59 + 17) % 262), y: 678 + ((i * 37 + 13) % 146), d: 0.78,
        c: i % 3 === 0 ? "#ffd478" : i % 3 === 1 ? "#6ef2ff" : "#ff9ce0", ph: i * 0.9, sp: 1.9 + (i % 4) * 0.55,
      })),
      // Карниз магазина STORE, башня-Булава и купола Школы
      ...[144, 184, 224, 264, 304, 344].map((x, i) => ({ x, y: 424, d: 0.78, c: i % 2 ? "#ffd478" : "#6ef2ff", ph: i * 0.7, sp: 2.6 })),
      ...[776, 795, 813, 832].map((x, i) => ({ x, y: 80, d: 0.13, c: i % 2 ? "#ffd478" : "#fff2c6", ph: i * 0.9, sp: 2.4 })),
      ...[1220, 1256, 1292, 1476, 1546].map((x, i) => ({ x, y: i < 3 ? 256 : 478, d: 0.54, c: i % 2 ? "#ffd478" : "#6ef2ff", ph: i * 1.2, sp: 2.3 })),
    ];

    function shiftAt(depth) {
      const m = reducedMotion ? 0.16 : 1.0;
      return [-(depth - 0.5) * smoothX * W * PAR_X * m, -(depth - 0.5) * smoothY * H * PAR_Y * m];
    }

    let lastNow = performance.now();
    function tick(now) {
      requestAnimationFrame(tick);
      if (!active) return;
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      const t = now * 0.001;
      const motionScale = reducedMotion ? 0.16 : 1.0;

      smoothX += (pointerX - smoothX) * (reducedMotion ? 0.04 : 0.07);
      smoothY += (pointerY - smoothY) * (reducedMotion ? 0.04 : 0.07);

      // 2.5D Depth-Map рендер + синхронный сдвиг слоёв по их глубине
      stage.style.transform = `translate(-50%, -50%) rotateY(${(smoothX * 2.1 * motionScale).toFixed(2)}deg) rotateX(${(-smoothY * 1.4 * motionScale).toFixed(2)}deg)`;
      if (depthRenderer) depthRenderer.render(smoothX * motionScale, smoothY * motionScale);

      const sw = stage.offsetWidth || W;
      const sh = stage.offsetHeight || H;
      const [ndx, ndy] = shiftAt(0.60);
      newsWrap.style.transform = `translate3d(${(ndx * sw / W).toFixed(2)}px, ${(ndy * sh / H).toFixed(2)}px, 0)`;
      const [bdx, bdy] = shiftAt(0.89);
      baronWrap.style.transform = `translate3d(${(bdx * sw / W).toFixed(2)}px, ${(bdy * sh / H).toFixed(2)}px, 0)`;
      const [fdx, fdy] = shiftAt(1.42);
      fgRoofWrap.style.transform = `translate3d(${(fdx * sw / W).toFixed(2)}px, ${(fdy * sh / H).toFixed(2)}px, 0)`;
      bldgGroups.forEach(({ g, depth }) => {
        const [gx, gy] = shiftAt(depth);
        g.setAttribute("transform", `translate(${gx.toFixed(2)} ${gy.toFixed(2)})`);
      });

      const ctx = fxCtx;
      ctx.clearRect(0, 0, W, H);
      ctx.save();

      // 1. Ночное небо: звёзды + далёкий летающий трафик (Akira / Blade Runner)
      const [sdx, sdy] = shiftAt(0.04);
      stars.forEach((s) => {
        ctx.fillStyle = `rgba(218, 240, 255, ${(0.22 + 0.58 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph))).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x + sdx, s.y + sdy, s.r, 0, Math.PI * 2);
        ctx.fill();
      });
      flyers.forEach((f) => {
        f.x += f.vx * dt * (reducedMotion ? 0.25 : 1.0);
        if (f.x > W + 40) f.x = -40;
        if (f.x < -40) f.x = W + 40;
        const [fx, fy] = shiftAt(f.d);
        const x = f.x + fx, y = f.y + fy;
        const tx = x - Math.sign(f.vx) * f.len;
        const gr = ctx.createLinearGradient(x, y, tx, y);
        gr.addColorStop(0, f.c);
        gr.addColorStop(1, "rgba(0,0,0,0)");
        ctx.strokeStyle = gr;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, y); ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(x, y, 1.5, 0, Math.PI * 2); ctx.fill();
      });

      // 2. Мелкие мерцающие огоньки окон на 2-м и 3-м слоях небоскрёбов
      microWins.forEach((w) => {
        const [wx, wy] = shiftAt(w.d);
        const on = 0.16 + 0.72 * (0.5 + 0.5 * Math.sin(t * w.sp + w.ph));
        ctx.globalAlpha = on;
        ctx.fillStyle = w.c;
        ctx.fillRect(w.x + wx, w.y + wy, 2.6, 3.8);
      });
      ctx.globalAlpha = 1;

      // 3. Огромная дальняя Башня-Булава: 3 световых шарика по знаку ∞ + мягкий луч
      const [cdx, cdy] = shiftAt(0.13);
      const clubHover = hoveredId === "club_tower" ? 1 : 0;
      drawBeam(ctx, 804 + cdx, 265 + cdy, 804 + cdx, 12 + cdy, "rgba(255, 195, 92, A)", 0.10 + clubHover * 0.14);
      for (let i = 0; i < 3; i++) {
        const a = t * 1.45 + (i * Math.PI * 2) / 3;
        const bx = 804 + cdx + Math.sin(a) * 34;
        const by = 276 + cdy + Math.sin(a * 2) * 14;
        const bg = ctx.createRadialGradient(bx, by, 1, bx, by, 13 + clubHover * 4);
        bg.addColorStop(0, "rgba(255, 255, 255, 0.96)");
        bg.addColorStop(0.45, "rgba(255, 192, 82, 0.72)");
        bg.addColorStop(1, "rgba(243, 146, 30, 0)");
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.arc(bx, by, 13 + clubHover * 4, 0, Math.PI * 2); ctx.fill();
      }

      // 4. Точные огоньки строго по геометрии обеих спиралей ДНК + перекладины
      const [ddx, ddy] = shiftAt(0.41);
      const dnaHover = hoveredId === "dna_lab" ? 1 : 0;
      for (let r = 1; r < DNA_A.length - 1; r++) {
        const pulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.8 - r * 0.7));
        ctx.strokeStyle = `rgba(110, 238, 255, ${((0.28 + dnaHover * 0.35) * pulse).toFixed(2)})`;
        ctx.lineWidth = 2.2 + dnaHover;
        ctx.beginPath();
        ctx.moveTo(DNA_A[r][0] + ddx, DNA_A[r][1] + ddy);
        ctx.lineTo(DNA_B[r][0] + ddx, DNA_B[r][1] + ddy);
        ctx.stroke();
      }
      for (let i = 0; i < 10; i++) {
        const u = (t * 0.22 + i / 10) % 1;
        const [ax, ay] = samplePolyline(DNA_A, u);
        const [bx, by] = samplePolyline(DNA_B, (u + 0.5) % 1);
        [[ax + ddx, ay + ddy, "rgba(71, 232, 255, 0.85)"], [bx + ddx, by + ddy, "rgba(255, 115, 225, 0.85)"]].forEach(([px, py, col]) => {
          const g = ctx.createRadialGradient(px, py, 0.8, px, py, 7 + dnaHover * 3);
          g.addColorStop(0, "#ffffff");
          g.addColorStop(0.45, col);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(px, py, 7 + dnaHover * 3, 0, Math.PI * 2); ctx.fill();
        });
      }

      // 5. Лучи над шпилем и золотыми куполами Школы
      const [scx, scy] = shiftAt(0.54);
      const schHover = hoveredId === "school_tower" ? 1 : 0;
      SCHOOL_DOMES.forEach(([x, y], i) => {
        const p = 0.08 + 0.05 * Math.sin(t * 2.1 + i) + schHover * 0.14;
        drawBeam(ctx, x + scx, y + scy, x + scx, y - 95 + scy, "rgba(255, 198, 112, A)", p);
      });

      // 6. Медленные контактные шары над STORE / магазин
      const [stx, sty] = shiftAt(0.78);
      drawContactBalls(ctx, 264 + stx, 416 + sty, 44, t, hoveredId === "store_tower" ? 1 : 0);

      // 7. Колыхание ветра в кронах сквера «ЗЮ» и парка у пруда + блики воды + фонари
      treeLeaves.forEach((lf) => {
        const [lx, ly] = shiftAt(lf.d);
        const leafAmp = reducedMotion ? 0.22 : 1.0;
        const swayX = (Math.sin(t * 1.65 + lf.ph) * 4.2 + Math.cos(t * 0.9 + lf.ph) * 1.6) * leafAmp;
        const swayY = Math.cos(t * 1.35 + lf.ph) * 1.8 * leafAmp;
        ctx.fillStyle = lf.c;
        ctx.beginPath();
        ctx.ellipse(lf.x + lx + swayX, lf.y + ly + swayY, lf.r, lf.r * 0.58, 0.2 * Math.sin(t + lf.ph), 0, Math.PI * 2);
        ctx.fill();
      });
      const [px, py] = shiftAt(0.80);
      for (let i = 0; i < 6; i++) {
        const rx = 1165 + ((i * 29) % 135) + px;
        const ry = 772 + i * 17 + py;
        const rw = 14 + 8 * Math.sin(t * 2.2 + i * 1.3);
        ctx.strokeStyle = `rgba(110, 240, 255, ${(0.16 + 0.18 * Math.sin(t * 2.4 + i)).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(rx - rw, ry); ctx.lineTo(rx + rw, ry); ctx.stroke();
      }
      LAMPS.forEach(([lx, ly, ld], i) => {
        const [ox, oy] = shiftAt(ld);
        const pulse = 0.28 + 0.10 * Math.sin(t * 3.1 + i * 2);
        const lg = ctx.createRadialGradient(lx + ox, ly + oy, 2, lx + ox, ly + oy, 36);
        lg.addColorStop(0, `rgba(255, 224, 155, ${(pulse + 0.22).toFixed(2)})`);
        lg.addColorStop(0.45, `rgba(255, 165, 78, ${pulse.toFixed(2)})`);
        lg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.arc(lx + ox, ly + oy, 36, 0, Math.PI * 2); ctx.fill();
      });

      // 8. Лампочки «ШОУ» и диско-прожекторы + нотки при мемном танце Барона
      const baronHover = hoveredId === "baron_monument" ? 1 : 0;
      SHOW_BULBS.forEach(([bx, by], i) => {
        const on = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (4.2 + baronHover * 7) + i * 0.85));
        const lg = ctx.createRadialGradient(bx + bdx, by + bdy, 1, bx + bdx, by + bdy, 8 + baronHover * 4);
        lg.addColorStop(0, `rgba(255, 250, 210, ${on.toFixed(2)})`);
        lg.addColorStop(1, "rgba(255, 185, 60, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.arc(bx + bdx, by + bdy, 8 + baronHover * 4, 0, Math.PI * 2); ctx.fill();
      });
      if (baronHover) {
        const sw1 = Math.sin(t * 3.8) * 65;
        drawBeam(ctx, 990 + bdx, 585 + bdy, 990 + bdx + sw1, 225 + bdy, "rgba(255, 209, 102, A)", 0.19);
        drawBeam(ctx, 990 + bdx, 585 + bdy, 990 + bdx - sw1, 235 + bdy, "rgba(255, 92, 240, A)", 0.17);
        ctx.font = "900 20px Segoe UI, sans-serif";
        notes.forEach((n, i) => {
          const cycle = (t * 0.92 + n.ph) % 1;
          const nx = 990 + bdx + Math.sin(t * 3.2 + i * 1.4) * (44 + cycle * 20);
          const ny = 540 + bdy - cycle * 175;
          ctx.globalAlpha = Math.sin(cycle * Math.PI);
          ctx.fillStyle = n.c;
          ctx.fillText(n.sym, nx, ny);
        });
        ctx.globalAlpha = 1;
      }

      // 9. Световые волны-вспышки при клике по любому зданию
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.age += dt;
        if (rp.age > 0.55) { ripples.splice(i, 1); continue; }
        const k = rp.age / 0.55;
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = (1 - k) * 0.9;
        ctx.lineWidth = 5 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(rp.x, rp.y, 16 + k * 145, 0, Math.PI * 2); ctx.stroke();
      }

      // 10. Новогодний 3-слойный 2.5D снегопад + тёплые огоньки на башнях и в сквере «ЗЮ» (БЕЗ сугробов!)
      if (winterMode) {
        const wInt = weatherIntensity;
        const twScale = Math.min(1.25, wInt);
        if (twScale > 0) {
          winterTwinkles.forEach((tw) => {
            const [tx, ty] = shiftAt(tw.d);
            const lum = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * tw.sp + tw.ph));
            const x = tw.x + tx, y = tw.y + ty;
            const tg = ctx.createRadialGradient(x, y, 0.5, x, y, 7.5);
            tg.addColorStop(0, "#ffffff");
            tg.addColorStop(0.38, tw.c);
            tg.addColorStop(1, "rgba(0,0,0,0)");
            ctx.globalAlpha = Math.min(1, lum * 0.85 * twScale);
            ctx.fillStyle = tg;
            ctx.beginPath(); ctx.arc(x, y, 7.5, 0, Math.PI * 2); ctx.fill();
          });
        }
        if (wInt > 0) {
          const snowSpeedScale = (0.65 + 0.35 * wInt) * (reducedMotion ? 0.35 : 1.0);
          const snowAlphaScale = Math.min(1.25, 0.35 + 0.65 * wInt);
          const swayScale = reducedMotion ? 0.25 : 1.0;
          snowFlakes.forEach((f) => {
            if (f.threshold >= wInt) return;
            f.y += f.vy * dt * snowSpeedScale;
            f.x += (f.vx + Math.sin(t * f.sp + f.ph) * f.sway * swayScale) * dt * snowSpeedScale;
            if (f.y > H + 14) { f.y = -12; f.x = (f.x + W) % W; }
            if (f.x < -20) f.x += W + 40;
            if (f.x > W + 20) f.x -= W + 40;
            const [sx, sy] = shiftAt(f.d);
            const x = f.x + sx, y = f.y + sy;
            ctx.globalAlpha = Math.min(1, f.alpha * snowAlphaScale);
            if (f.glow) {
              const sg = ctx.createRadialGradient(x, y, 0.4, x, y, f.r * 2.1);
              sg.addColorStop(0, "rgba(255, 255, 255, 0.95)");
              sg.addColorStop(0.48, "rgba(210, 238, 255, 0.55)");
              sg.addColorStop(1, "rgba(180, 225, 255, 0)");
              ctx.fillStyle = sg;
              ctx.beginPath(); ctx.arc(x, y, f.r * 2.1, 0, Math.PI * 2); ctx.fill();
            } else {
              ctx.fillStyle = "#eaf6ff";
              ctx.beginPath(); ctx.arc(x, y, f.r, 0, Math.PI * 2); ctx.fill();
            }
          });
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    window.addEventListener("pointermove", (ev) => {
      if (!active) return;
      pointerX = (ev.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerY = (ev.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    });
    window.addEventListener("resize", layoutOverlays);
    layoutOverlays();
    requestAnimationFrame(tick);

    return {
      setActive(flag) {
        active = Boolean(flag);
        if (!active) {
          hoveredId = null;
          stage.classList.remove("baron-dance");
          hoverTip.classList.remove("show");
          window.JuggleCityAudio?.setBaronHover(false);
        }
        if (clubBadge) clubBadge.hidden = !active;
        if (active) layoutOverlays();
      },
      setWinterMode(flag) {
        winterMode = Boolean(flag);
        localStorage.setItem("juggle_city_winter", winterMode ? "1" : "0");
        stage.classList.toggle("city-winter", winterMode);
    stage.classList.toggle("city-reduced-motion", reducedMotion);
    stageRefs.add(stage);
        window.JuggleCityAudio?.setWinterMode(winterMode);
      },
      isWinterMode() {
        return winterMode;
      },
      setUnreadCount(cnt) {
        const num = document.getElementById("cityUnreadNum");
        if (!num) return;
        num.textContent = String(cnt || 0);
        num.hidden = !cnt;
      },
      setWeatherIntensity,
      getWeatherIntensity,
      setReducedMotion,
      getReducedMotion,
    };
  }

  window.JuggleCity3D = {
    init,
    setWeatherIntensity,
    getWeatherIntensity,
    setReducedMotion,
    getReducedMotion,
  };
})();
