// -*- coding: utf-8 -*-
// 3D биомеханический инструктор НЕЙРОКУ (Three.js r170, 100% оффлайн, T-59)
// Анатомический 3D-человек с 5 суставчатыми пальцами на каждой руке,
// сидячим/стоячим режимом, 3D-плоскостью жонглирования, дугами, кольцами ловли и углами локтей.
import * as THREE from "./vendor/three.module.min.js";
import { BODY, BALL_RADIUS, clamp } from "./juggle_physics.js";

const CAMERA_PRESETS = {
  front:        { az: 0.00, el: 0.05, dist: 2.38, target: [0, 1.36, 0.20] },
  threeQuarter: { az: 0.42, el: 0.12, dist: 2.26, target: [0, 1.36, 0.22] },
  pov:          { az: Math.PI, el: 0.14, dist: 1.44, target: [0, 1.36, 0.30] },
  hands:        { az: 0.24, el: 0.34, dist: 0.96, target: [0, 1.15, 0.35] },
};

const _v2 = new THREE.Vector2();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _upY = new THREE.Vector3(0, 1, 0);
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();

const CLOUD_4D_MAX = 1800;
const _cloudMat = new THREE.Matrix4();
const _cloudPos = new THREE.Vector3();
const _cloudScale = new THREE.Vector3();
const _cloudQuat = new THREE.Quaternion();
const _cloudCol = new THREE.Color();
const _cOutFresh = new THREE.Color(0xff3b5c);
const _cOutCool = new THREE.Color(0xb91c1c);
const _cHeatHot = new THREE.Color(0xfde047);
const _cHeatWarm = new THREE.Color(0x67e8f9);
const _cHeatMid = new THREE.Color(0x10b981);
const _cHeatCold = new THREE.Color(0x1d4ed8);
const _cFullStart = new THREE.Color(0x06b6d4);
const _cFullMid = new THREE.Color(0x34d399);
const _cFullEnd = new THREE.Color(0xfbbf24);

function makeBallTexture(hexColor) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = hexColor;
  g.fillRect(0, 0, 256, 128);
  // 4-панельные швы профессионального мяча для жонглирования — сразу видно вращение
  g.strokeStyle = "rgba(255,255,255,0.68)";
  g.lineWidth = 4;
  for (let x = 32; x < 256; x += 64) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 128);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(0, 64);
  g.lineTo(256, 64);
  g.strokeStyle = "rgba(15,23,42,0.22)";
  g.lineWidth = 5;
  g.stroke();
  // Контрастные светлые клинья для читаемого вращения
  g.fillStyle = "rgba(255,255,255,0.20)";
  g.fillRect(0, 0, 64, 64);
  g.fillRect(128, 64, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLimbMesh(rTop, rBot, mat) {
  // Единичный цилиндр высотой 1 по оси Y + полусферы на концах (капсула с конусностью)
  const grp = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1.0, 16), mat);
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  grp.add(shaft);
  const capTop = new THREE.Mesh(new THREE.SphereGeometry(rTop, 14, 10), mat);
  capTop.position.y = 0.5;
  capTop.castShadow = true;
  grp.add(capTop);
  const capBot = new THREE.Mesh(new THREE.SphereGeometry(rBot, 14, 10), mat);
  capBot.position.y = -0.5;
  capBot.castShadow = true;
  grp.add(capBot);
  grp.userData = { shaft, capTop, capBot, rTop, rBot };
  return grp;
}

function placeLimb(grp, pStart, pEnd) {
  _vA.set(pStart.x, pStart.y, pStart.z);
  _vB.set(pEnd.x, pEnd.y, pEnd.z);
  _vDir.subVectors(_vB, _vA);
  const len = Math.max(0.001, _vDir.length());
  _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
  grp.position.copy(_vMid);
  _vDir.divideScalar(len);
  _quat.setFromUnitVectors(_upY, _vDir);
  grp.quaternion.copy(_quat);
  const { shaft, capTop, capBot } = grp.userData;
  shaft.scale.set(1, len, 1);
  capTop.position.y = len * 0.5;
  capBot.position.y = -len * 0.5;
}

function createFingerChain(lengths, radii, skinMat, padMat) {
  // Каждая фаланга вытянута по +Z; сгибание вверх к ладони (+Y) = отрицательный rotation.x!
  const joints = [];
  let parent = new THREE.Group();
  const root = parent;

  for (let i = 0; i < lengths.length; i++) {
    const len = lengths[i];
    const r0 = radii[i];
    const r1 = radii[i + 1] ?? r0 * 0.82;
    const joint = new THREE.Group();
    if (i > 0) joint.position.z = lengths[i - 1];

    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(r0 * 1.03, 10, 8), skinMat);
    knuckle.castShadow = true;
    joint.add(knuckle);

    const phalanx = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 10), skinMat);
    phalanx.rotation.x = Math.PI / 2;
    phalanx.position.z = len * 0.5;
    phalanx.castShadow = true;
    phalanx.receiveShadow = true;
    joint.add(phalanx);

    // Подушечка на ладонной стороне (+Y) для мгновенной читаемости стороны кисти
    if (i === lengths.length - 1) {
      const tip = new THREE.Mesh(new THREE.SphereGeometry(r1 * 1.02, 10, 8), padMat);
      tip.position.z = len;
      tip.castShadow = true;
      joint.add(tip);
    }

    parent.add(joint);
    joints.push(joint);
    parent = joint;
  }
  return { root, joints };
}

function createArticulatedHand(sideSign, mats) {
  // Локальные оси кисти (совпадают с juggle_physics.js):
  //   +X * sideSign = лучевая сторона (БОЛЬШОЙ ПАЛЕЦ, снаружи при супинации!)
  //   -X * sideSign = локтевая сторона (МИЗИНЕЦ, ближе к центру тела)
  //   +Y = ладонная поверхность (к мячу!)
  //   -Y = тыльная сторона кисти
  //   +Z = от запястья (-0.044) к костяшкам (+0.038) и кончикам пальцев
  const root = new THREE.Group();

  // Основной объём ладони (скруглённая анатомическая форма)
  const palmBody = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.021, 0.078), mats.skin);
  palmBody.position.set(0, -0.001, -0.002);
  palmBody.castShadow = true;
  palmBody.receiveShadow = true;
  root.add(palmBody);

  // Тыльный и боковые скругления ладони
  const knuckleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.074, 12), mats.skin);
  knuckleBar.rotation.z = Math.PI / 2;
  knuckleBar.position.set(0, -0.001, 0.036);
  knuckleBar.castShadow = true;
  root.add(knuckleBar);

  // Выделенная светлая ладонная чашечка (+Y) — сразу видна супинация кисти!
  const palmPad = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.035, 0.007, 16), mats.palmPad);
  palmPad.scale.set(1.05, 1.0, 1.05);
  palmPad.position.set(0, 0.0095, 0.002);
  palmPad.receiveShadow = true;
  root.add(palmPad);

  // Тонкая тыльная пластина (слегка темнее, чтобы отличать верх и низ ладони с любого ракурса)
  const dorsalPlate = new THREE.Mesh(new THREE.BoxGeometry(0.070, 0.005, 0.066), mats.dorsal);
  dorsalPlate.position.set(0, -0.0115, -0.003);
  root.add(dorsalPlate);

  // Тенар (мышца основания большого пальца)
  const thenar = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), mats.palmPad);
  thenar.scale.set(0.95, 0.68, 1.35);
  thenar.position.set(sideSign * 0.025, 0.004, -0.014);
  root.add(thenar);

  // Цветной манжет на запястье (плавно стыкует предплечье и кисть; Л=бирюза, П=индиго)
  const cuffMat = sideSign > 0 ? mats.cuffLeft : mats.cuffRight;
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.026, 0.032, 16), cuffMat);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, 0, -0.062);
  cuff.castShadow = true;
  root.add(cuff);

  // 4 пальца: указательный, средний, безымянный, мизинец (по 3 фаланги каждый!)
  const fingerSpecs = [
    { name: "index",  x:  0.027, len: [0.035, 0.023, 0.017], r: [0.0078, 0.0068, 0.0058, 0.0048], splay:  0.09, bias: -0.05 },
    { name: "middle", x:  0.009, len: [0.039, 0.025, 0.018], r: [0.0081, 0.0070, 0.0060, 0.0050], splay:  0.02, bias:  0.00 },
    { name: "ring",   x: -0.009, len: [0.036, 0.023, 0.017], r: [0.0076, 0.0066, 0.0056, 0.0047], splay: -0.04, bias:  0.05 },
    { name: "pinky",  x: -0.026, len: [0.028, 0.018, 0.015], r: [0.0068, 0.0059, 0.0050, 0.0043], splay: -0.10, bias:  0.10 },
  ];
  const fingers = fingerSpecs.map((spec) => {
    const chain = createFingerChain(spec.len, spec.r, mats.skin, mats.palmPad);
    chain.root.position.set(sideSign * spec.x, 0.001, 0.037);
    root.add(chain.root);
    return { ...spec, ...chain };
  });

  // Противопоставленный большой палец (3 звена, оппозиция к ладони!)
  const thumb = createFingerChain([0.030, 0.025, 0.020], [0.0094, 0.0082, 0.0070, 0.0058], mats.skin, mats.palmPad);
  thumb.root.position.set(sideSign * 0.035, 0.003, -0.012);
  root.add(thumb.root);

  return { root, fingers, thumb, sideSign };
}

