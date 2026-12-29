import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { adminApi } from '../../core/api';
import { calculatePlanOverdue } from '../../core/domain';
import { formatCurrency, formatDateTimeIST, formatDisplayDate } from '../../core/formatters';
import { Consumer, ConsumerLedgerData, DuesPlan, Payment } from '../../core/types';
import { Modal, StatusBadge } from '../ui';

interface ConsumerLedgerModalProps {
  isOpen: boolean;
  onClose: () => void;
  consumer: Consumer | null;
  onMarkPaid?: (consumerId: string, planId: string) => void;
  zIndexClass?: string;
}

type DatePreset = 'all' | 'today' | 'yesterday' | 'last7' | 'month' | 'custom';
type PlanStatusTab = 'all' | 'active' | 'completed';

function toISTDateKey(dateStr?: string): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) {
      const m = String(dateStr).match(/^\d{4}-\d{2}-\d{2}/);
      return m ? m[0] : '';
    }
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

function getShiftedISTDateKey(daysDelta: number): string {
  const now = new Date();
  now.setDate(now.getDate() + daysDelta);
  return toISTDateKey(now.toISOString());
}

function isPlanCompleted(p: DuesPlan): boolean {
  const s = String(p.status);
  return s === 'completed' || s === 'closed' || (Number(p.outstandingAmount) || 0) <= 0;
}

function getAttribution(p: Payment, consumerName?: string) {
  const src = String(p.source || 'online').toLowerCase();
  const isAdmin = src === 'offline_admin' || src === 'offline';
  if (isAdmin) {
    return {
      isAdmin: true,
      label: `Updated by Admin${p.recordedBy ? `: ${p.recordedBy}` : ''}`,
      subLabel: `Offline • ${p.mode || 'CASH'}`,
    };
  }
  const who = p.recordedBy || (consumerName ? `Customer (${consumerName})` : 'Paid by Customer');
  return {
    isAdmin: false,
    label: who.startsWith('Paid') ? who : `Paid by ${who}`,
    subLabel: `Online • ${p.mode || 'UPI'}`,
  };
}

