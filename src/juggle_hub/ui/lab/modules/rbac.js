/* Ролевая адаптация интерфейса (RBAC: researcher / trainer / participant, Волна 5). */

export const ROLE_LABELS = {
  researcher: "Исследователь",
  trainer: "Тренер",
  participant: "Участник",
};

export const DEFAULT_ROLE_PERMS = {
  researcher: {
    can_train: true,
    can_manage_participants: true,
    can_view_research_cabinet: true,
    can_bulk_export: true,
    can_view_reports: true,
    can_manage_server_cv: true,
    can_annotate_dataset: true,
    can_view_ml: true,
    can_lsl_control: true,
  },
  trainer: {
    can_train: true,
    can_manage_participants: true,
    can_view_research_cabinet: true,
    can_bulk_export: false,
    can_view_reports: true,
    can_manage_server_cv: true,
    can_annotate_dataset: false,
    can_view_ml: true,
    can_lsl_control: true,
  },
  participant: {
    can_train: true,
    can_manage_participants: false,
    can_view_research_cabinet: false,
    can_bulk_export: false,
    can_view_reports: false,
    can_manage_server_cv: false,
    can_annotate_dataset: false,
    can_view_ml: false,
    can_lsl_control: false,
  },
};

export function resolvePermissions(role, serverPerms = null) {
  const effectiveRole = DEFAULT_ROLE_PERMS[role] ? role : "researcher";
  return {
    role: effectiveRole,
    label: ROLE_LABELS[effectiveRole],
    permissions: serverPerms && Object.keys(serverPerms).length ? serverPerms : DEFAULT_ROLE_PERMS[effectiveRole],
  };
}

export function applyRbacToDom(roleInfo, doc = typeof document !== "undefined" ? document : null) {
  if (!doc || !roleInfo) return;
  const perms = roleInfo.permissions || {};

  const badge = doc.getElementById("roleBadge");
  if (badge) {
    badge.textContent = roleInfo.label || roleInfo.role;
    badge.dataset.role = roleInfo.role;
    badge.classList.remove("hidden");
  }

  const toggleEl = (selector, visible) => {
    doc.querySelectorAll(selector).forEach((el) => el.classList.toggle("hidden", !visible));
  };

  toggleEl('.nav-btn[data-tab="research"]', Boolean(perms.can_view_research_cabinet));
  toggleEl('.nav-btn[data-tab="ml"]', Boolean(perms.can_view_ml));
  toggleEl("#btnExportAllCsv, #btnExportAllJson", Boolean(perms.can_bulk_export));
  toggleEl("#btnParticipantReport", Boolean(perms.can_view_reports));
  toggleEl("#btnOpenAnnotator", Boolean(perms.can_annotate_dataset));
  toggleEl("#participantForm", Boolean(perms.can_manage_participants));
}
