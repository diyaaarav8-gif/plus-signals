import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';

type Page = 'Home' | 'Scanner' | 'Signals' | 'Alerts' | 'More' | 'History' | 'Membership' | 'Support';
type PlatformMode = 'pocket_option' | 'quotex';
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

type AuthMode = 'signin' | 'signup';
type Signal = {
  id: string;
  pair: string;
  direction: 'BUY' | 'SELL';
  signal_type?: string | null;
  entry_price?: number | string | null;
  stop_loss?: number | string | null;
  take_profit?: number | string | null;
  status?: string | null;
  outcome?: 'WIN' | 'LOSS' | 'TIME_EXPIRED' | 'CANCELLED' | 'UNRESOLVED' | null;
  rationale?: string | null;
  published_at: string;
  expires_at?: string | null;
  expiry_seconds?: number | null;
  confidence_score?: number | null;
  data_source?: string | null;
  platform?: PlatformMode | null;
};

const pages: Page[] = ['Home', 'Scanner', 'Signals', 'Alerts', 'More'];
const lagosDate = (value: string) =>
  new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
const outcomeLabel = (signal: Signal) =>
  signal.outcome || signal.status || 'PENDING';
const lagosDateKey = (value: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
const countdownLabel = (expiresAt: string | null | undefined, now: number) => {
  if (!expiresAt) return 'Not set';
  const remaining = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
  if (remaining <= 0) return 'Expiry reached · result pending';
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;
  return hours > 0
    ? `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`
    : `${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
}

export default function App() {
  const [page, setPage] = useState<Page>('Home');
  const [platformMode, setPlatformMode] = useState<PlatformMode>('pocket_option');
  const [session, setSession] = useState<Session | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [signalsLoading, setSignalsLoading] = useState(false);
  const [signalsError, setSignalsError] = useState('');
  const [scannerRunLoading, setScannerRunLoading] = useState(false);
  const [scannerRunResult, setScannerRunResult] = useState('');
  const [scannerFeedChecks, setScannerFeedChecks] = useState<any[]>([]);
  const [expiryMinutes, setExpiryMinutes] = useState<1 | 5>(1);
  const [signalExpiryFilter, setSignalExpiryFilter] = useState<'all' | 60 | 300>('all');
  const [clock, setClock] = useState(Date.now());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );

  useEffect(() => {
    const onInstallAvailable = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      setMessage('PLUS SIGNALS has been installed on your device.');
    };
    window.addEventListener('beforeinstallprompt', onInstallAvailable);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onInstallAvailable);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setMessage(error.message);
      setSession(data.session);
      setCheckingSession(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setSignals([]);
      return;
    }
    let active = true;
    setSignalsLoading(true);
    setSignalsError('');
    const loadSignals = async () => {
      const { data, error } = await supabase
        .from('signals')
        .select('*')
        .order('published_at', { ascending: false })
        .limit(200);
      if (!active) return;
      if (error) setSignalsError(error.message);
      else setSignals((data || []) as Signal[]);
      setSignalsLoading(false);
    };
    void loadSignals();
    const channel = supabase
      .channel('plus-signals-feed')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'signals' }, () => {
        void loadSignals();
      })
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [session]);

  const platformSignals = useMemo(() => signals.filter(signal => (signal.platform || 'pocket_option') === platformMode), [signals, platformMode]);
  const visibleSignals = useMemo(() => platformSignals.filter(signal => signalExpiryFilter === 'all' || signal.expiry_seconds === signalExpiryFilter), [platformSignals, signalExpiryFilter]);

  const stats = useMemo(() => {
    const todayKey = lagosDateKey(new Date());
    const todaySignals = platformSignals.filter(signal => lagosDateKey(new Date(signal.published_at)) === todayKey);
    const wins = todaySignals.filter(signal => signal.outcome === 'WIN').length;
    const losses = todaySignals.filter(signal => signal.outcome === 'LOSS').length;
    const pending = todaySignals.filter(signal => !signal.outcome || signal.outcome === 'UNRESOLVED').length;
    const decided = wins + losses;
    const buys = todaySignals.filter(signal => signal.direction === 'BUY').length;
    const sells = todaySignals.filter(signal => signal.direction === 'SELL').length;
    return { total: todaySignals.length, wins, losses, pending, buys, sells, rate: decided ? Math.round(wins / decided * 100) : 0 };
  }, [platformSignals]);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setLoading(true);
    try {
      if (authMode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        setMessage('Welcome back to PLUS SIGNALS.');
      } else {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        setMessage(data.session
          ? 'Your PLUS SIGNALS account has been created.'
          : 'Registration submitted. Check your email to confirm your account.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function resetPassword() {
    if (!email.trim()) {
      setMessage('Enter your email address first.');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin
    });
    setMessage(error ? error.message : 'If registered, a password reset link will be sent.');
    setLoading(false);
  }

  async function installApp() {
    if (isInstalled) {
      setMessage('PLUS SIGNALS is already installed on this device.');
      return;
    }
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setMessage('Installation started. Follow the prompt on your device.');
      }
      setInstallPrompt(null);
      return;
    }
    setMessage('To install PLUS SIGNALS: open this page in Chrome, tap the three dots (⋮), then choose Install app or Add to Home screen.');
  }

  async function runScanner() {
    setScannerRunLoading(true);
    setScannerRunResult('');
    setScannerFeedChecks([]);
    try {
      const { data, error } = await supabase.functions.invoke('scan-market', { body: {} });
      if (error) {
        const detail = data?.error || error.message || 'Scanner request failed.';
        throw new Error(detail);
      }
      setScannerFeedChecks(Array.isArray(data?.feedChecks) ? data.feedChecks : []);
      setScannerRunResult(data?.error || `Scan completed. Markets checked: ${data?.scanned ?? 0}; reference-only setups: ${data?.referenceOnly ?? 0}; skipped: ${data?.skipped ?? 0}. ${data?.signalsPublished === false ? 'No broker signals were published because verified broker prices are not connected.' : ''} ${Array.isArray(data?.errors) && data.errors.length ? data.errors.join(' · ') : ''}`);
    } catch (error) {
      setScannerRunResult(error instanceof Error ? error.message : 'Scanner request failed.');
    } finally {
      setScannerRunLoading(false);
    }
  }

  async function signOut() {
    setLoading(true);
    const { error } = await supabase.auth.signOut();
    setMessage(error ? error.message : 'You have signed out.');
    setLoading(false);
  }

  if (checkingSession) {
    return <div className="app-shell"><main className="main-content"><section className="panel"><h2>PLUS SIGNALS</h2><p>Loading your secure workspace...</p></section></main></div>;
  }

  if (!session) {
    return (
      <div className="app-shell">
        <main className="main-content auth-layout">
          <section className="panel welcome">
            <div className="brand"><span className="brand-mark">P</span><div><b>PLUS SIGNALS</b><small>POCKET OPTION + QUOTEX SIGNALS</small></div></div>
            <p className="eyebrow">YOUR TRADING WORKSPACE</p>
            <h1>{authMode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
            <p>Access your signals, performance history and membership in one place.</p>
          </section>
          <section className="panel auth-panel">
            <h2>{authMode === 'signin' ? 'Sign in' : 'Register'}</h2>
            <form onSubmit={handleAuth}>
              <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required /></label>
              <label>Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'} minLength={8} required /></label>
              <button type="submit" disabled={loading}>{loading ? 'Please wait...' : authMode === 'signin' ? 'Sign in' : 'Create account'}</button>
            </form>
            {authMode === 'signin' && <button type="button" className="secondary" onClick={resetPassword} disabled={loading}>Forgot password?</button>}
            <p>{authMode === 'signin' ? "Don't have an account?" : 'Already have an account?'}</p>
            <button type="button" className="secondary" onClick={() => { setAuthMode(authMode === 'signin' ? 'signup' : 'signin'); setMessage(''); }}>
              {authMode === 'signin' ? 'Create an account' : 'Return to sign in'}
            </button>
            {message && <p role="status">{message}</p>}
          </section>
          <footer>PLUS SIGNALS · Trading involves risk. No results are guaranteed.</footer>
        </main>
      </div>
    );
  }

  const renderSignal = (signal: Signal) => {
    const result = outcomeLabel(signal);
    return (
      <article className="signal-card" key={signal.id}>
        <div className="signal-top">
          <div><strong>{signal.pair}</strong><small>{signal.signal_type || 'SIGNAL'}</small></div>
          <span className={signal.direction === 'BUY' ? 'direction up' : 'direction down'}>{signal.direction === 'BUY' ? 'UP / CALL' : 'DOWN / PUT'}</span>
        </div>
        <div className="signal-details">
          <div><small>ENTRY PRICE</small><b>{signal.entry_price ?? '—'}</b></div>
          <div><small>TRADE DURATION</small><b>{signal.expiry_seconds ? `${signal.expiry_seconds / 60} MIN` : 'Not recorded'}</b></div>
          <div><small>EXPIRY / COUNTDOWN</small><b>{signal.expires_at ? lagosDate(signal.expires_at) : 'Not set'}</b><small>{countdownLabel(signal.expires_at, clock)}</small></div>
          <div><small>RESULT</small><b className={'result ' + result.toLowerCase()}>{result.replace('_', ' ')}</b></div>
        </div>
        {signal.rationale && <p>{signal.rationale}</p>}
        <small className="published">Published: {lagosDate(signal.published_at)} · Lagos time</small>
      </article>
    );
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">P</span><div><b>PLUS SIGNALS</b><small>POCKET OPTION + QUOTEX SIGNALS</small></div></div>
        <nav>{pages.map(item => <button key={item} type="button" className={page === item ? 'nav-item active' : 'nav-item'} onClick={() => setPage(item)}>{item}</button>)}</nav>
        <p className="sidebar-note">Signals are analytical information, not guaranteed outcomes. Always verify market conditions.</p>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <div><small>PLUS SIGNALS / WORKSPACE</small><h1>{page}</h1><div className="platform-switch" role="group" aria-label="Choose signal platform"><button type="button" className={platformMode === 'pocket_option' ? 'active pocket' : ''} aria-pressed={platformMode === 'pocket_option'} onClick={() => { setPlatformMode('pocket_option'); setSignalExpiryFilter('all'); }}>Pocket Option</button><button type="button" className={platformMode === 'quotex' ? 'active quotex' : ''} aria-pressed={platformMode === 'quotex'} onClick={() => { setPlatformMode('quotex'); setSignalExpiryFilter('all'); }}>Quotex</button></div></div>
          <div className="topbar-actions">
            <button type="button" className="secondary install-button" onClick={installApp}>{isInstalled ? 'App installed' : 'Install App'}</button>
            <button type="button" className="secondary signout" onClick={signOut} disabled={loading}>{loading ? 'Please wait...' : 'Sign out'}</button>
          </div>
        </header>
        {page === 'Home' && <>
          <section className="panel welcome"><p className="eyebrow">DAILY PERFORMANCE · LAGOS TIME</p><h2>Your signal performance</h2><p>Counts below come from saved signal records. No sample or invented trades are included.</p>
            <div className="stats">
              <div><small>TODAY'S SIGNALS</small><strong>{stats.total}</strong></div>
              <div><small>WINS</small><strong>{stats.wins}</strong></div>
              <div><small>LOSSES</small><strong>{stats.losses}</strong></div>
              <div><small>PENDING</small><strong>{stats.pending}</strong></div>
              <div><small>WIN RATE · DECIDED ONLY</small><strong>{stats.rate}%</strong></div>
              <div><small>BUY SIGNALS</small><strong>{stats.buys}</strong></div>
              <div><small>SELL SIGNALS</small><strong>{stats.sells}</strong></div>
            </div>
          </section>
          <section className="panel"><div className="section-head"><h2>Latest signals</h2><button className="text-button" onClick={() => setPage('Signals')}>View all</button></div>
            {signalsLoading ? <p>Loading signal records...</p> : signalsError ? <p role="alert">Could not load signals: {signalsError}</p> : platformSignals.length ? <div className="signal-list">{platformSignals.slice(0, 3).map(renderSignal)}</div> : <div className="empty-state"><b>No published signals for this platform yet</b><p>When verified {platformMode === 'pocket_option' ? 'Pocket Option' : 'Quotex'} signals are published to the database, they will appear here. This dashboard will not create fake signals.</p></div>}
          </section>
        </>}
        {page === 'Scanner' && <><section className="panel"><p className="eyebrow">{platformMode === 'pocket_option' ? 'POCKET OPTION · MARKET WATCH' : 'QUOTEX · MARKET WATCH'}</p><h2>Market Scanner</h2><p>Choose the expiry for the {platformMode === 'pocket_option' ? 'Pocket Option' : 'Quotex'} scanner. Both platforms use the shared indicator engine with separate platform rules and signal histories.</p><div className="expiry-picker" role="group" aria-label="Signal expiry"><button type="button" className={expiryMinutes === 1 ? 'expiry-option active' : 'expiry-option'} aria-pressed={expiryMinutes === 1} onClick={() => setExpiryMinutes(1)}><strong>1 MINUTE</strong><small>Fast expiry</small></button><button type="button" className={expiryMinutes === 5 ? 'expiry-option active' : 'expiry-option'} aria-pressed={expiryMinutes === 5} onClick={() => setExpiryMinutes(5)}><strong>5 MINUTES</strong><small>Longer expiry</small></button></div><div className="scanner-selection"><b>Selected expiry: {expiryMinutes} minute{expiryMinutes === 1 ? '' : 's'}</b><span className="status-pill">AUTHENTICATED SCANNER CONNECTION</span></div><button type="button" onClick={runScanner} disabled={scannerRunLoading}>{scannerRunLoading ? "Checking markets..." : "Run market scan"}</button><p className="scanner-notice">This runs the authenticated backend scanner for diagnostics. Twelve Data is reference FX data only; it cannot verify Pocket Option or Quotex prices. The scanner will not publish broker signals from unverified prices.</p>{scannerRunResult && <p role="status">{scannerRunResult}</p>}{scannerFeedChecks.length > 0 && <div className="scanner-feed-results" aria-live="polite"><h3>Market feed connection checks</h3>{scannerFeedChecks.map((item: any) => <div className="scanner-feed-row" key={item.pair}><b>{item.pair}</b><p>Twelve Data: <strong>{item.twelveData || 'UNKNOWN'}</strong></p><p>BiQuote: <strong>{item.biquote?.status || 'UNKNOWN'}</strong>{item.biquote?.reason ? ` — ${item.biquote.reason}` : ''}</p>{item.biquote?.latestCandleTime && <small>Latest BiQuote candle: {item.biquote.latestCandleTime}</small>}<small>Both are reference feeds, not verified broker prices.</small></div>)}</div>}{scannerRunResult && scannerFeedChecks.length === 0 && <p>Feed diagnostics were not returned. Backend response needs checking.</p>}</section><section className="panel"><h2>How the scanner will work</h2><div className="scanner-steps"><div><b>01 · Market data</b><small>Read current prices and candles for each supported pair.</small></div><div><b>02 · Market analysis</b><small>Evaluate trend, momentum, candle patterns and volatility for the selected expiry.</small></div><div><b>03 · Signal confirmation</b><small>Publish UP (CALL) or DOWN (PUT) only when the setup passes the confirmation rules.</small></div></div></section></>}
        {page === 'Alerts' && <section className="panel"><p className="eyebrow">SIGNAL UPDATES</p><h2>Alerts</h2><p>This feed shows recent {platformMode === 'pocket_option' ? 'Pocket Option' : 'Quotex'} signal records. Push notifications will be added after signal publishing is connected.</p>{platformSignals.length ? <div className="signal-list">{platformSignals.slice(0,10).map(renderSignal)}</div> : <div className="empty-state"><b>No alerts yet</b><p>New verified signals and recorded results will appear here.</p></div>}</section>}
        {page === 'More' && <section className="panel"><p className="eyebrow">MORE FROM PLUS SIGNALS</p><h2>More</h2><div className="more-links"><button type="button" onClick={() => setPage('History')}><b>Signal History</b><small>Review recorded signals and outcomes</small></button><button type="button" onClick={() => setPage('Membership')}><b>Membership</b><small>Plans and trial information</small></button><button type="button" onClick={() => setPage('Support')}><b>Support</b><small>Account and app assistance</small></button></div></section>}
        {page === 'Signals' && <section className="panel"><div className="section-head"><div><p className="eyebrow">{platformMode === 'pocket_option' ? 'POCKET OPTION · LIVE FEED' : 'QUOTEX · LIVE FEED'}</p><h2>Published signals</h2></div><span className="status-pill">{visibleSignals.length} SHOWN</span></div><div className="signal-filter" role="group" aria-label="Filter signals by expiry"><button type="button" className={signalExpiryFilter === 'all' ? 'active' : ''} aria-pressed={signalExpiryFilter === 'all'} onClick={() => setSignalExpiryFilter('all')}>ALL</button><button type="button" className={signalExpiryFilter === 60 ? 'active' : ''} aria-pressed={signalExpiryFilter === 60} onClick={() => setSignalExpiryFilter(60)}>1 MIN</button><button type="button" className={signalExpiryFilter === 300 ? 'active' : ''} aria-pressed={signalExpiryFilter === 300} onClick={() => setSignalExpiryFilter(300)}>5 MIN</button></div>
          {signalsLoading ? <p>Loading signal records...</p> : signalsError ? <p role="alert">Could not load signals: {signalsError}</p> : visibleSignals.length ? <div className="signal-list">{visibleSignals.map(renderSignal)}</div> : <div className="empty-state"><b>{platformSignals.length ? 'No signals for this expiry' : 'No published signals for this platform yet'}</b><p>{platformSignals.length ? 'Choose another expiry filter to see other published signals.' : 'No records are assigned to this platform yet. Its market feed and signal publishing must be connected before verified signals can appear.'}</p></div>}
        </section>}
        {page === 'History' && <section className="panel"><h2>Signal history</h2><p>Every saved signal is listed with its recorded outcome. Pending signals are not counted as wins or losses.</p>
          {platformSignals.length ? <div className="signal-list">{platformSignals.map(renderSignal)}</div> : <div className="empty-state"><b>No signal history yet</b><p>Completed and pending records will appear here when signals are published and tracked.</p></div>}
        </section>}
        {page === 'Membership' && <section className="panel"><h2>Membership</h2><p>Your membership plan, payment status and trial expiry will appear here after secure billing and trial rules are configured. No payment is being taken yet.</p></section>}
        {page === 'Support' && <section className="panel"><h2>Customer support</h2><p>Support requests and account assistance will be added in a later stage.</p></section>}
        {message && <section className="panel" role="status">{message}</section>}
        <nav className="mobile-nav" aria-label="Main navigation">{pages.map((item, index) => <button key={item} type="button" aria-label={item} aria-current={page === item ? 'page' : undefined} className={page === item ? 'mobile-nav-item active' : 'mobile-nav-item'} onClick={() => setPage(item)}><span className="mobile-nav-icon" aria-hidden="true">{['⌂','⌕','↗','♧','•••'][index]}</span><small>{item}</small></button>)}</nav>
        <footer>PLUS SIGNALS · Independent signal information · Trading involves risk.</footer>
      </main>
    </div>
  );
}
