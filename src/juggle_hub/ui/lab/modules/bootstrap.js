/* Единая точка загрузки ES-модулей НЕЙРОКУ (Волны 1, 3, 5) — экспортирует в window.NeurokuModules. */
import * as curriculum from "./curriculum.js";
import * as cognitiveUtils from "./cognitive_utils.js";
import * as cognitiveUi from "./cognitive_ui.js";
import * as siteswap2d from "./siteswap_2d.js";
import * as stage2d from "./stage_2d.js";
import * as voice from "./voice.js";
import * as pwa from "./pwa.js";
import * as bleBio from "./ble_bio.js";
import * as threePhase from "./three_phase.js";
import * as hardwareUi from "./hardware_ui.js";
import * as rbac from "./rbac.js";
import * as charts from "./charts.js";
import * as researchUi from "./research_ui.js";

const NeurokuModules = {
  curriculum,
  cognitiveUtils,
  cognitiveUi,
  siteswap2d,
  stage2d,
  voice,
  pwa,
  bleBio,
  threePhase,
  hardwareUi,
  rbac,
  charts,
  researchUi,
};

if (typeof window !== "undefined") {
  window.NeurokuModules = NeurokuModules;
  window.dispatchEvent(new CustomEvent("neuroku:modules-ready", { detail: NeurokuModules }));
}

export default NeurokuModules;
