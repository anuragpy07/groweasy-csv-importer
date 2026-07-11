'use client';

import { useEffect } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Next.js App Router convention: automatically wraps the route tree in an error boundary.
 * Without this file, an uncaught render error anywhere in the importer (a malformed AI
 * payload shape, a browser API that isn't available, etc.) would unmount the whole page and
 * leave the user staring at a blank white screen with no way back — this at least gives them
 * a clear message and a way to retry without a full page reload.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('Unhandled render error in the importer UI:', error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="text-sm text-muted-foreground">
            An unexpected error occurred while rendering the importer. Your file hasn&apos;t been
            uploaded anywhere unsafe — you can safely try again.
          </p>
        </div>
        <Button onClick={reset}>
          <RotateCcw />
          Try again
        </Button>
      </div>
    </div>
  );
}
