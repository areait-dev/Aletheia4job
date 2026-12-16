"use client";

import { useEffect, useState } from "react";

const PREFIX = "archivio-visto:";
// Per le cartelle mai aperte su questo browser contano gli arrivi degli ultimi 7 giorni.
const DEFAULT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

type Arrival = { createdAt: string | Date; applications?: { createdAt?: string | Date }[] };

// "Arrivo" = inserimento del candidato o sua ultima candidatura a una posizione.
function arrivedAt(c: Arrival) {
  const applied = c.applications?.[0]?.createdAt;
  return Math.max(new Date(c.createdAt).getTime() || 0, applied ? new Date(applied).getTime() : 0);
}

// Candidature nuove per cartella, rispetto all'ultima apertura (salvata nel browser).
export function useNewInFolder() {
  // null finché non si legge localStorage: niente etichette durante il render server.
  const [seen, setSeen] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    const stored: Record<string, number> = {};
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(PREFIX)) stored[key.slice(PREFIX.length)] = Number(localStorage.getItem(key));
      }
    } catch {
      // Storage non disponibile: vale la finestra di default.
    }
    setSeen(stored);
  }, []);

  const countNew = (folder: string, candidates: Arrival[]) => {
    if (!seen) return 0;
    const since = seen[folder] ?? Date.now() - DEFAULT_WINDOW_MS;
    return candidates.filter((c) => arrivedAt(c) > since).length;
  };

  const markSeen = (folder: string) => {
    const now = Date.now();
    setSeen((s) => ({ ...s, [folder]: now }));
    try {
      localStorage.setItem(PREFIX + folder, String(now));
    } catch {
      // L'etichetta si spegne comunque fino al prossimo caricamento.
    }
  };

  return { countNew, markSeen };
}
