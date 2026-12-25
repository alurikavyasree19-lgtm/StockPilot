import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  MonitorSmartphone,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import { apiFetch, formatDateTime, setAuthToken } from '../api';
import { SectionBanner } from '../components/SectionBanner';
import type { LoginAlert } from '../types';

interface SecurityPageProps {
  onAlertsChanged: () => void;
}

interface AlertsResponse {
  alerts: LoginAlert[];
  unacknowledgedCount: number;
}

export function SecurityPage({ onAlertsChanged }: SecurityPageProps) {
  const [alerts, setAlerts] = useState<LoginAlert[]>([]);
  const [unacknowledgedCount, setUnacknowledgedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [revoking, setRevoking] = useState(false);
  const [ackingId, setAckingId] = useState<number | null>(null);
  const [ackingAll, setAckingAll] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const loadAlerts = useCallback(async () => {
    try {
      setError('');
      const res = await apiFetch<AlertsResponse>('/api/security/alerts');
      setAlerts(res.alerts);
      setUnacknowledgedCount(res.unacknowledgedCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load login activity.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const handleAcknowledge = async (id: number) => {
    setAckingId(id);
    setFeedback(null);
    try {
      await apiFetch(`/api/security/alerts/${id}/acknowledge`, { method: 'POST' });
      await loadAlerts();
      onAlertsChanged();
      setFeedback({ type: 'success', text: 'Sign-in marked as recognized.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not update alert.',
      });
    } finally {
      setAckingId(null);
    }
  };

  const handleAcknowledgeAll = async () => {
    setAckingAll(true);
    setFeedback(null);
    try {
      await apiFetch('/api/security/alerts/acknowledge-all', { method: 'POST' });
      await loadAlerts();
      onAlertsChanged();
      setFeedback({ type: 'success', text: 'All recent sign-ins marked as reviewed.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not clear alerts.',
      });
    } finally {
      setAckingAll(false);
    }
  };

  const handleLogoutOtherDevices = async () => {
    setRevoking(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; token: string }>(
        '/api/security/logout-all-devices',
        { method: 'POST' },
      );
      if (res.token) setAuthToken(res.token);
      setFeedback({
        type: 'success',
        text: 'All other devices have been signed out immediately. This browser stays signed in.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not sign out other devices.',
      });
    } finally {
      setRevoking(false);
    }
  };

  const handleSecureAccount = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (newPassword.length < 8) {
      setFeedback({ type: 'error', text: 'New password must be at least 8 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }

    setSavingPassword(true);
    try {
      const res = await apiFetch<{ ok: boolean; token: string }>(
        '/api/security/secure-account',
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        },
      );
      if (res.token) setAuthToken(res.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await loadAlerts();
      onAlertsChanged();
      setFeedback({
        type: 'success',
        text: 'Password updated, all other sessions revoked, and pending alerts cleared.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const newDeviceCount = alerts.filter((a) => a.isNewDevice === 1).length;

  return (
    <div className="space-y-6">
      <SectionBanner
        kicker="Account Security"
        title="Login Alerts &amp; Session Control"
        subtitle="See every device that signs in to your account, dismiss familiar logins, and immediately kick out unrecognized sessions."
        imageUrl="/src/assets/images/section_analytics_desk_1797609399032.jpg"
        actions={
          unacknowledgedCount > 0 ? (
            <button
              type="button"
              onClick={handleAcknowledgeAll}
              disabled={ackingAll}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium bg-white/95 text-slate-900 rounded-md hover:bg-white transition-colors disabled:opacity-60 sp-btn-sheen"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{ackingAll ? 'Clearing...' : 'Mark All Reviewed'}</span>
            </button>
          ) : undefined
        }
      />

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2.5 px-4 py-3 rounded-lg border text-sm font-medium sp-pop-in ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white/95 border border-slate-200 rounded-xl p-5 shadow-xs sp-card-lift sp-stagger-1">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Logged Sign-Ins</p>
            <MonitorSmartphone className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{alerts.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            {newDeviceCount} from new device or IP
          </p>
        </div>

        <div className="bg-white/95 border border-slate-200 rounded-xl p-5 shadow-xs sp-card-lift sp-stagger-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Alerts Need Review</p>
            {unacknowledgedCount > 0 ? (
              <ShieldAlert className="w-4 h-4 text-amber-600 sp-bell-ring" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              unacknowledgedCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {unacknowledgedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {unacknowledgedCount > 0
              ? 'Review unrecognized sign-ins below'
              : 'All recent logins are confirmed'}
          </p>
        </div>

        <div className="bg-white/95 border border-slate-200 rounded-xl p-5 shadow-xs sp-card-lift sp-stagger-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Protection Status</p>
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">Active</p>
          <p className="mt-1 text-xs text-slate-500">
            In-app login alerts &amp; instant revocation
          </p>
        </div>
      </div>

      {/* Protect Your Account Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/95 border border-slate-200 rounded-xl p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-5 sp-stagger-2">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <LogOut className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Sign Out All Other Devices
                </h3>
                <p className="text-xs text-slate-500">
                  Instant session revocation
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              If you notice a login you do not recognize or forgot to sign out on a shared
              computer, revoke every other active session immediately. Your current browser
              stays connected with a fresh session.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Old tokens stop working immediately.
            </span>
            <button
              type="button"
              onClick={handleLogoutOtherDevices}
              disabled={revoking}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors disabled:opacity-60 sp-btn-sheen"
            >
              <LogOut className="w-4 h-4" />
              <span>{revoking ? 'Signing out...' : 'Sign Out Other Devices'}</span>
            </button>
          </div>
        </div>

        <div className="bg-white/95 border border-slate-200 rounded-xl p-5 sm:p-6 shadow-xs sp-stagger-3">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Change Password &amp; Revoke Sessions
              </h3>
              <p className="text-xs text-slate-500">
                Recommended if someone else accessed your account
              </p>
            </div>
          </div>

          <form onSubmit={handleSecureAccount} className="space-y-3.5">
            <div>
              <label
                htmlFor="sec-current-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Current password
              </label>
              <div className="relative">
                <input
                  id="sec-current-password"
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 bg-white"
                  placeholder="Enter your current password"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="sec-new-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  New password
                </label>
                <div className="relative">
                  <input
                    id="sec-new-password"
                    type={showNew ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 bg-white"
                    placeholder="At least 8 characters"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="sec-confirm-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Confirm new password
                </label>
                <input
                  id="sec-confirm-password"
                  type={showNew ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 bg-white"
                  placeholder="Repeat new password"
                />
              </div>
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-md hover:from-blue-500 hover:to-indigo-500 shadow-sm disabled:opacity-60 sp-btn-sheen"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{savingPassword ? 'Updating...' : 'Update Password & Lock Down'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Recent Login Activity */}
      <div className="bg-white/95 border border-slate-200 rounded-xl shadow-xs overflow-hidden sp-stagger-4">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Recent Login Activity</h3>
            <p className="text-xs text-slate-500">
              Latest 25 sign-ins recorded for your account
            </p>
          </div>
          {unacknowledgedCount > 0 && (
            <button
              type="button"
              onClick={handleAcknowledgeAll}
              disabled={ackingAll}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-60"
            >
              {ackingAll ? 'Marking...' : 'Mark all as reviewed'}
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading login activity...</div>
        ) : error ? (
          <div className="p-6 text-sm text-red-700 bg-red-50">{error}</div>
        ) : alerts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No login events recorded yet. Future sign-ins will appear here automatically.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Device &amp; Browser</th>
                  <th className="px-5 py-3">IP Address</th>
                  <th className="px-5 py-3">Time</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alerts.map((alert) => {
                  const needsReview = alert.acknowledged === 0;
                  return (
                    <tr
                      key={alert.id}
                      className={`transition-colors ${
                        needsReview ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-5 py-3.5 font-medium text-slate-900">
                        <div className="flex items-center gap-2.5">
                          <MonitorSmartphone
                            className={`w-4 h-4 shrink-0 ${
                              alert.isNewDevice ? 'text-amber-600' : 'text-slate-400'
                            }`}
                          />
                          <span>{alert.deviceLabel}</span>
                          {alert.isNewDevice === 1 && (
                            <span className="text-[11px] font-medium text-amber-800 border-b border-amber-400">
                              New device
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                        {alert.ipAddress}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 whitespace-nowrap">
                        {formatDateTime(alert.createdAt)}
                      </td>
                      <td className="px-5 py-3.5">
                        {needsReview ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                            <span className="w-2 h-2 rounded-full bg-amber-500" />
                            Needs review
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Reviewed
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {needsReview ? (
                          <button
                            type="button"
                            onClick={() => handleAcknowledge(alert.id)}
                            disabled={ackingId === alert.id}
                            className="text-xs font-medium text-blue-600 hover:text-blue-800 disabled:opacity-50"
                          >
                            {ackingId === alert.id ? 'Saving...' : 'That was me'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Confirmed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Optional Email/SMS note */}
      <div className="bg-slate-50/90 border border-slate-200 rounded-xl px-5 py-4 flex items-start gap-3">
        <Mail className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          <span className="font-semibold text-slate-800">Want instant email or SMS alerts too?</span>{' '}
          In-app login alerts and one-click session revocation are active right now. To send
          external emails or texts when someone signs in from a new device, connect an email
          or SMS provider key (such as Resend, SendGrid, or Twilio) in your backend environment
          variables.
        </p>
      </div>
    </div>
  );
}
