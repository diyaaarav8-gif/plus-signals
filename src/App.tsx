
import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';

type Page =
  | 'Overview'
  | 'Signals'
  | 'History'
  | 'Membership'
  | 'Support';

type AuthMode = 'signin' | 'signup';

const pages: Page[] = [
  'Overview',
  'Signals',
  'History',
  'Membership',
  'Support'
];

export default function App() {
  const [page, setPage] = useState<Page>('Overview');
  const [session, setSession] = useState<Session | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setCheckingSession(false);
      return;
    }

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setMessage(error.message);
      setSession(data.session);
      setCheckingSession(false);
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');

    if (!supabase) {
      setMessage('Supabase is not configured. Check environment settings.');
      return;
    }

    setLoading(true);

    try {
      if (authMode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        });

        if (error) throw error;
        setMessage('Welcome back to PLUS SIGNALS.');
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password
        });

        if (error) throw error;

        setMessage(
          data.session
            ? 'Your PLUS SIGNALS account has been created.'
            : 'Registration submitted. Check your email to confirm your account.'
        );
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Authentication failed.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function resetPassword() {
    setMessage('');

    if (!supabase) {
      setMessage('Supabase is not configured.');
      return;
    }

    if (!email.trim()) {
      setMessage('Enter your email address first.');
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: window.location.origin }
      );

      if (error) throw error;
      setMessage('If registered, a password reset link will be sent.');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Password reset failed.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    if (!supabase) return;

    setLoading(true);
    const { error } = await supabase.auth.signOut();

    setMessage(error ? error.message : 'You have signed out.');
    setLoading(false);
  }

  if (checkingSession) {
    return (
      <div className="app-shell">
        <main className="main-content">
          <section className="panel">
            <h2>PLUS SIGNALS</h2>
            <p>Loading your secure workspace...</p>
          </section>
        </main>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="app-shell">
        <main className="main-content">
          <section className="panel welcome">
            <div className="brand">
              <span className="brand-mark">J</span>
              <div>
                <b>PLUS SIGNALS</b>
                <small>SIGNAL PLATFORM</small>
              </div>
            </div>

            <p className="eyebrow">YOUR TRADING WORKSPACE</p>
            <h1>{authMode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
            <p>
              Access your trading dashboard, signals, membership and account.
            </p>
          </section>

          <section className="panel auth-panel">
            <h2>{authMode === 'signin' ? 'Sign in' : 'Register'}</h2>

            <form onSubmit={handleAuth}>
              <label>
                Email address
                <input
                  type="email"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
              </label>

              <label>
                Password
                <input
                  type="password"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                  minLength={8}
                  required
                />
              </label>

              <div className="auth-actions">
                <button type="submit" disabled={loading}>
                  {loading
                    ? 'Please wait...'
                    : authMode === 'signin'
                      ? 'Sign in'
                      : 'Create account'}
                </button>
              </div>
            </form>

            {authMode === 'signin' && (
              <button
                type="button"
                className="secondary"
                onClick={resetPassword}
                disabled={loading}
              >
                Forgot password?
              </button>
            )}

            <p>
              {authMode === 'signin'
                ? "Don't have an account?"
                : 'Already have an account?'}
            </p>

            <button
              type="button"
              className="secondary"
              onClick={() => {
                setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
                setMessage('');
              }}
            >
              {authMode === 'signin' ? 'Create an account' : 'Return to sign in'}
            </button>

            {message && <p role="status">{message}</p>}
          </section>

          <footer>
            PLUS SIGNALS · Trading involves risk. No results are guaranteed.
          </footer>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">J</span>
          <div>
            <b>PLUS SIGNALS</b>
            <small>SIGNAL PLATFORM</small>
          </div>
        </div>

        <nav>
          {pages.map(item => (
            <button
              key={item}
              type="button"
              className={page === item ? 'nav-item active' : 'nav-item'}
              onClick={() => setPage(item)}
            >
              {item}
            </button>
          ))}
        </nav>

        <p className="sidebar-note">
          Trading involves risk. No results are guaranteed.
        </p>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <small>PLUS SIGNALS / WORKSPACE</small>
            <h1>{page}</h1>
          </div>
          <span className="status-pill">ACCOUNT CONNECTED</span>
        </header>

        <section className="panel">
          <p className="eyebrow">SIGNED IN AS</p>
          <h2>{session.user.email}</h2>
          <p>Your PLUS SIGNALS account is connected.</p>
        </section>

        {page === 'Overview' && (
          <section className="panel welcome">
            <p className="eyebrow">DASHBOARD OVERVIEW</p>
            <h2>Welcome to your trading workspace</h2>
            <p>
              Your account dashboard is ready. Market data and verified
              trading signals will be connected in the next development stage.
            </p>

            <div className="stats">
              <div>
                <small>ACTIVE SIGNALS</small>
                <strong>—</strong>
              </div>
              <div>
                <small>TRADE HISTORY</small>
                <strong>—</strong>
              </div>
              <div>
                <small>MEMBERSHIP</small>
                <strong>CHECK PENDING</strong>
              </div>
            </div>
          </section>
        )}

        {page === 'Signals' && (
          <section className="panel">
            <h2>Trading signals</h2>
            <p>
              No live signals are displayed yet. A verified market data
              provider and signal engine must be connected first.
            </p>
          </section>
        )}

        {page === 'History' && (
          <section className="panel">
            <h2>Trade history</h2>
            <p>
              Completed trades, wins, losses and performance reports
              will appear here after trade tracking is implemented.
            </p>
          </section>
        )}

        {page === 'Membership' && (
          <section className="panel">
            <h2>Membership</h2>
            <p>
              Your membership plan, payment status and expiry date
              will appear here after secure billing integration.
            </p>
          </section>
        )}

        {page === 'Support' && (
          <section className="panel">
            <h2>Customer support</h2>
            <p>
              The customer support ticket system and notifications
              will be connected in a later development stage.
            </p>
          </section>
        )}

        {message && <section className="panel" role="status">{message}</section>}

        <section className="panel">
          <button
            type="button"
            className="secondary"
            onClick={signOut}
            disabled={loading}
          >
            {loading ? 'Please wait...' : 'Sign out'}
          </button>
        </section>

        <footer>
          PLUS SIGNALS · Development build · Trading involves risk.
        </footer>
      </main>
    </div>
  );
}
