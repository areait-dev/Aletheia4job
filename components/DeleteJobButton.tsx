'use client';

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { deleteJobAction, updateJobAction } from "@/utils/actions";
import { useToast } from "@/components/ui/use-toast";
import { Trash2, Loader2 } from "lucide-react";
import { Button } from "./ui/button";
import { JobStatus } from "@/utils/types";

type Props = {
  jobId: string;
  jobTitle: string;
  applicationsCount: number;
  closed: boolean;
};

export default function DeleteJobButton({ jobId, jobTitle, applicationsCount, closed }: Props) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  // Il server può contare candidature arrivate dopo il caricamento della pagina.
  const [count, setCount] = useState(applicationsCount);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { toast } = useToast();

  const handleDelete = async () => {
    if (applicationsCount > 0) {
      setCount(applicationsCount);
      dialogRef.current?.showModal();
      return;
    }
    if (!window.confirm(`Sei sicuro di voler eliminare la posizione "${jobTitle}"? Questa azione è irreversibile.`)) {
      return;
    }

    setIsDeleting(true);
    try {
      const result = await deleteJobAction(jobId);
      if (result.success) {
        toast({ description: "Posizione eliminata con successo." });
        router.push("/posizioni");
      } else if (result.reason === "has_applications") {
        setCount(result.applications);
        dialogRef.current?.showModal();
        router.refresh();
      } else {
        toast({
          description: result.reason === "forbidden"
            ? "Non hai i permessi per eliminare questa posizione (ruolo di sola lettura)."
            : "Si è verificato un errore durante l'eliminazione.",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({ description: "Errore imprevisto.", variant: "destructive" });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleClose = async () => {
    setIsClosing(true);
    try {
      const updated = await updateJobAction(jobId, { status: JobStatus.Chiuso });
      if (updated) {
        dialogRef.current?.close();
        toast({ description: "Posizione impostata su \"Chiuso\"." });
        router.refresh();
      } else {
        toast({ description: "Non è stato possibile chiudere la posizione.", variant: "destructive" });
      }
    } catch (error) {
      toast({ description: "Errore imprevisto.", variant: "destructive" });
    } finally {
      setIsClosing(false);
    }
  };

  return (
    <>
      <Button
        variant="destructive"
        size="sm"
        className="rounded-xl flex items-center gap-2"
        onClick={handleDelete}
        disabled={isDeleting}
      >
        {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
        Elimina
      </Button>

      <dialog
        ref={dialogRef}
        aria-labelledby="elimina-bloccata-titolo"
        aria-describedby="elimina-bloccata-testo"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <h2 id="elimina-bloccata-titolo" className="text-lg font-bold">Impossibile eliminare la posizione</h2>
        <p id="elimina-bloccata-testo" className="mt-2 text-sm leading-relaxed text-muted-foreground">
          &quot;{jobTitle}&quot; ha {count === 1 ? "1 candidatura" : `${count} candidature`}.{" "}
          {closed
            ? "È già impostata su \"Chiuso\": non riceve nuove candidature."
            : "Puoi impostarla su \"Chiuso\": non riceverà nuove candidature e quelle ricevute restano."}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <Button variant="outline" size="sm" className="rounded-xl" onClick={() => dialogRef.current?.close()}>
            Annulla
          </Button>
          {!closed && (
            <Button size="sm" className="rounded-xl flex items-center gap-2" onClick={handleClose} disabled={isClosing}>
              {isClosing && <Loader2 className="w-4 h-4 animate-spin" />}
              Imposta su &quot;Chiuso&quot;
            </Button>
          )}
        </div>
      </dialog>
    </>
  );
}
