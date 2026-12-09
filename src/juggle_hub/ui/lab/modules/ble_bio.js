/* Модуль Web Bluetooth API для нагрудных датчиков ЧСС/HRV (сервис 0x180D / 0x2A37, T-61). */

export const BLE_HR_SERVICE = 0x180d;
export const BLE_HR_CHAR = 0x2a37;

/**
 * Декодирует бинарный пакет GATT Heart Rate Measurement (Bluetooth SIG 0x2A37).
 * Возвращает { hrBpm, sensorContact, rrMs: number[] }.
 */
export function parseHeartRateMeasurement(dataView) {
  if (!dataView || dataView.byteLength < 2) {
    throw new Error("Пустой пакет Heart Rate Measurement");
  }
  const flags = dataView.getUint8(0);
  const hr16Bit = (flags & 0x01) !== 0;
  const contactSupported = (flags & 0x04) !== 0;
  const contactDetected = (flags & 0x02) !== 0;
  const energyPresent = (flags & 0x08) !== 0;
  const rrPresent = (flags & 0x10) !== 0;

  let offset = 1;
  let hrBpm = 0;
  if (hr16Bit) {
    if (dataView.byteLength < 3) throw new Error("Недостаточно байт для 16-бит ЧСС");
    hrBpm = dataView.getUint16(offset, true);
    offset += 2;
  } else {
    hrBpm = dataView.getUint8(offset);
    offset += 1;
  }
  if (energyPresent) offset += 2;

  const rrMs = [];
  if (rrPresent) {
    while (offset + 1 < dataView.byteLength) {
      const raw = dataView.getUint16(offset, true);
      offset += 2;
      // Стандарт BLE: единица = 1/1024 секунды -> мс
      const ms = Math.round((raw / 1024) * 10000) / 10;
      rrMs.push(ms); // Отсечки выполняются ниже с сохранением индексов RR.
    }
  }
  return {
    hrBpm,
    sensorContact: contactSupported ? contactDetected : true,
    rrMs,
  };
}

/**
 * Фильтр эктопических выбросов RR-интервалов (P1_2, стандарт «НейроОптима»):
 * базовая физиологическая отсечка [280; 2000] мс + отклонение не более ±20% от скользящей медианы.
 */
export function filterEctopicRR(rrList, windowSize = 7, maxRelDev = 0.20) {
  const input = rrList || [];
  const phys = input.map((value, index) => ({ value, index }))
    .filter(({ value }) => Number.isFinite(value) && value >= 280 && value <= 2000);
  const half = Math.max(1, Math.floor(windowSize / 2));
  const clean = [], indices = [];
  for (let i = 0; i < phys.length; i++) {
    const win = phys.slice(Math.max(0, i - half), i + half + 1)
      .map(({ value }) => value).sort((a, b) => a - b);
    const mid = win.length % 2 === 1
      ? win[(win.length - 1) >> 1]
      : (win[(win.length >> 1) - 1] + win[win.length >> 1]) / 2;
    if (phys.length < 3 || (mid > 0 && Math.abs(phys[i].value - mid) / mid <= maxRelDev)) {
      clean.push(phys[i].value);
      indices.push(phys[i].index);
    }
  }
  return { clean, indices, removed: input.length - clean.length };
}

/**
 * Расчёт индекса напряжения Баевского (SI, у.е.) по очищенным RR-интервалам (мс):
 * SI = AMo / (2 * Mo * MxDMn), где шаг гистограммы 50 мс, Mo и MxDMn в секундах, AMo в %.
 */
export function computeBaevskySI(cleanRrMs, binMs = 50) {
  if (!Array.isArray(cleanRrMs) || cleanRrMs.length < 5
      || !Number.isFinite(binMs) || binMs <= 0
      || cleanRrMs.some((v) => !Number.isFinite(v) || v <= 0)) return null;
  let minRr = Infinity;
  let maxRr = -Infinity;
  const bins = new Map();
  for (const v of cleanRrMs) {
    if (v < minRr) minRr = v;
    if (v > maxRr) maxRr = v;
    const key = Math.floor(v / binMs) * binMs;
    bins.set(key, (bins.get(key) || 0) + 1);
  }
  let bestKey = 0;
  let maxCount = 0;
  for (const [k, cnt] of bins.entries()) {
    if (cnt > maxCount) {
      maxCount = cnt;
      bestKey = k;
    }
  }
  const moSec = (bestKey + binMs / 2) / 1000;
  const amoPct = (maxCount / cleanRrMs.length) * 100;
  const mxdmnSec = (maxRr - minRr) / 1000;
  if (moSec <= 0 || mxdmnSec <= 1e-12) return null;
  const si = amoPct / (2 * moSec * mxdmnSec);
  return Number.isFinite(si) ? Math.round(si * 10) / 10 : null;
}

