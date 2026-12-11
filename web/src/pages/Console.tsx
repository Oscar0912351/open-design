import { useEffect, useRef, useState } from 'react';
import Brand from '../components/Brand';
import AccessKeys from '../components/console/AccessKeys';
import Library from '../components/console/Library';
import Overview from '../components/console/Overview';
import Requests from '../components/console/Requests';
import Setup from '../components/console/Setup';
import {
  clearTokens,
  describeAuthError,
  getAuthConfig,
  loadCentralSession,
  startOAuth
} from '../lib/client';
import type { CentralUser } from '../lib/types';
import './Console.css';

const PROVIDER_LABELS: Record<string, string> = {
  google: 'Continue with Google',
  github: 'Continue with GitHub',
  discord: 'Continue with Discord'
};

type BootState = 'loading' | 'login' | 'console';

export default function ConsolePage() {
  const started = useRef(false);
  const [bootState, setBootState] = useState<BootState>('loading');
  const [user, setUser] = useState<CentralUser | null>(null);
  const [loginMessage, setLoginMessage] = useState('');
  const [providers, setProviders] = useState<string[]>(['google', 'github', 'discord']);
  const [startingProvider, setStartingProvider] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [activeSection, setActiveSection] = useState('overview');

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    loadCentralSession()
      .then((loadedUser) => {
        if (loadedUser) {
          setUser(loadedUser);
          setBootState('console');
        } else {
          setBootState('login');
        }
      })
      .catch((err: unknown) => {
        clearTokens();
        setBootState('login');
        setLoginMessage(describeAuthError(err));
      });

    getAuthConfig()
      .then((config) => {
        if (config.oauth_providers?.length) setProviders(config.oauth_providers);
      })
      .catch(() => {
        // Keep the default provider list.
      });
  }, []);

  const onProviderClick = async (provider: string) => {
    setLoginMessage('');
    setStartingProvider(provider);
    try {
      await startOAuth(provider);
    } catch (err) {
      setLoginMessage(describeAuthError(err));
      setStartingProvider(null);
    }
  };

  const onLogout = () => {
    clearTokens();
    window.location.href = '/app';
  };

  if (bootState === 'loading') {
    return (
      <main className="login-view" aria-busy="true">
        <section className="login-panel">
          <Brand />
          <p className="login-loading" role="status">
            Restoring your OSSI Central session…
          </p>
        </section>
      </main>
    );
  }

  if (bootState === 'login' || !user) {
    return (
      <main className="login-view">
        <section className="login-panel">
          <Brand />
          <div>
            <p className="kicker">Private console</p>
            <h1>Sign in with OSSI Central.</h1>
            <p>
              Access is limited to approved OSSI administrators. API keys are created inside the console — they are
              never the login mechanism.
            </p>
            {loginMessage ? (
              <div className="login-message" role="status">
                {loginMessage}
              </div>
            ) : null}
            <div className="provider-list" aria-label="OSSI Central providers">
              {providers.map((provider) => (
                <button
                  key={provider}
                  type="button"
                  className="provider-button"
                  disabled={startingProvider !== null}
                  onClick={() => void onProviderClick(provider)}
                >
                  {startingProvider === provider
                    ? 'Opening OSSI Central…'
                    : (PROVIDER_LABELS[provider] ?? `Continue with ${provider}`)}
                </button>
              ))}
            </div>
          </div>
          <a className="quiet-link" href="/">
            ← Back to landing page
          </a>
        </section>
      </main>
    );
  }

  const navItems = [
    ['overview', 'Overview'],
    ['access', 'Access'],
    ['library', 'Library'],
    ['setup', 'Setup'],
    ['requests', 'Requests']
  ] as const;

  return (
    <div className="console-shell">
      <aside className="console-sidebar">
        <Brand />
        <nav className="side-nav" aria-label="Console">
          {navItems.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className={activeSection === id ? 'active' : undefined}
              onClick={() => setActiveSection(id)}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="user-chip">
            <span className="user-dot" aria-hidden="true" />
            <div>
              <b>{user.username || user.email || 'OSSI user'}</b>
              <small>{user.email || 'Central session'}</small>
            </div>
          </div>
          <button type="button" id="logout-button" className="button outline small full" onClick={onLogout}>
            Log out
          </button>
        </div>
      </aside>

      <main className="console-main">
        <header className="console-header">
          <div>
            <p className="kicker">Design intelligence</p>
            <h1>Curated references, executable taste.</h1>
          </div>
          <div className="header-actions">
            <input
              id="library-search"
              className="search-input"
              type="search"
              placeholder="Search references…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search references"
            />
            <button
              type="button"
              className="button outline small"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Refresh
            </button>
          </div>
        </header>

        <Overview reloadKey={reloadKey} />
        <AccessKeys reloadKey={reloadKey} />
        <Library query={query.trim()} reloadKey={reloadKey} />
        <Setup />
        <Requests reloadKey={reloadKey} />
      </main>
    </div>
  );
}
