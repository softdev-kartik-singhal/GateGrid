import 'driver.js/dist/driver.css';
import { useTour } from './Tour';
import { useSync } from './sync';
import { Scanner } from './Scanner';
import { ScanLine } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router';
import { QueryClientProvider, useMutation } from '@tanstack/react-query';
import { Compass, Moon, Sun, Ticket, LogOut } from 'lucide-react';
import '@fontsource-variable/inter';
import './style.css';
import { api, cache, useMe } from './api';
import { Auth, Tickets, Details } from './Account';
import { lazy, Suspense } from 'react';
import { Recovery } from './Recovery';
import { Discover } from './Discover';

const Admin = lazy(() => import('./Admin'));
const Organise = lazy(async () => ({ default: (await import('./Organise')).Organise }));
function App() {
  const me = useMe();
  const tour = useTour(me.data?.userId);
  const sync = useSync(me.data?.userId);
  const [dark, theme] = useState(() => {
    try {
      return localStorage.getItem('theme') === 'dark';
    } catch {
      return false;
    }
  });
  const location = useLocation(),
    navigate = useNavigate();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light');
    } catch {
      /* Theme stays in memory when storage is blocked. */
    }
  }, [dark]);
  useEffect(() => {
    if (!me.error || !me.error.message.startsWith('Database unavailable')) return;
    const timer = setInterval(() => {
      if (navigator.onLine)
        void api('health/ready')
          .then(() => cache.invalidateQueries())
          .catch(() => {});
    }, 10000);
    return () => clearInterval(timer);
  }, [me.error]);
  const logout = useMutation({
    mutationFn: () => api('auth/logout', {}),
    onSuccess: () => {
      cache.clear();
      cache.setQueryData(['me'], null);
      navigate('/');
    },
  });
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header>
        <div className="wrap bar">
          <Link className="brand" to="/">
            <svg width="34" height="35" viewBox="0 0 36 36" aria-hidden="true">
              <path
                fill="#2860ff"
                d="M2 31V11L18 2l16 9v20l-6 3V15L18 9 8 15v19zm10 1V17l6-3 6 3v15l-6 3V21l-1 1v10z"
              />
            </svg>
            GateGrid
          </Link>
          <nav>
            <NavLink to="/">
              <Compass />
              Explore
            </NavLink>
            <NavLink to="/tickets">
              <Ticket />
              My tickets
            </NavLink>
            {me.data && (
              <NavLink to="/scanner">
                <ScanLine />
                Scanner
              </NavLink>
            )}
            {me.data?.role === 'organiser' && <NavLink to="/organise">Organise</NavLink>}
            {me.data?.admin && <NavLink to="/admin">Admin</NavLink>}
            {tour.trigger}
          </nav>
          <div className="tools">
            <button aria-label="Switch theme" onClick={() => theme(!dark)}>
              {dark ? <Sun /> : <Moon />}
            </button>
            {me.data ? (
              <button onClick={() => logout.mutate()}>
                <LogOut />
                Sign out
              </button>
            ) : (
              <>
                <Link to="/login">Sign in</Link>
                <Link className="btn" to="/signup">
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="wrap" id="content" tabIndex={-1}>
        {(logout.error || me.error) && (
          <p role="alert">
            {me.error?.message ?? 'Could not verify your session. Refresh to retry.'}
          </p>
        )}
        {tour.invitation}
        <Routes>
          {(['forgot', 'reset', 'verify'] as const).map((mode) => (
            <Route key={mode} path={'/' + mode} element={<Recovery key={mode} mode={mode} />} />
          ))}
          <Route path="/" element={<Discover />} />
          <Route path="/events/:id" element={<Details key={location.pathname} />} />
          <Route path="/login" element={<Auth />} />
          <Route path="/signup" element={<Auth signup />} />
          <Route path="/scanner" element={<Scanner sync={sync} />} />
          <Route path="/tickets" element={<Tickets />} />
          <Route
            path="/organise"
            element={
              <Suspense fallback={<p>Loading events…</p>}>
                <Organise />
              </Suspense>
            }
          />
          <Route
            path="/admin"
            element={
              <Suspense fallback={<p>Loading overview…</p>}>
                <Admin />
              </Suspense>
            }
          />
          <Route path="*" element={<Link to="/">Return to events</Link>} />
        </Routes>
      </main>
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
