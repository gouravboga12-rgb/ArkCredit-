import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Search,
  RefreshCw,
  Eye,
  ShieldCheck,
  Lock,
  Unlock,
  AlertTriangle,
  IndianRupee,
  CheckCircle2,
  FileText,
  Phone,
  Mail,
  MapPin,
  Calendar,
  CreditCard,
  Award,
  X,
} from 'lucide-react';
import { adminApi } from '../../../core/api';
import { Consumer, SuspendedUserRecord } from '../../../core/types';
import { formatCurrency, formatDisplayDate } from '../../../core/formatters';
import { useStore } from '../../../store';
import { Modal } from '../../../components/ui';
import { MarkPaymentModal } from '../../../components/admin/MarkPaymentModal';

type DuesFilter = 'all' | 'active_dues' | 'overdue' | 'zero_dues';

export const SuspendedUsersScreen: React.FC = () => {
  const adminSession = useStore((state) => state.adminSession);
  const storeConsumers = useStore((state) => state.consumers);

  const [users, setUsers] = useState<SuspendedUserRecord[]>([]);
  const [consumers, setConsumers] = useState<Consumer[]>(storeConsumers);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [duesFilter, setDuesFilter] = useState<DuesFilter>('all');

  // Inspect Details Modal
  const [inspectUser, setInspectUser] = useState<SuspendedUserRecord | null>(null);

  // Mark Payment Modal
  const [paymentModalUser, setPaymentModalUser] = useState<SuspendedUserRecord | null>(null);

  // Reactivate + Edit Modal
  const [reactivateUser, setReactivateUser] = useState<SuspendedUserRecord | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editPan, setEditPan] = useState('');
  const [editAadhar, setEditAadhar] = useState('');
  const [kycUnlocked, setKycUnlocked] = useState(false);
  const [editCreditLimit, setEditCreditLimit] = useState<number>(0);
  const [editLtvPercent, setEditLtvPercent] = useState<number>(100);
  const [editRemarks, setEditRemarks] = useState('');
  const [confirmStep, setConfirmStep] = useState(false);
  const [submittingReactivate, setSubmittingReactivate] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [suspendedRes, consumersRes, cardReqsRes] = await Promise.allSettled([
        adminApi.getSuspendedUsers(),
        adminApi.getConsumers(),
        adminApi.getCardRequests(),
      ]);

      if (suspendedRes.status !== 'fulfilled') {
        throw suspendedRes.reason;
      }

      setUsers(Array.isArray(suspendedRes.value) ? suspendedRes.value : []);

      const nextStorePatch: { consumers?: Consumer[]; cardRequests?: any[] } = {};
      if (consumersRes.status === 'fulfilled' && Array.isArray(consumersRes.value)) {
        setConsumers(consumersRes.value);
        nextStorePatch.consumers = consumersRes.value;
      }
      if (cardReqsRes.status === 'fulfilled' && Array.isArray(cardReqsRes.value)) {
        nextStorePatch.cardRequests = cardReqsRes.value;
      }
      if (Object.keys(nextStorePatch).length > 0) {
        useStore.setState(nextStorePatch);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load suspended users.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const stats = useMemo(() => {
    const total = users.length;
    const overdueCount = users.filter((u) => u.overduePlansCount > 0 || (u.totalOverdueAmount || 0) > 0).length;
    const zeroDuesCount = users.filter((u) => u.totalOutstanding <= 0 && (u.totalOverdueAmount || 0) <= 0).length;
    const totalBlockedBalance = users.reduce(
      (sum, u) => sum + (u.totalOutstanding || 0) + (u.totalOverdueAmount || 0),
      0
    );
    return { total, overdueCount, zeroDuesCount, totalBlockedBalance };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (duesFilter === 'active_dues' && u.totalOutstanding <= 0) return false;
      if (duesFilter === 'overdue' && u.overduePlansCount <= 0 && (u.totalOverdueAmount || 0) <= 0) return false;
      if (duesFilter === 'zero_dues' && (u.totalOutstanding > 0 || (u.totalOverdueAmount || 0) > 0)) return false;

      if (!q) return true;
      return (
        (u.fullName || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.accountNumber || '').toLowerCase().includes(q) ||
        (u.referenceNumber || '').toLowerCase().includes(q) ||
        (u.panNumber || '').toLowerCase().includes(q) ||
        (u.id || '').toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, duesFilter]);

  const openReactivateModal = (u: SuspendedUserRecord) => {
    setReactivateUser(u);
    setEditFullName(u.fullName || '');
    setEditPhone(u.phone || '');
    setEditEmail(u.email || '');
    setEditDob(u.dateOfBirth || '');
    setEditAddress(u.address || '');
    setEditPan(u.panNumber || '');
    setEditAadhar(u.aadharNumber || '');
    setKycUnlocked(false);
    setEditCreditLimit(u.creditLimit || 0);
    setEditLtvPercent(u.ltvLimitPercent || 100);
    setEditRemarks(u.adminRemarks || '');
    setConfirmStep(false);
    setModalError(null);
  };

  const calculatedUsableLimit = useMemo(() => {
    const limit = Math.max(0, Number(editCreditLimit) || 0);
    const ltv = Math.min(100, Math.max(1, Math.round(Number(editLtvPercent) || 100)));
    return Math.round((limit * ltv) / 100);
  }, [editCreditLimit, editLtvPercent]);

  const debtGuardViolated = reactivateUser
    ? calculatedUsableLimit < (reactivateUser.totalOutstanding || 0)
    : false;

  const changedFieldsSummary = useMemo(() => {
    if (!reactivateUser) return [];
    const changes: string[] = [];
    if (editFullName.trim() !== (reactivateUser.fullName || '').trim()) {
      changes.push(`Name: "${reactivateUser.fullName}" -> "${editFullName.trim()}"`);
    }
    if (editPhone.trim() !== (reactivateUser.phone || '').trim()) {
      changes.push(`Phone: ${reactivateUser.phone} -> ${editPhone.trim()}`);
    }
    if (editEmail.trim().toLowerCase() !== (reactivateUser.email || '').trim().toLowerCase()) {
      changes.push(`Email: ${reactivateUser.email || '-'} -> ${editEmail.trim()}`);
    }
    if (editDob.trim() !== (reactivateUser.dateOfBirth || '').trim()) {
      changes.push(`DOB updated`);
    }
    if (editAddress.trim() !== (reactivateUser.address || '').trim()) {
      changes.push(`Address updated`);
    }
    if (kycUnlocked && editPan.trim().toUpperCase() !== (reactivateUser.panNumber || '').trim().toUpperCase()) {
      changes.push(`PAN updated`);
    }
    if (kycUnlocked && editAadhar.trim() !== (reactivateUser.aadharNumber || '').trim()) {
      changes.push(`Aadhaar updated`);
    }
    if (Number(editCreditLimit) !== Number(reactivateUser.creditLimit || 0)) {
      changes.push(
        `Card Limit: ${formatCurrency(reactivateUser.creditLimit || 0)} -> ${formatCurrency(Number(editCreditLimit) || 0)}`
      );
    }
    if (Number(editLtvPercent) !== Number(reactivateUser.ltvLimitPercent || 100)) {
      changes.push(`LTV %: ${reactivateUser.ltvLimitPercent || 100}% -> ${editLtvPercent}%`);
    }
    return changes;
  }, [
    reactivateUser,
    editFullName,
    editPhone,
    editEmail,
    editDob,
    editAddress,
    kycUnlocked,
    editPan,
    editAadhar,
    editCreditLimit,
    editLtvPercent,
  ]);

  const handleProceedToConfirm = () => {
    setModalError(null);
    if (!editFullName.trim() || !editPhone.trim()) {
      setModalError('Full Name and Phone Number are required.');
      return;
    }
    if (debtGuardViolated) {
      setModalError(
        `Usable LTV Limit (${formatCurrency(calculatedUsableLimit)}) cannot be below active EMI balance (${formatCurrency(reactivateUser?.totalOutstanding || 0)}).`
      );
      return;
    }
    setConfirmStep(true);
  };

  const handleConfirmReactivate = async () => {
    if (!reactivateUser) return;
    setSubmittingReactivate(true);
    setModalError(null);
    try {
      const payload: Parameters<typeof adminApi.reactivateSuspendedUser>[1] = {
        fullName: editFullName.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim(),
        address: editAddress.trim(),
        dateOfBirth: editDob.trim(),
        creditLimit: Number(editCreditLimit) || 0,
        ltvLimitPercent: Math.min(100, Math.max(1, Math.round(Number(editLtvPercent) || 100))),
        remarks: editRemarks.trim(),
        adminName: adminSession?.admin?.name || 'Admin',
      };
      if (kycUnlocked) {
        payload.panNumber = editPan.trim().toUpperCase();
        payload.aadharNumber = editAadhar.trim();
      }

      const res = await adminApi.reactivateSuspendedUser(reactivateUser.id, payload);
      setBanner({
        type: 'success',
        text: res?.message || `${editFullName.trim()} has been reactivated successfully.`,
      });
      setReactivateUser(null);
      await loadData(true);
    } catch (err: any) {
      setModalError(err?.message || 'Failed to reactivate user.');
      setConfirmStep(false);
    } finally {
      setSubmittingReactivate(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Suspended Users &amp; Reactivation
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30 uppercase tracking-wider">
              {stats.total} Suspended
            </span>
          </div>
          <p className="text-sm text-zinc-400 mt-1">
            Review suspended cardholders, inspect KYC &amp; overdue EMI balances, settle offline dues, edit approved terms, and reactivate cards.
          </p>
        </div>

        <button
          onClick={() => loadData(true)}
          disabled={refreshing}
          className="self-start sm:self-auto px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-200 text-sm font-semibold flex items-center gap-2 transition disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-gold-400' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-sm ${
            banner.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
              : 'bg-red-950/40 border-red-500/30 text-red-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button onClick={() => setBanner(null)} className="text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#141414] border border-amber-500/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Total Suspended
            </span>
            <Ban className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">{stats.total}</p>
          <p className="text-xs text-zinc-500 mt-1">Blocked from new EMI plans</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#141414] border border-red-500/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              With Overdue Dues
            </span>
            <AlertTriangle className="w-4 h-4 text-red-400" />
          </div>
          <p className="text-2xl font-bold text-red-400 mt-2">{stats.overdueCount}</p>
          <p className="text-xs text-zinc-500 mt-1">Accounts with delayed installments</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#141414] border border-emerald-500/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Clean / Zero Dues
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-400 mt-2">{stats.zeroDuesCount}</p>
          <p className="text-xs text-zinc-500 mt-1">No active outstanding balance</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#141414] border border-zinc-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Suspended Exposure
            </span>
            <IndianRupee className="w-4 h-4 text-gold-400" />
          </div>
          <p className="text-2xl font-bold text-gold-400 mt-2">
            {formatCurrency(stats.totalBlockedBalance)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Outstanding EMI + late fees</p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between bg-[#141414] border border-zinc-800/80 rounded-2xl p-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, mobile, email, PAN, account ID, or reference..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-gold-500/60"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {[
            { id: 'all' as DuesFilter, label: `All (${users.length})` },
            {
              id: 'active_dues' as DuesFilter,
              label: `Active Dues (${users.filter((u) => u.totalOutstanding > 0).length})`,
            },
            { id: 'overdue' as DuesFilter, label: `Overdue (${stats.overdueCount})` },
            { id: 'zero_dues' as DuesFilter, label: `Zero Dues (${stats.zeroDuesCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setDuesFilter(tab.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition border ${
                duesFilter === tab.id
                  ? 'bg-gold-500 text-black border-gold-500'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="p-12 rounded-2xl bg-[#141414] border border-zinc-800 text-center text-zinc-400 text-sm">
          Loading suspended users...
        </div>
      ) : error ? (
        <div className="p-8 rounded-2xl bg-red-950/30 border border-red-500/30 text-center">
          <p className="text-red-300 text-sm">{error}</p>
          <button
            onClick={() => loadData(true)}
            className="mt-3 px-4 py-2 rounded-xl bg-red-500/20 text-red-200 text-xs font-semibold hover:bg-red-500/30"
          >
            Try Again
          </button>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="p-12 rounded-2xl bg-[#141414] border border-zinc-800 text-center">
          <ShieldCheck className="w-10 h-10 text-emerald-400 mx-auto mb-3 opacity-80" />
          <p className="text-white font-semibold">No suspended users match your filter</p>
          <p className="text-xs text-zinc-500 mt-1">
            {users.length === 0
              ? 'All cardholders currently have active or non-suspended cards.'
              : 'Try clearing the search bar or switching filter tabs.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block rounded-2xl bg-[#141414] border border-zinc-800/90 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800/90 bg-zinc-950/60 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    <th className="py-3.5 px-4">Customer &amp; Account</th>
                    <th className="py-3.5 px-4">KYC &amp; Score</th>
                    <th className="py-3.5 px-4">Card Terms (LTV)</th>
                    <th className="py-3.5 px-4">Outstanding / Overdue</th>
                    <th className="py-3.5 px-4">Status &amp; Remarks</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 text-sm">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-zinc-900/40 transition-colors">
                      <td className="py-4 px-4 align-top">
                        <div className="flex items-start gap-3">
                          {u.profileImage ? (
                            <img
                              src={u.profileImage}
                              alt={u.fullName}
                              className="w-10 h-10 rounded-full object-cover border border-amber-500/40 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold shrink-0">
                              {(u.fullName || 'U').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">{u.fullName}</p>
                            <p className="text-xs text-gold-400 font-mono mt-0.5">
                              {u.accountNumber || u.referenceNumber || u.id}
                            </p>
                            <p className="text-xs text-zinc-400 mt-0.5">{u.phone}</p>
                            {u.email && (
                              <p className="text-[11px] text-zinc-500 truncate max-w-[220px]">
                                {u.email}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-4 align-top">
                        <div className="space-y-1 text-xs">
                          <p className="text-zinc-300 font-mono">
                            PAN: {u.panNumber || <span className="text-zinc-600">Not submitted</span>}
                          </p>
                          <p className="text-zinc-400 font-mono">
                            Aadhaar: {u.aadharNumber || <span className="text-zinc-600">Not submitted</span>}
                          </p>
                          {typeof u.cibilScore === 'number' && u.cibilScore > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[11px] font-semibold">
                              <Award className="w-3 h-3" />
                              CRIF {u.cibilScore}
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-600">No CIBIL score</span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-4 align-top">
                        <p className="font-semibold text-white">
                          {formatCurrency(u.creditLimit)}
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          LTV: <span className="text-gold-400 font-semibold">{u.ltvLimitPercent}%</span>{' '}
                          (Usable {formatCurrency(u.usableCreditLimit)})
                        </p>
                      </td>

                      <td className="py-4 px-4 align-top">
                        <p className="font-semibold text-white">
                          {formatCurrency(u.totalOutstanding)}
                        </p>
                        <p className="text-xs text-zinc-500 mt-0.5">
                          {u.activePlansCount} active plan{u.activePlansCount === 1 ? '' : 's'}
                        </p>
                        {(u.totalOverdueAmount || 0) > 0 && (
                          <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded bg-red-500/15 text-red-400 border border-red-500/30 text-[11px] font-semibold">
                            <AlertTriangle className="w-3 h-3" />
                            +{formatCurrency(u.totalOverdueAmount || 0)} Late Fee
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-4 align-top">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-xs font-bold">
                          <Ban className="w-3.5 h-3.5" />
                          {u.status === 'blocked'
                            ? 'Account Blocked'
                            : u.status === 'inactive'
                            ? 'Account Inactive'
                            : 'Card Suspended'}
                        </span>
                        {u.suspendedAt && (
                          <p className="text-[11px] text-zinc-500 mt-1">
                            Updated: {formatDisplayDate(u.suspendedAt)}
                          </p>
                        )}
                        {u.adminRemarks && (
                          <p className="text-[11px] text-zinc-400 mt-1 max-w-[200px] line-clamp-2">
                            Note: {u.adminRemarks}
                          </p>
                        )}
                      </td>

                      <td className="py-4 px-4 align-top text-right">
                        <div className="inline-flex flex-col gap-1.5 items-end">
                          <button
                            onClick={() => openReactivateModal(u)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5 transition"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Reactivate &amp; Edit</span>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => setInspectUser(u)}
                              className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-medium flex items-center gap-1 transition"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Details</span>
                            </button>

                            {u.consumerId && u.activePlansCount > 0 && (
                              <button
                                onClick={() => setPaymentModalUser(u)}
                                className="px-2.5 py-1 rounded-lg bg-gold-500/15 hover:bg-gold-500/25 border border-gold-500/30 text-gold-400 text-xs font-semibold flex items-center gap-1 transition"
                              >
                                <IndianRupee className="w-3 h-3" />
                                <span>Mark Paid</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="lg:hidden space-y-3">
            {filteredUsers.map((u) => (
              <div
                key={u.id}
                className="p-4 rounded-2xl bg-[#141414] border border-amber-500/25 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {u.profileImage ? (
                      <img
                        src={u.profileImage}
                        alt={u.fullName}
                        className="w-10 h-10 rounded-full object-cover border border-amber-500/40 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold shrink-0">
                        {(u.fullName || 'U').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{u.fullName}</p>
                      <p className="text-xs text-gold-400 font-mono">
                        {u.accountNumber || u.referenceNumber || u.id}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[11px] font-bold">
                    Suspended
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-zinc-950/70 rounded-xl p-3 border border-zinc-800/80">
                  <div>
                    <span className="text-zinc-500 block">Phone</span>
                    <span className="text-zinc-200">{u.phone || '-'}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Card / LTV</span>
                    <span className="text-zinc-200">
                      {formatCurrency(u.creditLimit)} ({u.ltvLimitPercent}%)
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">EMI Balance</span>
                    <span className="text-white font-semibold">
                      {formatCurrency(u.totalOutstanding)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Overdue Fee</span>
                    <span
                      className={
                        (u.totalOverdueAmount || 0) > 0
                          ? 'text-red-400 font-semibold'
                          : 'text-zinc-400'
                      }
                    >
                      {formatCurrency(u.totalOverdueAmount || 0)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => openReactivateModal(u)}
                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Reactivate &amp; Edit</span>
                  </button>
                  <button
                    onClick={() => setInspectUser(u)}
                    className="py-2 px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Details</span>
                  </button>
                  {u.consumerId && u.activePlansCount > 0 && (
                    <button
                      onClick={() => setPaymentModalUser(u)}
                      className="py-2 px-3 rounded-xl bg-gold-500/15 border border-gold-500/30 text-gold-400 text-xs font-semibold flex items-center gap-1"
                    >
                      <IndianRupee className="w-3 h-3" />
                      <span>Pay</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Inspect Full Details Modal */}
      {inspectUser && (
        <Modal
          isOpen={!!inspectUser}
          onClose={() => setInspectUser(null)}
          title={`Suspended Account Details — ${inspectUser.fullName}`}
          maxWidth="2xl"
        >
          <div className="space-y-5 text-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-zinc-950 border border-zinc-800">
              <div className="flex items-center gap-3.5">
                {inspectUser.profileImage ? (
                  <img
                    src={inspectUser.profileImage}
                    alt={inspectUser.fullName}
                    className="w-14 h-14 rounded-full object-cover border border-amber-500/40"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 text-xl font-bold">
                    {inspectUser.fullName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h3 className="text-lg font-bold text-white">{inspectUser.fullName}</h3>
                  <p className="text-xs text-gold-400 font-mono">
                    Account: {inspectUser.accountNumber || inspectUser.id}
                    {inspectUser.referenceNumber ? ` • Ref: ${inspectUser.referenceNumber}` : ''}
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  const target = inspectUser;
                  setInspectUser(null);
                  openReactivateModal(target);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Edit &amp; Reactivate</span>
              </button>
            </div>

            {/* Contact & KYC Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Contact &amp; Profile
                </p>
                <div className="flex items-center gap-2 text-zinc-200">
                  <Phone className="w-3.5 h-3.5 text-zinc-500" />
                  <span>{inspectUser.phone || '-'}</span>
                </div>
                <div className="flex items-center gap-2 text-zinc-200">
                  <Mail className="w-3.5 h-3.5 text-zinc-500" />
                  <span>{inspectUser.email || '-'}</span>
                </div>
                <div className="flex items-center gap-2 text-zinc-200">
                  <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                  <span>DOB: {inspectUser.dateOfBirth || '-'}</span>
                </div>
                <div className="flex items-start gap-2 text-zinc-300">
                  <MapPin className="w-3.5 h-3.5 text-zinc-500 mt-0.5 shrink-0" />
                  <span className="text-xs">{inspectUser.address || 'No address saved'}</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  KYC &amp; Card Terms
                </p>
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-500">PAN Number</span>
                  <span className="text-white font-mono">{inspectUser.panNumber || '-'}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-500">Aadhaar Number</span>
                  <span className="text-white font-mono">{inspectUser.aadharNumber || '-'}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-500">Card Limit / LTV %</span>
                  <span className="text-gold-400 font-semibold">
                    {formatCurrency(inspectUser.creditLimit)} ({inspectUser.ltvLimitPercent}%)
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-500">CIBIL / CRIF Score</span>
                  <span className="text-indigo-300 font-semibold">
                    {inspectUser.cibilScore
                      ? `${inspectUser.cibilScore} (${inspectUser.cibilScoreBand || 'CRIF'})`
                      : 'Not generated'}
                  </span>
                </div>
                {inspectUser.adminRemarks && (
                  <div className="pt-2 border-t border-zinc-800 text-xs text-amber-300">
                    Remarks: {inspectUser.adminRemarks}
                  </div>
                )}
              </div>
            </div>

            {/* PAN Image Preview if uploaded */}
            {inspectUser.panDocData && inspectUser.panDocData.startsWith('data:image') && (
              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 mb-2 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Uploaded PAN Document ({inspectUser.panDocName || 'PAN Card'})</span>
                </p>
                <img
                  src={inspectUser.panDocData}
                  alt="PAN Document"
                  className="max-h-56 rounded-lg border border-zinc-800 object-contain"
                />
              </div>
            )}

            {/* EMI Plans Breakdown */}
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  EMI &amp; Dues Plans ({inspectUser.plans.length})
                </p>
                {inspectUser.consumerId && inspectUser.activePlansCount > 0 && (
                  <button
                    onClick={() => {
                      const target = inspectUser;
                      setInspectUser(null);
                      setPaymentModalUser(target);
                    }}
                    className="px-3 py-1 rounded-lg bg-gold-500 text-black text-xs font-bold"
                  >
                    Mark Offline Payment
                  </button>
                )}
              </div>

              {inspectUser.plans.length === 0 ? (
                <p className="text-xs text-zinc-500">No EMI plans assigned to this customer.</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {inspectUser.plans.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-white">{p.title}</p>
                        <p className="text-zinc-500">
                          Ref: {p.referenceNumber || p.id} • {p.remainingEmis}/{p.totalEmis} remaining
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="text-white font-semibold">
                            Balance: {formatCurrency(p.outstandingAmount)}
                          </p>
                          {(p.overdueAmount || 0) > 0 && (
                            <p className="text-red-400 font-semibold">
                              +{formatCurrency(p.overdueAmount || 0)} Late Fee
                            </p>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            String(p.status) === 'completed' || String(p.status) === 'closed'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : (p.overdueAmount || 0) > 0
                              ? 'bg-red-500/15 text-red-400'
                              : 'bg-gold-500/15 text-gold-400'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Controlled Edit & Reactivation Modal */}
      {reactivateUser && (
        <Modal
          isOpen={!!reactivateUser}
          onClose={() => {
            if (!submittingReactivate) setReactivateUser(null);
          }}
          title={`Reactivate & Edit — ${reactivateUser.fullName}`}
          maxWidth="xl"
        >
          <div className="space-y-4 text-sm">
            {/* Active Debt Status Banner */}
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-bold text-amber-300">
                  Active EMI Balance: {formatCurrency(reactivateUser.totalOutstanding)}
                </p>
                <p className="text-zinc-400 mt-0.5">
                  Pending Late Fee: {formatCurrency(reactivateUser.totalOverdueAmount || 0)} •{' '}
                  {reactivateUser.activePlansCount} active plan(s)
                </p>
              </div>
              {reactivateUser.adminRemarks && (
                <span className="px-2.5 py-1 rounded bg-zinc-900 text-zinc-300 border border-zinc-700">
                  Prev Note: {reactivateUser.adminRemarks}
                </span>
              )}
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/40 text-red-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            {/* Profile & Contact Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={editFullName}
                  onChange={(e) => {
                    setEditFullName(e.target.value);
                    setConfirmStep(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white text-sm focus:outline-none focus:border-gold-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1">
                  Mobile Number *
                </label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => {
                    setEditPhone(e.target.value);
                    setConfirmStep(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white text-sm focus:outline-none focus:border-gold-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1">Email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => {
                    setEditEmail(e.target.value);
                    setConfirmStep(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white text-sm focus:outline-none focus:border-gold-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1">
                  Date of Birth
                </label>
                <input
                  type="text"
                  placeholder="YYYY-MM-DD"
                  value={editDob}
                  onChange={(e) => {
                    setEditDob(e.target.value);
                    setConfirmStep(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white text-sm focus:outline-none focus:border-gold-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-400 mb-1">Address</label>
              <textarea
                rows={2}
                value={editAddress}
                onChange={(e) => {
                  setEditAddress(e.target.value);
                  setConfirmStep(false);
                }}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white text-sm focus:outline-none focus:border-gold-500"
              />
            </div>

            {/* Protected KYC Fields */}
            <div className="p-3.5 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-300">
                  {kycUnlocked ? (
                    <Unlock className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-zinc-500" />
                  )}
                  <span>Protected KYC Identifiers</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setKycUnlocked((prev) => !prev);
                    setConfirmStep(false);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                    kycUnlocked
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white'
                  }`}
                >
                  {kycUnlocked ? 'Lock KYC IDs' : 'Unlock to Edit PAN / Aadhaar'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                    PAN Number
                  </label>
                  <input
                    type="text"
                    readOnly={!kycUnlocked}
                    value={editPan}
                    onChange={(e) => {
                      setEditPan(e.target.value.toUpperCase());
                      setConfirmStep(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl border text-sm font-mono ${
                      kycUnlocked
                        ? 'bg-zinc-900 border-amber-500/40 text-white focus:outline-none focus:border-amber-400'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 cursor-not-allowed'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                    Aadhaar Number
                  </label>
                  <input
                    type="text"
                    readOnly={!kycUnlocked}
                    value={editAadhar}
                    onChange={(e) => {
                      setEditAadhar(e.target.value);
                      setConfirmStep(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl border text-sm font-mono ${
                      kycUnlocked
                        ? 'bg-zinc-900 border-amber-500/40 text-white focus:outline-none focus:border-amber-400'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 cursor-not-allowed'
                    }`}
                  />
                </div>
              </div>
              {kycUnlocked && (
                <p className="text-[11px] text-amber-400/90">
                  KYC edits are logged to the Activity Log for compliance auditing.
                </p>
              )}
            </div>

            {/* Credit Limit & LTV % */}
            <div className="p-3.5 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-gold-400" />
                  <span>Approved Card Terms</span>
                </span>
                <span className="text-xs text-zinc-400">
                  Usable Limit:{' '}
                  <strong className={debtGuardViolated ? 'text-red-400' : 'text-gold-400'}>
                    {formatCurrency(calculatedUsableLimit)}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                    Card Limit (₹)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={editCreditLimit ? String(editCreditLimit) : ''}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^0-9]/g, '');
                      setEditCreditLimit(digits ? Number(digits) : 0);
                      setConfirmStep(false);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-sm focus:outline-none focus:border-gold-500"
                  />
                  <div className="flex gap-1.5 mt-1.5 flex-wrap">
                    {[25000, 50000, 100000, 200000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setEditCreditLimit(preset);
                          setConfirmStep(false);
                        }}
                        className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-300 hover:border-gold-500/50"
                      >
                        {formatCurrency(preset)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                    LTV Limit (%)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={editLtvPercent ? String(editLtvPercent) : ''}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^0-9]/g, '');
                      const parsed = digits ? Math.min(100, Number(digits)) : 100;
                      setEditLtvPercent(parsed);
                      setConfirmStep(false);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-sm focus:outline-none focus:border-gold-500"
                  />
                  <div className="flex gap-1.5 mt-1.5 flex-wrap">
                    {[25, 50, 75, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => {
                          setEditLtvPercent(pct);
                          setConfirmStep(false);
                        }}
                        className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-300 hover:border-gold-500/50"
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {debtGuardViolated && (
                <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-500/40 text-red-300 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Active Debt Guard: Usable LTV Limit ({formatCurrency(calculatedUsableLimit)}) is lower than current unpaid EMI balance ({formatCurrency(reactivateUser.totalOutstanding)}). Increase Card Limit or LTV % first.
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-400 mb-1">
                Reactivation / Admin Remarks
              </label>
              <input
                type="text"
                placeholder="Reason for reactivation or note for audit log..."
                value={editRemarks}
                onChange={(e) => {
                  setEditRemarks(e.target.value);
                  setConfirmStep(false);
                }}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white text-sm focus:outline-none focus:border-gold-500"
              />
            </div>

            {/* Confirmation Step Box */}
            {confirmStep ? (
              <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/40 space-y-3">
                <p className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                  Confirm Card Reactivation
                </p>
                <p className="text-xs text-zinc-300">
                  Reactivating <strong className="text-white">{editFullName.trim()}</strong> will restore{' '}
                  <strong>{formatCurrency(calculatedUsableLimit)}</strong> usable LTV credit limit and immediately re-enable new EMI assignments.
                </p>
                {changedFieldsSummary.length > 0 && (
                  <ul className="text-[11px] text-amber-300 list-disc list-inside space-y-0.5">
                    {changedFieldsSummary.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={submittingReactivate}
                    onClick={() => setConfirmStep(false)}
                    className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-300 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submittingReactivate || debtGuardViolated}
                    onClick={handleConfirmReactivate}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{submittingReactivate ? 'Reactivating...' : 'Okay, Reactivate Card'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReactivateUser(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 text-xs font-semibold hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={debtGuardViolated}
                  onClick={handleProceedToConfirm}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Review &amp; Reactivate</span>
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Mark Offline Payment Modal */}
      {paymentModalUser && (
        <MarkPaymentModal
          isOpen={!!paymentModalUser}
          onClose={() => setPaymentModalUser(null)}
          consumers={consumers}
          initialConsumerId={paymentModalUser.consumerId || ''}
          onSuccess={(msg) => {
            setBanner({ type: 'success', text: msg });
            loadData(true);
          }}
        />
      )}
    </div>
  );
};
