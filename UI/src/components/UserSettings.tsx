import React, { useState, useEffect, useMemo } from 'react';
import { UserAdmin, Role } from '../types';
import api, { handleApiError } from '../utils/api';
import { Plus, Search, Lock, ShieldAlert, ShieldCheck, ShieldOff, Bot, Key, UserX, UserCheck, Loader2, Mail, Phone, MessageCircle } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';

export const UserSettings: React.FC = () => {
  const { success, error: showError } = useToast();
  const { show: showConfirm } = useConfirm();
  const [users, setUsers] = useState<UserAdmin[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [mcpFilter, setMcpFilter] = useState<'all' | 'allowed' | 'blacklisted' | 'active_tokens'>('all');
  
  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isMcpBlacklistModalOpen, setIsMcpBlacklistModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserAdmin | null>(null);

  // Form states
  const [formData, setFormData] = useState<{name: string; email: string; role_names: string[]}>({ name: '', email: '', role_names: ['Writer'] });
  const [resetPassword, setResetPassword] = useState('');
  const [mcpBlacklistReason, setMcpBlacklistReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async (showLoading = true) => {
    if (showLoading) setIsLoading(true);
    setError(null);
    try {
      const [usersRes, rolesRes] = await Promise.all([
        api.get('/users'),
        api.get('/users/roles/list')
      ]);
      // Filter out super_admin from UI just in case it's returned
      setUsers(usersRes.data.data.filter((u: UserAdmin) => u.id !== 'super_admin'));
      setRoles(rolesRes.data);
    } catch (err: any) {
      if (err.response?.status === 403) {
        setError('Akses ditolak. Anda bukan Super Admin.');
      } else {
        setError(handleApiError(err));
      }
    } finally {
      if (showLoading) setIsLoading(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.role_names || formData.role_names.length === 0) {
      showError("Pilih minimal satu role.");
      return;
    }
    setIsSubmitting(true);
    try {
      await api.post('/users', formData);
      setIsAddModalOpen(false);
      setFormData({ name: '', email: '', role_names: ['Writer'] });
      fetchData(false); // Refresh list in background
    } catch (err) {
      showError(handleApiError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setIsSubmitting(true);
    try {
      await api.put(`/users/${selectedUser.id}/reset-password`, { new_password: resetPassword });
      setIsResetModalOpen(false);
      setResetPassword('');
      success('Password berhasil direset.');
    } catch (err) {
      showError(handleApiError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendInvite = async (user: UserAdmin) => {
    const confirmed = await showConfirm('Konfirmasi', `Kirim ulang email undangan (dan link reset sandi) ke ${user.email}?`);
    if (!confirmed) return;
    
    try {
      await api.post('/users', { name: user.name || '', email: user.email });
      success(`Email undangan berhasil dikirim ulang ke ${user.email}`);
    } catch (err) {
      showError(handleApiError(err));
    }
  };

  const handleToggleStatus = async (user: UserAdmin) => {
    const newStatus = user.is_active === 1 ? false : true;
    const confirmMsg = newStatus 
      ? `Aktifkan akun ${user.email}?` 
      : `Nonaktifkan akun ${user.email}? User akan langsung ter-logout dari semua perangkat.`;
      
    const confirmed = await showConfirm('Konfirmasi', confirmMsg);
    if (!confirmed) return;

    try {
      await api.put(`/users/${user.id}/status`, { is_active: newStatus });
      setUsers(users.map(u => u.id === user.id ? { ...u, is_active: newStatus ? 1 : 0 } : u));
    } catch (err) {
      showError(handleApiError(err));
    }
  };

  const handleChangeRoles = async (user: UserAdmin, roleIds: string[], newRoleString: string) => {
    if (roleIds.length === 0) {
      showError("User harus memiliki minimal satu role.");
      return;
    }
    // Optimistic Update
    const previousRole = user.role;
    setUsers(users.map(u => u.id === user.id ? { ...u, role: newRoleString } : u));
    
    try {
      await api.put(`/users/${user.id}/role`, { role_ids: roleIds });
      // Removed fetchData(false) here to prevent D1 read replica stale data 
      // from overwriting our optimistic update instantly.
    } catch (err) {
      showError(handleApiError(err));
      // Revert on failure
      setUsers(users.map(u => u.id === user.id ? { ...u, role: previousRole } : u));
    }
  };

  const openBlacklistMcpModal = (user: UserAdmin) => {
    setSelectedUser(user);
    setMcpBlacklistReason(user.mcp_blacklist_reason || 'Penyalahgunaan layanan otomatisasi MCP / pelanggaran SOP konten.');
    setIsMcpBlacklistModalOpen(true);
  };

  const handleConfirmBlacklistMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setIsSubmitting(true);
    try {
      const res = await api.put(`/users/${selectedUser.id}/mcp-blacklist`, {
        blacklisted: true,
        reason: mcpBlacklistReason.trim() || 'Akses MCP dinonaktifkan oleh Super Admin.'
      });
      const finalReason = res.data?.mcp_blacklist_reason || mcpBlacklistReason.trim();
      setUsers(prev =>
        prev.map(u =>
          u.id === selectedUser.id || u.email.toLowerCase() === selectedUser.email.toLowerCase()
            ? {
                ...u,
                mcp_blacklisted: 1,
                mcp_blacklisted_at: new Date().toISOString(),
                mcp_blacklist_reason: finalReason,
                mcp_active_keys_count: 0
              }
            : u
        )
      );
      setIsMcpBlacklistModalOpen(false);
      setSelectedUser(null);
      setMcpBlacklistReason('');
      success(res.data?.message || `Akses MCP untuk ${selectedUser.email} berhasil diblokir.`);
    } catch (err) {
      showError(handleApiError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnblacklistMcp = async (user: UserAdmin) => {
    const confirmed = await showConfirm(
      'Pulihkan Akses MCP?',
      `Cabut status daftar hitam (blacklist) MCP untuk ${user.email}? Pengguna akan diizinkan kembali melakukan otentikasi baru ke MCP.`
    );
    if (!confirmed) return;

    try {
      const res = await api.put(`/users/${user.id}/mcp-blacklist`, {
        blacklisted: false
      });
      setUsers(prev =>
        prev.map(u =>
          u.id === user.id || u.email.toLowerCase() === user.email.toLowerCase()
            ? {
                ...u,
                mcp_blacklisted: 0,
                mcp_blacklisted_at: null,
                mcp_blacklist_reason: null
              }
            : u
        )
      );
      success(res.data?.message || `Akses MCP untuk ${user.email} telah dipulihkan.`);
    } catch (err) {
      showError(handleApiError(err));
    }
  };

  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (u.name || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.role || '').toLowerCase().includes(q);
      if (!matchesSearch) return false;

      const isBlacklisted = Number(u.mcp_blacklisted) === 1;
      const activeKeys = Number(u.mcp_active_keys_count || 0);

      if (mcpFilter === 'blacklisted') return isBlacklisted;
      if (mcpFilter === 'allowed') return !isBlacklisted;
      if (mcpFilter === 'active_tokens') return !isBlacklisted && activeKeys > 0;
      return true;
    });
  }, [users, searchQuery, mcpFilter]);

  const blacklistedCount = useMemo(
    () => users.filter(u => Number(u.mcp_blacklisted) === 1).length,
    [users]
  );

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 text-red-600 p-4 rounded-xl border border-red-200">
        <p className="font-bold">Error Memuat Data</p>
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Pengaturan User & Keamanan MCP</h2>
          <p className="text-sm text-slate-500 mt-1">
            Kelola akses akun, role RBAC, dan daftar hitam (blacklist) koneksi asisten AI MCP.
          </p>
        </div>
        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors shadow-sm self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Invite User Baru
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, email, atau role pengguna..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-slate-200 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMcpFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              mcpFilter === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setMcpFilter('allowed')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              mcpFilter === 'allowed'
                ? 'bg-teal-600 text-white'
                : 'bg-teal-50 text-teal-700 hover:bg-teal-100'
            }`}
          >
            MCP Diizinkan ({users.length - blacklistedCount})
          </button>
          <button
            type="button"
            onClick={() => setMcpFilter('active_tokens')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              mcpFilter === 'active_tokens'
                ? 'bg-blue-600 text-white'
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
          >
            Token MCP Aktif ({users.filter(u => !u.mcp_blacklisted && Number(u.mcp_active_keys_count || 0) > 0).length})
          </button>
          <button
            type="button"
            onClick={() => setMcpFilter('blacklisted')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
              mcpFilter === 'blacklisted'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Blacklist MCP ({blacklistedCount})</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-sm">
                <th className="px-6 py-4 font-semibold text-slate-600">User</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Role</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Status Akun</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Akses MCP (AI)</th>
                <th className="px-6 py-4 font-semibold text-slate-600 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((user) => {
                const isMcpBlocked = Number(user.mcp_blacklisted) === 1;
                const activeKeyCount = Number(user.mcp_active_keys_count || 0);
                return (
                <tr key={user.id} className={`hover:bg-slate-50/50 transition-colors ${isMcpBlocked ? 'bg-rose-50/20' : ''}`}>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-teal-100 flex items-center justify-center text-teal-700 font-bold overflow-hidden shrink-0">
                        {user.avatar_url ? (
                          <img src={user.avatar_url.startsWith('http') ? user.avatar_url : `${(api.defaults.baseURL || '').replace(/\/api\/?$/, '')}${user.avatar_url}`} alt="" className="w-full h-full object-cover" />
                        ) : (
                          (user.name || user.email).charAt(0).toUpperCase()
                        )}
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900">{user.name || 'User Baru'}</p>
                        <p className="text-xs text-slate-500">{user.email}</p>
                        {user.phone_number && (
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[11px] text-teal-700 font-mono flex items-center gap-1">
                              <Phone className="w-3 h-3 text-teal-600 shrink-0" />
                              <span>{user.phone_number}</span>
                            </span>
                            {(() => {
                              const cleanDigits = user.phone_number.replace(/[^0-9]/g, '');
                              const waNumber = cleanDigits.startsWith('0') ? '62' + cleanDigits.slice(1) : cleanDigits;
                              return (
                                <a
                                  href={`https://wa.me/${waNumber}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Chat WhatsApp Pengguna"
                                  className="text-emerald-600 hover:text-emerald-700 p-0.5 inline-flex items-center"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                </a>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    {user.id === 'super_admin' ? (
                      <span className="text-sm font-semibold text-slate-700">Super Admin</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {roles.map(role => {
                          const currentRolesList = user.role ? user.role.split(',').map(r => r.trim()) : [];
                          const isSelected = currentRolesList.includes(role.name);
                          return (
                            <label key={role.id} className="flex items-center gap-2 cursor-pointer">
                              <input 
                                type="checkbox" 
                                className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                                checked={isSelected}
                                onChange={(e) => {
                                  let newRoles;
                                  if (e.target.checked) {
                                    newRoles = [...currentRolesList, role.name];
                                  } else {
                                    newRoles = currentRolesList.filter(r => r !== role.name);
                                  }
                                  const newRoleIds = roles.filter(r => newRoles.includes(r.name)).map(r => r.id);
                                  handleChangeRoles(user, newRoleIds, newRoles.join(', '));
                                }}
                              />
                              <span className="text-sm text-slate-700">{role.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${user.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                      {user.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {isMcpBlocked ? (
                      <div className="space-y-1.5 max-w-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            <ShieldOff className="w-3.5 h-3.5 text-rose-600" />
                            <span>Diblacklist MCP</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUnblacklistMcp(user)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer shadow-2xs"
                            title="Cabut status blacklist agar pengguna dapat menggunakan MCP kembali"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Cabut Blacklist</span>
                          </button>
                        </div>
                        {user.mcp_blacklist_reason && (
                          <p className="text-[11px] text-rose-700 leading-snug bg-rose-50/80 px-2 py-1 rounded-lg border border-rose-100">
                            <strong>Alasan:</strong> {user.mcp_blacklist_reason}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200">
                            <Bot className="w-3.5 h-3.5 text-teal-600" />
                            <span>MCP Diizinkan</span>
                          </span>
                          {activeKeyCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200" title="Jumlah token MCP aktif">
                              <Key className="w-3 h-3" />
                              <span>{activeKeyCount} Token</span>
                            </span>
                          )}
                        </div>
                        <div>
                          <button
                            type="button"
                            onClick={() => openBlacklistMcpModal(user)}
                            className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ShieldAlert className="w-3 h-3" />
                            <span> Masukkan ke Blacklist MCP</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      {user.id !== 'super_admin' ? (
                        <>
                          <button
                            onClick={() => isMcpBlocked ? handleUnblacklistMcp(user) : openBlacklistMcpModal(user)}
                            title={isMcpBlocked ? 'Pulihkan Akses MCP' : 'Blacklist Akses MCP'}
                            className={`p-2 rounded-lg transition-colors cursor-pointer ${
                              isMcpBlocked
                                ? 'text-emerald-600 hover:bg-emerald-50'
                                : 'text-rose-600 hover:bg-rose-50'
                            }`}
                          >
                            {isMcpBlocked ? <ShieldCheck className="w-4 h-4" /> : <ShieldOff className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={() => handleToggleStatus(user)}
                            title={user.is_active ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
                            className={`p-2 rounded-lg transition-colors cursor-pointer ${user.is_active ? 'text-red-500 hover:bg-red-50' : 'text-green-600 hover:bg-green-50'}`}
                          >
                            {user.is_active ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={() => { setSelectedUser(user); setIsResetModalOpen(true); }}
                            title="Reset Password"
                            className="p-2 text-slate-400 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Lock className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleResendInvite(user)}
                            title="Kirim Ulang Undangan"
                            className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Mail className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Sistem</span>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                    Tidak ada pengguna yang sesuai dengan filter pencarian.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add User Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="p-6 border-b border-slate-100">
              <h3 className="text-xl font-bold text-slate-900">Invite User Baru</h3>
            </div>
            <form onSubmit={handleAddUser} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  required
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className="w-full px-4 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                  placeholder="John Doe"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Email</label>
                <input
                  required
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  className="w-full px-4 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                  placeholder="john@example.com"
                />
                <p className="text-xs text-slate-500 mt-2">
                  Penulis akan menerima email untuk membuat password mereka sendiri.
                </p>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Role (Bisa lebih dari satu)</label>
                <div className="flex flex-col gap-2">
                  {roles.map(role => (
                    <label key={role.id} className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox"
                        checked={formData.role_names?.includes(role.name)}
                        onChange={(e) => {
                          const currentRoles = formData.role_names || [];
                          let newRoles;
                          if (e.target.checked) {
                            newRoles = [...currentRoles, role.name];
                          } else {
                            newRoles = currentRoles.filter(r => r !== role.name);
                          }
                          setFormData({ ...formData, role_names: newRoles });
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                      />
                      <span className="text-sm text-slate-700">{role.name}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Buat User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {isResetModalOpen && selectedUser && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="p-6 border-b border-slate-100">
              <h3 className="text-xl font-bold text-slate-900">Reset Password User</h3>
              <p className="text-sm text-slate-500 mt-1">Ubah sandi untuk {selectedUser.email}</p>
            </div>
            <form onSubmit={handleResetPassword} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Password Baru</label>
                <input
                  required
                  type="text"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  className="w-full px-4 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                  placeholder="Minimal 6 karakter"
                  minLength={6}
                />
              </div>
              
              <div className="flex items-center justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsResetModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MCP Blacklist Modal */}
      {isMcpBlacklistModalOpen && selectedUser && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl overflow-hidden border border-rose-200">
            <div className="p-6 bg-rose-50/70 border-b border-rose-100 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <ShieldOff className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Blacklist Akses MCP Pengguna</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Target: <strong>{selectedUser.name || 'User'}</strong> ({selectedUser.email})
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmBlacklistMcp} className="p-6 space-y-4">
              <div className="bg-rose-50 border border-rose-200/80 rounded-xl p-3.5 text-xs text-rose-900 space-y-1.5 leading-relaxed">
                <div className="font-bold text-rose-950">Dampak Pemblokiran Mutlak & Pemulihan Fleksibel:</div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Seluruh token MCP aktif (<code className="font-mono">ag_writer_*</code>, <code className="font-mono">ag_seller_*</code>, <code className="font-mono">ag_admin_*</code>) milik pengguna ini langsung dicabut saat ini juga.</li>
                  <li>Seluruh sesi OAuth 2.1 PKCE (<code className="font-mono">asisten-guru.id</code>) dibatalkan dan pengguna diblokir dari <code className="font-mono">seo.asisten-guru.id/mcp</code> maupun <code className="font-mono">mitra.asisten-guru.id/mcp</code>.</li>
                  <li><strong>Dapat Dicabut Kapan Saja:</strong> Status blacklist ini <strong>bukan blokir permanen seumur hidup</strong>. Anda (Super Admin) dapat mencabut blacklist kapan saja melalui tombol <strong>"Cabut Blacklist"</strong> di tabel pengguna.</li>
                </ul>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Alasan Pemblokiran MCP
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    'Penyalahgunaan kuota unggah media / draf MCP',
                    'Konten spam otomatis tidak sesuai SOP Klub 85+',
                    'Aktivitas mencurigakan pada sesi asisten AI',
                    'Pembatasan kebijakan internal oleh Super Admin'
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setMcpBlacklistReason(preset)}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 border border-slate-200 transition-colors cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  required
                  rows={3}
                  maxLength={300}
                  value={mcpBlacklistReason}
                  onChange={(e) => setMcpBlacklistReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 outline-none"
                  placeholder="Tuliskan alasan pemblokiran MCP..."
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsMcpBlacklistModalOpen(false);
                    setSelectedUser(null);
                  }}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <ShieldOff className="w-4 h-4" />
                      <span>Blokir & Cabut Semua Token MCP</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
