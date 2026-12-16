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
      statusLabel: "ДЕМО · Нейроку Лаб",
      color: "#47d7ff",
      tip: [1078, 184],
      desc: "ДЕМО-витрина Нейроку Лаб (без тяжёлых вычислений): видео-примеры с 3D-Нео, упражнения 9 ступеней и когнитивные тесты.",
      path: "M1016 196 C1016 187 1076 187 1105 224 L1142 218 Q1156 220 1144 227 L1117 236 C1159 299 1101 325 1073 350 Q1101 375 1143 398 L1143 405 Q1090 380 1064 358 C1039 386 1030 418 1052 449 L1041 450 L1040 474 C995 442 998 390 1046 343 C1013 301 1044 252 1087 233 C1068 211 1038 204 1016 199 Z M1095 242 C1050 260 1034 303 1054 335 C1087 305 1117 285 1095 242 Z",
    },
    {
      id: "school_tower",
      depth: 0.54,
      icon: "🎓",
      name: "Школа жонглирования",
      statusLabel: "Открыто · Фингер-Фитнес",
      color: "#ff6eb4",
      tip: [1256, 174],
      desc: "Школа жонглирования «Джагл»: интерактивный тренажёр «Фингер-Фитнес» (11 разделов Грега Ирвина, 60 FPS, метроном) и учебные модули.",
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
      statusLabel: "Клик · Танец и музыка",
      color: "#ffd166",
      tip: [990, 336],
      desc: "Памятник Барону Мюнхгаузеру! Нажмите на Барона — включится зажигательный танец с музыкой (повторный клик — стоп).",
      hitPath: "M916 346 L1066 346 L1066 586 L1108 778 L1116 898 L866 898 L874 778 L914 588 Z",
      path: "M914 592 Q990 568 1068 592 Q1074 606 1054 636 Q1034 668 1018 682 Q1064 730 1102 786 Q1124 832 1126 898 L856 898 Q858 832 880 786 Q918 730 962 682 Q946 668 926 636 Q906 606 914 592 Z",
    },
  ];

  // Точные 4 угла LED-экрана NEWS и уличного розового монитора на city_akira_base.webp (1600×900)
  const NEWS_QUAD = [[481, 232], [640, 244], [623, 405], [462, 415]];
  const BALL_QUAD = [[469, 690], [588, 660], [588, 745], [469, 781]];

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
    const fsSrc = `precision highp float;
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

  // Плотный классический голографический каскад (восьмёрка с нижним черпаком) из 3 мячей LIM G прямо над крышей МАГАЗИН
  function drawStoreCascade3D(ctx, cx, handY, t, boost) {
    const R = 30;
    const xout = 1.25 * R;
    const xin = 0.25 * R;
    const harc = 1.45 * R;
    const scoop = 0.42 * R;
    const dwell = 0.42;
    const podiumY = handY + 48; // база плашки LIM G прямо над парапетом крыши (y = 418)

    // Световой конус голографического проектора снизу от плашки LIM G вверх к мячам
    ctx.save();
    const cone = ctx.createLinearGradient(cx, podiumY - 6, cx, handY - harc - 26);
    cone.addColorStop(0, `rgba(74, 240, 255, ${(0.28 + boost * 0.14).toFixed(2)})`);
    cone.addColorStop(0.45, `rgba(74, 240, 255, ${(0.11 + boost * 0.08).toFixed(2)})`);
    cone.addColorStop(1, "rgba(74, 240, 255, 0)");
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(cx - 64, podiumY - 4);
    ctx.lineTo(cx + 64, podiumY - 4);
    ctx.lineTo(cx + 86, handY - harc - 26);
    ctx.lineTo(cx - 86, handY - harc - 26);
    ctx.closePath();
    ctx.fill();

    // Голографический подиум LIM G на парапете крыши
    const pool = ctx.createRadialGradient(cx, podiumY, 6, cx, podiumY, 82);
    pool.addColorStop(0, `rgba(72, 236, 255, ${(0.38 + boost * 0.18).toFixed(2)})`);
    pool.addColorStop(0.55, `rgba(255, 206, 102, ${(0.18 + boost * 0.12).toFixed(2)})`);
    pool.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(cx, podiumY, 78, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(11, 18, 34, 0.90)";
    ctx.strokeStyle = `rgba(98, 238, 255, ${(0.72 + boost * 0.24).toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - 64, podiumY - 9, 128, 17, 5);
    ctx.fill();
    ctx.stroke();
    ctx.font = "900 11px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffe08a";
    ctx.shadowColor = "rgba(255, 198, 72, 0.85)";
    ctx.shadowBlur = 6 + boost * 4;
    ctx.fillText("LIM G", cx, podiumY);
    ctx.restore();

    const specs = [
      { dark: "#7f1734", seam: "#e8dfd2" }, // белая + бордовая кожа
      { dark: "#0f6b4a", seam: "#e8dfd2" }, // белая + изумрудная кожа
      { dark: "#191e2b", seam: "#d8d0c4" }, // белая + чёрная кожа
    ];
    const balls = specs.map((sp, i) => {
      const phi = (t * 0.05 + i / 3) % 1;
      const sgn = phi < 0.5 ? 1 : -1;
      const loc = (phi < 0.5 ? phi : phi - 0.5) * 2;
      let bx, by, bz, spin;
      if (loc < dwell) {
        const ang = (loc / dwell) * Math.PI;
        bx = cx - sgn * (0.5 * (xout + xin) + 0.5 * (xout - xin) * Math.cos(ang));
        by = handY + Math.sin(ang) * scoop;
        bz = -sgn * 0.28;
        spin = t * 0.23 * sgn + i * 2.1;
      } else {
        const u = (loc - dwell) / (1 - dwell);
        bx = cx + (-sgn * xin + sgn * (xin + xout) * u);
        by = handY - 4 * harc * u * (1 - u);
        bz = sgn * Math.sin(u * Math.PI) * 0.28;
        spin = t * 0.29 * sgn + i * 2.1;
      }
      return { x: bx, y: by, z: bz, rot: spin, dark: sp.dark, seam: sp.seam };
    }).sort((a, b) => a.z - b.z);

    for (const ball of balls) {
      const sc = 1 + ball.z * 0.09;
      const rBall = R * sc;
      // Мягкая неоновая аура голограммы вокруг шара
      const halo = ctx.createRadialGradient(ball.x, ball.y, rBall * 0.65, ball.x, ball.y, rBall * 1.48);
      halo.addColorStop(0, `rgba(82, 244, 255, ${(0.24 + boost * 0.14).toFixed(2)})`);
      halo.addColorStop(1, "rgba(82, 244, 255, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, rBall * 1.48, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.globalAlpha = 0.86;
      ctx.translate(ball.x, ball.y);
      ctx.beginPath();
      ctx.arc(0, 0, rBall, 0, Math.PI * 2);
      ctx.clip();

      ctx.save();
      ctx.rotate(ball.rot);
      ctx.fillStyle = "#f4f0e6";
      ctx.fillRect(-rBall - 2, -rBall - 2, rBall * 2 + 4, rBall * 2 + 4);
      ctx.fillStyle = ball.dark;
      ctx.beginPath();
      ctx.moveTo(0, -rBall - 1);
      ctx.bezierCurveTo(rBall * 0.72, -rBall * 0.44, -rBall * 0.72, rBall * 0.44, 0, rBall + 1);
      ctx.arc(0, 0, rBall + 2, Math.PI * 0.5, -Math.PI * 0.5, true);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ball.seam;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([2.4, 1.8]);
      ctx.beginPath();
      ctx.moveTo(0, -rBall);
      ctx.bezierCurveTo(rBall * 0.72, -rBall * 0.44, -rBall * 0.72, rBall * 0.44, 0, rBall);
      ctx.stroke();
      ctx.setLineDash([]);
      // Фирменная золотая спираль LIM G
      ctx.strokeStyle = "#f6c95e";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let s = 0; s <= 26; s++) {
        const ang = (s / 26) * Math.PI * 3.4;
        const sr = 1.0 + (s / 26) * (rBall * 0.34);
        const sx = rBall * 0.34 + Math.cos(ang) * sr;
        const sy = -rBall * 0.08 + Math.sin(ang) * sr;
        if (s === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      ctx.restore();

      // Тонкие горизонтальные голографические сканлайны поверх сферы
      ctx.fillStyle = "rgba(110, 248, 255, 0.17)";
      for (let sy = -rBall; sy <= rBall; sy += 3) {
        ctx.fillRect(-rBall, sy, rBall * 2, 1);
      }
      const shade = ctx.createRadialGradient(-rBall * 0.34, -rBall * 0.36, rBall * 0.12, 0, 0, rBall);
      shade.addColorStop(0, "rgba(255,255,255,0.38)");
      shade.addColorStop(0.55, "rgba(120,245,255,0.06)");
      shade.addColorStop(1, "rgba(6, 18, 36, 0.44)");
      ctx.fillStyle = shade;
      ctx.fillRect(-rBall, -rBall, rBall * 2, rBall * 2);
      ctx.restore();

      // Неоновый бирюзово-голубой контур голограммы
      ctx.save();
      ctx.strokeStyle = `rgba(104, 244, 255, ${(0.72 + boost * 0.22).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.shadowColor = "rgba(72, 238, 255, 0.85)";
      ctx.shadowBlur = 7 + boost * 4;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, rBall - 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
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

  // (#7) 3D-перспективные воздушные магистрали и 4 типа киберпанк-машин с глубинной окклюзией (1/Z прогрессия)
  const SKY_CORRIDORS = [
    { // 0: Left-to-Canyon Descent (Away) -> VP~(765, 505)
      p0: [44, 122], p1: [310, 210], p2: [575, 345], p3: [754, 496],
      sc0: 1.68, sc1: 0.18, d0: 0.42, d1: 0.22, view: "away", hazeMax: 1.0, fadeIn: 0.06, fadeOut: 0.16,
    },
    { // 1: Canyon-to-Right-Arch Ascent (Toward)
      p0: [856, 492], p1: [1065, 345], p2: [1310, 212], p3: [1558, 124],
      sc0: 0.18, sc1: 1.65, d0: 0.22, d1: 0.42, view: "toward", hazeMax: 1.0, fadeIn: 0.16, fadeOut: 0.06,
    },
    { // 2: High Diagonal Skyway (L->R)
      p0: [80, 130], p1: [540, 174], p2: [1040, 224], p3: [1520, 272],
      sc0: 0.72, sc1: 0.22, d0: 0.30, d1: 0.17, view: "side", hazeMax: 0.94, fadeIn: 0.06, fadeOut: 0.08,
    },
    { // 3: High Diagonal Skyway (R->L)
      p0: [1520, 140], p1: [1050, 178], p2: [560, 222], p3: [80, 264],
      sc0: 0.22, sc1: 0.70, d0: 0.17, d1: 0.30, view: "side", hazeMax: 0.94, fadeIn: 0.08, fadeOut: 0.06,
    },
    { // 4: Deep Canyon Mist Cruisers (L->R)
      p0: [670, 512], p1: [750, 565], p2: [840, 595], p3: [915, 535],
      sc0: 0.16, sc1: 0.29, d0: 0.18, d1: 0.23, view: "side", hazeMax: 0.68, fadeIn: 0.14, fadeOut: 0.14,
    },
    { // 5: Deep Canyon Mist Cruisers (R->L)
      p0: [912, 505], p1: [835, 540], p2: [755, 575], p3: [672, 545],
      sc0: 0.27, sc1: 0.15, d0: 0.22, d1: 0.17, view: "side", hazeMax: 0.66, fadeIn: 0.14, fadeOut: 0.14,
    },
  ];

  function evalSkyCorridor(cor, u, laneOff) {
    const z0 = 1 / cor.sc0, z1 = 1 / cor.sc1;
    const zCurr = z0 + (z1 - z0) * u;
    const zScale = 1 / zCurr;
    const perspS = Math.abs(cor.sc1 - cor.sc0) > 1e-4 ? (zScale - cor.sc0) / (cor.sc1 - cor.sc0) : u;
    const s = Math.max(0, Math.min(1, 0.52 * u + 0.48 * perspS));
    const inv = 1 - s;
    const [p0, p1, p2, p3] = [cor.p0, cor.p1, cor.p2, cor.p3];
    const bx = inv * inv * inv * p0[0] + 3 * inv * inv * s * p1[0] + 3 * inv * s * s * p2[0] + s * s * s * p3[0];
    const by = inv * inv * inv * p0[1] + 3 * inv * inv * s * p1[1] + 3 * inv * s * s * p2[1] + s * s * s * p3[1];
    const dx = 3 * inv * inv * (p1[0] - p0[0]) + 6 * inv * s * (p2[0] - p1[0]) + 3 * s * s * (p3[0] - p2[0]);
    const dy = 3 * inv * inv * (p1[1] - p0[1]) + 6 * inv * s * (p2[1] - p1[1]) + 3 * s * s * (p3[1] - p2[1]);
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const x = bx + nx * laneOff * Math.min(1.35, zScale);
    const y = by + ny * laneOff * Math.min(1.35, zScale);
    const scT = Math.max(0, Math.min(1, (zScale - Math.min(cor.sc0, cor.sc1)) / (Math.abs(cor.sc1 - cor.sc0) || 1)));
    const zDepth = cor.sc1 >= cor.sc0 ? cor.d0 + (cor.d1 - cor.d0) * scT : cor.d1 + (cor.d0 - cor.d1) * scT;
    const inFade = u < cor.fadeIn ? u / cor.fadeIn : 1;
    const outFade = u > (1 - cor.fadeOut) ? (1 - u) / cor.fadeOut : 1;
    const fogFade = Math.max(0, Math.min(1, Math.min(inFade, outFade))) * cor.hazeMax;
    return { x, y, dx, dy, ang: Math.atan2(dy, dx), sc: zScale, zDepth, fogFade, view: cor.view };
  }

  function drawVehicleHull(ctx, kind, sc, f, t, view, fogMix) {
    const blendHex = (r0, g0, b0) => {
      const r = Math.round(r0 + (32 - r0) * fogMix);
      const g = Math.round(g0 + (58 - g0) * fogMix);
      const b = Math.round(b0 + (98 - b0) * fogMix);
      return `rgb(${r},${g},${b})`;
    };
    const hullDark = blendHex(10, 16, 34);
    const hullTop = blendHex(28, 46, 82);
    const rimCol = blendHex(82, 138, 198);
    const l = kind === 0 ? 13 : kind === 3 ? 11.5 : 12.5;
    const h = kind === 0 ? 4.8 : kind === 3 ? 3.2 : 3.9;

    ctx.fillStyle = hullDark;
    ctx.strokeStyle = rimCol;
    ctx.lineWidth = Math.max(0.6, 0.85 * sc);
    ctx.beginPath();
    if (kind === 0) { // Heavy Blade-Runner / Akira armored hover-van
      ctx.moveTo(l * sc, -0.5 * sc); ctx.lineTo(l * sc, 2.8 * sc); ctx.lineTo(-l * sc, 2.8 * sc);
      ctx.lineTo(-l * sc, -2.8 * sc); ctx.lineTo(-6 * sc, -h * sc); ctx.lineTo(6.5 * sc, -h * sc);
      ctx.lineTo(10.5 * sc, -2.0 * sc);
    } else if (kind === 2) { // Classic 3-box Akira cyber-sedan
      ctx.moveTo(l * sc, 0.2 * sc); ctx.lineTo(l * sc, 2.6 * sc); ctx.lineTo(-l * sc, 2.6 * sc);
      ctx.lineTo(-l * sc, -0.8 * sc); ctx.lineTo(-7.5 * sc, -1.6 * sc); ctx.lineTo(-4.5 * sc, -h * sc);
      ctx.lineTo(3.2 * sc, -h * sc); ctx.lineTo(7.2 * sc, -1.3 * sc); ctx.lineTo(11.8 * sc, -0.6 * sc);
    } else { // Blade-Runner Spinner (1) / Sport Cyber-Coupe (3)
      ctx.moveTo(l * sc, 0.4 * sc); ctx.lineTo((l - 0.8) * sc, 2.7 * sc); ctx.lineTo(-l * sc, 2.5 * sc);
      ctx.lineTo(-l * sc, -1.0 * sc); ctx.lineTo(-6.8 * sc, -1.8 * sc); ctx.lineTo(-3.6 * sc, -h * sc);
      ctx.lineTo(2.8 * sc, -h * sc); ctx.lineTo(7.8 * sc, -1.1 * sc);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 3/4 Roof & hood top plane shading
    ctx.fillStyle = hullTop;
    ctx.beginPath();
    ctx.moveTo(-5.5 * sc, -h * sc + 0.3 * sc);
    ctx.lineTo(3.0 * sc, -h * sc + 0.3 * sc);
    ctx.lineTo(6.6 * sc, -1.3 * sc);
    ctx.lineTo(-7.2 * sc, -1.5 * sc);
    ctx.closePath();
    ctx.fill();

    // Angled glowing glass canopy / windshield
    ctx.fillStyle = `rgba(98, 226, 255, ${(0.72 - fogMix * 0.38).toFixed(2)})`;
    ctx.beginPath();
    if (kind === 0) {
      ctx.moveTo(5.8 * sc, -3.9 * sc); ctx.lineTo(9.8 * sc, -1.8 * sc);
      ctx.lineTo(6.2 * sc, -1.5 * sc); ctx.lineTo(3.8 * sc, -3.9 * sc);
    } else {
      ctx.moveTo(2.5 * sc, -(h - 0.4) * sc); ctx.lineTo(7.2 * sc, -1.2 * sc);
      ctx.lineTo(4.2 * sc, -1.1 * sc); ctx.lineTo(0.2 * sc, -(h - 0.4) * sc);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(34, 96, 146, ${(0.85 - fogMix * 0.4).toFixed(2)})`;
    ctx.fillRect(-4.6 * sc, -(h - 0.6) * sc, 4.4 * sc, 1.5 * sc);

    // Front & rear hover-wheel shroud pods + subtle under-hover glow
    ctx.fillStyle = blendHex(14, 24, 48);
    ctx.strokeStyle = rimCol;
    for (const wx of [-8.2, 7.6]) {
      ctx.beginPath();
      ctx.ellipse(wx * sc, 2.3 * sc, 3.1 * sc, 1.55 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = `rgba(72, 220, 255, ${(0.34 * (1 - fogMix)).toFixed(2)})`;
      ctx.fillRect((wx - 2.0) * sc, 3.2 * sc, 4.0 * sc, 0.8 * sc);
      ctx.fillStyle = blendHex(14, 24, 48);
    }

    if (kind === 1) { // Spinner police lightbar pulse
      const redOn = Math.sin(t * 9 + f.ph) > 0;
      ctx.fillStyle = redOn ? "#ff4268" : "#42e8ff";
      ctx.fillRect(-1.8 * sc, -(h + 0.8) * sc, 2.6 * sc, 0.9 * sc);
    } else if (kind === 0 && Math.sin(t * 6 + f.ph) > 0.4) {
      ctx.fillStyle = "#ff4d6d";
      ctx.beginPath(); ctx.arc(-4.5 * sc, -(h + 0.7) * sc, Math.max(0.9, 1.2 * sc), 0, Math.PI * 2); ctx.fill();
    }

    // Twin headlights (toward / side) & twin rectangular tail-lamps (away / side)
    if (view !== "away") {
      ctx.fillStyle = "#fff6cf";
      ctx.fillRect((l - 1.6) * sc, -0.3 * sc, 1.8 * sc, 1.1 * sc);
      ctx.fillRect((l - 2.1) * sc, 1.1 * sc, 1.8 * sc, 1.0 * sc);
    }
    const tailCol = view === "away" ? (f.ph % 2 < 1 ? "#ff3d4e" : "#ff8f32") : f.c;
    ctx.fillStyle = tailCol;
    ctx.fillRect((-l) * sc, -0.7 * sc, 2.0 * sc, 1.1 * sc);
    ctx.fillRect((-l) * sc, 0.8 * sc, 2.0 * sc, 1.1 * sc);
  }

  function drawCyberVehicle(ctx, st, f, t, vis) {
    const sc = st.sc * (f.kind === 0 ? 1.16 : f.kind === 3 ? 0.88 : 1.0);
    const fogMix = Math.max(0, Math.min(0.68, (0.65 - st.sc) / 0.55));
    const bob = Math.sin(t * 2.6 + f.ph) * 0.9 * sc;
    const bank = Math.sin(t * 1.4 + f.ph) * 0.035;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, vis.alpha * st.fogFade));
    ctx.translate(st.sx, st.sy + bob);
    ctx.rotate(st.ang + bank);
    if (Math.cos(st.ang) < 0) ctx.scale(1, -1);
    if (vis.clipMode === "nose") {
      ctx.beginPath(); ctx.rect(-60 * sc, -24 * sc, 60 * sc + vis.clipX * sc, 48 * sc); ctx.clip();
    } else if (vis.clipMode === "tail") {
      ctx.beginPath(); ctx.rect(vis.clipX * sc, -24 * sc, 64 * sc, 48 * sc); ctx.clip();
    }
    if (st.view !== "away") {
      const hlLen = (st.view === "toward" ? 28 : 18) * sc;
      const a0 = (st.view === "toward" ? 0.44 : 0.28) * (1 - fogMix * 0.55);
      for (const cy of st.view === "toward" ? [-0.2, 1.4] : [0.5]) {
        const hg = ctx.createLinearGradient(11 * sc, cy * sc, 11 * sc + hlLen, (cy + 0.6) * sc);
        hg.addColorStop(0, `rgba(255, 236, 178, ${a0.toFixed(2)})`);
        hg.addColorStop(1, "rgba(255, 215, 130, 0)");
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.moveTo(11 * sc, (cy - 0.8) * sc);
        ctx.lineTo(11 * sc + hlLen, (cy - 3.6) * sc);
        ctx.lineTo(11 * sc + hlLen, (cy + 4.4) * sc);
        ctx.lineTo(11 * sc, (cy + 0.9) * sc);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Compact engine thruster / tail-lamp bloom (no thin insect needle-lines)
    const bloomR = (st.view === "away" ? 8.5 : 5.5) * sc;
    const tailCol = st.view === "away" ? (f.ph % 2 < 1 ? "rgba(255, 74, 88, " : "rgba(255, 152, 62, ") : "rgba(92, 224, 255, ";
    const bg = ctx.createRadialGradient(-12 * sc, 0.5 * sc, 0.4 * sc, -13 * sc, 0.5 * sc, bloomR);
    bg.addColorStop(0, `${tailCol}${(0.58 * (1 - fogMix * 0.5)).toFixed(2)})`);
    bg.addColorStop(0.5, `${tailCol}${(0.22 * (1 - fogMix * 0.5)).toFixed(2)})`);
    bg.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.ellipse(-13.5 * sc, 0.6 * sc, bloomR * 1.15, bloomR * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    drawVehicleHull(ctx, f.kind, sc, f, t, st.view, fogMix);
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

  // Органические сугробы без плоской «полки»: сглаженные холмы Безье, тени в ложбинах и мягкий сход к краям
  function drawSnowdriftSegment(ctx, pts, heightScale, neonRgb) {
    if (heightScale <= 0.01 || pts.length < 2) return;
    ctx.save();
    const n = pts.length;
    const crest = pts.map(([x, y, h], i) => {
      const edge = n > 3 ? Math.pow(Math.sin((Math.PI * i) / (n - 1)), 0.52) : 1;
      return [x, y - h * heightScale * (0.18 + 0.82 * edge)];
    });
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(crest[0][0], crest[0][1]);
    for (let i = 0; i < n - 1; i++) {
      const mx = (crest[i][0] + crest[i + 1][0]) * 0.5;
      const my = (crest[i][1] + crest[i + 1][1]) * 0.5;
      ctx.quadraticCurveTo(crest[i][0], crest[i][1], mx, my);
    }
    ctx.lineTo(crest[n - 1][0], crest[n - 1][1]);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    const minY = Math.min(...crest.map((p) => p[1])) - 3;
    const maxY = Math.max(...pts.map((p) => p[1])) + 4;
    const sg = ctx.createLinearGradient(0, minY, 0, maxY);
    sg.addColorStop(0, "#f2faff");
    sg.addColorStop(0.42, "#cde5fa");
    sg.addColorStop(0.82, "#8db6df");
    sg.addColorStop(1, "#628ab8");
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.62)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(crest[0][0], crest[0][1]);
    for (let i = 0; i < n - 1; i++) {
      const mx = (crest[i][0] + crest[i + 1][0]) * 0.5;
      const my = (crest[i][1] + crest[i + 1][1]) * 0.5;
      ctx.quadraticCurveTo(crest[i][0], crest[i][1], mx, my);
    }
    ctx.stroke();
    if (neonRgb) {
      ctx.strokeStyle = `rgba(${neonRgb}, ${(0.24 * heightScale).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Многослойные микро-пешеходы строго на проверенных полилиниях WALK_ZONES (4 глубинных яруса)
  const WALK_ZONES = {
    park_nw:    { pts: [[1074,670],[1104,688],[1126,718],[1152,727]], d: 0.80 },
    park_n:     { pts: [[1208,709],[1252,722],[1296,735],[1328,747]], d: 0.77 },
    park_e:     { pts: [[1316,746],[1334,766],[1342,786]], d: 0.77 },
    park_up:    { pts: [[1082,668],[1132,685],[1172,698]], d: 0.78 },
    plaza_zyu:  { pts: [[674,675],[704,684],[736,684],[754,674]], d: 0.60 },
    news_terr:  { pts: [[608,497],[652,492],[694,487]], d: 0.56 },
    news_crown: { pts: [[500,178],[562,185],[624,194]], d: 0.60 },
    store_l:    { pts: [[196,428],[236,427],[272,426]], d: 0.78 },
    store_r:    { pts: [[306,422],[332,421],[358,421]], d: 0.78 },
    store_rear: { pts: [[228,414],[262,413]], d: 0.76 },
    school_l:   { pts: [[1000,481],[1032,478]], d: 0.54 },
    school_r:   { pts: [[1364,480],[1438,484]], d: 0.54 },
    canyon1:    { pts: [[739,539],[764,537]], d: 0.19 },
    canyon2:    { pts: [[772,553],[792,556]], d: 0.18 },
    canyon3:    { pts: [[802,560],[842,567]], d: 0.18 },
    canyon_l:   { pts: [[331,318],[352,318]], d: 0.18 },
  };
  for (const z of Object.values(WALK_ZONES)) {
    let len = 0;
    for (let i = 1; i < z.pts.length; i++) {
      len += Math.hypot(z.pts[i][0] - z.pts[i - 1][0], z.pts[i][1] - z.pts[i - 1][1]);
    }
    z.len = Math.max(1, len);
  }
  const CITY_PEDESTRIANS = [
    // Tier 1: Парковые дорожки и верхняя аллея (h=7..9px)
    { zone: "park_nw", h: 8.4, spd: 8.2, ph: 0.3, umbrella: 1 },
    { zone: "park_nw", h: 7.8, spd: 7.4, ph: 2.1, uOff: 0.06 },
    { zone: "park_n",  h: 8.0, spd: 8.8, ph: 1.2, coat: 1 },
    { zone: "park_n",  h: 7.4, spd: 8.8, ph: 1.2, uOff: -0.06 },
    { zone: "park_n",  h: 7.6, spd: 7.1, ph: 3.9, umbrella: 1 },
    { zone: "park_e",  h: 8.2, spd: 6.4, ph: 0.8 },
    { zone: "park_e",  h: 7.6, spd: 6.4, ph: 0.8, uOff: 0.09 },
    { zone: "park_up", h: 7.4, spd: 7.5, ph: 2.6 },
    { zone: "park_up", h: 7.0, spd: 6.6, ph: 4.8, coat: 1 },
    // Tier 2: Сквер ЗЮ (h=5..6px) + микро-жонглёр строго на полилинии
    { zone: "plaza_zyu", h: 5.5, spd: 6.2, ph: 0.7 },
    { zone: "plaza_zyu", h: 5.1, spd: 6.2, ph: 0.7, uOff: -0.07 },
    { zone: "plaza_zyu", h: 5.4, spd: 5.4, ph: 3.1, umbrella: 1 },
    { zone: "plaza_zyu", h: 5.8, spd: 0, u0: 0.48, ph: 1.1, juggler: 1 },
    // Tier 3: Террасы NEWS, крыша STORE и крылья Школы (h=3.3..4.2px)
    { zone: "news_terr",  h: 3.7, spd: 5.2, ph: 0.5 },
    { zone: "news_terr",  h: 3.5, spd: 4.6, ph: 2.9 },
    { zone: "news_crown", h: 3.8, spd: 4.9, ph: 1.4 },
    { zone: "news_crown", h: 3.6, spd: 4.9, ph: 1.4, uOff: 0.07 },
    { zone: "store_l",    h: 4.1, spd: 4.8, ph: 0.9 },
    { zone: "store_r",    h: 4.0, spd: 4.5, ph: 2.3 },
    { zone: "store_rear", h: 3.8, spd: 4.0, ph: 3.7 },
    { zone: "school_l",   h: 3.4, spd: 3.8, ph: 1.8 },
    { zone: "school_r",   h: 3.5, spd: 4.6, ph: 4.4 },
    // Tier 4: Дальние крыши и парапеты в каньоне (h=2.3..2.7px)
    { zone: "canyon1",  h: 2.5, spd: 3.1, ph: 0.8 },
    { zone: "canyon2",  h: 2.3, spd: 2.8, ph: 2.2 },
    { zone: "canyon3",  h: 2.4, spd: 3.3, ph: 3.7 },
    { zone: "canyon_l", h: 2.5, spd: 2.9, ph: 1.5 },
  ];

  function drawCityPedestrians(ctx, t, shiftAt, reducedMotion) {
    const mot = reducedMotion ? 0.22 : 1.0;
    const BALLS = ["#4be8ff", "#ffd166", "#ff6ad5"];
    for (const p of CITY_PEDESTRIANS) {
      const z = WALK_ZONES[p.zone];
      if (!z) continue;
      const [ox, oy] = shiftAt(z.d);
      const baseU = p.spd > 0 ? 0.5 - 0.5 * Math.cos((t * mot * p.spd) / z.len + p.ph) : (p.u0 ?? 0.5);
      const u = Math.max(0, Math.min(1, baseU + (p.uOff || 0)));
      const [px, py] = samplePolyline(z.pts, u);
      const x = px + ox;
      const y = py + oy;
      const h = p.h;
      const mist = Math.max(0, Math.min(0.65, (0.55 - z.d) * 1.4));
      const bodyCol = mist > 0.35 ? "#1b2c4c" : "#0a101e";
      const rimCol = mist > 0.35 ? "rgba(110, 190, 245, 0.45)" : "rgba(92, 210, 255, 0.58)";

      if (h <= 3.1) {
        const stride = Math.sin(t * mot * 4.5 + p.ph) * 0.5;
        ctx.fillStyle = bodyCol;
        ctx.fillRect(x - 0.8, y - h, 1.6, h * 0.72);
        ctx.fillRect(x - 0.7 + stride, y - h * 0.32, 0.7, h * 0.34);
        ctx.fillStyle = rimCol;
        ctx.fillRect(x - 0.5, y - h - 0.6, 1.0, 0.7);
        continue;
      }

      const stride = p.juggler ? 0 : Math.sin(t * mot * 6.8 + p.ph) * (h * 0.16);
      const bob = p.juggler ? 0 : Math.abs(Math.cos(t * mot * 6.8 + p.ph)) * 0.45;
      const headR = Math.max(0.85, h * 0.15);
      const torsoW = Math.max(1.5, h * (p.coat ? 0.34 : 0.27));

      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.arc(x, y - h + headR - bob, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - torsoW * 0.5, y - h + headR * 2 - bob, torsoW, h * 0.44);
      // Animated 2-4px legs
      const legW = Math.max(0.8, h * 0.12);
      ctx.fillRect(x - torsoW * 0.42 + stride, y - h * 0.36, legW, h * 0.36);
      ctx.fillRect(x + torsoW * 0.14 - stride, y - h * 0.36, legW, h * 0.36);

      // Rim-light on head/shoulders
      ctx.fillStyle = rimCol;
      ctx.fillRect(x - torsoW * 0.45, y - h + headR * 2 - bob, torsoW * 0.9, 0.7);

      if (p.umbrella) {
        ctx.fillStyle = "#192d4f";
        ctx.beginPath();
        ctx.arc(x, y - h - 0.6 - bob, h * 0.36, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = "rgba(130, 235, 255, 0.55)";
        ctx.lineWidth = 0.6;
        ctx.stroke();
      } else if (p.juggler) {
        const beat = t * mot * 3.2 + p.ph;
        const xIn = h * 0.16, xOut = h * 0.48;
        const yThrow = y - h * 0.50, yCatch = y - h * 0.47, dip = h * 0.13;
        const apex = h * 0.96 + 2.0;
        const [lhx, lhy] = evalShannonHand(beat, -1, xIn, xOut, yThrow, yCatch, dip);
        const [rhx, rhy] = evalShannonHand(beat, 1, xIn, xOut, yThrow, yCatch, dip);
        ctx.strokeStyle = bodyCol;
        ctx.lineWidth = Math.max(0.9, h * 0.11);
        ctx.beginPath();
        ctx.moveTo(x - torsoW * 0.45, y - h * 0.60);
        ctx.lineTo(x + lhx, lhy);
        ctx.moveTo(x + torsoW * 0.45, y - h * 0.60);
        ctx.lineTo(x + rhx, rhy);
        ctx.stroke();
        ctx.fillStyle = rimCol;
        ctx.fillRect(x + lhx - 0.6, lhy - 0.4, 1.2, 0.8);
        ctx.fillRect(x + rhx - 0.6, rhy - 0.4, 1.2, 0.8);
        const bR = Math.max(1.0, h * 0.15);
        for (let b = 0; b < 3; b++) {
          const [bxRel, by] = evalShannonBall(beat, b, xIn, xOut, yThrow, yCatch, apex, dip);
          ctx.fillStyle = BALLS[b];
          ctx.beginPath(); ctx.arc(x + bxRel, by, bR, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  // Биомеханика каскада 3 мячами по теореме Шеннона (F = 1.72, D = 1.28: зачерпывание снаружи -> внутрь, 0 телепортов)
  const SHANNON_F = 1.72;
  const SHANNON_D = 3.0 - SHANNON_F;
  const SHANNON_V = 2.0 - SHANNON_D;

  function evalShannonHand(beat, side, xIn, xOut, yThrow, yCatch, scoopDip) {
    const hb = (((beat - (side > 0 ? 1 : 0)) % 2) + 2) % 2;
    if (hb < SHANNON_V) {
      const u = hb / SHANNON_V;
      const s = 0.5 - 0.5 * Math.cos(Math.PI * u);
      return [
        side * (xIn + (xOut - xIn) * s),
        yThrow + (yCatch - yThrow) * s - Math.sin(Math.PI * u) * (scoopDip * 0.35),
      ];
    }
    const w = (hb - SHANNON_V) / SHANNON_D;
    const s = 0.5 - 0.5 * Math.cos(Math.PI * w);
    return [
      side * (xOut + (xIn - xOut) * s),
      yCatch + (yThrow - yCatch) * w + Math.sin(Math.PI * w) * scoopDip,
    ];
  }

  function evalShannonBall(beat, k, xIn, xOut, yThrow, yCatch, apexH, scoopDip) {
    const t6 = (((beat - 2 * k) % 6) + 6) % 6;
    if (t6 < SHANNON_F) {
      const u = t6 / SHANNON_F;
      return [-xIn + (xOut + xIn) * u, yThrow + (yCatch - yThrow) * u - 4 * apexH * u * (1 - u)];
    }
    if (t6 < 3.0) {
      return evalShannonHand(beat, 1, xIn, xOut, yThrow, yCatch, scoopDip);
    }
    if (t6 < 3.0 + SHANNON_F) {
      const u = (t6 - 3.0) / SHANNON_F;
      return [xIn - (xOut + xIn) * u, yThrow + (yCatch - yThrow) * u - 4 * apexH * u * (1 - u)];
    }
    return evalShannonHand(beat, -1, xIn, xOut, yThrow, yCatch, scoopDip);
  }

  // (#9) Теневой 8-битный жонглёр на крыше переднего плана (3-сценовый цикл: 2 соло + 1 парный с перекидкой 5с)
  function evalFgJugglerState(clk, targetX) {
    if (clk < 0) return { doorOpen: 0, x: 1329, pose: "hidden", dir: -1, cyc: 0 };
    const cyc = clk < 1 ? clk : clk < 10.1 ? 1 + (clk - 1) * 6.4 / 9.1 : clk < 26.1 ? clk - 2.7 : 23.4 + (clk - 26.1) * 10.9 / 12.2;
    let doorOpen = 0, x = 1329, pose = "hidden", dir = -1;
    if (cyc < 1.0) {
      doorOpen = cyc / 1.0;
    } else if (cyc < 1.7) {
      doorOpen = 1;
      x = 1329 - 13 * ((cyc - 1.0) / 0.7);
      pose = "walk";
    } else if (cyc < 7.4) {
      doorOpen = cyc < 2.5 ? 1 - (cyc - 1.7) / 0.8 : 0;
      x = 1316 - (1316 - targetX) * ((cyc - 1.7) / 5.7);
      pose = "walk";
    } else if (cyc < 23.4) {
      x = targetX;
      pose = "juggle";
    } else if (cyc < 29.1) {
      dir = 1;
      doorOpen = cyc > 28.3 ? (cyc - 28.3) / 0.8 : 0;
      x = targetX + (1316 - targetX) * ((cyc - 23.4) / 5.7);
      pose = "walk";
    } else if (cyc < 29.8) {
      dir = 1;
      doorOpen = 1;
      x = 1316 + 13 * ((cyc - 29.1) / 0.7);
      pose = "walk";
    } else if (cyc < 30.5) {
      doorOpen = 1 - (cyc - 29.8) / 0.7;
    }
    return { doorOpen, x, pose, dir, cyc };
  }

  function drawFgPixelJuggler(ctx, t, reducedMotion, roofImage, partner = false) {
    const P = 3;
    const DARK = "#090d19";
    const RIM = "#243556";
    const RIM2 = "#334b7a";
    const BALLS = ["#f3a83b", "#4cc9f0", "#c77dff"];
    const spd = reducedMotion ? 0.5 : 1.0;
    const cycle = 38.3;
    const elapsed = t * spd;
    const sceneIdx = Math.floor(elapsed / cycle) % 3;
    const duet = sceneIdx === 1;
    if (partner && !duet) return;
    const clock = elapsed % cycle;
    const targetX = partner ? 950 : (sceneIdx === 0 ? 815 : sceneIdx === 2 ? 890 : 760);
    const st = evalFgJugglerState(partner ? clock - 2.4 : clock, targetX);
    const doorOpen = partner ? 0 : Math.max(
      st.doorOpen,
      duet ? evalFgJugglerState(clock - 2.4, 950).doorOpen : 0,
      evalFgSlacklinerState(t, spd).doorOpen,
    );
    const { x, pose, dir, cyc } = st;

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
      // Честный каскад 3 мячами по теореме Шеннона (∞ зачерпывание снаружи -> внутрь) + парный пассинг 6 мячами
      const beat = Math.max(0, (cyc - 7.4) * 3.15);
      const xIn = 3.2 * P, xOut = 8.0 * P;
      const yThrow = oy - 13.0 * P, yCatch = oy - 12.3 * P, scoopDip = 2.3 * P;
      const highEnv = (!duet && sceneIdx === 2 && cyc > 11.4 && cyc < 18.4)
        ? Math.pow(Math.sin(((cyc - 11.4) / 7.0) * Math.PI), 2) : 0;
      const apexH = (18.2 + 4.4 * highEnv) * P;
      const [lhRelX, lhY] = evalShannonHand(beat, -1, xIn, xOut, yThrow, yCatch, scoopDip);
      const [rhRelX, rhY] = evalShannonHand(beat, 1, xIn, xOut, yThrow, yCatch, scoopDip);
      const lhgX = Math.round(lhRelX / P), lhgY = Math.round((lhY - oy) / P);
      const rhgX = Math.round(rhRelX / P), rhgY = Math.round((rhY - oy) / P);
      const bodyDip = Math.sin(beat * Math.PI) > 0.78 ? 1 : 0;

      // Капюшон/голова слегка провожает ритм каскада
      px(-2, -23 + bodyDip, 5, 5, DARK);
      px(-2, -23 + bodyDip, 5, 1, RIM2);
      px(-3, -20 + bodyDip, 1, 2, RIM);
      px(3, -20 + bodyDip, 1, 2, RIM);
      // Плечи и куртка
      px(-4, -18 + bodyDip, 8, 9, DARK);
      px(-4, -18 + bodyDip, 8, 1, RIM);
      px(-4, -17 + bodyDip, 1, 7, RIM);
      px(3, -17 + bodyDip, 1, 7, RIM);
      // Ноги на ширине плеч
      px(-3, -9 + bodyDip, 2, 9 - bodyDip, DARK);
      px(1, -9 + bodyDip, 2, 9 - bodyDip, DARK);
      px(-4, -1, 3, 1, RIM);
      px(1, -1, 3, 1, RIM);
      // Плечи -> предплечья -> открытые ладони под траекторию зачерпывания ∞
      px(-5, -16 + bodyDip, 2, 4, DARK);
      px(3, -16 + bodyDip, 2, 4, DARK);
      const lArmX = Math.min(-5, lhgX);
      px(lArmX, Math.min(-12 + bodyDip, lhgY), Math.max(2, -3 - lArmX), 2, DARK);
      px(lhgX - 1, lhgY, 2, 1, RIM2);
      px(lhgX - 1, lhgY + 1, 2, 1, DARK);
      const rArmEnd = Math.max(5, rhgX + 1);
      px(3, Math.min(-12 + bodyDip, rhgY), Math.max(2, rArmEnd - 3), 2, DARK);
      px(rhgX - 1, rhgY, 2, 1, RIM2);
      px(rhgX - 1, rhgY + 1, 2, 1, DARK);

      // 3 пиксельных шара (dwell в ладони + парабола изнутри наружу + 6-мячевой пассинг в дуэте)
      const otherOx = partner ? 760 : 950;
      for (let i = 0; i < 3; i++) {
        const inPass = duet && i === 0 && beat >= 18.0 && beat < 36.0;
        const t6 = (((beat - 2 * i) % 6) + 6) % 6;
        let wx, wy;
        if (!inPass) {
          const [bxRel, by] = evalShannonBall(beat, i, xIn, xOut, yThrow, yCatch, apexH, scoopDip);
          wx = ox + bxRel;
          wy = by;
        } else if (t6 < SHANNON_F) {
          const u = t6 / SHANNON_F;
          const x0 = ox - xIn, x1 = otherOx + xOut;
          const pApex = (partner ? 20.5 : 25.0) * P;
          wx = x0 + (x1 - x0) * u;
          wy = yThrow + (yCatch - yThrow) * u - 4 * pApex * u * (1 - u);
        } else if (t6 < 3.0) {
          const [hx, hy] = evalShannonHand(beat, 1, xIn, xOut, yThrow, yCatch, scoopDip);
          wx = otherOx + hx;
          wy = hy;
        } else if (t6 < 3.0 + SHANNON_F) {
          const u = (t6 - 3.0) / SHANNON_F;
          const x0 = otherOx + xIn, x1 = ox - xOut;
          const pApex = (partner ? 25.0 : 20.5) * P;
          wx = x0 + (x1 - x0) * u;
          wy = yThrow + (yCatch - yThrow) * u - 4 * pApex * u * (1 - u);
        } else {
          const [hx, hy] = evalShannonHand(beat, -1, xIn, xOut, yThrow, yCatch, scoopDip);
          wx = ox + hx;
          wy = hy;
        }
        const bx = Math.round(wx / P) * P;
        const by = Math.round(wy / P) * P;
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

  // (#10) Пиксельный слэклайнер на левой деке крыши (выход из двери x=1319, стропа x=446..686, y0=791 над перилами)
  function evalFgSlacklinerState(t, spd) {
    const sc = (t * spd + 11.5) % 44.0;
    let doorOpen = 0, x = 1328, pose = "hidden", dir = -1, jumpU = 0, load = 0;
    if (sc < 0.9) {
      doorOpen = sc / 0.9;
    } else if (sc < 1.6) {
      doorOpen = 1;
      x = 1328 - 12 * ((sc - 0.9) / 0.7);
      pose = "walk";
    } else if (sc < 8.0) {
      doorOpen = sc < 2.4 ? 1 - (sc - 1.6) / 0.8 : 0;
      x = 1316 - (1316 - 692) * ((sc - 1.6) / 6.4);
      pose = "walk";
    } else if (sc < 8.8) {
      jumpU = (sc - 8.0) / 0.8;
      x = 692 - 20 * jumpU;
      pose = "jump";
      load = jumpU * jumpU;
    } else if (sc < 17.3) {
      x = 672 - (672 - 462) * ((sc - 8.8) / 8.5);
      pose = "line_walk";
      load = 1;
    } else if (sc < 20.3) {
      x = 462;
      pose = "line_trick";
      dir = sc < 19.0 ? -1 : 1;
      load = 1;
    } else if (sc < 28.8) {
      dir = 1;
      x = 462 + (672 - 462) * ((sc - 20.3) / 8.5);
      pose = "line_walk";
      load = 1;
    } else if (sc < 29.6) {
      dir = 1;
      jumpU = (sc - 28.8) / 0.8;
      x = 672 + 20 * jumpU;
      pose = "dismount";
      load = (1 - jumpU) * (1 - jumpU);
    } else if (sc < 36.0) {
      dir = 1;
      doorOpen = sc > 35.2 ? (sc - 35.2) / 0.8 : 0;
      x = 692 + (1316 - 692) * ((sc - 29.6) / 6.4);
      pose = "walk";
    } else if (sc < 36.7) {
      dir = 1;
      doorOpen = 1;
      x = 1316 + 12 * ((sc - 36.0) / 0.7);
      pose = "walk";
    } else if (sc < 37.5) {
      doorOpen = 1 - (sc - 36.7) / 0.8;
    }
    const twang = (sc >= 29.4 && sc < 31.4)
      ? Math.exp(-(sc - 29.4) * 3.8) * Math.sin((sc - 29.4) * 28) * 5.2 : 0;
    return { sc, doorOpen, x, pose, dir, jumpU, load, twang };
  }

  function drawFgSlackliner(ctx, t, reducedMotion) {
    const P = 3, DARK = "#090d19", RIM = "#243556", RIM2 = "#3e5c96", BAND = "#f3921e", HI = "#ffd166";
    const X1 = 446, X2 = 686, Y0 = 790, Y_POST_BASE = 833, OY = 840;
    const spd = reducedMotion ? 0.5 : 1.0;
    const st = evalFgSlacklinerState(t, spd);
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // 1. Две пиксельные стойки-анкеры на бетонном парапете (Y_POST_BASE = 833, строго за передней трубой перил)
    for (const ax of [X1, X2]) {
      ctx.fillStyle = DARK;
      ctx.fillRect(ax - P, Y0 - 3 * P, 2 * P, Y_POST_BASE - (Y0 - 3 * P));
      ctx.fillRect(ax - 3 * P, Y_POST_BASE - 2 * P, 6 * P, 2 * P);
      ctx.fillStyle = RIM2;
      ctx.fillRect(ax - P, Y0 - 3 * P, P, Y_POST_BASE - (Y0 - 3 * P) - 2 * P);
      ctx.fillRect(ax - 3 * P, Y_POST_BASE - 2 * P, 6 * P, P);
      ctx.fillRect(ax - P, Y0 - 3 * P, 2 * P, P);
    }
    ctx.fillStyle = BAND;
    ctx.fillRect(X2 - 3 * P, Y0 - P, 2 * P, 2 * P);

    // 2. Динамическая стропа с V-провисом под опорной стопой и упругой вибрацией после спрыгивания
    const ox = Math.round(st.x);
    const uFoot = Math.max(0.06, Math.min(0.94, (ox - X1) / (X2 - X1)));
    const stepBounce = Math.abs(Math.sin(t * spd * 5.6)) * 2.2;
    const footSag = 1.4 + st.load * (4 * uFoot * (1 - uFoot) * 8.2 + stepBounce);
    const footX = X1 + uFoot * (X2 - X1);
    for (let sx = X1; sx < X2; sx += P) {
      let sag;
      if (st.load > 0.02) {
        sag = sx <= footX
          ? footSag * ((sx - X1) / Math.max(1, footX - X1))
          : footSag * ((X2 - sx) / Math.max(1, X2 - footX));
      } else {
        const u = (sx - X1) / (X2 - X1);
        sag = 4 * u * (1 - u) * (1.4 + st.twang);
      }
      const sy = Math.round(Y0 + sag);
      ctx.fillStyle = DARK;
      ctx.fillRect(sx, sy + 2, P, 2);
      ctx.fillStyle = BAND;
      ctx.fillRect(sx, sy, P, 2);
      ctx.fillStyle = HI;
      ctx.fillRect(sx, sy, P, 1);
    }

    if (st.pose === "hidden") { ctx.restore(); return; }

    // 3. Персонаж: проход по крыше, запрыгивание, баланс на стропе с руками-коромыслом и трюк на одной ноге
    const ropeY = Math.round(Y0 + footSag);
    let baseY = OY;
    if (st.pose === "line_walk" || st.pose === "line_trick") {
      baseY = ropeY;
    } else if (st.pose === "jump") {
      baseY = Math.round(OY + (ropeY - OY) * st.jumpU - 4 * 22 * st.jumpU * (1 - st.jumpU));
    } else if (st.pose === "dismount") {
      baseY = Math.round(ropeY + (OY - ropeY) * st.jumpU - 4 * 18 * st.jumpU * (1 - st.jumpU));
    }
    const px = (gx, gy, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(ox + gx * P, baseY + gy * P, w * P, h * P); };

    if (st.pose === "walk") {
      const f = Math.floor(t * spd * 8.6 + 2) % 6;
      const bob = (f === 1 || f === 4) ? -1 : 0;
      const [lLeg, rLeg] = [[-3, 2], [-2, 1], [0, 0], [3, -2], [2, -1], [0, 0]][f];
      const armSw = [-2, -1, 0, 2, 1, 0][f];
      px(-2, -22 + bob, 5, 5, DARK);
      px(-2, -21 + bob, 5, 1, BAND);
      px(-3, -17 + bob, 6, 8, DARK);
      px(st.dir < 0 ? 2 : -3, -17 + bob, 1, 7, RIM2);
      px(armSw * st.dir - 1, -15 + bob, 2, 5, DARK);
      px(-armSw * st.dir, -15 + bob, 2, 5, DARK);
      px(lLeg - 1, -9 + bob, 2, 9 - bob, DARK);
      px(rLeg, -9 + bob, 2, 9 - bob, DARK);
      px(lLeg - 1, -1, 3, 1, RIM2);
      px(rLeg, -1, 3, 1, RIM2);
    } else {
      const sway = Math.sin(t * spd * 4.4);
      const lean = Math.round(sway * 1);
      const armTilt = Math.round(Math.sin(t * spd * 5.2 + 0.7) * (st.pose === "line_trick" ? 3 : 2));
      const stepPh = Math.floor(t * spd * 4.8) % 4;
      // Голова с яркой повязкой (взгляд вниз на стропу)
      px(-2 + lean, -22, 5, 5, DARK);
      px(-2 + lean, -21, 5, 1, BAND);
      px(st.dir < 0 ? -2 + lean : 2 + lean, -20, 1, 2, RIM2);
      // Торс в полуприседе баланса
      px(-3 + lean, -17, 6, 8, DARK);
      px(-3 + lean, -17, 6, 1, RIM2);
      px(-3 + lean, -16, 1, 6, RIM);
      px(2 + lean, -16, 1, 6, RIM);
      // Широко раскинутые руки-балансиры с поднятыми вверх кистями (классическая техника слэклайна)
      px(-8 + lean, -16 + armTilt, 5, 2, DARK);
      px(-10 + lean, -19 + armTilt, 2, 4, DARK);
      px(-10 + lean, -19 + armTilt, 2, 1, RIM2);
      px(3 + lean, -16 - armTilt, 5, 2, DARK);
      px(8 + lean, -19 - armTilt, 2, 4, DARK);
      px(8 + lean, -19 - armTilt, 2, 1, RIM2);
      // Опорная нога на стропе + чёткий шаг «пятка-носок» двумя ногами или стойка на одной ноге с выносом колена
      if (st.pose === "line_trick") {
        // Опорная нога на стропе
        px(-1, -9, 2, 9, DARK);
        px(-1, -1, 3, 1, HI);
        // Свободная нога отведена в сторону для баланса (бедро -> колено -> стопа, чётко отделена от торса)
        const sd = -st.dir;
        px(sd > 0 ? 1 : -3, -8, 2, 2, DARK);
        px(sd > 0 ? 3 : -5, -7, 2, 2, DARK);
        px(sd > 0 ? 5 : -7, -6, 2, 2, RIM2);
        px(sd > 0 ? 6 : -7, -5, 1, 1, HI);
      } else {
        // Две раздельные ноги при балансирующем шаге по стропе
        const backX = st.dir > 0 ? -3 : 1;
        const stride = [1, 3, 2, 0][stepPh];
        const frontX = st.dir > 0 ? (0 + stride) : (-2 - stride);
        const lift = (stepPh === 1 || stepPh === 2) ? -1 : 0;
        px(backX, -9, 2, 9, DARK);
        px(backX, -8, 1, 6, RIM);
        px(backX, -1, 3, 1, RIM2);
        px(frontX, -9 + lift, 2, 9 - lift, DARK);
        px(frontX, -1 + lift, 3, 1, HI);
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
      <img class="city-base-img" src="./city/city_akira_base.webp?v=266" alt="Джагл-Сити" draggable="false">
      <canvas class="city-depth-canvas" width="${W}" height="${H}"></canvas>
      <div class="city-ball-wrap" id="cityBallWrap">
        <div class="city-ball-screen" id="cityBallScreen">
          <video class="city-ball-video" id="cityBallVideo" src="./city/ball_promo.mp4?v=266" autoplay loop muted playsinline preload="auto"></video>
          <div class="city-ball-scan"></div>
        </div>
      </div>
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
          <img class="city-baron-sprite" src="./city/baron_roman.webp?v=266" alt="Барон Мюнхгаузер" draggable="false">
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
        <img class="city-fg-roof" src="./city/fg_roof.webp?v=266" alt="" draggable="false">
        <canvas class="city-fg-canvas" width="${W}" height="${H}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;image-rendering:pixelated;"></canvas>
        ${buildRoofGarlandSvg()}
        ${beaconsHtml}
      </div>
      <div class="city-hover-tip" id="cityHoverTip"></div>
    `;
    hostEl.appendChild(stage);

    const depthCanvas = stage.querySelector(".city-depth-canvas");
    const ballWrap = stage.querySelector("#cityBallWrap");
    const ballScreen = stage.querySelector("#cityBallScreen");
    const ballVideo = stage.querySelector("#cityBallVideo");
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
      "./city/city_akira_base.webp?v=266",
      "./city/city_depth.webp?v=266",
    );
    if (ballVideo) ballVideo.play().catch(() => {});
    const sceneDepthAt = createDepthSampler("./city/city_depth.webp?v=266");
    const schoolHeadImg = new Image();
    schoolHeadImg.src = "./city/school_robot_head.webp?v=266";
    const storeMarqueeCanvas = document.createElement("canvas");
    storeMarqueeCanvas.width = 480;
    storeMarqueeCanvas.height = 44;
    const a1612SignCanvas = document.createElement("canvas");
    a1612SignCanvas.width = 240;
    a1612SignCanvas.height = 56;

    const newsMeta = BUILDINGS.find((b) => b.id === "news_tower");
    let hoveredId = null;
    let baronDancing = false;
    let active = true;
    let winterMode = localStorage.getItem("juggle_city_winter") !== "0";
    let pointerX = 0;
    let pointerY = 0;
    let smoothX = 0;
    let smoothY = 0;
    let schoolLift = 0;
    const makeDrift = (depth, rawPts) => {
      const dense = [];
      for (let i = 0; i < rawPts.length - 1; i++) {
        const [x0, y0] = rawPts[i], [x1, y1] = rawPts[i + 1];
        const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 18));
        for (let s = 0; s < steps; s++) {
          const u = s / steps;
          dense.push([x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, 0]);
        }
      }
      const last = rawPts[rawPts.length - 1];
      dense.push([last[0], last[1], 0]);
      return { depth, points: dense };
    };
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

    let lastLayoutSw = 0;
    let lastLayoutSh = 0;
    function layoutOverlays() {
      const sw = stage.offsetWidth;
      const sh = stage.offsetHeight;
      if (!sw || !sh) return;
      lastLayoutSw = sw;
      lastLayoutSh = sh;
      const dst = NEWS_QUAD.map(([x, y]) => [x * (sw / W), y * (sh / H)]);
      newsScreen.style.transform = quadMatrix3d(200, 200, dst);
      const ballDst = BALL_QUAD.map(([x, y]) => [x * (sw / W), y * (sh / H)]);
      ballScreen.style.transform = quadMatrix3d(256, 176, ballDst);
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
        if (isBaron) {
          b.statusLabel = baronDancing ? "Танцует · Клик — стоп" : "Клик · Танец и музыка";
        }
        if (hoverTip) hoverTip.classList.remove("show");
        window.JuggleCityAudio?.setBuildingFogHover?.(!isBaron && !baronDancing);
        window.JuggleCityAudio?.playBuildingFx(b.id, "hover");
        onHover?.(b);
      };
      const leave = () => {
        g.classList.remove("is-hover");
        if (hoveredId === b.id) {
          hoveredId = null;
          hoverTip.classList.remove("show");
          window.JuggleCityAudio?.setBuildingFogHover?.(false);
          onHover?.(null);
        }
      };
      const triggerClick = (ev) => {
        const r = stage.getBoundingClientRect();
        const cx = ev && ev.clientX ? ((ev.clientX - r.left) / r.width) * W : b.tip[0];
        const cy = ev && ev.clientY ? ((ev.clientY - r.top) / r.height) * H : b.tip[1] + 80;
        ripples.push({ x: cx, y: cy, color: b.color, age: 0 });
        if (b.id === "baron_monument") {
          baronDancing = !baronDancing;
          b.statusLabel = baronDancing ? "Танцует · Клик — стоп" : "Клик · Танец и музыка";
          stage.classList.toggle("baron-dance", baronDancing);
          window.JuggleCityAudio?.setBuildingFogHover?.(false);
          window.JuggleCityAudio?.setBaronHover(baronDancing);
          if (hoveredId === "baron_monument") onHover?.(b);
        } else {
          window.JuggleCityAudio?.playBuildingFx(b.id, "click");
        }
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
      if (newsTitleEl) newsTitleEl.textContent = (item.event || newsMeta.eventName || "NEWS").slice(0, 22);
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
        newsTitleEl.textContent = (d.event_name || "NEWS").slice(0, 22);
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
    const winColors = ["#ffd584", "#ffbe63", "#7de8ff", "#9ceeff", "#ffe4a8", "#6ec8ff"];
    const makeDiscreteWin = (x, y, w, h, d, idx, maxAlpha) => {
      const onDur = 12 + ((idx * 7 + 3) % 27); // 12..38s
      const offDur = 9 + ((idx * 11 + 5) % 23);
      const period = onDur + offDur;
      return { x, y, w, h, d, c: winColors[idx % winColors.length], onDur, period, ph: (idx * 5.73) % period, maxA: maxAlpha };
    };
    const microWins = Array.from({ length: 84 }, (_, i) => {
      const z = farZones[i % farZones.length];
      return makeDiscreteWin(
        z.x0 + ((i * 67 + 19) % (z.x1 - z.x0)),
        z.y0 + ((i * 43 + 11) % (z.y1 - z.y0)),
        2.6, 3.8, z.d, i, 0.86
      );
    });
    const bldgWinSpecs = [
      { x0: 214, x1: 370, y0: 686, y1: 842, d: 0.78, cols: 5, rows: 5, w: 6.5, h: 9.5 }, // Store
      { x0: 626, x1: 786, y0: 706, y1: 756, d: 0.60, cols: 6, rows: 2, w: 5.5, h: 8.0 }, // News
      { x0: 912, x1: 1060, y0: 512, y1: 576, d: 0.54, cols: 4, rows: 2, w: 4.8, h: 7.0 }, // School left wing
      { x0: 1148, x1: 1420, y0: 466, y1: 580, d: 0.54, cols: 9, rows: 3, w: 5.2, h: 7.8 }, // School facade
    ];
    const buildingWins = [];
    bldgWinSpecs.forEach((sp, si) => {
      const dx = (sp.x1 - sp.x0) / sp.cols;
      const dy = (sp.y1 - sp.y0) / sp.rows;
      for (let r = 0; r < sp.rows; r++) {
        for (let c = 0; c < sp.cols; c++) {
          const idx = buildingWins.length + 100 + si * 31;
          const jx = ((idx * 13) % 7) - 3;
          const jy = ((idx * 17) % 5) - 2;
          buildingWins.push(makeDiscreteWin(
            sp.x0 + dx * (c + 0.5) + jx,
            sp.y0 + dy * (r + 0.5) + jy,
            sp.w, sp.h, sp.d, idx, 0.72
          ));
        }
      }
    });
    function evalWindowAlpha(timeSec, w) {
      const cyc = ((timeSec + w.ph) % w.period + w.period) % w.period;
      const edge = 0.12;
      if (cyc < edge) return (cyc / edge) * w.maxA;
      if (cyc < w.onDur) return w.maxA;
      if (cyc < w.onDur + edge) return (1 - (cyc - w.onDur) / edge) * w.maxA;
      return 0;
    }
    const flyers = [
      // 0: Left-to-Canyon Descent (Away)
      { cor: 0, u: 0.04, spd: 0.045, laneOff: -6, kind: 0, ph: 0.4, c: "#ff4e6a" },
      { cor: 0, u: 0.24, spd: 0.050, laneOff: 8, kind: 1, ph: 1.7, c: "#ff7b4a" },
      { cor: 0, u: 0.52, spd: 0.044, laneOff: -4, kind: 2, ph: 3.1, c: "#ff4e6a" },
      { cor: 0, u: 0.78, spd: 0.042, laneOff: 4, kind: 3, ph: 4.6, c: "#ff9b3d" },
      // 1: Canyon-to-Right-Arch Ascent (Toward)
      { cor: 1, u: 0.14, spd: 0.044, laneOff: 6, kind: 1, ph: 0.9, c: "#3de8ff" },
      { cor: 1, u: 0.44, spd: 0.050, laneOff: -7, kind: 2, ph: 2.3, c: "#3de8ff" },
      { cor: 1, u: 0.72, spd: 0.048, laneOff: 5, kind: 3, ph: 4.1, c: "#ff5cf0" },
      { cor: 1, u: 0.90, spd: 0.046, laneOff: -5, kind: 0, ph: 5.3, c: "#3de8ff" },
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
        snowFlakes.push({
          li,
          x: Math.random() * W,
          y: Math.random() * H,
          r: L.rMin + Math.random() * (L.rMax - L.rMin),
          vy: L.vyMin + Math.random() * (L.vyMax - L.vyMin),
          vx: L.vx + (Math.random() - 0.5) * 26,
          sway: L.sway * (0.45 + Math.random() * 1.1),
          sp: 0.55 + Math.random() * 1.35,
          sp2: 1.15 + Math.random() * 1.75,
          ph: Math.random() * Math.PI * 2,
          ph2: Math.random() * Math.PI * 2,
          d: L.d,
          alpha: L.alpha * (0.65 + Math.random() * 0.35),
          glow: L.glow,
          threshold: (i + Math.random() * 0.85) / L.count,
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
      if (stage.offsetWidth && (stage.offsetWidth !== lastLayoutSw || stage.offsetHeight !== lastLayoutSh)) {
        layoutOverlays();
      }
      const [ndx, ndy] = shiftAt(0.60);
      const newsTx = `translate3d(${(ndx * sw / W).toFixed(2)}px, ${(ndy * sh / H).toFixed(2)}px, 0)`;
      newsWrap.style.transform = newsTx;
      if (ballWrap) ballWrap.style.transform = newsTx;
      const [bdx, bdy] = shiftAt(0.89);
      baronWrap.style.transform = `translate3d(${(bdx * sw / W).toFixed(2)}px, ${(bdy * sh / H).toFixed(2)}px, 0)`;
      const baronTime = window.JuggleCityAudio?.getBaronPlaybackTime?.();
      actor.classList.toggle("playing-song", baronTime != null);
      if (baronTime != null) actor.style.animationDelay = -(baronTime % 0.86) + "s";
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

      // 2. Живой дискретный свет в окнах каньона (microWins) и зданий (Store, News, School): держит 12..38с, переключение 0.12с
      for (const w of microWins) {
        const a = evalWindowAlpha(t, w);
        if (a <= 0.01) continue;
        const [wx, wy] = shiftAt(w.d);
        ctx.globalAlpha = a;
        ctx.fillStyle = w.c;
        ctx.fillRect(w.x + wx, w.y + wy, w.w, w.h);
      }
      for (const w of buildingWins) {
        const a = evalWindowAlpha(t, w);
        if (a <= 0.01) continue;
        const [wx, wy] = shiftAt(w.d);
        ctx.globalAlpha = a;
        ctx.fillStyle = w.c;
        ctx.fillRect(w.x + wx, w.y + wy, w.w, w.h);
        ctx.globalAlpha = a * 0.28;
        ctx.fillRect(w.x + wx - 1.5, w.y + wy - 1.5, w.w + 3, w.h + 3);
      }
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
      drawStoreCascade3D(ctx, 248 + stx, 370 + sty, t * motionScale, storeHover);

      // 7. Многослойные микро-пешеходы + колыхание ветра в кронах + блики воды + фонари
      drawCityPedestrians(ctx, t, shiftAt, reducedMotion);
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

      // 8. Барон: пульс вывески «ШОУ» + прожекторы/ноты и танец СТРОГО по клику (baronDancing)
      const baronActive = baronDancing ? 1 : 0;
      const baronGlow = baronDancing ? 1 : (hoveredId === "baron_monument" ? 0.2 : 0);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const showPulse = (0.16 + baronGlow * 0.26) * (0.65 + 0.35 * Math.sin(t * (3.4 + baronGlow * 5.2)));
      const sg = ctx.createRadialGradient(975 + bdx, 597 + bdy, 4, 975 + bdx, 597 + bdy, 58);
      sg.addColorStop(0, `rgba(255, 212, 102, ${showPulse.toFixed(3)})`);
      sg.addColorStop(0.55, `rgba(255, 110, 210, ${(showPulse * 0.45).toFixed(3)})`);
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(920 + bdx, 570 + bdy, 112, 56);
      const subPulse = (0.12 + baronGlow * 0.24) * (0.62 + 0.38 * Math.sin(t * (2.9 + baronGlow * 4.6) + 1.4));
      const bg2 = ctx.createRadialGradient(987 + bdx, 637 + bdy, 4, 987 + bdx, 637 + bdy, 50);
      bg2.addColorStop(0, `rgba(255, 96, 224, ${subPulse.toFixed(3)})`);
      bg2.addColorStop(0.55, `rgba(255, 196, 92, ${(subPulse * 0.5).toFixed(3)})`);
      bg2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bg2;
      ctx.fillRect(940 + bdx, 616 + bdy, 96, 44);
      ctx.restore();
      SHOW_BULBS.forEach(([bx, by], i) => {
        const on = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (4.2 + baronGlow * 7) + i * 0.85));
        const lg = ctx.createRadialGradient(bx + bdx, by + bdy, 1, bx + bdx, by + bdy, 8 + baronGlow * 4);
        lg.addColorStop(0, `rgba(255, 250, 210, ${on.toFixed(2)})`);
        lg.addColorStop(1, "rgba(255, 185, 60, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.arc(bx + bdx, by + bdy, 8 + baronGlow * 4, 0, Math.PI * 2); ctx.fill();
      });
      if (baronActive) {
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
      drawFgSlackliner(fgCtx, t, reducedMotion);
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
            const L = snowLayers[f.li];
            const respawnFlake = () => {
              f.y = -12 - Math.random() * 20;
              f.x = Math.random() * W;
              f.vy = L.vyMin + Math.random() * (L.vyMax - L.vyMin);
              f.vx = L.vx + (Math.random() - 0.5) * 26;
              f.ph = Math.random() * Math.PI * 2;
              f.ph2 = Math.random() * Math.PI * 2;
            };
            const eddyX = Math.sin(t * f.sp + f.ph) * f.sway + Math.cos(t * f.sp2 + f.ph2) * (f.sway * 0.55);
            const prevY = f.y;
            const eddyY = Math.sin(t * f.sp2 * 0.8 + f.ph) * 5.5;
            f.y += Math.max(10, f.vy + eddyY * swayScale) * dt * snowSpeedScale;
            f.x += (f.vx + (globalWind + eddyX) * swayScale) * dt * snowSpeedScale;
            if (f.y > H + 14) respawnFlake();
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
                const addH = f.r * 0.22;
                a[2] += addH * (1 - u);
                b[2] += addH * u;
                // Естественное осыпание крутых пиков на соседей (без искусственного потолка высоты!)
                for (const idx of [right - 1, right]) {
                  const cur = drift.points[idx];
                  for (const nbIdx of [idx - 1, idx + 1]) {
                    const nb = drift.points[nbIdx];
                    if (nb && cur[2] - nb[2] > 4.2) {
                      const slip = (cur[2] - nb[2] - 4.2) * 0.32;
                      cur[2] -= slip;
                      nb[2] += slip * 0.92;
                    }
                  }
                }
                respawnFlake();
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
          baronDancing = false;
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
