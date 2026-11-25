import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { Button } from '../ui/Button.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';

type NavItem = { to: string; label: string; end?: boolean; adminOnly?: boolean; staffOnly?: boolean };

const NAV: NavItem[] = [
  { to: '/', label: 'Patient:innen', end: true },
  { to: '/vorlagen', label: 'Vorlagen' },
  { to: '/exercises', label: 'Übungs-Bibliothek', adminOnly: true },
  { to: '/hilfe', label: 'Hilfe & Kontakt' },
  { to: '/support', label: 'Support', staffOnly: true },
];

function initials(name?: string | null) {
  return (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]!.toUpperCase()).join('') || '?';
}

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const items = NAV.filter(i => (!i.adminOnly || user?.role === 'admin') && (!i.staffOnly || user?.isSupportStaff));
  // „Problem melden“ merkt sich die aktuelle Seite, damit das Formular den
  // Bereich vorauswählen kann.
  const reportState = { from: location.pathname };

  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [menuOpen]);

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary-600 focus:text-white focus:px-4 focus:py-2 focus:text-body-sm"
      >
        Zum Inhalt springen
      </a>
      <header className="bg-white border-b border-neutral-200 sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-6">
          <Link to="/" className="flex items-center gap-3 flex-shrink-0">
            <Wordmark size="sm" />
          </Link>

          <nav aria-label="Hauptnavigation" className="hidden md:flex self-stretch items-stretch gap-1 flex-1">
            {items.map(i => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.end}
                className={({ isActive }) =>
                  `flex items-center px-3 text-body-sm border-b-2 transition-colors duration-base ${
                    isActive
                      ? 'border-primary-600 text-primary-700 font-semibold'
                      : 'border-transparent text-neutral-600 hover:text-primary-700'
                  }`
                }
              >
                {i.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-3 ml-auto">
            <span className="flex flex-col items-end leading-tight">
              <span className="text-body-sm font-semibold text-neutral-900">{user?.name}</span>
              <span className="text-xs text-neutral-500">{user?.email}</span>
            </span>
            <Button variant="ghost" onClick={handleLogout} className="text-body-sm">
              Abmelden
            </Button>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Menü öffnen"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            className="md:hidden ml-auto w-12 h-12 -mr-2 flex items-center justify-center rounded-md text-neutral-900 hover:bg-neutral-100"
          >
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        </div>
      </header>

      {menuOpen && (
        <div id="mobile-menu" role="dialog" aria-modal="true" aria-label="Menü" className="md:hidden fixed inset-0 z-50 bg-white flex flex-col">
          <div className="h-16 px-4 pr-2 flex items-center justify-between border-b border-neutral-200">
            <Wordmark size="sm" />
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Menü schließen"
              autoFocus
              className="w-12 h-12 flex items-center justify-center rounded-md text-neutral-900 hover:bg-neutral-100"
            >
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          <nav aria-label="Hauptnavigation" className="p-4 flex flex-col gap-1">
            {items.map(i => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.end}
                className={({ isActive }) =>
                  `flex items-center min-h-[52px] px-3 rounded-xl text-[17px] ${
                    isActive ? 'bg-primary-50 text-primary-800 font-semibold' : 'text-neutral-900 hover:bg-neutral-50'
                  }`
                }
              >
                {i.label}
              </NavLink>
            ))}
          </nav>

          <div className="mx-4 border-t border-neutral-200" />
          <div className="p-4">
            <Link
              to="/hilfe/problem-melden"
              state={reportState}
              className="flex items-center gap-3.5 min-h-[52px] px-3 rounded-xl text-[17px] text-neutral-900 hover:bg-neutral-50"
            >
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="text-neutral-500">
                <path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
              </svg>
              Problem melden
            </Link>
          </div>

          <div className="mt-auto p-4 border-t border-neutral-200 flex items-center gap-3">
            <span aria-hidden="true" className="w-11 h-11 rounded-full bg-primary-50 text-primary-800 text-body-sm font-bold flex items-center justify-center">
              {initials(user?.name)}
            </span>
            <span className="flex-1 min-w-0 flex flex-col leading-tight">
              <span className="text-body-sm font-semibold text-neutral-900 truncate">{user?.name}</span>
              <span className="text-xs text-neutral-500 truncate">{user?.email}</span>
            </span>
            <Button variant="secondary" onClick={handleLogout} className="text-body-sm min-h-[44px]">
              Abmelden
            </Button>
          </div>
        </div>
      )}

      <main id="main-content" className="flex-1 max-w-6xl mx-auto w-full px-4 py-8">{children}</main>
    </div>
  );
}
