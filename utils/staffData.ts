// Cosa esce dal server su dipendenti e assenze, secondo il ruolo.
import { AbsenceType, Employee, MembershipRole } from "@prisma/client";
import { canViewStaffPrivate } from "./permissions";

export type StaffMember = Pick<
  Employee,
  "id" | "firstName" | "lastName" | "roleTitle" | "department" | "managerName" | "hiredAt" | "status"
> & { email?: string };

// Elenco esplicito: un campo aggiunto alla tabella (retribuzione, codice fiscale, IBAN, indirizzo)
// non esce finché non lo si aggiunge qui.
const STAFF_FIELDS = {
  id: true, firstName: true, lastName: true, roleTitle: true,
  department: true, managerName: true, hiredAt: true, status: true,
} as const;

export function staffSelect(role: MembershipRole) {
  return canViewStaffPrivate(role) ? { ...STAFF_FIELDS, email: true } : STAFF_FIELDS;
}

/**
 * Senza permesso restano date e stato. Si mostra solo il tipo "ferie": permessi, malattia e
 * altro diventano tutti "assenza", così l'etichetta generica non fa capire che è malattia.
 */
export function absenceForRole<T extends { type: AbsenceType; notes: string | null }>(
  role: MembershipRole,
  absence: T,
): Omit<T, "type" | "notes"> & { type: AbsenceType | null; notes: string | null } {
  if (canViewStaffPrivate(role)) return absence;
  return { ...absence, type: absence.type === AbsenceType.FERIE ? absence.type : null, notes: null };
}
