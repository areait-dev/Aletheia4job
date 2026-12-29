import type { Prisma } from "@prisma/client";

export type JobDeletionOutcome =
  | { status: "deleted" }
  | { status: "not_found" }
  | { status: "has_applications"; applications: number };

/**
 * Unico modo per cancellare una posizione: quelle con candidature restano.
 * La cancellazione di una posizione trascina le candidature (ON DELETE CASCADE),
 * quindi il controllo va fatto qui, nella stessa transazione.
 *
 * `FOR UPDATE` blocca la riga: una candidatura inviata nello stesso momento o è
 * già salvata, e viene contata, o aspetta la fine della transazione e fallisce
 * perché la posizione non esiste più. Va chiamata dentro `$transaction`.
 */
export async function deleteJobIfNoApplications(
  tx: Pick<Prisma.TransactionClient, "$queryRaw"> & { job: any },
  { id, organizationId }: { id: string; organizationId: string },
): Promise<JobDeletionOutcome> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Job" WHERE "id" = ${id} AND "organizationId" = ${organizationId} FOR UPDATE`;
  if (locked.length === 0) return { status: "not_found" };

  // Conteggio sulla relazione, dopo il blocco: comprende ogni candidatura della posizione.
  const job = await tx.job.findFirst({
    where: { id, organizationId },
    select: { _count: { select: { applications: true } } },
  });
  const applications: number = job._count.applications;
  if (applications > 0) return { status: "has_applications", applications };

  await tx.job.delete({ where: { id, organizationId } });
  return { status: "deleted" };
}
