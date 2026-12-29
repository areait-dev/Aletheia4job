import { MembershipRole } from "@prisma/client";

export function canWrite(role: MembershipRole): boolean {
  return role !== MembershipRole.VIEWER;
}

/** Eliminazione definitiva di un candidato (CV, candidature, note e colloqui compresi): solo amministratori dell'organizzazione. */
export function canDeleteCandidate(role: MembershipRole): boolean {
  return role === MembershipRole.OWNER || role === MembershipRole.ADMIN;
}

export function canAccessDocuments(role: MembershipRole): boolean {
  return role === MembershipRole.OWNER || role === MembershipRole.ADMIN || role === MembershipRole.MANAGER;
}

export function canManageOrg(role: MembershipRole): boolean {
  return role === MembershipRole.OWNER || role === MembershipRole.ADMIN;
}

export function canAccessAdmin(role: MembershipRole): boolean {
  return role === MembershipRole.OWNER || role === MembershipRole.ADMIN;
}

export function canApproveAbsence(role: MembershipRole): boolean {
  return role === MembershipRole.OWNER || role === MembershipRole.ADMIN || role === MembershipRole.MANAGER;
}

export function canManageMembers(role: MembershipRole): boolean {
  return role === MembershipRole.OWNER || role === MembershipRole.ADMIN;
}


/** Dipendenti, inserimento, presenze e assenze. */
export function canViewStaff(role: MembershipRole): boolean {
  return role === MembershipRole.OWNER || role === MembershipRole.ADMIN || role === MembershipRole.MANAGER;
}

/** Contatti privati dei dipendenti, motivo e tipo delle assenze che riguardano la salute. */
export function canViewStaffPrivate(role: MembershipRole): boolean {
  return role === MembershipRole.OWNER || role === MembershipRole.ADMIN;
}