function updateArticulatedHand(handRig, handState) {
  const { palm, basis, fingerCurl } = handState;
  const { basisX, basisY, basisZ } = basis;
  handRig.root.position.set(palm.x, palm.y, palm.z);
  _mat4.makeBasis(
    _vA.set(basisX.x, basisX.y, basisX.z),
    _vB.set(basisY.x, basisY.y, basisY.z),
    _vDir.set(basisZ.x, basisZ.y, basisZ.z)
  );
  handRig.root.quaternion.setFromRotationMatrix(_mat4);

  const s = handRig.sideSign;
  for (const f of handRig.fingers) {
    const c = clamp(fingerCurl + f.bias * fingerCurl, 0, 1);
    f.root.rotation.y = s * f.splay * (1.0 - 0.55 * c);
    f.joints[0].rotation.x = -(0.08 + 0.52 * c);
    f.joints[1].rotation.x = -(0.12 + 0.68 * c);
    f.joints[2].rotation.x = -(0.08 + 0.46 * c);
  }
  const tc = clamp(fingerCurl, 0, 1);
  handRig.thumb.root.rotation.y = s * (0.68 - 0.34 * tc);
  handRig.thumb.root.rotation.z = -s * (0.18 + 0.28 * tc);
  handRig.thumb.joints[0].rotation.x = -(0.14 + 0.36 * tc);
  handRig.thumb.joints[1].rotation.x = -(0.10 + 0.46 * tc);
  handRig.thumb.joints[2].rotation.x = -(0.08 + 0.38 * tc);
}

