/**
 * 自托管单人服务器后台的首次初始化向导与站长登录门（ADR-0097）。
 *
 * - `initialized === false`：首次网页设密（含可选一次性初始化码），提交 `client.authSetup`；
 * - `initialized === true`：单站长密码登录，提交 `client.authLogin`，支持 429 锁定实时秒数倒计时与 HTTPS 提示。
 */
import { useEffect, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { FieldGroup, InlineAlert, SurfaceCard } from '@psb/ui-kit';

import type { StudioClient } from '../data/client.js';
import type { ApiFailure } from '../data/types.js';
import { interpolate, messages } from './messages.js';

export interface AuthGateProps {
  readonly client: StudioClient;
  readonly initialized: boolean;
  readonly setupCodeRequired: boolean;
  readonly initialLockRetryAfterSec?: number;
  readonly sessionExpired?: boolean;
  readonly onAuthenticated: () => void;
}

type GateAlert =
  | Readonly<{ kind: 'https' }>
  | Readonly<{ kind: 'session' }>
  | Readonly<{ kind: 'error'; text: string }>
  | null;

export function AuthGate(props: AuthGateProps): ReactElement {
  const text = messages.auth;
  const [setupCode, setSetupCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [alert, setAlert] = useState<GateAlert>(null);
  const [lockSeconds, setLockSeconds] = useState<number>(() =>
    Math.max(0, Math.ceil(props.initialLockRetryAfterSec ?? 0)),
  );

  useEffect(() => {
    if (lockSeconds <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setLockSeconds((current) => (current <= 1 ? 0 : current - 1));
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [lockSeconds]);

  const handleFailure = (failure: ApiFailure): void => {
    const reason = failure.precondition?.reason ?? failure.reason;
    if (reason === 'https-required') {
      setAlert({ kind: 'https' });
      return;
    }
    if (reason === 'auth-locked') {
      const waitSec = Math.max(
        1,
        Math.ceil(failure.lockRetryAfterSec ?? failure.retryAfterSec ?? 900),
      );
      setLockSeconds(waitSec);
      setAlert(null);
      return;
    }
    if (reason === 'invalid-setup-code') {
      setAlert({ kind: 'error', text: text.invalidSetupCode });
      return;
    }
    if (reason === 'auth-already-initialized') {
      setAlert({ kind: 'error', text: text.alreadyInitialized });
      return;
    }
    if (reason === 'auth-not-initialized') {
      setAlert({ kind: 'error', text: text.notInitialized });
      return;
    }
    if (reason === 'invalid-credentials') {
      setAlert({ kind: 'error', text: text.invalidCredentials });
      return;
    }
    setAlert({ kind: 'error', text: text.failedFallback });
  };

  const submitSetup = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    if (props.setupCodeRequired && setupCode.trim().length === 0) {
      setAlert({ kind: 'error', text: text.setupCodeRequired });
      return;
    }
    if (password.length === 0) {
      setAlert({ kind: 'error', text: text.passwordRequired });
      return;
    }
    if (password !== confirmPassword) {
      setAlert({ kind: 'error', text: text.passwordMismatch });
      return;
    }
    setSubmitting(true);
    setAlert(null);
    void props.client
      .authSetup({
        password,
        ...(props.setupCodeRequired ? { setupCode: setupCode.trim() } : {}),
      })
      .then((result) => {
        setSubmitting(false);
        if (result.ok) {
          setPassword('');
          setConfirmPassword('');
          setSetupCode('');
          props.onAuthenticated();
          return;
        }
        handleFailure(result);
      })
      .catch(() => {
        setSubmitting(false);
        setAlert({ kind: 'error', text: text.failedFallback });
      });
  };

  const submitLogin = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitting || lockSeconds > 0) {
      return;
    }
    if (password.length === 0) {
      setAlert({ kind: 'error', text: text.passwordRequired });
      return;
    }
    setSubmitting(true);
    setAlert(null);
    void props.client
      .authLogin({ password })
      .then((result) => {
        setSubmitting(false);
        if (result.ok) {
          setPassword('');
          setLockSeconds(0);
          props.onAuthenticated();
          return;
        }
        handleFailure(result);
      })
      .catch(() => {
        setSubmitting(false);
        setAlert({ kind: 'error', text: text.failedFallback });
      });
  };

  const effectiveAlert: GateAlert =
    alert !== null ? alert : props.sessionExpired === true ? { kind: 'session' } : null;

  const alertNode =
    lockSeconds > 0 ? (
      <div data-psb="auth-locked-alert">
        <InlineAlert tone="danger">
          {interpolate(text.lockedCountdown, { seconds: lockSeconds })}
        </InlineAlert>
      </div>
    ) : effectiveAlert === null ? null : effectiveAlert.kind === 'https' ? (
      <div data-psb="auth-https-alert">
        <InlineAlert tone="danger">{text.httpsRequired}</InlineAlert>
      </div>
    ) : effectiveAlert.kind === 'session' ? (
      <div data-psb="auth-session-expired">
        <InlineAlert tone="warning">{text.sessionExpired}</InlineAlert>
      </div>
    ) : (
      <InlineAlert tone="danger">{effectiveAlert.text}</InlineAlert>
    );

  if (!props.initialized) {
    return (
      <div className="psb-auth-gate" data-psb="auth-setup-gate">
        <div className="psb-auth-card">
          <SurfaceCard title={text.setupTitle} description={text.setupDescription}>
            <form className="psb-auth-form" onSubmit={submitSetup}>
              {alertNode}
              {props.setupCodeRequired ? (
                <FieldGroup htmlFor="psb-auth-setup-code" label={text.setupCodeLabel} required>
                  <input
                    autoComplete="one-time-code"
                    className="psb-input"
                    data-psb="auth-setup-code"
                    id="psb-auth-setup-code"
                    onChange={(event) => {
                      setSetupCode(event.target.value);
                    }}
                    placeholder={text.setupCodePlaceholder}
                    type="text"
                    value={setupCode}
                  />
                </FieldGroup>
              ) : null}
              <FieldGroup htmlFor="psb-auth-setup-password" label={text.passwordLabel} required>
                <input
                  autoComplete="new-password"
                  className="psb-input"
                  data-psb="auth-setup-password"
                  id="psb-auth-setup-password"
                  onChange={(event) => {
                    setPassword(event.target.value);
                  }}
                  placeholder={text.passwordPlaceholder}
                  type="password"
                  value={password}
                />
              </FieldGroup>
              <FieldGroup
                htmlFor="psb-auth-setup-confirm"
                label={text.confirmPasswordLabel}
                required
              >
                <input
                  autoComplete="new-password"
                  className="psb-input"
                  data-psb="auth-setup-confirm"
                  id="psb-auth-setup-confirm"
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                  }}
                  placeholder={text.confirmPasswordPlaceholder}
                  type="password"
                  value={confirmPassword}
                />
              </FieldGroup>
              <button
                className="psb-button psb-button--primary"
                data-psb="auth-setup-submit"
                disabled={submitting}
                type="submit"
              >
                {submitting ? text.setupSubmitting : text.setupSubmit}
              </button>
            </form>
          </SurfaceCard>
        </div>
      </div>
    );
  }

  return (
    <div className="psb-auth-gate" data-psb="auth-login-gate">
      <div className="psb-auth-card">
        <SurfaceCard title={text.loginTitle} description={text.loginDescription}>
          <form className="psb-auth-form" onSubmit={submitLogin}>
            {alertNode}
            <FieldGroup htmlFor="psb-auth-login-password" label={text.passwordLabel} required>
              <input
                autoComplete="current-password"
                className="psb-input"
                data-psb="auth-login-password"
                id="psb-auth-login-password"
                onChange={(event) => {
                  setPassword(event.target.value);
                }}
                placeholder={text.loginPasswordPlaceholder}
                type="password"
                value={password}
              />
            </FieldGroup>
            <button
              className="psb-button psb-button--primary"
              data-psb="auth-login-submit"
              disabled={submitting || lockSeconds > 0}
              type="submit"
            >
              {submitting ? text.loginSubmitting : text.loginSubmit}
            </button>
          </form>
        </SurfaceCard>
      </div>
    </div>
  );
}
