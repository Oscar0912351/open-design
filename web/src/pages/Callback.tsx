import { useEffect, useRef, useState, type FormEvent } from 'react';
import Brand from '../components/Brand';
import { completeOAuthCallback, describeAuthError, verifyTwoFactor } from '../lib/client';
import './Callback.css';

export default function CallbackPage() {
  const started = useRef(false);
  const [pending2FAToken, setPending2FAToken] = useState('');
  const [message, setMessage] = useState('Completing OSSI Central sign-in…');
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    completeOAuthCallback()
      .then((outcome) => {
        window.history.replaceState({}, '', '/oauth-callback');
        if (outcome.type === '2fa') {
          setPending2FAToken(outcome.pending2FAToken);
          setMessage('');
        } else {
          window.location.replace('/app');
        }
      })
      .catch((err: unknown) => {
        window.history.replaceState({}, '', '/oauth-callback');
        setMessage('');
        setError(describeAuthError(err));
      });
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await verifyTwoFactor(pending2FAToken, code.trim());
      window.location.replace('/app');
    } catch (err) {
      setError(describeAuthError(err));
      setSubmitting(false);
    }
  };

  return (
    <main className="callback-view">
      <section className="callback-panel">
        <Brand />
        {pending2FAToken ? (
          <form className="callback-form" onSubmit={onSubmit}>
            <p className="kicker">Two-factor authentication</p>
            <h1>Enter your security code.</h1>
            <p>Central requires a one-time code before Open Design can create the session.</p>
            <div className="field">
              <label htmlFor="twofa-code">Authentication code</label>
              <input
                id="twofa-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                required
                disabled={submitting}
              />
            </div>
            <button className="button light full" type="submit" disabled={submitting || !code.trim()}>
              {submitting ? 'Verifying…' : 'Verify and continue'}
            </button>
            {error ? (
              <div className="form-error" role="alert">
                {error}
              </div>
            ) : null}
          </form>
        ) : (
          <div className="callback-status">
            <p className="kicker">OSSI Central sign-in</p>
            <h1>{error ? 'Sign-in did not complete.' : 'Completing sign-in…'}</h1>
            {message ? <p role="status">{message}</p> : null}
            {error ? (
              <div className="form-error" role="alert">
                {error}
              </div>
            ) : null}
          </div>
        )}
        <a className="callback-back" href="/app">
          ← Back to the console
        </a>
      </section>
    </main>
  );
}