function createHumanRig(mats) {
  const root = new THREE.Group();

  // Верхняя часть тела (смещается вниз в сидячем режиме и при приседе за мячом)
  const upperGroup = new THREE.Group();
  root.add(upperGroup);

  // Поворотный шарнир корпуса в тазу (позволяет естественно наклоняться вперёд при поднятии мяча)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, BODY.pelvisY, 0);
  upperGroup.add(torsoPivot);

  const torsoOffset = new THREE.Group();
  torsoOffset.position.set(0, -BODY.pelvisY, 0);
  torsoPivot.add(torsoOffset);

  // Скульптурный торс (LatheGeometry с анатомической линией талии и грудной клетки)
  const torsoPts = [
    new THREE.Vector2(0.001, 0.90),
    new THREE.Vector2(0.145, 0.92),
    new THREE.Vector2(0.152, 0.99),
    new THREE.Vector2(0.135, 1.11), // талия
    new THREE.Vector2(0.158, 1.25),
    new THREE.Vector2(0.182, 1.38), // грудь
    new THREE.Vector2(0.172, 1.445),
    new THREE.Vector2(0.068, 1.475),
    new THREE.Vector2(0.001, 1.48),
  ];
  const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 24), mats.shirt);
  torsoMesh.scale.set(1.06, 1.0, 0.68);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoOffset.add(torsoMesh);

  // Центральная клиническая линия осанки на груди (ориентир симметрии L/R!)
  const sternumLine = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.36, 0.008), mats.accent);
  sternumLine.position.set(0, 1.24, 0.118);
  torsoOffset.add(sternumLine);

  // Плечевой пояс / ключицы и дельты
  const shoulderBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, BODY.shoulderX * 1.72, 8, 16), mats.shirt);
  shoulderBar.rotation.z = Math.PI / 2;
  shoulderBar.position.set(0, BODY.shoulderY - 0.012, 0.0);
  shoulderBar.scale.set(1, 1, 0.88);
  shoulderBar.castShadow = true;
  torsoOffset.add(shoulderBar);

  // Шея (отдельный материал bodySkin — при виде со спины корпус и голова становятся полупрозрачными, а кисти остаются 100% чёткими!)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.11, 16), mats.bodySkin);
  neck.position.set(0, 1.505, 0.005);
  neck.castShadow = true;
  torsoOffset.add(neck);

  // Голова (поворачивается мягко в сторону зоны Апекса или вниз к упавшему мячу!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, BODY.headY, 0.01);
  torsoOffset.add(headPivot);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.104, 22, 18), mats.bodySkin);
  cranium.scale.set(0.90, 1.06, 0.96);
  cranium.castShadow = true;
  headPivot.add(cranium);

  // Скульптурный нос (сразу видна ориентация лица в ¾)
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.036, 10), mats.bodySkin);
  nose.rotation.x = Math.PI * 0.44;
  nose.position.set(0, -0.004, 0.104);
  headPivot.add(nose);

  // Уши
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.020, 10, 8), mats.bodySkin);
    ear.scale.set(0.45, 1.05, 0.72);
    ear.position.set(s * 0.094, 0.0, -0.005);
    headPivot.add(ear);
  }

  // Аккуратная причёска тренера (чисто над лбом и бровями)
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.106, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.50),
    mats.hair
  );
  hair.scale.set(0.91, 1.02, 0.98);
  hair.position.set(0, 0.024, -0.015);
  hair.rotation.x = -0.36;
  hair.castShadow = true;
  headPivot.add(hair);

  // Причёска Нео (гладко зачёсанные назад и по вискам иссиня-чёрные волосы, статичный меш)
  const neoHair = new THREE.Group();
  const neoHairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.108, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    mats.neoHair
  );
  neoHairCrown.scale.set(0.92, 1.05, 1.01);
  neoHairCrown.position.set(0, 0.022, -0.018);
  neoHairCrown.rotation.x = -0.46;
  neoHairCrown.castShadow = true;
  neoHair.add(neoHairCrown);
  for (const s of [-1, 1]) {
    const sideburn = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.048, 0.036), mats.neoHair);
    sideburn.position.set(s * 0.089, 0.012, 0.018);
    sideburn.rotation.z = s * 0.08;
    neoHair.add(sideburn);
  }
  neoHair.visible = false;
  headPivot.add(neoHair);

  // Тёмные безоправные очки Нео (статичный меш на headPivot: овальные линзы + тонкая переносица + дужки к ушам)
  const neoGlasses = new THREE.Group();
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.026, 8), mats.neoFrame);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, 0.017, 0.102);
  neoGlasses.add(bridge);
  for (const s of [-1, 1]) {
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 12), mats.neoLens);
    lens.scale.set(1.18, 0.66, 0.24);
    lens.position.set(s * 0.036, 0.015, 0.098);
    lens.rotation.y = s * 0.20;
    lens.rotation.z = -s * 0.06;
    lens.castShadow = true;
    neoGlasses.add(lens);

    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.0045, 0.096), mats.neoFrame);
    temple.position.set(s * 0.078, 0.016, 0.048);
    temple.rotation.y = s * 0.14;
    neoGlasses.add(temple);
  }
  neoGlasses.visible = false;
  headPivot.add(neoGlasses);

  // Брови и глаза
  const eyes = [];
  for (const s of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.006, 0.008), mats.hair);
    brow.position.set(s * 0.034, 0.036, 0.092);
    brow.rotation.z = -s * 0.06;
    headPivot.add(brow);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), mats.eyeWhite);
    sclera.position.set(s * 0.034, 0.014, 0.088);
    headPivot.add(sclera);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 10, 8), mats.pupil);
    pupil.position.set(0, 0, 0.010);
    sclera.add(pupil);
    eyes.push(sclera);
  }

  // Ноги (два набора суставов для плавного переключения Стоя / Сидя)
  const legs = [-1, 1].map((s) => ({
    side: s,
    thigh: createLimbMesh(0.072, 0.056, mats.pants),
    shin: createLimbMesh(0.052, 0.038, mats.pants),
    foot: (() => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.052, 0.21), mats.shoes);
      f.castShadow = true;
      f.receiveShadow = true;
      return f;
    })(),
  }));
  legs.forEach((l) => { root.add(l.thigh, l.shin, l.foot); });

  // Реабилитационный стул (виден автоматически в сидячем режиме)
  const chair = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.44), mats.chair);
  seat.position.set(0, 0.48, 0.04);
  seat.castShadow = true;
  seat.receiveShadow = true;
  chair.add(seat);
  const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.045), mats.chair);
  backRest.position.set(0, 0.72, -0.17);
  backRest.castShadow = true;
  chair.add(backRest);
  for (const lx of [-0.19, 0.19]) {
    for (const lz of [-0.14, 0.21]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.48, 10), mats.chairMetal);
      leg.position.set(lx, 0.24, lz);
      leg.castShadow = true;
      chair.add(leg);
    }
  }
  chair.visible = false;
  root.add(chair);

  // Длинный чёрный плащ Нео (строго статичный 3D-объект без физики ткани: воротник-стойка, лацканы и фалды до колен/голени)
  const neoCoatUpper = new THREE.Group();
  const coatCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.098, 0.114, 0.086, 20, 1, true, Math.PI * 0.20, Math.PI * 1.60),
    mats.neoCoat
  );
  coatCollar.position.set(0, 1.488, -0.004);
  coatCollar.scale.set(1.04, 1.0, 0.84);
  coatCollar.castShadow = true;
  neoCoatUpper.add(coatCollar);

  for (const s of [-1, 1]) {
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.28, 0.018), mats.neoCoat);
    lapel.position.set(s * 0.068, 1.30, 0.116);
    lapel.rotation.z = s * 0.14;
    lapel.rotation.y = s * 0.18;
    lapel.castShadow = true;
    neoCoatUpper.add(lapel);
  }
  neoCoatUpper.visible = false;
  torsoOffset.add(neoCoatUpper);

  const neoCoatSkirtPivot = new THREE.Group();
  neoCoatSkirtPivot.position.set(0, BODY.pelvisY, 0);
  const neoCoatSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.152, 0.252, 0.64, 24, 1, true, Math.PI * 0.16, Math.PI * 1.68),
    mats.neoCoat
  );
  neoCoatSkirt.position.set(0, -0.32, -0.012);
  neoCoatSkirt.scale.set(1.08, 1.0, 0.80);
  neoCoatSkirt.castShadow = true;
  neoCoatSkirt.receiveShadow = true;
  neoCoatSkirtPivot.add(neoCoatSkirt);
  neoCoatSkirtPivot.visible = false;
  upperGroup.add(neoCoatSkirtPivot);

  // Руки: плечо -> локоть -> предплечье + суставчатая кисть с 5 пальцами
  const arms = [0, 1].map((handSide) => {
    const sideSign = handSide === 0 ? -1 : 1;
    const upperArm = createLimbMesh(0.046, 0.038, mats.shirt);
    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), mats.skin);
    elbowJoint.castShadow = true;
    const forearm = createLimbMesh(0.036, 0.025, mats.skin);
    const hand = createArticulatedHand(sideSign, mats);
    root.add(upperArm, elbowJoint, forearm, hand.root);
    return { handSide, sideSign, upperArm, elbowJoint, forearm, hand };
  });

  return {
    root, upperGroup, torsoPivot, headPivot, eyes, legs, chair, arms,
    hair, neoHair, neoGlasses, neoCoatUpper, neoCoatSkirt: neoCoatSkirtPivot,
  };
}

function createElbowArcLine() {
  const geo = new THREE.BufferGeometry();
  const pts = new Float32Array(13 * 3);
  geo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.92 });
  return new THREE.Line(geo, mat);
}

function updateElbowArc(line, hand) {
  const { shoulder, elbow, wrist, elbowDeg } = hand;
  const u1 = _vA.set(shoulder.x - elbow.x, shoulder.y - elbow.y, shoulder.z - elbow.z).normalize();
  const u2 = _vB.set(wrist.x - elbow.x, wrist.y - elbow.y, wrist.z - elbow.z).normalize();
  const radius = 0.085;
  const posAttr = line.geometry.attributes.position;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    _vMid.copy(u1).lerp(u2, t).normalize().multiplyScalar(radius);
    posAttr.setXYZ(i, elbow.x + _vMid.x, elbow.y + _vMid.y, elbow.z + _vMid.z);
  }
  posAttr.needsUpdate = true;
  const ok90 = elbowDeg >= 75 && elbowDeg <= 105;
  line.material.color.setHex(ok90 ? 0x10b981 : 0xf59e0b);
}

export class Juggler3DScene {
  constructor(hostEl, opts = {}) {
    this.hostEl = hostEl;
    this.guidesVisible = true;
    this.activePreset = "front";
    this.wheelMode = "rotate"; // "rotate" (колёсико крутит 360°) | "zoom" (колёсико приближает)
    this.leftDragOrbit = opts.leftDragOrbit !== undefined ? Boolean(opts.leftDragOrbit) : true;
    this.appearance = "trainer";
    this.seatOffsetY = 0;
    this._bodyOpacity = 1.0;
    this._bodyGhostActive = false;
    this._disposed = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1220);

