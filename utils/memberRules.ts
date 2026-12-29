// Regole sui ruoli dei membri, uguali per il gestionale e per /api/admin/members.
import { MembershipRole } from "@prisma/client";
import { canManageMembers } from "./permissions";

export function isMembershipRole(value: unknown): value is MembershipRole {
  return Object.values(MembershipRole).includes(value as MembershipRole);
}

/** Il ruolo di proprietario lo assegna solo un proprietario. */
export function canAssignRole(actorRole: MembershipRole, newRole: MembershipRole): boolean {
  return canManageMembers(actorRole) && (newRole !== MembershipRole.OWNER || actorRole === MembershipRole.OWNER);
}

/** Motivo del rifiuto, oppure null se il cambio di ruolo è permesso. */
export function roleChangeError(
  actor: { userId: string; role: MembershipRole },
  target: { userId: string; role: MembershipRole },
  newRole: MembershipRole,
): string | null {
  if (!canManageMembers(actor.role)) return "Non autorizzato";
  if (target.userId === actor.userId && actor.role === MembershipRole.OWNER && newRole !== MembershipRole.OWNER) return "Owner non può fare downgrade";
  if (target.role === MembershipRole.OWNER && actor.role !== MembershipRole.OWNER) return "Solo un owner può modificare un owner";
  if (!canAssignRole(actor.role, newRole)) return "Solo un owner può nominare un owner";
  return null;
}
