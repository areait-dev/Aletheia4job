'use client';

import { usePathname } from 'next/navigation';
import ThemeToggle from '@/components/ThemeToggle';
import { hasGlobalThemeToggle } from '@/components/PublicThemeToggle';

// Per le pagine che possono comparire a qualsiasi indirizzo (404): mostra il comando
// del tema solo dove non c'è già quello fluttuante, per non averne due.
export default function ThemeToggleSeManca() {
  const pathname = usePathname() || '/';
  return hasGlobalThemeToggle(pathname) ? null : <ThemeToggle />;
}
