export type PermArea = "attendance" | "students" | "finance";

export interface PermissionSource {
  role?: string | null;
  permissions?: { attendance?: boolean; students?: boolean; finance?: boolean } | null;
}

/** Owner and admin do everything; everyone else follows their own flags, defaulting to allowed. */
export function canUse(school: PermissionSource, area: PermArea): boolean {
  if (school.role === "owner" || school.role === "admin") return true;
  const permissions = school.permissions ?? {};
  if (area === "attendance") return permissions.attendance !== false;
  if (area === "students") return permissions.students !== false;
  return permissions.finance !== false;
}

/** Only the owner and admins manage the team and the organisation settings. */
export function canManage(school: PermissionSource): boolean {
  return school.role === "owner" || school.role === "admin";
}
