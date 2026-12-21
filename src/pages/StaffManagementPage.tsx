import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Edit2, Search, UserPlus, X } from 'lucide-react';
import { apiFetch, ApiError, formatShortDate } from '../api';
import { SectionBanner } from '../components/SectionBanner';
import { AccessDeniedState, ErrorState, TableSkeleton } from '../components/StateViews';
import type { User, UserRole } from '../types';

interface StaffManagementPageProps {
  currentUser: User;
  onReturnDashboard: () => void;
}

export function StaffManagementPage({
  currentUser,
  onReturnDashboard,
}: StaffManagementPageProps) {
  const [staff, setStaff] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(currentUser.role !== 'admin');
  const [search, setSearch] = useState('');

  // Create form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('staff');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Edit modal
  const [editing, setEditing] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('staff');
  const [editTempPassword, setEditTempPassword] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    if (currentUser.role !== 'admin') {
      setForbidden(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const params = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiFetch<{ staff: User[] }>(`/api/staff${params}`);
      setStaff(res.staff);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbidden(true);
      } else {
        setError(err instanceof ApiError ? err.message : 'Failed to load team accounts.');
      }
    } finally {
      setLoading(false);
    }
  }, [currentUser.role, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadStaff();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadStaff]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (name.trim().length < 2) {
      setFormError('Name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setFormError('Temporary password must be at least 8 characters.');
      return;
    }

    setCreating(true);
    try {
      const res = await apiFetch<{ member: User }>('/api/staff', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          role,
        }),
      });
      setStaff((prev) => [res.member, ...prev]);
      setFormSuccess(`Created ${res.member.role} account for ${res.member.name}.`);
      setName('');
      setEmail('');
      setPassword('');
      setRole('staff');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create account.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (member: User) => {
    setError(null);
    try {
      const res = await apiFetch<{ member: User }>(`/api/staff/${member.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !member.active }),
      });
      setStaff((prev) => prev.map((m) => (m.id === member.id ? res.member : m)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update account status.');
    }
  };

  const openEditModal = (member: User) => {
    setEditing(member);
    setEditName(member.name);
    setEditEmail(member.email);
    setEditRole(member.role);
    setEditTempPassword('');
    setEditError(null);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);

    if (editName.trim().length < 2) {
      setEditError('Name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editEmail.trim())) {
      setEditError('Valid email address required.');
      return;
    }
    if (editTempPassword && editTempPassword.length < 8) {
      setEditError('New temporary password must be at least 8 characters.');
      return;
    }

    setSavingEdit(true);
    try {
      const res = await apiFetch<{ member: User }>(`/api/staff/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editName.trim(),
          email: editEmail.trim().toLowerCase(),
          role: editRole,
          ...(editTempPassword ? { password: editTempPassword } : {}),
        }),
      });
      setStaff((prev) => prev.map((m) => (m.id === editing.id ? res.member : m)));
      setEditing(null);
      setFormSuccess(`Updated account for ${res.member.name}.`);
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Could not update staff member.');
    } finally {
      setSavingEdit(false);
    }
  };

  if (forbidden) {
    return <AccessDeniedState onBack={onReturnDashboard} />;
  }

  return (
    <div className="w-full space-y-6">
      <SectionBanner
        kicker="Admin Only · RBAC"
        title="Staff & Access Management"
        subtitle="Provision store staff or administrator accounts, reset temporary passwords, and control account status."
        imageUrl="/src/assets/images/hero_fulfillment_studio_1797609396747.jpg"
      />

      {/* Create Staff Form */}
      <section className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <UserPlus className="w-4 h-4 text-blue-600" />
          <h2 className="text-base font-semibold text-slate-900">Create Team Account</h2>
        </div>

        {formError && (
          <div className="mb-4 p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
            {formError}
          </div>
        )}
        {formSuccess && (
          <div className="mb-4 p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
            {formSuccess}
          </div>
        )}

        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jordan Hayes"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jordan@stockpilot.demo"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Temporary Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={creating}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            {creating ? 'Creating...' : 'Create Account'}
          </button>
        </form>
      </section>

      {/* Search Staff */}
      <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl p-4 shadow-xs">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search team members by name, email, or role..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadStaff} />}
      {!error && loading && <TableSkeleton rows={4} />}

      {!error && !loading && (
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900 text-xs font-medium text-slate-300">
                  <th className="py-3 px-4">Team Member</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {staff.map((member) => {
                  const isSelf = member.id === currentUser.id;
                  return (
                    <tr key={member.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">
                          {member.name} {isSelf && <span className="text-xs text-slate-400">(You)</span>}
                        </p>
                        <p className="text-xs text-slate-500 font-mono">{member.email}</p>
                      </td>
                      <td className="py-3 px-4 capitalize text-slate-700">{member.role}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            member.active ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {member.active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                        {formatShortDate(member.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-100"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleToggleActive(member)}
                          className="px-3 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40"
                        >
                          {member.active ? 'Disable' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Staff & Password Reset Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-lg">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Edit Team Member</h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Close edit modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              {editError && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
                  {editError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={editRole}
                  disabled={editing.id === currentUser.id}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  <option value="staff">Staff</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reset Password (leave blank to keep unchanged)
                </label>
                <input
                  type="password"
                  value={editTempPassword}
                  onChange={(e) => setEditTempPassword(e.target.value)}
                  placeholder="Optional new temporary password (8+ chars)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
