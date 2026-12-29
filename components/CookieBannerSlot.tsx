'use client';

// Posto del banner cookie nell'ordine di tabulazione: subito dopo "Salta al
// contenuto". Il banner vive nel layout (serve anche senza il link) e si
// trasferisce qui quando la pagina ha questo segnaposto.
import { useSyncExternalStore } from 'react';

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

function setSlot(element: HTMLElement | null) {
  slot = element;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCookieBannerSlot() {
  return useSyncExternalStore(subscribe, () => slot, () => null);
}

export default function CookieBannerSlot() {
  return <div ref={setSlot} className="contents" />;
}
