import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { Compass, Map, X } from 'lucide-react';
import type { Driver } from 'driver.js';

const key = 'gategrid.tour.v1';
function invited() {
  try {
    return localStorage.getItem(key) === 'seen';
  } catch {
    return false;
  }
}

export function useTour(user?: string) {
  const { pathname } = useLocation();
  const [seen, setSeen] = useState(invited);
  const current = useRef<Driver | null>(null);
  const generation = useRef(0);
  const [failed, setFailed] = useState(false);
  useEffect(
    () => () => {
      generation.current++;
      current.current?.destroy();
      current.current = null;
    },
    [pathname, user],
  );
  function dismiss() {
    setSeen(true);
    try {
      localStorage.setItem(key, 'seen');
    } catch {
      /* Remember for this tab when browser storage is blocked. */
    }
  }
  async function start() {
    if (current.current?.isActive()) return;
    const request = ++generation.current;
    setFailed(false);
    const module = await import('./tourSteps').catch(() => null);
    if (generation.current !== request) return;
    if (!module) {
      setFailed(true);
      return;
    }
    dismiss();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    current.current = module.driver({
      steps: module.steps(),
      showProgress: true,
      progressText: '{{current}} of {{total}}',
      animate: !reduced,
      smoothScroll: !reduced,
      allowKeyboardControl: true,
      disableActiveInteraction: true,
      skipMissingElement: true,
      nextBtnText: 'Next',
      prevBtnText: 'Back',
      doneBtnText: 'Finish',
      closeBtnLabel: 'Close tour',
      popoverClass: 'gategridTour',
      stageRadius: 10,
      stagePadding: 5,
      overlayColor: '#07132f',
      overlayOpacity: 0.68,
      onDestroyed: () => {
        current.current = null;
        document.querySelector<HTMLButtonElement>('.tourTrigger')?.focus({ preventScroll: true });
      },
    });
    current.current.drive();
  }
  const welcome = !seen && ['/', '/tickets', '/organise'].includes(pathname);
  return {
    trigger: (
      <button className="tourTrigger" onClick={start}>
        <Map aria-hidden="true" />
        Take tour
      </button>
    ),
    invitation: failed ? (
      <p role="alert">Tour unavailable. Reconnect and choose Take tour to retry.</p>
    ) : (
      welcome && (
        <aside aria-label="Welcome to GateGrid" className="tourInvite">
          <Compass aria-hidden="true" />
          <div>
            <strong>New to GateGrid?</strong>
            <p>See how to find events and use your tickets.</p>
          </div>
          <button className="btn" onClick={start}>
            Start tour
          </button>
          <button className="tourDismiss" aria-label="Dismiss tour invitation" onClick={dismiss}>
            <X aria-hidden="true" size={18} />
          </button>
        </aside>
      )
    ),
  };
}
