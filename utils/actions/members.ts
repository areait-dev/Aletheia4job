"use server";

import prisma from "@/utils/db";
import { AuditAction, MembershipRole, MembershipInviteStatus } from "@prisma/client";
import { canManageMembers, createAuditLogEntry, getCurrentUserPrimaryEmail, getAuthContext } from "@/utils/authz";
import { authenticateAndRedirect } from "./shared";
import { sendEmail } from "@/utils/email";
import { canAssignRole, isMembershipRole, roleChangeError } from "@/utils/memberRules";

async function sendInviteEmail(email: string, token: string) {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://aletheia4job.it").replace(/\/+$/, "");
  const url = `${base}/invito/${token}`;
  return sendEmail({
    to: email,
    subject: "Invito ad Alètheia",
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937">
      <p>Hai ricevuto un invito a entrare nel team su Alètheia.</p>
      <p><a href="${url}">Accetta l'invito</a></p>
      <p>Accedi con questo indirizzo email (${email.replace(/&/g, "&amp;").replace(/</g, "&lt;")}). Il link scade tra 7 giorni.</p>
    </div>`,
  });
}

export async function getCurrentOrganizationContextAction() {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  const organization = await prisma.organization.findUnique({ where: { id: organizationId } });
  return { userId, organizationId, role, organizationName: organization?.name ?? "Organization" };
}

export async function getTenantMembersAction() {
  const { organizationId, role } = await authenticateAndRedirect();
  if (!canManageMembers(role)) return [];
  return prisma.membership.findMany({ where: { organizationId }, orderBy: [{ role: "asc" }, { createdAt: "asc" }] });
}

export async function updateMemberRoleAction(membershipId: string, newRole: MembershipRole) {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canManageMembers(role)) return { ok: false, error: "Non autorizzato" };

  const membership = await prisma.membership.findFirst({ where: { id: membershipId, organizationId } });
  if (!membership) return { ok: false, error: "Membro non trovato" };
  if (!isMembershipRole(newRole)) return { ok: false, error: "Ruolo non valido" };
  const refused = roleChangeError({ userId, role }, membership, newRole);
  if (refused) return { ok: false, error: refused };

  await prisma.membership.update({ where: { id: membershipId }, data: { role: newRole } });
  await createAuditLogEntry({ userId, organizationId, action: AuditAction.UPDATE, entity: "membership", entityId: membershipId, metadata: { newRole } });
  return { ok: true };
}

export async function createMemberInviteAction(email: string, inviteRole: MembershipRole) {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canManageMembers(role)) return { ok: false, error: "Non autorizzato" };
  if (!isMembershipRole(inviteRole) || !canAssignRole(role, inviteRole)) return { ok: false, error: "Ruolo non assegnabile" };

  const normalizedEmail = email.trim().toLowerCase();
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);

  try {
    const invite = await prisma.membershipInvite.create({ data: { organizationId, email: normalizedEmail, role: inviteRole, invitedByUserId: userId, token, expiresAt } });
    await createAuditLogEntry({ userId, organizationId, action: AuditAction.CREATE, entity: "membership_invite", entityId: invite.id, metadata: { email: normalizedEmail, role: inviteRole } });
    const emailSent = await sendInviteEmail(normalizedEmail, token);
    return { ok: true, invite, emailSent };
  } catch (error) { return { ok: false, error: "Errore creazione invito" }; }
}

export async function getPendingInvitesAction() {
  const { organizationId, role } = await authenticateAndRedirect();
  if (!canManageMembers(role)) return [];
  return prisma.membershipInvite.findMany({ where: { organizationId, status: MembershipInviteStatus.PENDING }, orderBy: { createdAt: "desc" } });
}

export async function revokeMemberInviteAction(inviteId: string) {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canManageMembers(role)) return { ok: false, error: "Non autorizzato" };
  await prisma.membershipInvite.updateMany({ where: { id: inviteId, organizationId }, data: { status: MembershipInviteStatus.REVOKED } });
  return { ok: true };
}

export async function resendMemberInviteAction(inviteId: string) {
  const { userId, organizationId, role } = await authenticateAndRedirect();
  if (!canManageMembers(role)) return { ok: false, error: "Non autorizzato" };

  const invite = await prisma.membershipInvite.findFirst({ where: { id: inviteId, organizationId } });
  if (!invite) return { ok: false, error: "Invito non trovato" };
  if (!canAssignRole(role, invite.role)) return { ok: false, error: "Solo un owner può reinviare l'invito di un owner" };

  // Il reinvio genera un nuovo token e una nuova scadenza: il link precedente non vale più.
  const newToken = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);

  await prisma.membershipInvite.update({
    where: { id: inviteId },
    data: { token: newToken, expiresAt, status: MembershipInviteStatus.PENDING }
  });

  await createAuditLogEntry({ userId, organizationId, action: AuditAction.UPDATE, entity: "membership_invite", entityId: inviteId, metadata: { action: "resend" } });
  const emailSent = await sendInviteEmail(invite.email, newToken);
  return { ok: true, emailSent };
}

export async function acceptMemberInviteAction(token: string) {
  const auth = await getAuthContext();
  if (!auth) return { ok: false, error: "Login richiesto" };
  const email = await getCurrentUserPrimaryEmail();
  const invite = await prisma.membershipInvite.findFirst({ where: { token, status: MembershipInviteStatus.PENDING } });
  if (!invite) return { ok: false, error: "Invito non valido" };
  if (invite.email.toLowerCase() !== email) return { ok: false, error: "Email non corrispondente" };

  await prisma.$transaction(async (tx) => {
    // Un invito non abbassa mai il ruolo di un proprietario.
    const current = await tx.membership.findUnique({
      where: { userId_organizationId: { userId: auth.userId, organizationId: invite.organizationId } },
    });
    await tx.membership.upsert({
      where: { userId_organizationId: { userId: auth.userId, organizationId: invite.organizationId } },
      update: { role: current?.role === MembershipRole.OWNER ? current.role : invite.role },
      create: { userId: auth.userId, organizationId: invite.organizationId, role: invite.role }
    });
    await tx.membershipInvite.update({ where: { id: invite.id }, data: { status: MembershipInviteStatus.ACCEPTED } });
  });

  return { ok: true };
}

export async function getAuditLogsAction(params?: { limit?: number; entity?: string; action?: AuditAction; fromDate?: string; toDate?: string; }) {
  const { organizationId, role } = await authenticateAndRedirect();
  if (!canManageMembers(role)) return [];
  const where: any = { organizationId };
  if (params?.entity) where.entity = { equals: params.entity, mode: "insensitive" };
  if (params?.action) where.action = params.action;
  return prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: params?.limit ?? 50 });
}