/** Расчёт RMSSD, SDNN (мс) и индекса напряжения Баевского SI по очищенным R-R интервалам (P1_2). */
export function computeHrvMetrics(rrList) {
  const { clean: valid, indices, removed } = filterEctopicRR(rrList);
  if (valid.length < 2) {
    return { rmssd_ms: null, sdnn_ms: null, mean_rr_ms: null, baevsky_si: null, ectopic_removed: removed };
  }
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const varSum = valid.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  const sdnn = Math.sqrt(varSum / valid.length);
  let diffSq = 0;
  let pairs = 0;
  for (let i = 1; i < valid.length; i++) {
    if (indices[i] !== indices[i - 1] + 1) continue;
    pairs++;
    const d = valid[i] - valid[i - 1];
    diffSq += d * d;
  }
  const rmssd = pairs ? Math.sqrt(diffSq / pairs) : null;
  const baevskySi = computeBaevskySI(valid);
  return {
    rmssd_ms: rmssd === null ? null : Math.round(rmssd * 10) / 10,
    sdnn_ms: Math.round(sdnn * 10) / 10,
    mean_rr_ms: Math.round(mean * 10) / 10,
    baevsky_si: baevskySi,
    ectopic_removed: removed,
  };
}

export function createBleBioClient({ onPacket = () => {}, onStatus = () => {}, getPhase = () => "active" } = {}) {
  let device = null;
  let characteristic = null;
  const rrWindow = [];
  const RR_WINDOW_MAX = 40;
  let windowPhase;
  function resetWindow() {
    rrWindow.length = 0;
    windowPhase = undefined;
  }

  function isSupported() {
    return typeof navigator !== "undefined" && Boolean(navigator.bluetooth);
  }

  function handleValueChanged(event) {
    try {
      const phase = getPhase();
      if (phase !== windowPhase) resetWindow();
      windowPhase = phase;
      const parsed = parseHeartRateMeasurement(event.target.value);
      for (const rr of parsed.rrMs) {
        rrWindow.push(rr);
        if (rrWindow.length > RR_WINDOW_MAX) rrWindow.shift();
      }
      const hrv = computeHrvMetrics(parsed.rrMs.length ? rrWindow : []);
      onPacket({
        source: "bio",
        signal_source: "hardware",
        device_id: device?.name || "ble_hr_belt",
        phase,
        ts_ms: Date.now(),
        hr_bpm: parsed.hrBpm,
        rr_ms: parsed.rrMs,
        rmssd_ms: hrv.rmssd_ms,
        sdnn_ms: hrv.sdnn_ms,
        baevsky_si: hrv.baevsky_si,
        ectopic_removed: hrv.ectopic_removed,
        signal_quality: parsed.sensorContact ? (rrWindow.length >= 4 ? 0.96 : 0.75) : 0.1,
        leads_off: !parsed.sensorContact,
      });
    } catch (_) {}
  }

  async function connect() {
    disconnect();
    if (!isSupported()) throw new Error("Web Bluetooth API недоступен (нужен Chrome/Edge по HTTPS или localhost)");
    device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [BLE_HR_SERVICE] }],
      optionalServices: [BLE_HR_SERVICE],
    });
    device.addEventListener("gattserverdisconnected", () => {
      resetWindow();
      characteristic?.removeEventListener("characteristicvaluechanged", handleValueChanged);
      characteristic = null;
      onStatus({ connected: false, name: device?.name || "" });
    });
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(BLE_HR_SERVICE);
    characteristic = await service.getCharacteristic(BLE_HR_CHAR);
    await characteristic.startNotifications();
    characteristic.addEventListener("characteristicvaluechanged", handleValueChanged);
    onStatus({ connected: true, name: device.name || "BLE HR/HRV" });
    return device.name || "BLE HR/HRV";
  }

  function disconnect() {
    resetWindow();
    try {
      if (characteristic) characteristic.removeEventListener("characteristicvaluechanged", handleValueChanged);
      if (device && device.gatt && device.gatt.connected) device.gatt.disconnect();
    } catch (_) {}
    characteristic = null;
    onStatus({ connected: false, name: "" });
  }

  return { isSupported, connect, disconnect, isConnected: () => Boolean(device?.gatt?.connected) };
}
