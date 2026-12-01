import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, RotateCcw, Server } from 'lucide-react';
import { waitForServer } from '@/api/client';
import { Button } from '@/components/ui/button';

/**
 * Render's free tier sleeps after ~15 minutes idle; the first request then waits for the instance to
 * boot (30–60 s). This banner warms the API on load, says what's happening while requests are slow,
 * and — if the API still can't be reached after a bounded number of retries — offers a manual Retry.
 * Nothing on the page is reloaded, so whatever was typed stays where it is.
 */
export function ServerWakeBanner() {
  const qc = useQueryClient();
  const [state, setState] = useState('hidden'); // hidden | waking | failed
  const [seconds, setSeconds] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const probing = useRef(false);
  const lastHealthy = useRef(0);

  const probe = useCallback(
    async ({ showAfter = 3500 } = {}) => {
      if (probing.current) return;
      probing.current = true;
      const timer = setTimeout(() => setState((s) => (s === 'failed' ? s : 'waking')), showAfter);
      try {
        await waitForServer({ attempts: 5, timeout: 25_000, onAttempt: setAttempt });
        lastHealthy.current = Date.now();
        setState('hidden');
        window.dispatchEvent(new CustomEvent('server:healthy'));
        // Anything that failed while the server was asleep is fetched again.
        qc.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' });
      } catch {
        setState('failed');
      } finally {
        clearTimeout(timer);
        probing.current = false;
      }
    },
    [qc]
  );

  useEffect(() => {
    probe();
    const onSlow = () => setState((s) => (s === 'hidden' ? 'waking' : s));
    const onReady = () => setState((s) => (s === 'waking' ? 'hidden' : s));
    // A failing endpoint on a healthy server shouldn't keep re-probing: at most once a minute.
    const onUnreachable = () => {
      if (Date.now() - lastHealthy.current > 60_000) probe({ showAfter: 0 });
    };
    window.addEventListener('server:slow', onSlow);
    window.addEventListener('server:ready', onReady);
    window.addEventListener('server:unreachable', onUnreachable);
    return () => {
      window.removeEventListener('server:slow', onSlow);
      window.removeEventListener('server:ready', onReady);
      window.removeEventListener('server:unreachable', onUnreachable);
    };
  }, [probe]);

  useEffect(() => {
    if (state !== 'waking') {
      setSeconds(0);
      return undefined;
    }
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [state]);

  return (
    <AnimatePresence>
      {state !== 'hidden' && (
        <motion.div
          role={state === 'failed' ? 'alert' : 'status'}
          aria-live="polite"
          initial={{ y: -80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -80, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          className="fixed inset-x-0 top-3 z-[100] mx-auto flex w-[calc(100%-2rem)] max-w-md items-center gap-3 rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-lift"
        >
          <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-foreground/10">
            {state === 'failed' ? <AlertTriangle className="size-4 text-amber-400" /> : <Server className="size-4" />}
            {state === 'waking' && (
              <span className="absolute -right-0.5 -top-0.5 flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex size-2.5 rounded-full bg-amber-400" />
              </span>
            )}
          </span>
          <div className="min-w-0 flex-1 text-sm">
            {state === 'failed' ? (
              <>
                <p className="font-semibold">Can’t reach Overload services</p>
                <p className="text-primary-foreground/70">Check your connection, then retry. Anything you typed is kept.</p>
              </>
            ) : (
              <>
                <p className="font-semibold">Connecting to Overload services…</p>
                <p className="text-primary-foreground/70">
                  The server sleeps when idle, so the first load can take up to a minute.
                  {seconds > 0 && <span className="tabular-nums"> {seconds}s{attempt > 1 ? ` · try ${attempt}/5` : ''}</span>}
                </p>
              </>
            )}
          </div>
          {state === 'failed' && (
            <Button size="sm" variant="secondary" onClick={() => probe({ showAfter: 0 })}>
              <RotateCcw />
              Retry
            </Button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