export const ConsumerLedgerModal: React.FC<ConsumerLedgerModalProps> = ({
  isOpen,
  onClose,
  consumer,
  onMarkPaid,
  zIndexClass = 'z-[110]',
}) => {
  const [ledger, setLedger] = useState<ConsumerLedgerData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [planTab, setPlanTab] = useState<PlanStatusTab>('all');
  const [planSearch, setPlanSearch] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState<string>(() => getShiftedISTDateKey(0));
  const [toDate, setToDate] = useState<string>(() => getShiftedISTDateKey(0));
  const [onlyWithFilteredPayments, setOnlyWithFilteredPayments] = useState(false);

  // Expanded ledger cards & weekly schedule maps per planId
  const [expandedPlans, setExpandedPlans] = useState<Record<string, boolean>>({});
  const [expandedSchedules, setExpandedSchedules] = useState<Record<string, boolean>>({});

  const loadLedger = useCallback(async () => {
    if (!consumer?.id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getConsumerLedger(consumer.id);
      setLedger(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load consumer ledger.');
    } finally {
      setLoading(false);
    }
  }, [consumer?.id]);

  useEffect(() => {
    if (isOpen && consumer?.id) {
      setPlanTab('all');
      setPlanSearch('');
      setDatePreset('all');
      setOnlyWithFilteredPayments(false);
      setExpandedPlans({});
      setExpandedSchedules({});
      loadLedger();
    } else if (!isOpen) {
      setLedger(null);
    }
  }, [isOpen, consumer?.id, loadLedger]);

  // Auto-refresh on payment or dues real-time events while modal is open
  useEffect(() => {
    if (!isOpen || !consumer?.id) return;
    const onRefresh = () => {
      loadLedger();
    };
    window.addEventListener('akr_payment_realtime_update', onRefresh);
    window.addEventListener('akr_dues_realtime_update', onRefresh);
    return () => {
      window.removeEventListener('akr_payment_realtime_update', onRefresh);
      window.removeEventListener('akr_dues_realtime_update', onRefresh);
    };
  }, [isOpen, consumer?.id, loadLedger]);

  const activeRange = useMemo(() => {
    const todayKey = getShiftedISTDateKey(0);
    if (datePreset === 'all') return { start: '', end: '' };
    if (datePreset === 'today') return { start: todayKey, end: todayKey };
    if (datePreset === 'yesterday') {
      const y = getShiftedISTDateKey(-1);
      return { start: y, end: y };
    }
    if (datePreset === 'last7') {
      return { start: getShiftedISTDateKey(-6), end: todayKey };
    }
    if (datePreset === 'month') {
      return { start: `${todayKey.slice(0, 7)}-01`, end: todayKey };
    }
    // custom
    const start = fromDate || '';
    const end = toDate || fromDate || '';
    if (start && end && start > end) return { start: end, end: start };
    return { start, end };
  }, [datePreset, fromDate, toDate]);

  const matchesDateFilter = useCallback(
    (p: Payment) => {
      if (datePreset === 'all') return true;
      const key = toISTDateKey(p.createdAt);
      if (!key) return false;
      if (activeRange.start && key < activeRange.start) return false;
      if (activeRange.end && key > activeRange.end) return false;
      return true;
    },
    [datePreset, activeRange]
  );

  const plans = ledger?.plans || [];
  const allPayments = ledger?.payments || [];
  const resolvedConsumer = ledger?.consumer || consumer;

  const summary = useMemo(() => {
    const totalFinanced = plans.reduce(
      (sum, p) => sum + (Number(p.totalPaymentDue) || Number(p.principal) || 0),
      0
    );
    const totalPaidAllTime = allPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalRemaining = plans.reduce(
      (sum, p) => sum + (isPlanCompleted(p) ? 0 : Number(p.outstandingAmount) || 0),
      0
    );
    const totalOverdueAndFees = plans.reduce((sum, p) => {
      const info = calculatePlanOverdue(p);
      return sum + (info.isOverdue ? info.mandatoryOverduePayable : Number(p.overdueAmount) || 0);
    }, 0);

    const filteredPayments = allPayments.filter(matchesDateFilter);
    const filteredTotal = filteredPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const filteredOnlineTotal = filteredPayments
      .filter((p) => {
        const s = String(p.source || 'online').toLowerCase();
        return s !== 'offline_admin' && s !== 'offline';
      })
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const filteredAdminTotal = filteredTotal - filteredOnlineTotal;
    const filteredLateFees = filteredPayments.reduce(
      (sum, p) => sum + (Number(p.lateFeePaid) || 0),
      0
    );

    return {
      totalFinanced,
      totalPaidAllTime,
      totalRemaining,
      totalOverdueAndFees,
      filteredCount: filteredPayments.length,
      filteredTotal,
      filteredOnlineTotal,
      filteredAdminTotal,
      filteredLateFees,
    };
  }, [plans, allPayments, matchesDateFilter]);

  const filteredPlans = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    return plans.filter((p) => {
      const completed = isPlanCompleted(p);
      if (planTab === 'active' && completed) return false;
      if (planTab === 'completed' && !completed) return false;

      if (q) {
        const hit =
          (p.title || '').toLowerCase().includes(q) ||
          (p.referenceNumber || '').toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (onlyWithFilteredPayments) {
        const hasMatch = allPayments.some((pay) => pay.planId === p.id && matchesDateFilter(pay));
        if (!hasMatch) return false;
      }

      return true;
    });
  }, [plans, planTab, planSearch, onlyWithFilteredPayments, allPayments, matchesDateFilter]);

  const unlinkedPayments = useMemo(() => {
    const planIds = new Set(plans.map((p) => p.id));
    return allPayments.filter((p) => !planIds.has(p.planId) && matchesDateFilter(p));
  }, [plans, allPayments, matchesDateFilter]);

  const toggleSchedule = (planId: string) => {
    setExpandedSchedules((prev) => ({ ...prev, [planId]: !prev[planId] }));
  };

  const renderPaymentAttributionBadge = (p: Payment) => {
    const attr = getAttribution(p, resolvedConsumer?.name);
    return (
      <div className="space-y-0.5">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
            attr.isAdmin
              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
          }`}
        >
          {attr.isAdmin ? <ShieldCheck className="w-3 h-3" /> : <User className="w-3 h-3" />}
          <span>{attr.label}</span>
        </span>
        <div className="text-[10px] text-zinc-500 font-mono">{attr.subLabel}</div>
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        resolvedConsumer
          ? `EMI & Payment Ledger — ${resolvedConsumer.name}`
          : 'Customer EMI & Payment Ledger'
      }
      maxWidth="2xl"
      zIndexClass={zIndexClass}
    >
      {!consumer ? null : loading && !ledger ? (
        <div className="p-10 text-center text-zinc-400 text-xs">
          Loading complete EMI &amp; payment ledger...
        </div>
      ) : error ? (
        <div className="p-6 rounded-xl bg-red-950/30 border border-red-500/30 text-center space-y-3">
          <p className="text-xs text-red-300">{error}</p>
          <button
            type="button"
            onClick={loadLedger}
            className="px-4 py-1.5 rounded-lg bg-red-500/20 text-red-200 text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="space-y-4 text-left text-xs">
          {/* Customer Identity + Refresh Header */}
          <div className="p-3.5 rounded-xl bg-[#141418] border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-extrabold text-white">
                  {resolvedConsumer?.name}
                </span>
                <span className="px-2 py-0.5 rounded bg-akr-gold/15 text-akr-gold border border-akr-gold/30 font-mono text-[10px] font-bold">
                  {resolvedConsumer?.accountNumber || resolvedConsumer?.id}
                </span>
                {resolvedConsumer?.cardStatus === 'suspended' && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                    Card Suspended
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 font-mono mt-1">
                Mobile: {resolvedConsumer?.mobile}
                {resolvedConsumer?.email ? ` • ${resolvedConsumer.email}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={loadLedger}
              disabled={loading}
              className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-akr-gold' : ''}`} />
              <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>

          {/* 4 Customer Totals */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-[#18181D] border border-zinc-800">
              <span className="text-[10px] text-zinc-500 uppercase font-bold block">Total Financed</span>
              <span className="text-sm font-extrabold text-white mt-0.5 block">
                {formatCurrency(summary.totalFinanced)}
              </span>
              <span className="text-[10px] text-zinc-500">{plans.length} EMI plan(s)</span>
            </div>
            <div className="p-3 rounded-xl bg-[#18181D] border border-emerald-900/40">
              <span className="text-[10px] text-emerald-400 uppercase font-bold block">Total Paid (All Time)</span>
              <span className="text-sm font-extrabold text-emerald-400 mt-0.5 block">
                {formatCurrency(summary.totalPaidAllTime)}
              </span>
              <span className="text-[10px] text-zinc-400">{allPayments.length} transaction(s)</span>
            </div>
            <div className="p-3 rounded-xl bg-[#18181D] border border-zinc-800">
              <span className="text-[10px] text-akr-gold uppercase font-bold block">Current Balance</span>
              <span className="text-sm font-extrabold text-akr-gold mt-0.5 block">
                {formatCurrency(summary.totalRemaining)}
              </span>
              <span className="text-[10px] text-zinc-500">Across active plans</span>
            </div>
            <div className="p-3 rounded-xl bg-[#18181D] border border-red-900/30">
              <span className="text-[10px] text-red-400 uppercase font-bold block">Overdue + Fee Due</span>
              <span className="text-sm font-extrabold text-red-400 mt-0.5 block">
                {formatCurrency(summary.totalOverdueAndFees)}
              </span>
              <span className="text-[10px] text-zinc-500">Mandatory payable</span>
            </div>
          </div>

          {/* Day-Wise Filter & Plan Filter Controls */}
          <div className="p-3.5 rounded-xl bg-[#131317] border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-akr-gold flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>Day-Wise Payment Filter (IST)</span>
              </span>
              {datePreset !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    setDatePreset('all');
                    setOnlyWithFilteredPayments(false);
                  }}
                  className="text-[11px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>Reset Date Filter</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all' as DatePreset, label: 'All Dates' },
                { id: 'today' as DatePreset, label: 'Today' },
                { id: 'yesterday' as DatePreset, label: 'Yesterday' },
                { id: 'last7' as DatePreset, label: 'Last 7 Days' },
                { id: 'month' as DatePreset, label: 'This Month' },
                { id: 'custom' as DatePreset, label: 'Pick Day / Range' },
              ].map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDatePreset(preset.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                    datePreset === preset.id
                      ? 'bg-akr-gold text-black border-akr-gold font-bold'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {datePreset === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                    From Date (or Single Day)
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setFromDate(v);
                      if (!toDate || toDate < v) setToDate(v);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#18181B] border border-zinc-700 text-white text-xs focus:outline-none focus:border-akr-gold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#18181B] border border-zinc-700 text-white text-xs focus:outline-none focus:border-akr-gold"
                  />
                </div>
              </div>
            )}

            {/* Day-Wise Filtered Totals Strip */}
            <div className="p-2.5 rounded-lg bg-black/50 border border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="text-zinc-300">
                {datePreset === 'all' ? (
                  <span>All-Time Verified Payments:</span>
                ) : (
                  <span>
                    Selected Period (
                    <strong className="text-akr-gold">
                      {activeRange.start === activeRange.end
                        ? formatDisplayDate(activeRange.start)
                        : `${formatDisplayDate(activeRange.start)} – ${formatDisplayDate(activeRange.end)}`}
                    </strong>
                    ):
                  </span>
                )}{' '}
                <strong className="text-white font-mono">
                  {formatCurrency(summary.filteredTotal)} ({summary.filteredCount})
                </strong>
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-[10px]">
                <span className="text-emerald-400">
                  Customer Online: {formatCurrency(summary.filteredOnlineTotal)}
                </span>
                <span className="text-amber-300">
                  Admin Marked: {formatCurrency(summary.filteredAdminTotal)}
                </span>
                {summary.filteredLateFees > 0 && (
                  <span className="text-red-400">
                    Late Fees: {formatCurrency(summary.filteredLateFees)}
                  </span>
                )}
              </div>
            </div>

            {/* Plan Tabs + Search + Hide Empty Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all' as PlanStatusTab, label: `All EMIs (${plans.length})` },
                  {
                    id: 'active' as PlanStatusTab,
                    label: `Active (${plans.filter((p) => !isPlanCompleted(p)).length})`,
                  },
                  {
                    id: 'completed' as PlanStatusTab,
                    label: `Completed (${plans.filter((p) => isPlanCompleted(p)).length})`,
                  },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPlanTab(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      planTab === t.id
                        ? 'bg-zinc-100 text-black border-zinc-100'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative flex-1 sm:w-44">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={planSearch}
                    onChange={(e) => setPlanSearch(e.target.value)}
                    placeholder="Filter EMI or ref..."
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-akr-gold"
                  />
                </div>

                {datePreset !== 'all' && (
                  <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onlyWithFilteredPayments}
                      onChange={(e) => setOnlyWithFilteredPayments(e.target.checked)}
                      className="rounded border-zinc-700 bg-zinc-900 text-akr-gold focus:ring-0"
                    />
                    <span>Only paid on date(s)</span>
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* Per-EMI Separate Ledger Cards */}
          {filteredPlans.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#141418] border border-zinc-800 text-center text-zinc-400">
              No EMI plans match the active filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPlans.length > 1 && (
                <div className="flex items-center justify-between px-1 text-[11px]">
                  <span className="text-zinc-400">
                    Showing <strong className="text-white">{filteredPlans.length}</strong> EMI plan(s) — tap{' '}
                    <strong className="text-akr-gold">View More</strong> on any card to inspect payment records
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const allExpanded = filteredPlans.every((p) => expandedPlans[p.id]);
                      if (allExpanded) {
                        setExpandedPlans({});
                      } else {
                        const next: Record<string, boolean> = {};
                        filteredPlans.forEach((p) => {
                          next[p.id] = true;
                        });
                        setExpandedPlans(next);
                      }
                    }}
                    className="text-akr-gold hover:underline font-semibold cursor-pointer shrink-0 ml-2"
                  >
                    {filteredPlans.every((p) => expandedPlans[p.id]) ? 'Collapse All' : 'Expand All'}
                  </button>
                </div>
              )}

              {filteredPlans.map((plan) => {
                const isPlanExpanded = !!expandedPlans[plan.id];
                const completed = isPlanCompleted(plan);
                const overdueInfo = calculatePlanOverdue(plan);
                const totalEmis = Math.max(1, Number(plan.totalEmis) || 4);
                const remainingEmis = Math.max(0, Number(plan.remainingEmis) ?? 0);
                const paidEmis = Math.max(0, totalEmis - remainingEmis);
                const progressPct = Math.min(100, Math.round((paidEmis / totalEmis) * 100));

                const allPlanPayments = allPayments
                  .filter((pay) => pay.planId === plan.id)
                  .sort(
                    (a, b) =>
                      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                  );
                const filteredPlanPayments = allPlanPayments.filter(matchesDateFilter);
                const totalPaidOnPlan = allPlanPayments.reduce(
                  (sum, pay) => sum + (Number(pay.amount) || 0),
                  0
                );
                const showSchedule = !!expandedSchedules[plan.id];

                // Build weekly timeline
                const baseDateStr =
                  plan.firstEmiDate ||
                  plan.startDate ||
                  (plan.createdAt ? String(plan.createdAt).split('T')[0] : '2026-11-02');
                const baseDate = new Date(baseDateStr);
                const validBase = isNaN(baseDate.getTime()) ? new Date('2026-11-02') : baseDate;
                const partialPaid = Math.max(0, Number(plan.partialEmiPaid) || 0);

                const scheduleRows = Array.from({ length: totalEmis }, (_, idx) => {
                  const wk = idx + 1;
                  const due = new Date(validBase);
                  due.setDate(validBase.getDate() + (plan.frequency === 'monthly' ? 30 * idx : 7 * idx));
                  const status =
                    wk <= paidEmis
                      ? 'paid'
                      : wk === paidEmis + 1 && partialPaid > 0
                      ? 'partial'
                      : wk === paidEmis + 1
                      ? overdueInfo.isOverdue
                        ? 'overdue'
                        : 'next'
                      : overdueInfo.isOverdue && wk <= paidEmis + overdueInfo.missedWeeks
                      ? 'overdue'
                      : 'upcoming';
                  return {
                    wk,
                    dueDate: due.toISOString().split('T')[0],
                    status,
                  };
                });

                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl border overflow-hidden ${
                      overdueInfo.isOverdue
                        ? 'bg-[#171214] border-red-500/35'
                        : completed
                        ? 'bg-[#121614] border-emerald-500/25'
                        : 'bg-[#141418] border-zinc-800'
                    }`}
                  >
                    {/* Plan Header */}
                    <div className={`p-3.5 sm:p-4 space-y-3 ${isPlanExpanded ? 'border-b border-zinc-800/80' : ''}`}>
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                              <BookOpen className="w-4 h-4 text-akr-gold shrink-0" />
                              <span>{plan.title}</span>
                            </h4>
                            <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 font-mono text-[10px] text-zinc-300">
                              {plan.referenceNumber || plan.id}
                            </span>
                            <StatusBadge status={completed ? 'Closed' : 'Active'} size="sm" />
                            {overdueInfo.isOverdue && (
                              <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/35 text-[10px] font-bold">
                                {overdueInfo.missedWeeks} wk delayed
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 font-mono">
                            EMI: {formatCurrency(plan.emiAmount)}/wk • Progress: {paidEmis}/{totalEmis} EMIs ({progressPct}%)
                            {plan.nextEmiDate && !completed
                              ? ` • Next Due: ${formatDisplayDate(plan.nextEmiDate)}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPlans((prev) => ({ ...prev, [plan.id]: !prev[plan.id] }))
                            }
                            className={`whitespace-nowrap px-3 py-1.5 rounded-lg border font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                              isPlanExpanded
                                ? 'bg-akr-gold text-black border-akr-gold'
                                : 'bg-[#1E1B13] hover:bg-akr-gold/20 text-akr-gold border-akr-gold/40'
                            }`}
                          >
                            <span>
                              {isPlanExpanded
                                ? 'Hide Ledger'
                                : `View More (${filteredPlanPayments.length})`}
                            </span>
                            {isPlanExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {!completed && onMarkPaid && (
                            <button
                              type="button"
                              onClick={() => onMarkPaid(consumer.id, plan.id)}
                              className="whitespace-nowrap px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 hover:text-black text-emerald-300 border border-emerald-500/40 font-bold text-xs flex items-center gap-1 transition-all cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Mark Paid</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Plan Numeric Breakdown */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div className="p-2 rounded-lg bg-black/40 border border-zinc-800/80">
                          <span className="text-zinc-500 block text-[10px]">Financed</span>
                          <strong className="text-white font-mono">
                            {formatCurrency(plan.totalPaymentDue || plan.principal)}
                          </strong>
                        </div>
                        <div className="p-2 rounded-lg bg-black/40 border border-zinc-800/80">
                          <span className="text-zinc-500 block text-[10px]">Paid on Plan</span>
                          <strong className="text-emerald-400 font-mono">
                            {formatCurrency(totalPaidOnPlan)}
                          </strong>
                        </div>
                        <div className="p-2 rounded-lg bg-black/40 border border-zinc-800/80">
                          <span className="text-zinc-500 block text-[10px]">Balance Left</span>
                          <strong className="text-akr-gold font-mono">
                            {formatCurrency(completed ? 0 : plan.outstandingAmount)}
                          </strong>
                        </div>
                        <div className="p-2 rounded-lg bg-black/40 border border-zinc-800/80">
                          <span className="text-zinc-500 block text-[10px]">
                            {overdueInfo.isOverdue ? 'Overdue Payable' : partialPaid > 0 ? 'Partial Paid' : 'Late Fee'}
                          </span>
                          <strong
                            className={`font-mono ${
                              overdueInfo.isOverdue
                                ? 'text-red-400'
                                : partialPaid > 0
                                ? 'text-amber-300'
                                : 'text-zinc-300'
                            }`}
                          >
                            {overdueInfo.isOverdue
                              ? formatCurrency(overdueInfo.mandatoryOverduePayable)
                              : partialPaid > 0
                              ? formatCurrency(partialPaid)
                              : formatCurrency(plan.overdueAmount || 0)}
                          </strong>
                        </div>
                      </div>

                      {(partialPaid > 0 || overdueInfo.lateFee > 0) && (
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                          {partialPaid > 0 && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              Paid Partially toward current week: {formatCurrency(partialPaid)}
                            </span>
                          )}
                          {overdueInfo.lateFee > 0 && (
                            <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30">
                              Includes Late Fee: {formatCurrency(overdueInfo.lateFee)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Payment Records For This Plan (Shown on Expand) */}
                    {isPlanExpanded && (
                      <div className="p-3.5 sm:p-4 space-y-2.5">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                          Payment Records ({filteredPlanPayments.length}
                          {datePreset !== 'all' ? ` of ${allPlanPayments.length}` : ''})
                        </span>

                        <button
                          type="button"
                          onClick={() => toggleSchedule(plan.id)}
                          className="text-[11px] text-akr-gold hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Clock className="w-3 h-3" />
                          <span>
                            {showSchedule ? 'Hide' : 'Show'} Weekly Schedule ({paidEmis}/{totalEmis})
                          </span>
                          {showSchedule ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {filteredPlanPayments.length === 0 ? (
                        <div className="p-3 rounded-xl bg-black/30 border border-dashed border-zinc-800 text-zinc-500 text-[11px] text-center">
                          {datePreset === 'all'
                            ? 'No payments recorded for this EMI plan yet.'
                            : 'No payments recorded on the selected date(s) for this EMI plan.'}
                        </div>
                      ) : (
                        <>
                          {/* Desktop Table */}
                          <div className="hidden md:block border border-zinc-800 rounded-xl overflow-hidden bg-black/40">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-[#18181D] text-zinc-400 font-mono text-[10px] uppercase border-b border-zinc-800">
                                <tr>
                                  <th className="py-2 px-3">Date &amp; Time (IST)</th>
                                  <th className="py-2 px-3">Amount Paid</th>
                                  <th className="py-2 px-3">Coverage</th>
                                  <th className="py-2 px-3">Paid / Updated By</th>
                                  <th className="py-2 px-3 text-right">Txn / UTR Ref</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-800/70">
                                {filteredPlanPayments.map((pay) => (
                                  <tr key={pay.id} className="hover:bg-zinc-900/50">
                                    <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-200 whitespace-nowrap">
                                      {formatDateTimeIST(pay.createdAt) || formatDisplayDate(pay.createdAt, true)}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <span className="font-bold text-emerald-400 font-mono">
                                        {formatCurrency(pay.amount)}
                                      </span>
                                      {(pay.lateFeePaid || 0) > 0 && (
                                        <span className="block text-[10px] text-red-400 font-mono">
                                          Incl. {formatCurrency(pay.lateFeePaid)} fee
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-[11px] text-zinc-300">
                                      {pay.installmentDescription || 'EMI Payment'}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      {renderPaymentAttributionBadge(pay)}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono text-[10px] text-zinc-300">
                                      <div>{pay.transactionRef}</div>
                                      {pay.reference && (
                                        <div className="text-zinc-500">Ref: {pay.reference}</div>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Mobile Cards */}
                          <div className="md:hidden space-y-2">
                            {filteredPlanPayments.map((pay) => (
                              <div
                                key={pay.id}
                                className="p-3 rounded-xl bg-black/40 border border-zinc-800 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <span className="font-bold text-emerald-400 text-sm font-mono block">
                                      {formatCurrency(pay.amount)}
                                    </span>
                                    <span className="text-[10px] text-zinc-400 font-mono">
                                      {formatDateTimeIST(pay.createdAt) || formatDisplayDate(pay.createdAt, true)}
                                    </span>
                                  </div>
                                  {renderPaymentAttributionBadge(pay)}
                                </div>
                                <div className="text-[11px] text-zinc-300 flex flex-wrap items-center justify-between gap-1 pt-1.5 border-t border-zinc-800/70">
                                  <span>{pay.installmentDescription || 'EMI Payment'}</span>
                                  <span className="font-mono text-[10px] text-zinc-500">
                                    {pay.reference || pay.transactionRef}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}

                      {/* Collapsible Weekly Installment Schedule */}
                      {showSchedule && (
                        <div className="pt-2 border-t border-zinc-800/80">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {scheduleRows.map((row) => (
                              <div
                                key={row.wk}
                                className={`p-2 rounded-lg border text-[10px] font-mono flex items-center justify-between ${
                                  row.status === 'paid'
                                    ? 'bg-emerald-950/25 border-emerald-700/40 text-emerald-300'
                                    : row.status === 'partial'
                                    ? 'bg-amber-950/30 border-amber-500/40 text-amber-300'
                                    : row.status === 'overdue'
                                    ? 'bg-red-950/30 border-red-500/40 text-red-300'
                                    : row.status === 'next'
                                    ? 'bg-akr-gold/10 border-akr-gold/40 text-akr-gold'
                                    : 'bg-zinc-900/60 border-zinc-800 text-zinc-400'
                                }`}
                              >
                                <div>
                                  <strong className="block">Wk {row.wk}</strong>
                                  <span className="text-[9px] opacity-80">
                                    {formatDisplayDate(row.dueDate)}
                                  </span>
                                </div>
                                <span className="uppercase font-bold text-[9px]">
                                  {row.status === 'partial'
                                    ? `₹${partialPaid}`
                                    : row.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Multi-plan / Pay-All or Legacy Unlinked Payments */}
          {unlinkedPayments.length > 0 && (
            <div className="rounded-2xl border border-zinc-800 bg-[#141418] p-3.5 sm:p-4 space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Multi-Plan / General Payments ({unlinkedPayments.length})
              </h4>
              <div className="space-y-2">
                {unlinkedPayments.map((pay) => (
                  <div
                    key={pay.id}
                    className="p-3 rounded-xl bg-black/40 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold text-emerald-400 font-mono text-sm">
                        {formatCurrency(pay.amount)}
                      </span>
                      <span className="ml-2 text-xs text-white font-semibold">
                        {pay.planTitle || 'All Active Plans'}
                      </span>
                      <p className="text-[10px] text-zinc-400 font-mono mt-0.5">
                        {formatDateTimeIST(pay.createdAt)} • {pay.installmentDescription || 'Settlement'} •{' '}
                        {pay.reference || pay.transactionRef}
                      </p>
                    </div>
                    {renderPaymentAttributionBadge(pay)}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Modal Footer */}
          <div className="flex justify-end pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-xs cursor-pointer"
            >
              Close Ledger
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
