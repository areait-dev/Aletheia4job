'use client';

import * as React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export default function ModeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant='outline'
          size='icon'
          className='border border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white'
        >
          <Sun className='h-[1.1rem] w-[1.1rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0 text-amber-500' />
          <Moon className='absolute h-[1.1rem] w-[1.1rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100 text-blue-400' />
          <span className='sr-only'>Cambia tema</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='rounded-2xl p-1.5 min-w-[130px]'>
        <DropdownMenuItem
          onClick={() => setTheme('light')}
          className='group rounded-xl cursor-pointer focus:bg-primary-hover focus:text-primary-foreground'
        >
          <Sun className='w-4 h-4 mr-2 text-amber-500' />
          Chiaro
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme('dark')}
          className='group rounded-xl cursor-pointer focus:bg-primary-hover focus:text-primary-foreground'
        >
          <Moon className='w-4 h-4 mr-2 text-blue-400' />
          Scuro
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme('system')}
          className='group rounded-xl cursor-pointer focus:bg-primary-hover focus:text-primary-foreground'
        >
          <span className='w-4 h-4 mr-2 flex items-center justify-center text-xs font-bold text-muted-foreground group-focus:text-primary-foreground'>A</span>
          Sistema
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