    const w = Math.max(200, hostEl.clientWidth || 420);
    const h = Math.max(220, hostEl.clientHeight || 620);
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.08, 300);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.className = "stage-3d-canvas";
    this.hostEl.appendChild(this.renderer.domElement);

    // 3-точечный клинический свет (чтобы пальцы и ладони читались идеально!)
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.92);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff7ed, 1.35);
    key.position.set(1.8, 3.4, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 8;
    key.shadow.camera.left = -1.3;
    key.shadow.camera.right = 1.3;
    key.shadow.camera.top = 2.4;
    key.shadow.camera.bottom = -0.3;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.72);
    rim.position.set(-2.1, 2.3, -1.9);
    this.scene.add(rim);

    this.rimLight = rim;

    const palmFill = new THREE.PointLight(0xffffff, 0.65, 3.5);
    palmFill.position.set(0, 1.45, 1.35);
    this.scene.add(palmFill);

    // Пол студии и клиническая сетка
    const floorPad = new THREE.Mesh(
      new THREE.CircleGeometry(1.65, 48),
      new THREE.MeshStandardMaterial({ color: 0x0f192d, roughness: 0.92, metalness: 0.05 })
    );
    floorPad.rotation.x = -Math.PI / 2;
    floorPad.receiveShadow = true;
    this.scene.add(floorPad);
    this.floorPad = floorPad;

    const grid = new THREE.GridHelper(3.0, 15, 0x1e3a5f, 0x14243b);
    grid.position.y = 0.002;
    this.scene.add(grid);
    this.grid = grid;

    // Материалы анатомического 3D-человека (bodySkin и одежда плавно становятся полупрозрачными при взгляде со спины, а кисти/предплечья/мячи всегда 100% чёткие)
    this.mats = {
      shirt: new THREE.MeshStandardMaterial({ color: 0x334b6b, roughness: 0.72, metalness: 0.06 }),
      pants: new THREE.MeshStandardMaterial({ color: 0x24344d, roughness: 0.78, metalness: 0.05 }),
      shoes: new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.65, metalness: 0.14 }),
      bodySkin: new THREE.MeshStandardMaterial({ color: 0xe6b99c, roughness: 0.56, metalness: 0.02 }),
      skin: new THREE.MeshStandardMaterial({ color: 0xe6b99c, roughness: 0.56, metalness: 0.02 }),
      palmPad: new THREE.MeshStandardMaterial({ color: 0xf4d0ba, roughness: 0.50, metalness: 0.02 }),
      dorsal: new THREE.MeshStandardMaterial({ color: 0xd09e80, roughness: 0.64, metalness: 0.02 }),
      hair: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82, metalness: 0.04 }),
      eyeWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }),
      pupil: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, emissive: 0x0ea5e9, emissiveIntensity: 0.25 }),
      cuffLeft: new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.45, emissive: 0x0d9488, emissiveIntensity: 0.28 }),
      cuffRight: new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.45, emissive: 0x4f46e5, emissiveIntensity: 0.28 }),
      chair: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 }),
      chairMetal: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.68 }),
      neoHair: new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.42, metalness: 0.14 }),
      neoLens: new THREE.MeshStandardMaterial({ color: 0x040a07, roughness: 0.12, metalness: 0.72, emissive: 0x052e16, emissiveIntensity: 0.24 }),
      neoFrame: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.85 }),
      neoCoat: new THREE.MeshStandardMaterial({ color: 0x0a0f16, roughness: 0.58, metalness: 0.12, side: THREE.DoubleSide }),
    };
    this.bodyMats = [
      this.mats.shirt, this.mats.pants, this.mats.shoes, this.mats.bodySkin,
      this.mats.hair, this.mats.eyeWhite, this.mats.pupil, this.mats.accent,
      this.mats.chair, this.mats.chairMetal,
      this.mats.neoHair, this.mats.neoLens, this.mats.neoFrame, this.mats.neoCoat,
    ];

    this.rig = createHumanRig(this.mats);
    this.scene.add(this.rig.root);

    this._initGuides();
    this._initOrbit();
    this.ballEntries = new Map();
    this.pulseMeshes = [];
    if (opts.appearance) this.setAppearance(opts.appearance);
  }

  setAppearance(mode) {
    const isNeo = mode === "neo";
    this.appearance = isNeo ? "neo" : "trainer";
    this.rig.hair.visible = !isNeo;
    this.rig.neoHair.visible = isNeo;
    this.rig.neoGlasses.visible = isNeo;
    this.rig.neoCoatUpper.visible = isNeo;
    this.rig.neoCoatSkirt.visible = isNeo && !this.rig.chair.visible;
    this.mats.shirt.color.setHex(isNeo ? 0x0c121b : 0x334b6b);
    this.mats.pants.color.setHex(isNeo ? 0x090e15 : 0x24344d);
    this.mats.shoes.color.setHex(isNeo ? 0x05080d : 0x162033);
    this.mats.accent.color.setHex(isNeo ? 0x10b981 : 0x38bdf8);
    this.mats.accent.emissive.setHex(isNeo ? 0x059669 : 0x0ea5e9);
    this.mats.cuffLeft.color.setHex(isNeo ? 0x10b981 : 0x14b8a6);
    this.mats.cuffLeft.emissive.setHex(isNeo ? 0x047857 : 0x0d9488);
    this.mats.cuffRight.color.setHex(isNeo ? 0x22c55e : 0x6366f1);
    this.mats.cuffRight.emissive.setHex(isNeo ? 0x15803d : 0x4f46e5);
    this.scene.background.setHex(isNeo ? 0x040b08 : 0x0b1220);
    if (this.floorPad) this.floorPad.material.color.setHex(isNeo ? 0x06120c : 0x0f192d);
    if (this.rimLight) this.rimLight.color.setHex(isNeo ? 0x10b981 : 0x38bdf8);
    if (this.jugglePlane) this.jugglePlane.material.color.setHex(isNeo ? 0x10b981 : 0x38bdf8);
    if (this.jugglePlaneEdges) this.jugglePlaneEdges.material.color.setHex(isNeo ? 0x10b981 : 0x38bdf8);
    if (this.hostEl) this.hostEl.dataset.appearance = this.appearance;
  }

  _initGuides() {
    this.guidesGroup = new THREE.Group();
    this.scene.add(this.guidesGroup);

    // Вертикальная фронтальная плоскость жонглирования (z = BODY.juggleZ)
    const planeW = 0.88;
    const planeH = 1.25;
    const planeGeo = new THREE.PlaneGeometry(planeW, planeH);
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false,
    });
    this.jugglePlane = new THREE.Mesh(planeGeo, planeMat);
    this.jugglePlane.position.set(0, 1.52, BODY.juggleZ);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(planeGeo),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25 })
    );
    this.jugglePlaneEdges = edges;
    this.jugglePlane.add(edges);
    this.guidesGroup.add(this.jugglePlane);

    // Зона Апекса (ориентир мягкого панорамного взгляда на уровне глаз/лба)
    const apexGeo = new THREE.PlaneGeometry(0.76, 0.22);
    const apexMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false,
    });
    this.apexZone = new THREE.Mesh(apexGeo, apexMat);
    this.apexZone.position.set(0, 1.78, BODY.juggleZ + 0.002);
    this.apexZone.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(apexGeo),
      new THREE.LineBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.45 })
    ));
    this.guidesGroup.add(this.apexZone);

    // 3D-дуги углов локтей (зелёный 75°–105°, янтарный вне коридора)
    this.elbowArcs = [createElbowArcLine(), createElbowArcLine()];
    this.guidesGroup.add(this.elbowArcs[0], this.elbowArcs[1]);

    // Пул колец-вспышек в точках ловли (изумруд), выпуска (янтарь), хлопка (фиолетовый) и касания (голубой)
    const ringGeo = new THREE.RingGeometry(0.036, 0.052, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.pulsePool = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      );
      m.visible = false;
      this.guidesGroup.add(m);
      this.pulsePool.push(m);
    }

    // Яркий маркер-вспышка прямо между ладонями в момент хлопка (виден даже на паузе / +Кадр!)
    this.clapHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.048, 0.074, 28),
      new THREE.MeshBasicMaterial({ color: 0xe879f9, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    );
    this.clapHalo.visible = false;
    this.scene.add(this.clapHalo);

    // Мягкий янтарный маркер контакта с полом при солидарном падении (T-60)
    const dropRingGeo = new THREE.RingGeometry(BALL_RADIUS * 1.15, BALL_RADIUS * 2.1, 28);
    dropRingGeo.rotateX(-Math.PI / 2);
    this.dropFloorRing = new THREE.Mesh(
      dropRingGeo,
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
    );
    this.dropFloorRing.visible = false;
    this.scene.add(this.dropFloorRing);

    // T-82: 4D-облако траекторий мячей за 1 draw-call (InstancedMesh до 1800 сфер)
    const cloudGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.48, 10, 8);
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.cloud4dMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_4D_MAX);
    this.cloud4dMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cloud4dMesh.frustumCulled = false;
    this.cloud4dMesh.renderOrder = 4;
    this.cloud4dMesh.setColorAt(0, _cHeatMid);
    this.cloud4dMesh.count = 0;
    this.cloud4dMesh.visible = false;
    this.scene.add(this.cloud4dMesh);

    // Быстрый инстансинг 16..1600 шаров для гипер-каскада 60 FPS (без отдельных Mesh/CanvasTexture/arcLine)
    const hyperGeo = new THREE.SphereGeometry(BALL_RADIUS, 10, 8);
    const hyperMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.08 });
    this.hyperBallsMesh = new THREE.InstancedMesh(hyperGeo, hyperMat, 1600);
    this.hyperBallsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.hyperBallsMesh.frustumCulled = false;
    this.hyperBallsMesh.castShadow = false;
    this.hyperBallsMesh.receiveShadow = false;
    this.hyperBallsMesh.setColorAt(0, _cHeatMid);
    this.hyperBallsMesh.count = 0;
    this.hyperBallsMesh.visible = false;
    this.scene.add(this.hyperBallsMesh);
    this._lastAutoFrameKey = null;

    // T-82: 3D «Рамка ровности» + центральная ось симметрии X = 0 (12 рёбер + ось + перекрестие груди)
    const ctrlGeo = new THREE.BufferGeometry();
    ctrlGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(30 * 3), 3));
    this.controlFrameMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.controlFrameLines = new THREE.LineSegments(ctrlGeo, this.controlFrameMat);
    this.controlFrameLines.frustumCulled = false;
    this.controlFrameLines.renderOrder = 5;
    this.controlFrameLines.visible = false;
    this.scene.add(this.controlFrameLines);
  }

  _initOrbit() {
    const p = CAMERA_PRESETS[this.activePreset];
    this.orbit = {
      az: p.az, el: p.el, dist: p.dist,
      target: new THREE.Vector3(...p.target),
      goalAz: p.az, goalEl: p.el, goalDist: p.dist,
      goalTarget: new THREE.Vector3(...p.target),
      dragging: false, lastX: 0, lastY: 0,
    };
    const dom = this.renderer.domElement;
    dom.style.cursor = "grab";

    const onDown = (e) => {
      // Вращение: ЛКМ (если включён leftDragOrbit либо зажат Alt/Shift), СКМ (1) или ПКМ (2) в режиме рогатки
      const allowLeft = this.leftDragOrbit || e.altKey || e.shiftKey;
      const allowRight = !this.leftDragOrbit && e.button === 2;
      if (!(e.button === 1 || (e.button === 0 && allowLeft) || allowRight)) return;
      if (e.button === 1 || allowRight) e.preventDefault();
      this.orbit.dragging = true;
      this.orbit.lastX = e.clientX;
      this.orbit.lastY = e.clientY;
      dom.style.cursor = "grabbing";
    };
    const onMouseDownPreventMiddle = (e) => { if (e.button === 1) e.preventDefault(); };
    const onContextMenu = (e) => { if (!this.leftDragOrbit) e.preventDefault(); };
    const onMove = (e) => {
      if (!this.orbit.dragging) return;
      const dx = e.clientX - this.orbit.lastX;
      const dy = e.clientY - this.orbit.lastY;
      this.orbit.lastX = e.clientX;
      this.orbit.lastY = e.clientY;
      this.orbit.goalAz -= dx * 0.0085;
      this.orbit.goalEl = clamp(this.orbit.goalEl + dy * 0.007, -0.35, 1.28);
    };
    const onUp = () => {
      this.orbit.dragging = false;
      dom.style.cursor = "grab";
    };
    const onWheel = (e) => {
      e.preventDefault();
      const doRotate = (this.wheelMode === "rotate" && !e.ctrlKey) || e.shiftKey;
      if (doRotate) {
        this.orbit.goalAz += e.deltaY * 0.0032;
      } else {
        this.orbit.goalDist = clamp(this.orbit.goalDist * (1 + e.deltaY * 0.0008), 0.72, 95.0);
      }
    };
    const onDblClick = () => this.setPreset(this.activePreset);

    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("mousedown", onMouseDownPreventMiddle);
    dom.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });
    dom.addEventListener("dblclick", onDblClick);
    this._cleanupOrbit = () => {
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("mousedown", onMouseDownPreventMiddle);
      dom.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("dblclick", onDblClick);
    };
  }

  setWheelMode(mode) {
    this.wheelMode = mode === "zoom" ? "zoom" : "rotate";
  }

  setPreset(name) {
    const p = CAMERA_PRESETS[name] || CAMERA_PRESETS.front;
    this.activePreset = name in CAMERA_PRESETS ? name : "front";
    // Кратчайший угловой путь к новому ракурсу (без лишних оборотов после вращения колёсиком)
    const diff = Math.atan2(Math.sin(p.az - this.orbit.az), Math.cos(p.az - this.orbit.az));
    this.orbit.goalAz = this.orbit.az + diff;
    this.orbit.goalEl = p.el;
    this.orbit.goalDist = p.dist;
    this.orbit.goalTarget.set(p.target[0], p.target[1] + this.seatOffsetY, p.target[2]);
    this._lastAutoFrameKey = null;
  }

  autoFrameBallCount(nBalls, apexHeightM = 2.0, force = false) {
    const n = Math.max(0, Math.round(Number(nBalls) || 0));
    const apex = Number.isFinite(apexHeightM) && apexHeightM > 0.5
      ? apexHeightM
      : (n > 15 ? 2.4 + 3.4 * Math.log10(n) : (n >= 4 ? 1.85 + (n - 3) * 0.35 : 2.0));
    const key = `${n}:${Math.round(apex * 10)}:${this.activePreset}`;
    if (!force && this._lastAutoFrameKey === key) return;
    this._lastAutoFrameKey = key;
    const p = CAMERA_PRESETS[this.activePreset] || CAMERA_PRESETS.front;
    if (n <= 3 && apex <= 2.35) {
      this.orbit.goalDist = p.dist;
      this.orbit.goalTarget.set(p.target[0], p.target[1] + this.seatOffsetY, p.target[2]);
      return;
    }
    const spanY = Math.max(2.35, apex + 0.65);
    const halfFov = ((this.camera.fov || 38) * 0.5 * Math.PI) / 180;
    const needDist = clamp((spanY * 0.58) / Math.max(0.20, Math.tan(halfFov)), p.dist, 95.0);
    this.orbit.goalDist = needDist;
    this.orbit.goalTarget.set(p.target[0], Math.max(p.target[1], spanY * 0.48) + this.seatOffsetY, p.target[2]);
  }

  _updateBackGhosting() {
    // Когда камера заходит за спину чувачка (по направлению -Z), корпус, голова и ноги
    // плавно становятся полупрозрачными (~26%), а кисти, 5 пальцев, предплечья и мячи остаются 100% чёткими!
    const camX = this.camera.position.x - this.orbit.target.x;
    const camZ = this.camera.position.z - this.orbit.target.z;
    const horiz = Math.max(0.001, Math.hypot(camX, camZ));
    const backDot = -camZ / horiz; // +1 строго со спины, 0 строго сбоку, -1 строго спереди
    const t = clamp((backDot - 0.04) / 0.38, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    const targetOpacity = 1.0 - smooth * 0.76; // 1.0 спереди -> 0.24 со спины
    if (Math.abs(targetOpacity - this._bodyOpacity) < 0.004) return;
    this._bodyOpacity = targetOpacity;
    if (this.hostEl) this.hostEl.dataset.bodyOpacity = targetOpacity.toFixed(2);
    const isGhost = targetOpacity < 0.985;
    const modeChanged = isGhost !== this._bodyGhostActive;
    this._bodyGhostActive = isGhost;
    for (const m of this.bodyMats) {
      m.transparent = isGhost;
      m.opacity = targetOpacity;
      m.depthWrite = !isGhost;
      if (modeChanged) m.needsUpdate = true;
    }
  }

  setGuidesVisible(flag) {
    this.guidesVisible = Boolean(flag);
    this.guidesGroup.visible = this.guidesVisible;
    for (const entry of this.ballEntries.values()) {
      entry.arcLine.visible = this.guidesVisible;
      entry.catchMarker.visible = this.guidesVisible;
    }
  }

  resize() {
    if (this._disposed) return;
    const w = Math.max(160, this.hostEl.clientWidth || 420);
    const h = Math.max(120, this.hostEl.clientHeight || 620);
    const aspect = w / h;
    // Портретная адаптация вертикального FOV: на 9:16 мониторе сохраняем комфортный запас по бокам для локтей и бросков
    this.camera.fov = aspect < 0.85 ? clamp(38 + (0.85 - aspect) * 26, 38, 48) : 38;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _ensureBallEntry(b) {
    if (this.ballEntries.has(b.id)) return this.ballEntries.get(b.id);
    const tex = makeBallTexture(b.color);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 24, 18),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.04 })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // Золотой ореол на вершине параболы (Апекс)
    const apexRing = new THREE.Mesh(
      new THREE.RingGeometry(BALL_RADIUS * 1.25, BALL_RADIUS * 1.55, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    apexRing.visible = false;
    this.scene.add(apexRing);

    // 3D-дуга предсказуемой параболы
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(21 * 3), 3));
    const arcLine = new THREE.Line(
      arcGeo,
      new THREE.LineBasicMaterial({ color: new THREE.Color(b.color), transparent: true, opacity: 0.42 })
    );
    this.scene.add(arcLine);

    // Кольцо-мишень будущей точки ловли
    const catchMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.022, 0.030, 20),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(b.color), transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
    );
    catchMarker.rotation.x = -Math.PI / 2;
    catchMarker.visible = false;
    this.scene.add(catchMarker);

    const entry = { mesh, apexRing, arcLine, catchMarker };
    this.ballEntries.set(b.id, entry);
    return entry;
  }

  _updateLegs(sitting, kneeLiftFactor, crouchY = 0, pelvisShiftX = 0) {
    this.rig.chair.visible = sitting;
    if (this.rig.neoCoatSkirt) {
      this.rig.neoCoatSkirt.visible = this.appearance === "neo" && !sitting;
    }
    const kl = clamp(kneeLiftFactor || 0, 0, 1);
    const crouch = sitting ? 0 : Math.min(0, crouchY || 0);
    const crouchMag = Math.abs(crouch);
    for (const leg of this.rig.legs) {
      const s = leg.side;
      if (sitting) {
        const hip = { x: s * 0.105, y: BODY.pelvisY + BODY.seatDeltaY, z: 0.01 };
        const lift = s > 0 ? kl * 0.14 : 0;
        const knee = { x: s * 0.125, y: 0.51 + lift, z: 0.36 };
        const ankle = { x: s * 0.125, y: 0.055 + lift, z: 0.38 };
        placeLimb(leg.thigh, hip, knee);
        placeLimb(leg.shin, knee, ankle);
        leg.foot.position.set(s * 0.125, 0.026 + lift, 0.445);
      } else {
        const hip = { x: s * 0.10 + pelvisShiftX, y: BODY.pelvisY + crouch, z: -crouchMag * 0.22 };
        // Синхронный подъём левого колена на L5, либо мягкое сгибание коленей при поднятии мяча (T-60)
        const lift = s > 0 ? kl * 0.38 : 0;
        const knee = {
          x: s * (0.11 + crouchMag * 0.08) + pelvisShiftX * 0.45,
          y: Math.max(0.24, 0.49 + lift - crouchMag * 0.36),
          z: 0.02 + kl * (s > 0 ? 0.30 : 0) + crouchMag * 0.56,
        };
        const ankle = { x: s * 0.115, y: 0.055 + lift * 0.92, z: -0.01 + kl * (s > 0 ? 0.25 : 0) };
        placeLimb(leg.thigh, hip, knee);
        placeLimb(leg.shin, knee, ankle);
        leg.foot.position.set(s * 0.115, 0.026 + lift * 0.92, 0.055 + kl * (s > 0 ? 0.25 : 0));
      }
    }
  }

  render(frame) {
    if (this._disposed || !frame) return;

    // 1. Обновление высоты сидячего/стоячего режима, приседа/наклона при падении + плавная камера
    const dy = frame.seatOffsetY || 0;
    const ds = frame.dropState || { active: false, crouchY: 0, torsoLean: 0 };
    const crouchY = ds.active ? (ds.crouchY || 0) : 0;
    const torsoLean = ds.active ? (ds.torsoLean || 0) : 0;
    const dodgeX = (frame.neoState && Number.isFinite(frame.neoState.headDodgeX)) ? frame.neoState.headDodgeX : 0;
    const spineH = Math.max(0.25, BODY.shoulderY - BODY.pelvisY);
    const lateralTiltZ = -Math.asin(clamp((dodgeX * 0.64) / spineH, -0.68, 0.68));

    if (Math.abs(dy - this.seatOffsetY) > 1e-4) {
      const diff = dy - this.seatOffsetY;
      this.seatOffsetY = dy;
      this.orbit.goalTarget.y += diff;
      this.orbit.target.y += diff;
    }
    const pelvisShiftX = dodgeX * 0.18;
    this.rig.upperGroup.position.x = pelvisShiftX;
    this.rig.upperGroup.position.y = dy + crouchY;
    this.rig.torsoPivot.rotation.x = torsoLean;
    this.rig.torsoPivot.rotation.z = lateralTiltZ;
    if (this.rig.neoCoatSkirt) {
      this.rig.neoCoatSkirt.rotation.x = torsoLean * 0.38;
      this.rig.neoCoatSkirt.rotation.z = lateralTiltZ * 0.38;
    }
    this.jugglePlane.position.y = 1.52 + dy;
    this.apexZone.position.y = 1.78 + dy;

    const kCam = 0.26;
    this.orbit.az += (this.orbit.goalAz - this.orbit.az) * kCam;
    this.orbit.el += (this.orbit.goalEl - this.orbit.el) * kCam;
    this.orbit.dist += (this.orbit.goalDist - this.orbit.dist) * kCam;
    this.orbit.target.lerp(this.orbit.goalTarget, kCam);

    const cosEl = Math.cos(this.orbit.el);
    this.camera.position.set(
      this.orbit.target.x + this.orbit.dist * cosEl * Math.sin(this.orbit.az),
      Math.max(0.18, this.orbit.target.y + this.orbit.dist * Math.sin(this.orbit.el)),
      this.orbit.target.z + this.orbit.dist * cosEl * Math.cos(this.orbit.az)
    );
    this.camera.lookAt(this.orbit.target);

    // 2. Ноги (подъём колена на L5 или присед за мячом), голова и сочувственный взгляд
    this._updateLegs(frame.sitting, frame.kneeLift, crouchY, pelvisShiftX);
    const gt = frame.gazeTarget;
    const headYWorld = BODY.pelvisY + dy + crouchY + (BODY.headY - BODY.pelvisY) * Math.cos(torsoLean);
    const headZWorld = 0.01 + (BODY.headY - BODY.pelvisY) * Math.sin(torsoLean);
    const dxG = gt.x;
    const dyG = gt.y - headYWorld;
    const dzG = Math.max(0.18, gt.z - headZWorld);
    const targetYaw = clamp(Math.atan2(dxG, dzG) * (ds.active ? 0.65 : 0.42), -0.52, 0.52);
    const rawPitch = -Math.atan2(dyG, dzG) * (ds.active ? 0.58 : 0.40) - torsoLean * 0.45;
    const targetPitch = clamp(rawPitch, -0.34, ds.active ? 0.72 : 0.24);
    const gazeSmooth = ds.active ? 0.22 : 0.14;
    this.rig.headPivot.rotation.y += (targetYaw - this.rig.headPivot.rotation.y) * gazeSmooth;
    this.rig.headPivot.rotation.x += (targetPitch - this.rig.headPivot.rotation.x) * gazeSmooth;
    for (const eye of this.rig.eyes) {
      eye.rotation.y = targetYaw * 0.45;
      eye.rotation.x = targetPitch * 0.45;
    }

    // Янтарное кольцо контакта на полу под упавшим мячом
    if (this.dropFloorRing) {
      const showRing = Boolean(ds.active && ds.ballPos && (ds.phase === "falling" || ds.phase === "bouncing" || ds.phase === "pickup"));
      this.dropFloorRing.visible = showRing;
      if (showRing) {
        const bp = ds.ballPos;
        const prox = clamp(1 - (bp.y - BALL_RADIUS) / 0.85, 0.25, 1.0);
        this.dropFloorRing.position.set(bp.x, 0.006, bp.z);
        const sc = 0.75 + prox * 0.55;
        this.dropFloorRing.scale.set(sc, sc, sc);
        this.dropFloorRing.material.opacity = 0.25 + prox * 0.55;
      }
    }

    // 3. Руки, локти, суставчатые кисти с 5 пальцами и дуги 90°
    for (let i = 0; i < 2; i++) {
      const hState = frame.hands[i];
      const arm = this.rig.arms[i];
      placeLimb(arm.upperArm, hState.shoulder, hState.elbow);
      arm.elbowJoint.position.set(hState.elbow.x, hState.elbow.y, hState.elbow.z);
      placeLimb(arm.forearm, hState.elbow, hState.wrist);
      updateArticulatedHand(arm.hand, hState);
      if (this.guidesVisible) updateElbowArc(this.elbowArcs[i], hState);
    }

    // 4. Мячи: при N > 15 быстрый InstancedMesh (60 FPS без хвостов), при N <= 15 полные сферы + дуги
    const useHyper = Boolean((frame.hyperCascade || frame.balls.length > 15) && this.hyperBallsMesh);
    if (useHyper) {
      for (const entry of this.ballEntries.values()) {
        entry.mesh.visible = false;
        entry.apexRing.visible = false;
        entry.arcLine.visible = false;
        entry.catchMarker.visible = false;
      }
      const cnt = Math.min(frame.balls.length, 1600);
      this.hyperBallsMesh.count = cnt;
      this.hyperBallsMesh.visible = cnt > 0;
      _cloudQuat.identity();
      _cloudScale.set(1, 1, 1);
      for (let i = 0; i < cnt; i++) {
        const b = frame.balls[i];
        _cloudPos.set(b.pos.x, b.pos.y, b.pos.z);
        _cloudMat.compose(_cloudPos, _cloudQuat, _cloudScale);
        this.hyperBallsMesh.setMatrixAt(i, _cloudMat);
        _cloudCol.set(b.color || "#34d399");
        this.hyperBallsMesh.setColorAt(i, _cloudCol);
      }
      this.hyperBallsMesh.instanceMatrix.needsUpdate = true;
      if (this.hyperBallsMesh.instanceColor) this.hyperBallsMesh.instanceColor.needsUpdate = true;
    } else {
      if (this.hyperBallsMesh) {
        this.hyperBallsMesh.visible = false;
        this.hyperBallsMesh.count = 0;
      }
      const activeIds = new Set(frame.balls.map((b) => b.id));
      for (const [id, entry] of this.ballEntries) {
        if (!activeIds.has(id)) {
          entry.mesh.visible = false;
          entry.apexRing.visible = false;
          entry.arcLine.visible = false;
          entry.catchMarker.visible = false;
        }
      }
      for (const b of frame.balls) {
        const entry = this._ensureBallEntry(b);
        entry.mesh.visible = true;
        entry.mesh.position.set(b.pos.x, b.pos.y, b.pos.z);
        entry.mesh.rotation.set(b.spinAngle * 0.9, b.spinAngle * 0.45, 0);

        entry.apexRing.visible = this.guidesVisible && b.isApex;
        if (entry.apexRing.visible) {
          entry.apexRing.position.copy(entry.mesh.position);
          entry.apexRing.lookAt(this.camera.position);
        }

        if (this.guidesVisible && !b.inHand && b.arc && b.arc.length === 21) {
          entry.arcLine.visible = true;
          const arr = entry.arcLine.geometry.attributes.position;
          for (let k = 0; k < 21; k++) arr.setXYZ(k, b.arc[k].x, b.arc[k].y, b.arc[k].z);
          arr.needsUpdate = true;
          entry.catchMarker.visible = Boolean(b.catchPos);
          if (b.catchPos) {
            entry.catchMarker.position.set(b.catchPos.x, b.catchPos.y - BALL_RADIUS * 0.9, b.catchPos.z);
          }
        } else {
          entry.arcLine.visible = false;
          entry.catchMarker.visible = false;
        }
      }
    }

    // 5. Кольца-вспышки точного момента ловли (изумруд), выпуска (янтарь), хлопка (фиолетовый) и касания (голубой)
    const pulses = this.guidesVisible ? frame.pulses.slice(-this.pulsePool.length) : [];
    for (let i = 0; i < this.pulsePool.length; i++) {
      const mesh = this.pulsePool[i];
      const p = pulses[i];
      if (!p || p.age >= 1) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const isClap = p.type === "clap";
      const isTouch = p.type === "touch";
      mesh.position.set(p.pos.x, isClap || isTouch ? p.pos.y : p.pos.y - BALL_RADIUS * 0.85, p.pos.z);
      mesh.rotation.set(isClap ? Math.PI / 2 : 0, 0, isTouch ? Math.PI / 2 : 0);
      const sc = isClap ? (1.0 + p.age * 2.4) : (0.85 + p.age * 1.45);
      mesh.scale.set(sc, sc, sc);
      const hex = isClap ? 0xe879f9 : isTouch ? 0x38bdf8 : (p.type === "catch" ? 0x10b981 : 0xfbbf24);
      mesh.material.color.setHex(hex);
      mesh.material.opacity = (1 - p.age) * (isClap ? 0.95 : 0.85);
    }

    // Живая вспышка между ладонями во время пика хлопка (L3 / L5)
    const showClapHalo = (frame.clapBlend || 0) > 0.82 && frame.clapKind !== "touch";
    this.clapHalo.visible = showClapHalo;
    if (showClapHalo) {
      const pR = frame.hands[0].palm;
      const pL = frame.hands[1].palm;
      this.clapHalo.position.set((pR.x + pL.x) * 0.5, (pR.y + pL.y) * 0.5, (pR.z + pL.z) * 0.5);
      this.clapHalo.lookAt(this.camera.position);
      const s = 0.85 + (frame.clapBlend - 0.82) * 2.2;
      this.clapHalo.scale.set(s, s, s);
    }

    // 5b. T-82: 4D-облако траекторий мячей (InstancedMesh) и 3D «Рамка ровности» вокруг оси X = 0
    this._updateCloud4DAndControlFrame(frame, dy);

    // 6. Обновляем полупрозрачность корпуса со спины и рендерим чистый одиночный ракурс (вертикально-ориентированный)
    this._updateBackGhosting();
    const size = this.renderer.getSize(_v2);
    const fullW = Math.max(2, Math.floor(size.x));
    const fullH = Math.max(2, Math.floor(size.y));
    const aspect = fullW / fullH;
    const targetFov = aspect < 0.85 ? clamp(38 + (0.85 - aspect) * 26, 38, 48) : 38;
    this.renderer.setScissorTest(false);
    if (Math.abs(this.camera.aspect - aspect) > 1e-4 || Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    this.renderer.setViewport(0, 0, fullW, fullH);
    this.renderer.render(this.scene, this.camera);
  }

  _updateCloud4DAndControlFrame(frame, dy) {
    const c4 = frame.cloud4d || null;
    const cx = Number.isFinite(frame.bodyCenterX) ? frame.bodyCenterX : 0;

    if (this.hyperBallsMesh) {
      this.hyperBallsMesh.geometry.dispose();
      this.hyperBallsMesh.material.dispose();
    }
    if (this.cloud4dMesh) {
      const mode = c4 && c4.mode ? c4.mode : "off";
      const pts = c4 && Array.isArray(c4.points) ? c4.points : [];
      const n = mode === "off" ? 0 : Math.min(pts.length, CLOUD_4D_MAX);
      this.cloud4dMesh.count = n;
      this.cloud4dMesh.visible = n > 0 && mode !== "off";
      if (n > 0) {
        const isFull = mode === "full";
        for (let i = 0; i < n; i++) {
          const p = pts[i];
          _cloudPos.set(cx + (p.relX || 0), (p.relY || 0) + dy, p.relZ || 0);
          let sc = 0.52;
          if (!p.inFrame) {
            const h = clamp(Number.isFinite(p.heat) ? p.heat : 1.0, 0, 1);
            _cloudCol.copy(_cOutCool).lerp(_cOutFresh, h);
            sc = isFull ? 0.66 : 0.78;
          } else if (isFull) {
            const nt = clamp(Number(p.normT) || 0, 0, 1);
            if (nt <= 0.5) _cloudCol.copy(_cFullStart).lerp(_cFullMid, nt * 2);
            else _cloudCol.copy(_cFullMid).lerp(_cFullEnd, (nt - 0.5) * 2);
            sc = 0.52;
          } else {
            const h = clamp(Number.isFinite(p.heat) ? p.heat : 0.5, 0, 1);
            if (h >= 0.78) _cloudCol.copy(_cHeatWarm).lerp(_cHeatHot, (h - 0.78) / 0.22);
            else if (h >= 0.50) _cloudCol.copy(_cHeatMid).lerp(_cHeatWarm, (h - 0.50) / 0.28);
            else _cloudCol.copy(_cHeatCold).lerp(_cHeatMid, clamp((h - 0.05) / 0.45, 0, 1));
            sc = h >= 0.5
              ? 0.56 + ((h - 0.5) / 0.5) * 0.30
              : 0.28 + clamp((h - 0.05) / 0.45, 0, 1) * 0.28;
          }
          _cloudScale.set(sc, sc, sc);
          _cloudMat.compose(_cloudPos, _cloudQuat, _cloudScale);
          this.cloud4dMesh.setMatrixAt(i, _cloudMat);
          this.cloud4dMesh.setColorAt(i, _cloudCol);
        }
        this.cloud4dMesh.instanceMatrix.needsUpdate = true;
        if (this.cloud4dMesh.instanceColor) this.cloud4dMesh.instanceColor.needsUpdate = true;
      }
    }

    if (this.controlFrameLines) {
      const cf = (c4 && c4.controlFrame) || frame.controlFrame || null;
      const show = Boolean((c4 && c4.showControlFrame !== undefined) ? c4.showControlFrame : frame.showControlFrame) && Boolean(cf);
      this.controlFrameLines.visible = show;
      if (show) {
        const isOut = Boolean(c4 && c4.activeOutOfFrame);
        this.controlFrameMat.color.setHex(isOut ? 0xff3b5c : 0x22d3ee);
        this.controlFrameMat.opacity = isOut ? 0.92 : 0.48;
        const x0 = cx - cf.halfWidth, x1 = cx + cf.halfWidth;
        const y0 = cf.yMin + dy, y1 = cf.yMax + dy;
        const z0 = cf.zMin, z1 = cf.zMax, zM = (z0 + z1) * 0.5;
        const ySt = clamp(1.26 + dy, y0 + 0.08, y1 - 0.08);
        const posAttr = this.controlFrameLines.geometry.attributes.position;
        const a = posAttr.array;
        const segs = [
          x0, y0, z0, x1, y0, z0,  x1, y0, z0, x1, y0, z1,  x1, y0, z1, x0, y0, z1,  x0, y0, z1, x0, y0, z0,
          x0, y1, z0, x1, y1, z0,  x1, y1, z0, x1, y1, z1,  x1, y1, z1, x0, y1, z1,  x0, y1, z1, x0, y1, z0,
          x0, y0, z0, x0, y1, z0,  x1, y0, z0, x1, y1, z0,  x1, y0, z1, x1, y1, z1,  x0, y0, z1, x0, y1, z1,
          cx, y0, zM, cx, y1, zM,
          cx - 0.048, ySt, zM, cx + 0.048, ySt, zM,
          cx, ySt, zM - 0.036, cx, ySt, zM + 0.036,
        ];
        for (let k = 0; k < segs.length; k++) a[k] = segs[k];
        posAttr.needsUpdate = true;
      }
    }
  }

  dispose() {
    this._disposed = true;
    if (this._cleanupOrbit) this._cleanupOrbit();
    if (this.hyperBallsMesh) {
      this.hyperBallsMesh.geometry.dispose();
      this.hyperBallsMesh.material.dispose();
    }
    if (this.cloud4dMesh) {
      this.cloud4dMesh.geometry.dispose();
      this.cloud4dMesh.material.dispose();
    }
    if (this.controlFrameLines) {
      this.controlFrameLines.geometry.dispose();
      this.controlFrameMat.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.hostEl) {
      this.hostEl.removeChild(this.renderer.domElement);
    }
  }
}
