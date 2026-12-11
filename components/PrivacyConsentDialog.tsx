"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import PrivacyPolicyContent from "@/components/PrivacyPolicyContent";

type Props = {
  open: boolean;
  onAccept: () => void;
  onClose: () => void;
};

/**
 * Pop-up con l'informativa privacy completa. Il pulsante "Accetto" si attiva
 * solo dopo che l'utente ha fatto scorrere il testo fino in fondo.
 */
export default function PrivacyConsentDialog({ open, onAccept, onClose }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [letta, setLetta] = useState(false);
  // onClose cambia a ogni render del modulo: lo teniamo in un ref per non
  // rieseguire l'effetto (che riporterebbe il testo in cima).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const controllaFine = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Tolleranza di qualche pixel per zoom e arrotondamenti.
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setLetta(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setLetta(false);
    scrollRef.current?.scrollTo({ top: 0 });
    // Se il testo sta tutto nello schermo non c'è nulla da scorrere.
    requestAnimationFrame(controllaFine);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, controllaFine]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-dialog-title"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-3xl border border-border bg-background shadow-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-8">
          <div>
            <h2 id="privacy-dialog-title" className="text-lg font-bold">Informativa sulla privacy</h2>
            <p className="text-xs text-muted-foreground">
              Leggi l&apos;informativa fino in fondo per poter dare il consenso.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          ref={scrollRef}
          onScroll={controllaFine}
          tabIndex={0}
          className="flex-1 space-y-8 overflow-y-auto px-5 py-6 text-sm leading-relaxed text-foreground sm:px-8"
        >
          <PrivacyPolicyContent />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-8">
          {!letta && (
            <p className="text-xs text-muted-foreground sm:mr-auto">
              Scorri fino in fondo per attivare il pulsante.
            </p>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Annulla
          </Button>
          <Button type="button" disabled={!letta} onClick={onAccept}>
            Ho letto e accetto
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
