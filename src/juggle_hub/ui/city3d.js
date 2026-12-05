/* Живой «Джагл-Сити» v2.4.7 (Akira × Blade Runner) — 2.5D параллакс без искажений, сугробы, жонглёр на крыше, робот-школа */
(function () {
  const W = 1600;
  const H = 900;
  const PAR_X = 0.010;
  const PAR_Y = 0.006;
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
      path: "M1016 196 C1016 187 1076 187 1105 224 L1142 218 Q1156 220 1144 227 L1117 236 C1159 299 1101 325 1073 350 Q1101 375 1143 398 L1143 405 Q1090 380 1064 358 C1039 386 1030 418 1052 449 L1041 450 L1040 474 C995 442 998 390 1046 343 C1013 301 1044 252 1087 233 C1068 211 1038 204 1016 199 Z M1095 242 C1050 260 1034 303 1054 335 C1087 305 1117 285 1095 242 Z",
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

  // Точные координаты обеих спиралей памятника ДНК (сэмплировано по city_akira_base.webp)
  const DNA_A = [
    [1018, 193], [1052, 200], [1084, 212], [1106, 232], [1118, 260],
    [1113, 288], [1092, 314], [1066, 338], [1038, 362], [1020, 388],
    [1018, 416], [1026, 444], [1038, 468],
  ];
  const DNA_B = [
    [1142, 224], [1106, 225], [1082, 232], [1056, 254], [1044, 284],
    [1054, 312], [1074, 338], [1095, 362], [1104, 388], [1096, 410],
    [1082, 436], [1068, 454], [1058, 468],
  ];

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
    const n = pts.length - 1;
    const t = Math.max(0, Math.min(0.9999, u)) * n;
    const i = Math.floor(t);
    const f = t - i;
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[Math.min(n, i + 1)];
    const p3 = pts[Math.min(n, i + 2)];
    const f2 = f * f;
    const f3 = f2 * f;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * f + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * f + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3),
    ];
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
      float sampleSmoothDepth(vec2 uv) {
        float r = 0.008;
        float s = texture2D(uDepth, clamp(uv, 0.002, 0.998)).r * 4.0;
        s += texture2D(uDepth, clamp(uv + vec2(-r, 0.0), 0.002, 0.998)).r * 2.0;
        s += texture2D(uDepth, clamp(uv + vec2( r, 0.0), 0.002, 0.998)).r * 2.0;
        s += texture2D(uDepth, clamp(uv + vec2(0.0, -r), 0.002, 0.998)).r * 2.0;
        s += texture2D(uDepth, clamp(uv + vec2(0.0,  r), 0.002, 0.998)).r * 2.0;
        s += texture2D(uDepth, clamp(uv + vec2(-r, -r), 0.002, 0.998)).r;
        s += texture2D(uDepth, clamp(uv + vec2( r, -r), 0.002, 0.998)).r;
        s += texture2D(uDepth, clamp(uv + vec2(-r,  r), 0.002, 0.998)).r;
        s += texture2D(uDepth, clamp(uv + vec2( r,  r), 0.002, 0.998)).r;
        return s / 16.0;
      }
      void main(){
        float d1 = sampleSmoothDepth(vUv);
        vec2 off1 = (d1 - 0.5) * uMouse * uStr;
        float d2 = sampleSmoothDepth(vUv + off1 * 0.5);
        float d = mix(d1, d2, 0.5);
        float edge = smoothstep(0.0, 0.038, vUv.x) * smoothstep(1.0, 0.962, vUv.x)
                   * smoothstep(0.0, 0.038, vUv.y) * smoothstep(1.0, 0.962, vUv.y);
        vec2 uv = clamp(vUv + (d - 0.5) * uMouse * uStr * edge, 0.001, 0.999);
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

  const CLUB_POLY = [
    [774, 52], [834, 52], [840, 76], [876, 218], [876, 286], [860, 374],
    [836, 545], [772, 545], [748, 374], [732, 286], [732, 218], [768, 76],
  ];

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-6) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function createDepthSampler(depthUrl) {
    const DW = 320, DH = 180;
    const depthGrid = new Uint8Array(DW * DH);
    let ready = false;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = DW;
      c.height = DH;
      const g = c.getContext("2d");
      if (!g) return;
      g.drawImage(img, 0, 0, DW, DH);
      const px = g.getImageData(0, 0, DW, DH).data;
      for (let i = 0; i < DW * DH; i++) depthGrid[i] = px[i * 4];
      ready = true;
    };
    img.src = depthUrl;
    return function sceneDepthAt(x, y) {
      if (!ready) return 1;
      const fx = Math.max(0, Math.min(DW - 1, (x / W) * (DW - 1)));
      const fy = Math.max(0, Math.min(DH - 1, (y / H) * (DH - 1)));
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const x1 = Math.min(DW - 1, x0 + 1), y1 = Math.min(DH - 1, y0 + 1);
      const tx = fx - x0, ty = fy - y0;
      const d0 = depthGrid[y0 * DW + x0] + (depthGrid[y0 * DW + x1] - depthGrid[y0 * DW + x0]) * tx;
      const d1 = depthGrid[y1 * DW + x0] + (depthGrid[y1 * DW + x1] - depthGrid[y1 * DW + x0]) * tx;
      return (d0 + (d1 - d0) * ty) / 255;
    };
  }

  // Настоящий 3D-каскад из 3 глянцевых шаров над вывеской STORE (siteswap 3, сортировка по z)
  function drawStoreCascade3D(ctx, cx, handY, t, boost) {
    const pool = ctx.createRadialGradient(cx, handY + 28, 6, cx, handY + 28, 118);
    pool.addColorStop(0, `rgba(210, 95, 255, ${(0.24 + boost * 0.16).toFixed(2)})`);
    pool.addColorStop(0.55, `rgba(56, 232, 255, ${(0.12 + boost * 0.08).toFixed(2)})`);
    pool.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(cx, handY + 28, 116, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    const palette = [
      { hi: "#ffffff", mid: "#d78eff", dark: "#341458", rim: "#d25eff" },
      { hi: "#ffffff", mid: "#ffd17a", dark: "#5c2a0c", rim: "#ffaa3b" },
      { hi: "#ffffff", mid: "#80f3ff", dark: "#0f3354", rim: "#38e8ff" },
    ];
    const radius = 17;
    const orbit = 2 * radius / Math.sqrt(3);
    const balls = palette.map((pal, i) => {
      const phase = t * 1.4 + i * Math.PI * 2 / 3;
      const vertical = orbit * Math.sin(phase);
      return { x: cx + Math.sin(t * 0.9) * 32 + orbit * Math.cos(phase),
        y: handY - 28 + vertical * 0.8, z: vertical * 0.6, r: radius, pal };
    }).sort((a, b) => a.z - b.z);

    balls.forEach((b) => {
      ctx.save();
      const aura = ctx.createRadialGradient(b.x, b.y, b.r * 0.65, b.x, b.y, b.r * 1.65);
      aura.addColorStop(0, boost ? "rgba(255,150,250,0.34)" : "rgba(155,215,255,0.20)");
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 1.65, 0, Math.PI * 2);
      ctx.fill();

      const g = ctx.createRadialGradient(b.x - b.r * 0.34, b.y - b.r * 0.36, b.r * 0.08, b.x, b.y, b.r);
      g.addColorStop(0, b.pal.hi);
      g.addColorStop(0.28, b.pal.mid);
      g.addColorStop(0.76, b.pal.dark);
      g.addColorStop(0.95, b.pal.rim);
      g.addColorStop(1, "rgba(12,14,32,0.95)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.beginPath();
      ctx.ellipse(b.x - b.r * 0.34, b.y - b.r * 0.36, b.r * 0.23, b.r * 0.13, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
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

  // (#1) Оборачивающаяся LED-строка МАГАЗИН (372 -> 201 -> 134) с перспективой и сканлайнами
  function drawStoreMarquee(ctx, mCanvas, dx, dy, t, boost) {
    const mCtx = mCanvas.getContext("2d");
    const mw = mCanvas.width, mh = mCanvas.height;
    const msg = "МАГАЗИН · JUGGLE STORE · БУЛАВЫ · МЯЧИ · КОЛЬЦА · ";
    mCtx.clearRect(0, 0, mw, mh);
    mCtx.font = "900 28px 'Segoe UI', system-ui, sans-serif";
    const textW = mCtx.measureText(msg).width;
    const scroll = (t * (boost ? 76 : 52)) % textW;
    mCtx.textBaseline = "middle";
    mCtx.shadowColor = "rgba(65, 245, 255, 0.9)";
    mCtx.shadowBlur = boost ? 11 : 7;
    mCtx.fillStyle = "#b8fbff";
    for (let rep = -1; rep < 3; rep++) {
      mCtx.fillText(msg, rep * textW - scroll, mh * 0.52);
    }
    mCtx.shadowBlur = 0;
    mCtx.fillStyle = "rgba(6, 22, 34, 0.36)";
    for (let y = 0; y < mh; y += 3) mCtx.fillRect(0, y, mw, 1);

    const drawFace = (x0, x1, yT0, yT1, yB0, yB1, u0, u1, alpha, foreshorten) => {
      const span = Math.max(1, x1 - x0);
      ctx.save();
      ctx.globalAlpha = alpha;
      for (let i = 0; i < span; i++) {
        const f = i / span;
        const pf = foreshorten < 1 ? Math.pow(f, foreshorten) : 1 - Math.pow(1 - f, 1 / foreshorten);
        const u = u0 + (u1 - u0) * pf;
        const sx = Math.min(mw - 2, Math.max(0, u * mw));
        const yt = yT0 + (yT1 - yT0) * f + dy;
        const yb = yB0 + (yB1 - yB0) * f + dy;
        ctx.drawImage(mCanvas, sx, 0, 1.5, mh, x0 + i + dx, yt, 1.4, yb - yt);
      }
      ctx.restore();
    };
    // Левая грань (136..199, укорочение влево) и правая грань (203..369), угол 201 чистый
    drawFace(137, 199, 454, 466, 482, 499, 0.0, 0.29, 0.84 + boost * 0.12, 0.82);
    drawFace(203, 369, 467, 457, 501, 490, 0.29, 1.0, 0.94 + boost * 0.06, 1.06);
  }

  // (#2) Табло A1612 с формулами сайтов (465,587 -> 610,557) и параболами бросков
  function drawA1612Sign(ctx, sCanvas, dx, dy, t) {
    const sCtx = sCanvas.getContext("2d");
    const sw = sCanvas.width, sh = sCanvas.height;
    const slides = ["A1612 · SITESWAP", "531 · КАСКАД", "97531 · 5 МЯЧЕЙ", "441 · ТРЮК", "(6x,4)*"];
    const dur = 3.2;
    const idx = Math.floor(t / dur) % slides.length;
    const local = (t % dur) / dur;
    const alpha = local < 0.1 ? local / 0.1 : local > 0.88 ? (1 - local) / 0.12 : 1;

    sCtx.clearRect(0, 0, sw, sh);
    // Мини-дуги сайтов
    sCtx.strokeStyle = "rgba(255, 225, 255, 0.42)";
    sCtx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const ph = (t * 0.8 + k * 0.33) % 1;
      const ax = 22 + k * 54;
      sCtx.beginPath();
      sCtx.moveTo(ax, sh - 10);
      sCtx.quadraticCurveTo(ax + 24, 6 + Math.sin(t * 2 + k) * 4, ax + 48, sh - 10);
      sCtx.stroke();
      const bx = ax + 48 * ph;
      const by = (1 - ph) * (1 - ph) * (sh - 10) + 2 * (1 - ph) * ph * 8 + ph * ph * (sh - 10);
      sCtx.fillStyle = "#ffe6ff";
      sCtx.beginPath(); sCtx.arc(bx, by, 3, 0, Math.PI * 2); sCtx.fill();
    }
    sCtx.globalAlpha = alpha;
    sCtx.font = "900 27px 'Segoe UI', system-ui, sans-serif";
    sCtx.textAlign = "center";
    sCtx.textBaseline = "middle";
    sCtx.shadowColor = "rgba(255, 195, 255, 0.9)";
    sCtx.shadowBlur = 9;
    sCtx.fillStyle = "#fff0ff";
    sCtx.fillText(slides[idx], sw * 0.52, sh * 0.52);
    sCtx.shadowBlur = 0;
    sCtx.globalAlpha = 1;

    // Аффинная проекция на наклонный розовый щит TL=(467,588) TR=(608,559) BL=(471,616)
    ctx.save();
    ctx.setTransform(
      (608 - 467) / sw, (559 - 588) / sw,
      (471 - 467) / sh, (616 - 588) / sh,
      467 + dx, 588 + dy
    );
    ctx.drawImage(sCanvas, 0, 0);
    ctx.restore();
  }

  // (#3/#5) Неоновое свечение и микро-мерцание вывесок (additive lighter)
  function drawNeonSignGlow(ctx, x, y, w, h, rgb, t, seed, boost) {
    const wave = 0.78 + 0.22 * Math.sin(t * 3.1 + seed);
    const dip = Math.sin(t * 17.3 + seed * 4.1) * Math.sin(t * 29.7 + seed) > 0.91 ? 0.42 : 1.0;
    const alpha = Math.min(0.68, (0.20 + boost * 0.22) * wave * dip);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const cx = x + w * 0.5, cy = y + h * 0.5;
    const rx = Math.max(w, h) * 0.65;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, `rgba(${rgb}, ${alpha.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(${rgb}, ${(alpha * 0.42).toFixed(3)})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - 14, y - 14, w + 28, h + 28);
    ctx.restore();
  }

  // (#7) 3D-перспективные воздушные магистрали и 4 типа киберпанк-машин с глубинной окклюзией
  const SKY_CORRIDORS = [
    { // 0: Left-to-Canyon Descent (Away) -> VP~(780, 548)
      p0: [60, 182], p1: [305, 290], p2: [555, 422], p3: [752, 526],
      sc0: 0.95, sc1: 0.16, d0: 0.38, d1: 0.16, view: "away", hazeMax: 1.0, fadeIn: 0.08, fadeOut: 0.22,
    },
    { // 1: Canyon-to-Right-Arch Ascent (Toward)
      p0: [862, 512], p1: [1045, 420], p2: [1310, 305], p3: [1545, 192],
      sc0: 0.16, sc1: 0.92, d0: 0.16, d1: 0.42, view: "toward", hazeMax: 1.0, fadeIn: 0.20, fadeOut: 0.08,
    },
    { // 2: High Diagonal Skyway (L->R)
      p0: [90, 132], p1: [540, 176], p2: [1040, 226], p3: [1510, 274],
      sc0: 0.55, sc1: 0.25, d0: 0.28, d1: 0.16, view: "side", hazeMax: 0.92, fadeIn: 0.06, fadeOut: 0.08,
    },
    { // 3: High Diagonal Skyway (R->L)
      p0: [1510, 142], p1: [1050, 180], p2: [560, 224], p3: [90, 266],
      sc0: 0.26, sc1: 0.54, d0: 0.16, d1: 0.28, view: "side", hazeMax: 0.92, fadeIn: 0.08, fadeOut: 0.06,
    },
    { // 4: Deep Canyon Mist Cruisers (L->R)
      p0: [670, 512], p1: [750, 565], p2: [840, 595], p3: [915, 535],
      sc0: 0.16, sc1: 0.27, d0: 0.18, d1: 0.22, view: "side", hazeMax: 0.66, fadeIn: 0.14, fadeOut: 0.14,
    },
    { // 5: Deep Canyon Mist Cruisers (R->L)
      p0: [912, 505], p1: [835, 540], p2: [755, 575], p3: [672, 545],
      sc0: 0.24, sc1: 0.15, d0: 0.21, d1: 0.17, view: "side", hazeMax: 0.64, fadeIn: 0.14, fadeOut: 0.14,
    },
  ];

  function evalSkyCorridor(cor, u, laneOff) {
    const z0 = 1 / cor.sc0, z1 = 1 / cor.sc1;
    const zCurr = z0 + (z1 - z0) * u;
    const zScale = 1 / zCurr;
    const pT = Math.abs(z1 - z0) > 1e-4 ? (zCurr - z0) / (z1 - z0) : u;
    const s = 0.65 * u + 0.35 * pT;
    const inv = 1 - s;
    const [p0, p1, p2, p3] = [cor.p0, cor.p1, cor.p2, cor.p3];
    const bx = inv * inv * inv * p0[0] + 3 * inv * inv * s * p1[0] + 3 * inv * s * s * p2[0] + s * s * s * p3[0];
    const by = inv * inv * inv * p0[1] + 3 * inv * inv * s * p1[1] + 3 * inv * s * s * p2[1] + s * s * s * p3[1];
    const dx = 3 * inv * inv * (p1[0] - p0[0]) + 6 * inv * s * (p2[0] - p1[0]) + 3 * s * s * (p3[0] - p2[0]);
    const dy = 3 * inv * inv * (p1[1] - p0[1]) + 6 * inv * s * (p2[1] - p1[1]) + 3 * s * s * (p3[1] - p2[1]);
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const x = bx + nx * laneOff * zScale;
    const y = by + ny * laneOff * zScale;
    const scT = Math.max(0, Math.min(1, (zScale - Math.min(cor.sc0, cor.sc1)) / (Math.abs(cor.sc1 - cor.sc0) || 1)));
    const zDepth = cor.sc1 >= cor.sc0 ? cor.d0 + (cor.d1 - cor.d0) * scT : cor.d1 + (cor.d0 - cor.d1) * scT;
    const inFade = u < cor.fadeIn ? u / cor.fadeIn : 1;
    const outFade = u > (1 - cor.fadeOut) ? (1 - u) / cor.fadeOut : 1;
    const fogFade = Math.max(0, Math.min(1, Math.min(inFade, outFade))) * cor.hazeMax;
    return { x, y, dx, dy, ang: Math.atan2(dy, dx), sc: zScale, zDepth, fogFade, view: cor.view };
  }

  function drawVehicleHull(ctx, kind, sc, f, t, view) {
    ctx.fillStyle = "#0a1020";
    ctx.strokeStyle = kind === 0 ? "#3f5880" : kind === 1 ? "#386898" : kind === 2 ? "#4b5a90" : "#5170a8";
    ctx.lineWidth = Math.max(0.65, 0.9 * sc);
    ctx.beginPath();
    if (kind === 0) { // Heavy Akira cargo barge + blinking nav strobe
      ctx.moveTo(11 * sc, -1.5 * sc); ctx.lineTo(12 * sc, 2.2 * sc); ctx.lineTo(-11 * sc, 2.8 * sc);
      ctx.lineTo(-12.5 * sc, -1 * sc); ctx.lineTo(-9 * sc, -4.2 * sc); ctx.lineTo(7 * sc, -3.8 * sc);
    } else if (kind === 1) { // Sleek twin-prong Blade-Runner spinner
      ctx.moveTo(12 * sc, 0.4 * sc); ctx.lineTo(5 * sc, -1.6 * sc); ctx.lineTo(10.5 * sc, -2.4 * sc);
      ctx.lineTo(2 * sc, -3.5 * sc); ctx.lineTo(-8 * sc, -2.8 * sc); ctx.lineTo(-10.5 * sc, 1.4 * sc); ctx.lineTo(7 * sc, 2.1 * sc);
    } else if (kind === 2) { // Curved passenger shuttle with lit cabin dots
      ctx.moveTo(11 * sc, 0.8 * sc); ctx.quadraticCurveTo(4 * sc, -4.2 * sc, -9 * sc, -2.8 * sc);
      ctx.lineTo(-10.5 * sc, 1.2 * sc); ctx.quadraticCurveTo(0, 2.6 * sc, 11 * sc, 0.8 * sc);
    } else { // Agile angular courier skiff
      ctx.moveTo(11.5 * sc, 0.2 * sc); ctx.lineTo(-1 * sc, -3.4 * sc); ctx.lineTo(-9.5 * sc, -1.8 * sc);
      ctx.lineTo(-7.5 * sc, 1.9 * sc); ctx.lineTo(6 * sc, 1.8 * sc);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (kind === 0) {
      ctx.fillStyle = "#16223c"; ctx.fillRect(-7.5 * sc, -2.6 * sc, 10 * sc, 2.4 * sc);
      if (Math.sin(t * 6.5 + f.ph) > 0.45) {
        ctx.fillStyle = "#ff4d6d"; ctx.beginPath(); ctx.arc(-4 * sc, -4.4 * sc, Math.max(1.1, 1.5 * sc), 0, Math.PI * 2); ctx.fill();
      }
    } else if (kind === 2) {
      ctx.fillStyle = "rgba(182, 244, 255, 0.85)";
      for (let d = -5; d <= 3; d += 2.6) ctx.fillRect(d * sc, -1.1 * sc, 1.3 * sc, 1.1 * sc);
    } else if (kind === 1) {
      ctx.strokeStyle = "rgba(92, 232, 255, 0.55)";
      ctx.beginPath(); ctx.moveTo(-2 * sc, -2.5 * sc); ctx.lineTo(4.5 * sc, -2.1 * sc); ctx.stroke();
    }
    if (view !== "away") {
      ctx.fillStyle = "#fff1c2";
      ctx.fillRect(8.2 * sc, -0.7 * sc, 1.9 * sc, 1.4 * sc);
    }
    const tailCol = view === "away" ? (f.ph % 2 < 1 ? "#ff5244" : "#ff9b3d") : f.c;
    ctx.fillStyle = tailCol;
    ctx.fillRect(-10.2 * sc, -0.8 * sc, 2.2 * sc, 1.5 * sc);
    if (view === "away" || kind === 0) ctx.fillRect(-10.2 * sc, 1.0 * sc, 1.8 * sc, 1.1 * sc);
  }

  function drawCyberVehicle(ctx, st, f, t, vis) {
    const sc = st.sc * (f.kind === 0 ? 1.18 : f.kind === 3 ? 0.84 : 1.0);
    const bob = Math.sin(t * 2.6 + f.ph) * 1.1 * sc;
    const bank = Math.sin(t * 1.4 + f.ph) * 0.045;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, vis.alpha * st.fogFade));
    ctx.translate(st.sx, st.sy + bob);
    ctx.rotate(st.ang + bank);
    if (Math.cos(st.ang) < 0) ctx.scale(1, -1);
    if (vis.clipMode === "nose") {
      ctx.beginPath(); ctx.rect(-48 * sc, -20 * sc, 48 * sc + vis.clipX * sc, 40 * sc); ctx.clip();
    } else if (vis.clipMode === "tail") {
      ctx.beginPath(); ctx.rect(vis.clipX * sc, -20 * sc, 52 * sc, 40 * sc); ctx.clip();
    }
    if (st.view !== "away") {
      const hlLen = (st.view === "toward" ? 30 : 20) * sc;
      const hg = ctx.createLinearGradient(8 * sc, 0, 8 * sc + hlLen, 1.5 * sc);
      hg.addColorStop(0, st.view === "toward" ? "rgba(255, 232, 168, 0.56)" : "rgba(255, 224, 156, 0.36)");
      hg.addColorStop(1, "rgba(255, 210, 120, 0)");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(8 * sc, -1.3 * sc); ctx.lineTo(8 * sc + hlLen, -5.2 * sc);
      ctx.lineTo(8 * sc + hlLen, 5.8 * sc); ctx.lineTo(8 * sc, 1.6 * sc);
      ctx.closePath(); ctx.fill();
    }
    const trailLen = (st.view === "away" ? 34 : 22) * sc;
    const tailCol = st.view === "away" ? (f.ph % 2 < 1 ? "#ff5244" : "#ff9b3d") : f.c;
    const tg = ctx.createLinearGradient(-8 * sc, 0, -8 * sc - trailLen, 0);
    tg.addColorStop(0, tailCol); tg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.strokeStyle = tg; ctx.lineWidth = Math.max(1.0, (f.kind === 0 ? 2.6 : 1.9) * sc);
    ctx.beginPath(); ctx.moveTo(-8 * sc, 0.3 * sc); ctx.lineTo(-8 * sc - trailLen, 0.3 * sc); ctx.stroke();
    drawVehicleHull(ctx, f.kind, sc, f, t, st.view);
    ctx.restore();
  }

  // (#10) Голова робота-Школы, моргающие металлические веки и раздвижные заслонки рта
  function drawSchoolRobotOverlays(ctx, headImg, scx, scy, t, lift, schHover) {
    const hyOff = -lift * 7;
    if (headImg.complete && headImg.naturalWidth > 0) {
      ctx.save();
      ctx.translate(scx, scy + hyOff);
      ctx.beginPath();
      ctx.moveTo(1195, 275); ctx.lineTo(1210, 252); ctx.lineTo(1244, 228);
      ctx.lineTo(1256, 171); ctx.lineTo(1273, 220); ctx.lineTo(1290, 253);
      ctx.lineTo(1312, 275); ctx.lineTo(1325, 282); ctx.lineTo(1325, 348);
      ctx.lineTo(1195, 348); ctx.closePath(); ctx.clip();
      ctx.drawImage(headImg, 1188, 148, 158, 200);
      ctx.restore();
    }
    const bCyc = t % 4.6;
    let blink = bCyc < 0.19 ? Math.sin((bCyc / 0.19) * Math.PI) : 0;
    if (schHover) {
      const hCyc = t % 2.9;
      if (hCyc < 0.16) blink = Math.max(blink, Math.sin((hCyc / 0.16) * Math.PI));
    }
    if (blink > 0.02) {
      const eyes = [
        [1196, 293, 18, 10],
        [1235, 292, 24, 11],
        [1279, 292, 14, 11],
        [1305, 295, 15, 10],
      ];
      ctx.save();
      eyes.forEach(([ex, ey, ew, eh]) => {
        const x = ex + scx, y = ey + scy + hyOff;
        const topH = eh * 0.56 * blink;
        const botH = eh * 0.50 * blink;
        const mg = ctx.createLinearGradient(x, y, x, y + eh);
        mg.addColorStop(0, "#121726");
        mg.addColorStop(0.5, "#27324d");
        mg.addColorStop(1, "#0d111d");
        ctx.fillStyle = mg;
        ctx.fillRect(x, y, ew, topH);
        ctx.fillRect(x, y + eh - botH, ew, botH);
        ctx.fillStyle = "rgba(120, 152, 210, 0.45)";
        ctx.fillRect(x, y + topH - 1, ew, 1);
      });
      ctx.restore();
    }
    // Заслонки узкого рта: периодически смыкаются и раскрываются (на hover открываются)
    const jCyc = t % 8.4;
    let jawClose = 0;
    if (!schHover) {
      if (jCyc > 5.8 && jCyc < 6.45) jawClose = (jCyc - 5.8) / 0.65;
      else if (jCyc >= 6.45 && jCyc <= 7.55) jawClose = 1;
      else if (jCyc > 7.55 && jCyc < 8.2) jawClose = 1 - (jCyc - 7.55) / 0.65;
    }
    jawClose = jawClose * jawClose * (3 - 2 * jawClose);
    if (jawClose > 0.01) {
      const mx = 1221 + scx, my = 320 + scy + hyOff, mw = 10, mh = 26;
      const wingW = (mw * 0.5 + 2) * jawClose;
      ctx.save();
      ctx.beginPath();
      ctx.rect(mx, my, mw, mh);
      ctx.clip();
      const sg = ctx.createLinearGradient(mx, my, mx, my + mh);
      sg.addColorStop(0, "#131828");
      sg.addColorStop(0.45, "#1f2942");
      sg.addColorStop(1, "#0b0f1b");
      ctx.fillStyle = sg;
      ctx.fillRect(mx, my, wingW, mh);
      ctx.fillRect(mx + mw - wingW, my, wingW, mh);
      ctx.fillStyle = "rgba(95, 130, 185, 0.42)";
      ctx.fillRect(mx + wingW - 2, my, 2, mh);
      ctx.fillRect(mx + mw - wingW, my, 2, mh);
      ctx.restore();
    }
  }

  // Ночные сугробы по заданному профилю карниза с волнообразными гребнями и плавным сходом на краях
  function drawSnowdriftSegment(ctx, pts, heightScale, neonRgb) {
    if (heightScale <= 0.01 || pts.length < 2) return;
    ctx.save();
    const crest = pts.map(([x, y, h]) => [x, y - h * heightScale]);
    ctx.beginPath();
    crest.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    const minY = Math.min(...crest.map((p) => p[1])) - 2;
    const maxY = Math.max(...pts.map((p) => p[1])) + 4;
    const sg = ctx.createLinearGradient(0, minY, 0, maxY);
    sg.addColorStop(0, "#e7f5ff");
    sg.addColorStop(0.55, "#b7d5f0");
    sg.addColorStop(1, "#7aa4d0");
    ctx.fillStyle = sg;
    ctx.fill();
    if (neonRgb) {
      ctx.strokeStyle = `rgba(${neonRgb}, ${(0.24 * heightScale).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  // (#9) Теневой 8-битный жонглёр на крыше переднего плана (3x пиксель-блоки, дверь x=1318..1341)
  function drawFgPixelJuggler(ctx, t, reducedMotion, roofImage, partner = false) {
    const P = 3;
    const DARK = "#090d19";
    const RIM = "#243556";
    const RIM2 = "#334b7a";
    const BALLS = ["#9e743b", "#3a7f9c", "#835394"];
    const spd = reducedMotion ? 0.5 : 1.0;
    const cycle = 38.3;
    const clock = (t * spd) % cycle;
    const cyc = clock < 1 ? clock : clock < 10.1 ? 1 + (clock - 1) * 6.4 / 9.1 : clock < 26.1 ? clock - 2.7 : 23.4 + (clock - 26.1) * 10.9 / 12.2;

    let doorOpen = 0;
    let x = 1329;
    let pose = "hidden";
    let dir = -1;

    if (cyc < 1.0) {
      doorOpen = cyc / 1.0;
    } else if (cyc < 1.7) {
      doorOpen = 1;
      const u = (cyc - 1.0) / 0.7;
      x = 1329 - 13 * u;
      pose = "walk";
    } else if (cyc < 7.4) {
      doorOpen = cyc < 2.5 ? 1 - (cyc - 1.7) / 0.8 : 0;
      const u = (cyc - 1.7) / 5.7;
      x = 1316 - (1316 - 785) * u;
      pose = "walk";
    } else if (cyc < 23.4) {
      x = 785;
      pose = "juggle";
    } else if (cyc < 29.1) {
      dir = 1;
      doorOpen = cyc > 28.3 ? (cyc - 28.3) / 0.8 : 0;
      const u = (cyc - 23.4) / 5.7;
      x = 785 + (1316 - 785) * u;
      pose = "walk";
    } else if (cyc < 29.8) {
      dir = 1;
      doorOpen = 1;
      const u = (cyc - 29.1) / 0.7;
      x = 1316 + 13 * u;
      pose = "walk";
    } else if (cyc < 30.5) {
      doorOpen = 1 - (cyc - 29.8) / 0.7;
    }

    if (partner) x += (1329 - x) * 0.26;
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (!partner && doorOpen > 0.02) {
      const left = 1319, top = 730, width = 23, height = 132;
      const leaf = Math.max(2, width * Math.cos(doorOpen * Math.PI * 0.48));
      ctx.fillStyle = "#19151b";
      ctx.fillRect(left, top, width, height);
      if (roofImage.naturalWidth) {
        ctx.drawImage(roofImage, left, top, width, height, left, top, leaf, height);
      }
      ctx.fillStyle = "#68504a";
      ctx.fillRect(left + leaf - 1, top, 1, height);
    }

    if (pose === "hidden") {
      ctx.restore();
      return;
    }

    const ox = Math.round(x);
    const oy = 840;
    const px = (gx, gy, w, h, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(ox + gx * P, oy + gy * P, w * P, h * P);
    };

    if (pose === "walk") {
      const f = Math.floor(t * spd * 9) % 6;
      const bob = (f === 1 || f === 4) ? -1 : 0;
      const strides = [[-3, 2], [-2, 1], [0, 0], [3, -2], [2, -1], [0, 0]];
      const [lLeg, rLeg] = strides[f];
      const armSw = [-2, -1, 0, 2, 1, 0][f];
      // Голова + капюшон/шапка
      px(-2, -22 + bob, 5, 5, DARK);
      px(-2, -22 + bob, 4, 1, RIM2);
      px(dir < 0 ? -3 : 2, -21 + bob, 1, 2, RIM);
      // Торс
      px(-3, -17 + bob, 6, 8, DARK);
      px(dir < 0 ? 2 : -3, -17 + bob, 1, 7, RIM);
      px(-2, -17 + bob, 4, 1, RIM);
      // Руки
      px(armSw * dir - 1, -15 + bob, 2, 5, DARK);
      px(-armSw * dir, -15 + bob, 2, 5, DARK);
      // Ноги (6-кадровый шаг)
      px(lLeg - 1, -9 + bob, 2, 9 - bob, DARK);
      px(rLeg, -9 + bob, 2, 9 - bob, DARK);
      px(lLeg - 1, -1, 3, 1, RIM);
      px(rLeg, -1, 3, 1, RIM);
    } else {
      // Жонглёр лицом к городу: стойка + каскад из 3 пиксельных шаров
      const jt = (cyc - 7.4) * 0.65 + (partner ? 0.5 : 0);
      const lDip = Math.round(Math.sin(jt * Math.PI * 2) * 1.5);
      const rDip = Math.round(Math.sin((jt + 0.5) * Math.PI * 2) * 1.5);
      // Капюшон/голова чуть приподняты (смотрит вверх на шары)
      px(-2, -23, 5, 5, DARK);
      px(-2, -23, 5, 1, RIM2);
      px(-3, -20, 1, 2, RIM);
      px(3, -20, 1, 2, RIM);
      // Плечи и куртка
      px(-4, -18, 8, 9, DARK);
      px(-4, -18, 8, 1, RIM);
      px(-4, -17, 1, 7, RIM);
      px(3, -17, 1, 7, RIM);
      // Ноги на ширине плеч
      px(-3, -9, 2, 9, DARK);
      px(1, -9, 2, 9, DARK);
      px(-4, -1, 3, 1, RIM);
      px(1, -1, 3, 1, RIM);
      // Предплечья и кисти в фазе бросков
      px(-7, -14 + lDip, 3, 3, DARK);
      px(-8 - Math.round(Math.cos(jt * 2 * Math.PI) * 2), -13 + lDip, 2, 2, RIM);
      px(4, -14 + rDip, 3, 3, DARK);
      px(6 + Math.round(Math.cos(jt * 2 * Math.PI) * 2), -13 + rDip, 2, 2, RIM);
      // 3 пиксельных шара по параболе каскада
      const handX = 7 * P;
      const handY = oy - 14 * P;
      for (let i = 0; i < 3; i++) {
        const bCyc = (jt + i / 3) % 1;
        const toR = bCyc < 0.5;
        const u = toR ? bCyc * 2 : (bCyc - 0.5) * 2;
        const s = toR ? -1 + 2 * u : 1 - 2 * u;
        const reach = (partner ? -1 : 1) * (1329 - 785) * 0.26;
        const bx = ox + Math.round((s * handX + reach * (toR ? u : 1 - u)) / P) * P;
        const arc = 4 * u * (1 - u) * (17 * P);
        const by = Math.round((handY - arc) / P) * P;
        ctx.fillStyle = DARK;
        ctx.fillRect(bx - P, by - P, P * 3, P * 3);
        ctx.fillStyle = BALLS[i];
        ctx.fillRect(bx - P, by - P, P * 2, P * 2);
        ctx.fillStyle = RIM2;
        ctx.fillRect(bx - P, by - P, P, P);
      }
    }
    ctx.restore();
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
      <img class="city-base-img" src="./city/city_akira_base.webp?v=247" alt="Джагл-Сити" draggable="false">
      <canvas class="city-depth-canvas" width="${W}" height="${H}"></canvas>
      <div class="city-news-wrap" id="cityNewsWrap">
        <video class="city-ball-ad" muted autoplay loop playsinline aria-label="Реклама мячей для жонглирования" src="./city/ball_promo.mp4"></video>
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
          <img class="city-baron-sprite" src="./city/baron_roman.webp?v=247" alt="Барон Мюнхгаузер" draggable="false">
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
        <img class="city-fg-roof" src="./city/fg_roof.webp?v=247" alt="" draggable="false">
        <canvas class="city-fg-canvas" width="${W}" height="${H}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;image-rendering:pixelated;"></canvas>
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
    const roofImage = stage.querySelector(".city-fg-roof");
    const actor = stage.querySelector("#cityBaronActor");
    const fgCanvas = stage.querySelector(".city-fg-canvas");
    const fgCtx = fgCanvas.getContext("2d");
    const hitSvg = stage.querySelector(".city-hit-svg");
    const hoverTip = stage.querySelector("#cityHoverTip");
    const clubBadge = document.getElementById("cityClubBadge");

    const depthRenderer = createDepthRenderer(
      depthCanvas,
      "./city/city_akira_base.webp?v=247",
      "./city/city_depth.webp?v=247",
    );
    const sceneDepthAt = createDepthSampler("./city/city_depth.webp?v=247");
    const schoolHeadImg = new Image();
    schoolHeadImg.src = "./city/school_robot_head.webp?v=247";
    const storeMarqueeCanvas = document.createElement("canvas");
    storeMarqueeCanvas.width = 480;
    storeMarqueeCanvas.height = 44;
    const a1612SignCanvas = document.createElement("canvas");
    a1612SignCanvas.width = 240;
    a1612SignCanvas.height = 56;

    const newsMeta = BUILDINGS.find((b) => b.id === "news_tower");
    let hoveredId = null;
    let active = true;
    let winterMode = localStorage.getItem("juggle_city_winter") !== "0";
    let pointerX = 0;
    let pointerY = 0;
    let smoothX = 0;
    let smoothY = 0;
    let schoolLift = 0;
    const makeDrift = (depth, points) => ({depth, points: points.map(([x, y]) => [x, y, 0])});
    const drifts = [
      makeDrift(0.78, [[132,423],[172,429],[204,431],[252,427],[298,424],[366,423]]),
      makeDrift(0.60, [[428,193],[453,187],[489,177],[535,183],[586,189],[633,196]]),
      makeDrift(1.42, [[0,654],[63,654],[125,655],[190,655],[249,656],[300,651],[340,648]]),
      makeDrift(1.42, [[450,803],[580,803],[706,803],[837,803],[960,803],[1064,803]]),
      makeDrift(1.42, [[1396,676],[1438,676],[1480,676],[1525,677]])
    ];
    const ripples = [];
    stage.classList.toggle("city-winter", winterMode);
    stage.classList.toggle("city-reduced-motion", reducedMotion);
    stageRefs.add(stage);

    function layoutOverlays() {
      const sw = stage.offsetWidth;
      const sh = stage.offsetHeight;
      if (!sw || !sh) return;
      const adQuad = [[468,691],[588,660],[588,743],[468,782]];
      stage.querySelector(".city-ball-ad").style.transform = quadMatrix3d(320, 220, adQuad.map(([x,y]) => [x * sw / W, y * sh / H]));
      const dst = NEWS_QUAD.map(([x, y]) => [x * (sw / W), y * (sh / H)]);
      newsScreen.style.transform = quadMatrix3d(200, 200, dst);
      const r = stage.getBoundingClientRect();
      if (clubBadge) clubBadge.hidden = true;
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
        if (hoverTip) hoverTip.classList.remove("show");
        window.JuggleCityAudio?.setBaronHover(isBaron);
        window.JuggleCityAudio?.setBuildingFogHover?.(!isBaron);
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
          window.JuggleCityAudio?.setBuildingFogHover?.(false);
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
    const flyers = [
      // 0: Left-to-Canyon Descent (Away)
      { cor: 0, u: 0.08, spd: 0.048, laneOff: -6, kind: 0, ph: 0.4, c: "#ff4e6a" },
      { cor: 0, u: 0.39, spd: 0.056, laneOff: 7, kind: 1, ph: 1.7, c: "#ff7b4a" },
      { cor: 0, u: 0.72, spd: 0.044, laneOff: -3, kind: 2, ph: 3.1, c: "#ff4e6a" },
      // 1: Canyon-to-Right-Arch Ascent (Toward)
      { cor: 1, u: 0.14, spd: 0.046, laneOff: 6, kind: 1, ph: 0.9, c: "#3de8ff" },
      { cor: 1, u: 0.51, spd: 0.054, laneOff: -7, kind: 2, ph: 2.3, c: "#3de8ff" },
      { cor: 1, u: 0.84, spd: 0.050, laneOff: 4, kind: 3, ph: 4.1, c: "#ff5cf0" },
      // 2 & 3: High Diagonal Skyway (L->R & R->L)
      { cor: 2, u: 0.16, spd: 0.042, laneOff: -5, kind: 0, ph: 1.2, c: "#ff4e6a" },
      { cor: 2, u: 0.61, spd: 0.052, laneOff: 6, kind: 3, ph: 2.8, c: "#3de8ff" },
      { cor: 3, u: 0.24, spd: 0.045, laneOff: 5, kind: 2, ph: 3.6, c: "#3de8ff" },
      { cor: 3, u: 0.73, spd: 0.055, laneOff: -5, kind: 1, ph: 5.0, c: "#ff4e6a" },
      // 4 & 5: Deep Canyon Mist Cruisers
      { cor: 4, u: 0.22, spd: 0.036, laneOff: 0, kind: 2, ph: 0.6, c: "#3de8ff" },
      { cor: 4, u: 0.68, spd: 0.032, laneOff: 5, kind: 0, ph: 2.5, c: "#ff6b52" },
      { cor: 5, u: 0.35, spd: 0.034, laneOff: -4, kind: 3, ph: 4.4, c: "#3de8ff" },
      { cor: 5, u: 0.81, spd: 0.038, laneOff: 3, kind: 1, ph: 5.7, c: "#ff4e6a" },
    ];

    function pointVisAt(px, py, zDepth, cdx, cdy) {
      if (pointInPoly(px - cdx, py - cdy, CLUB_POLY)) return 0;
      const sd0 = sceneDepthAt(px, py);
      const [ox, oy] = shiftAt(sd0);
      const sd = sceneDepthAt(px - ox, py - oy);
      const diff = sd - zDepth;
      if (diff <= 0.012) return 1;
      if (diff >= 0.055) return 0;
      return 1 - (diff - 0.012) / 0.043;
    }

    function calcVehicleVis(sx, sy, ang, sc, zDepth, cdx, cdy) {
      const halfLen = 9.5 * sc;
      const ux = Math.cos(ang) * halfLen, uy = Math.sin(ang) * halfLen;
      const vN = pointVisAt(sx + ux, sy + uy, zDepth, cdx, cdy);
      const vC = pointVisAt(sx, sy, zDepth, cdx, cdy);
      const vT = pointVisAt(sx - ux, sy - uy, zDepth, cdx, cdy);
      const alpha = vN * 0.30 + vC * 0.45 + vT * 0.25;
      if (alpha <= 0.02) return null;
      let clipMode = null, clipX = 0;
      if (vN < 0.08 && vT > 0.25) {
        clipMode = "nose";
        clipX = vC > 0.35 ? 3.5 : -2.0;
      } else if (vT < 0.08 && vN > 0.25) {
        clipMode = "tail";
        clipX = vC > 0.35 ? -3.5 : 2.0;
      }
      return { alpha: Math.min(1, alpha * 1.18), clipMode, clipX };
    }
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

    // 3-слойный 2.5D хаотичный снегопад (до ~320 снежинок при 200%, мягкий vy=22..56 px/s)
    const snowLayers = [
      { count: 72, d: 0.20, rMin: 0.9, rMax: 1.7, vyMin: 22, vyMax: 32, vx: -5, sway: 13, alpha: 0.50, glow: false },
      { count: 58, d: 0.66, rMin: 1.8, rMax: 3.0, vyMin: 30, vyMax: 44, vx: -9, sway: 21, alpha: 0.72, glow: false },
      { count: 30, d: 1.44, rMin: 3.0, rMax: 4.8, vyMin: 38, vyMax: 56, vx: -14, sway: 29, alpha: 0.85, glow: true },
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
          li,
          x: f1 * W,
          y: f2 * H,
          r: L.rMin + f3 * (L.rMax - L.rMin),
          vy: L.vyMin + f1 * (L.vyMax - L.vyMin),
          vx: L.vx + (f2 - 0.5) * 14,
          sway: L.sway * (0.6 + f3 * 0.7),
          sp: 0.65 + f2 * 1.15,
          sp2: 1.35 + f3 * 1.45,
          ph: f1 * Math.PI * 2,
          ph2: f3 * Math.PI * 2,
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
      const beat = window.JuggleCityAudio?.getBeatEnergy();
      if (beat) {
        const kick = beat.pulse * motionScale;
        actor.style.transform = `translateY(${-2 * kick}%) rotate(${3 * beat.beatFlip * kick}deg) scale(${1 + kick * 0.055}, ${1 - kick * 0.075})`;
      }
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
      const [cdx, cdy] = shiftAt(0.13);
      const flyerDrawList = [];
      flyers.forEach((f) => {
        f.u = (f.u + f.spd * dt * (reducedMotion ? 0.25 : 1.0)) % 1;
        const st = evalSkyCorridor(SKY_CORRIDORS[f.cor], f.u, f.laneOff);
        const [fx, fy] = shiftAt(st.zDepth);
        st.sx = st.x + fx;
        st.sy = st.y + fy;
        const vis = calcVehicleVis(st.sx, st.sy, st.ang, st.sc, st.zDepth, cdx, cdy);
        if (vis) flyerDrawList.push({ f, st, vis });
      });
      flyerDrawList.sort((a, b) => a.st.zDepth - b.st.zDepth);
      flyerDrawList.forEach(({ f, st, vis }) => drawCyberVehicle(ctx, st, f, t, vis));

      // 2. Мелкие мерцающие огоньки окон на 2-м и 3-м слоях небоскрёбов
      microWins.forEach((w) => {
        const [wx, wy] = shiftAt(w.d);
        const on = 0.16 + 0.72 * (0.5 + 0.5 * Math.sin(t * w.sp + w.ph));
        ctx.globalAlpha = on;
        ctx.fillStyle = w.c;
        ctx.fillRect(w.x + wx, w.y + wy, 2.6, 3.8);
      });
      ctx.globalAlpha = 1;

      // 3. Огромная дальняя Башня-Булава: мягкий луч (без крутящихся шаров в ∞)
      const clubHover = hoveredId === "club_tower" ? 1 : 0;
      drawBeam(ctx, 804 + cdx, 265 + cdy, 804 + cdx, 12 + cdy, "rgba(255, 195, 92, A)", 0.10 + clubHover * 0.14);

      // 4. Спокойные лабораторные био-искры (0.30×) по геометрии обеих спиралей ДНК + перекладины
      const [ddx, ddy] = shiftAt(0.41);
      const dnaHover = hoveredId === "dna_lab" ? 1 : 0;
      const rungEnd = Math.min(DNA_A.length, DNA_B.length) - 1;
      for (let r = 1; r < rungEnd; r++) {
        const pulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.35 - r * 0.7));
        ctx.strokeStyle = `rgba(110, 238, 255, ${((0.28 + dnaHover * 0.35) * pulse).toFixed(2)})`;
        ctx.lineWidth = 2.2 + dnaHover;
        ctx.beginPath();
        ctx.moveTo(DNA_A[r][0] + ddx, DNA_A[r][1] + ddy);
        ctx.lineTo(DNA_B[r][0] + ddx, DNA_B[r][1] + ddy);
        ctx.stroke();
      }
      for (let i = 0; i < 10; i++) {
        const u = (t * 0.066 + i / 10) % 1;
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

      // 5. Школа: лучи куполов, неон ШКОЛА/学, подъём головы робота, моргание век и заслонки рта
      const [scx, scy] = shiftAt(0.54);
      const schHover = hoveredId === "school_tower" ? 1 : 0;
      schoolLift += ((schHover ? 1 : 0) - schoolLift) * Math.min(1, dt * 8);
      SCHOOL_DOMES.forEach(([x, y], i) => {
        const p = 0.08 + 0.05 * Math.sin(t * 2.1 + i) + schHover * 0.14;
        drawBeam(ctx, x + scx, y + scy, x + scx, y - 95 + scy, "rgba(255, 198, 112, A)", p);
      });
      drawNeonSignGlow(ctx, 1158 + scx, 355 + scy, 174, 83, "255, 95, 200", t, 2.1, schHover);
      drawNeonSignGlow(ctx, 1340 + scx, 355 + scy, 52, 83, "255, 110, 215", t, 5.3, schHover);
      drawSchoolRobotOverlays(ctx, schoolHeadImg, scx, scy, t, schoolLift, schHover);

      // 6. NEWS: неон 消息 + табло A1612; STORE: бегущая строка и 3D-каскад из 3 шаров
      const newsHover = hoveredId === "news_tower" ? 1 : 0;
      drawNeonSignGlow(ctx, 548 + ndx, 415 + ndy, 94, 65, "72, 235, 255", t, 8.7, newsHover);
      drawA1612Sign(ctx, a1612SignCanvas, ndx, ndy, t);

      const [stx, sty] = shiftAt(0.78);
      const storeHover = hoveredId === "store_tower" ? 1 : 0;
      for (const [x, y] of [[333,421],[344,421],[575,186]]) {
        const [dx, dy] = x < 400 ? [stx, sty] : [ndx, ndy];
        ctx.fillStyle = "#141b2b";
        ctx.beginPath();
        ctx.arc(x + dx, y + dy - 7, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(x + dx - 1.5, y + dy - 5, 3, 5);
      }
      drawStoreMarquee(ctx, storeMarqueeCanvas, stx, sty, t, storeHover);
      drawStoreCascade3D(ctx, 188 + stx, 376 + sty, t, storeHover);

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

      // 8. Барон: аддитивный золото-маджентовый пульс на вывеске «ШОУ» / «Барона Мюнхгаузера» + лампочки и танец
      const baronHover = hoveredId === "baron_monument" ? 1 : 0;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const showPulse = (0.16 + baronHover * 0.26) * (0.65 + 0.35 * Math.sin(t * (3.4 + baronHover * 5.2)));
      const sg = ctx.createRadialGradient(975 + bdx, 597 + bdy, 4, 975 + bdx, 597 + bdy, 58);
      sg.addColorStop(0, `rgba(255, 212, 102, ${showPulse.toFixed(3)})`);
      sg.addColorStop(0.55, `rgba(255, 110, 210, ${(showPulse * 0.45).toFixed(3)})`);
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(920 + bdx, 570 + bdy, 112, 56);
      const subPulse = (0.12 + baronHover * 0.24) * (0.62 + 0.38 * Math.sin(t * (2.9 + baronHover * 4.6) + 1.4));
      const bg2 = ctx.createRadialGradient(987 + bdx, 637 + bdy, 4, 987 + bdx, 637 + bdy, 50);
      bg2.addColorStop(0, `rgba(255, 96, 224, ${subPulse.toFixed(3)})`);
      bg2.addColorStop(0.55, `rgba(255, 196, 92, ${(subPulse * 0.5).toFixed(3)})`);
      bg2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bg2;
      ctx.fillRect(940 + bdx, 616 + bdy, 96, 44);
      ctx.restore();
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

      // 10. Сугробы, хаотичный 3-слойный 2.5D снегопад + жонглёр на крыше переднего плана (#9)
      const wInt = weatherIntensity;
      fgCtx.clearRect(0, 0, W, H);
      fgCtx.save();
      for (const drift of drifts) {
        const front = drift.depth === 1.42;
        const surface = front ? fgCtx : ctx;
        const [dx, dy] = front ? [0, 0] : shiftAt(drift.depth);
        if (!winterMode) for (const point of drift.points) point[2] = Math.max(0, point[2] - dt * 2);
        if (drift.points.some(p => p[2] > 0)) {
          surface.save();
          surface.translate(dx, dy);
          drawSnowdriftSegment(surface, drift.points, 1, null);
          surface.restore();
        }
      }
      drawFgPixelJuggler(fgCtx, t, reducedMotion, roofImage);
      drawFgPixelJuggler(fgCtx, t, reducedMotion, roofImage, true);
      if (roofImage.naturalWidth) {
        fgCtx.drawImage(roofImage, 1210, 835, 170, 8, 1210, 835, 170, 8);
        fgCtx.drawImage(roofImage, 1210, 866, 170, 7, 1210, 866, 170, 7);
      }

      if (winterMode) {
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
          const snowSpeedScale = reducedMotion ? 0.35 : 1.0;
          const snowAlphaScale = Math.min(1.20, 0.45 + 0.45 * wInt);
          const swayScale = reducedMotion ? 0.25 : 1.0;
          const globalWind = Math.sin(t * 0.23) * 14 + Math.cos(t * 0.41 + 1.1) * 9;
          fgCtx.imageSmoothingEnabled = true;
          snowFlakes.forEach((f) => {
            if (f.threshold >= wInt) return;
            const eddyX = Math.sin(t * f.sp + f.ph) * f.sway + Math.cos(t * f.sp2 + f.ph2) * (f.sway * 0.55);
            const prevY = f.y;
            const eddyY = Math.sin(t * f.sp2 * 0.8 + f.ph) * 4.5;
            f.y += Math.max(10, f.vy + eddyY * swayScale) * dt * snowSpeedScale;
            f.x += (f.vx + (globalWind + eddyX) * swayScale) * dt * snowSpeedScale;
            if (f.y > H + 14) { f.y = -12; f.x = (f.x + W) % W; }
            if (f.x < -20) f.x += W + 40;
            if (f.x > W + 20) f.x -= W + 40;
            const [sx, sy] = shiftAt(f.d);
            const targetCtx = f.li === 2 ? fgCtx : ctx;
            const x = f.li === 2 ? f.x + sx - fdx : f.x + sx;
            const y = f.li === 2 ? f.y + sy - fdy : f.y + sy;
            for (const drift of drifts) {
              const front = drift.depth === 1.42;
              if (front !== (f.li === 2)) continue;
              const [dx, dy] = front ? [0, 0] : shiftAt(drift.depth);
              const localX = x - dx;
              const right = drift.points.findIndex(p => p[0] >= localX);
              if (right <= 0) continue;
              const a = drift.points[right - 1], b = drift.points[right];
              const u = (localX - a[0]) / (b[0] - a[0]);
              const top = dy + (a[1] - a[2]) * (1 - u) + (b[1] - b[2]) * u;
              if (y + f.r >= top && y + f.r - (f.y - prevY) <= top) {
                a[2] = Math.min(15, a[2] + f.r * 0.8 * (1 - u));
                b[2] = Math.min(15, b[2] + f.r * 0.8 * u);
                f.y = -12;
                f.x = Math.random() * W;
                return;
              }
            }
            targetCtx.globalAlpha = Math.min(1, f.alpha * snowAlphaScale);
            if (f.glow) {
              const sg = targetCtx.createRadialGradient(x, y, 0.4, x, y, f.r * 2.1);
              sg.addColorStop(0, "rgba(255, 255, 255, 0.95)");
              sg.addColorStop(0.48, "rgba(210, 238, 255, 0.55)");
              sg.addColorStop(1, "rgba(180, 225, 255, 0)");
              targetCtx.fillStyle = sg;
              targetCtx.beginPath(); targetCtx.arc(x, y, f.r * 2.1, 0, Math.PI * 2); targetCtx.fill();
            } else {
              targetCtx.fillStyle = "#eaf6ff";
              targetCtx.beginPath(); targetCtx.arc(x, y, f.r, 0, Math.PI * 2); targetCtx.fill();
            }
          });
        }
        ctx.globalAlpha = 1;
      }
      fgCtx.restore();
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
          window.JuggleCityAudio?.setBuildingFogHover?.(false);
        }
        if (clubBadge) clubBadge.hidden = true;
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
