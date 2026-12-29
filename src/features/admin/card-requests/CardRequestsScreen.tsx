import React, { useEffect, useState, useMemo } from 'react';
import {
  CreditCard,
  Search,
  Filter,
  Calendar,
  CheckCircle,
  XCircle,
  Clock,
  Eye,
  FileText,
  FileCheck,
  User,
  Phone,
  Mail,
  MapPin,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Sparkles,
  Download,
  IndianRupee,
  Check,
  X,
  ChevronDown,
  RefreshCw,
  Ban,
  ShieldAlert,
  Sliders,
  Edit3,
  AlertTriangle,
  Info,
  Lock,
  Gauge,
  Activity,
} from 'lucide-react';
import { adminApi } from '../../../core/api';
import { CardRequest, CardRequestStatus, Consumer, DuesPlan } from '../../../core/types';
import { formatCurrency, formatDateTimeIST, formatDateOnlyIST } from '../../../core/formatters';
import { calculateLtvSummary, calculateUsableLtvLimit, normalizeLtvPercent } from '../../../core/domain';
import { broadcastLocalRealtimeEvent } from '../../../core/realtime/socket';
import { useStore } from '../../../store';
import { Modal, StatusBadge, GoldButton, Skeleton } from '../../../components/ui';
import { openCibilReportPdf, downloadCibilReportPdf } from '../../../utils/cibilPdf';

export const CardRequestsScreen: React.FC = () => {
  const [requests, setRequests] = useState<CardRequest[]>([]);
  const [consumers, setConsumers] = useState<Consumer[]>([]);
  const [duesPlans, setDuesPlans] = useState<DuesPlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [cardTierFilter, setCardTierFilter] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<string>('all'); // 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'custom'
  const [customDate, setCustomDate] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Modals
  const [viewingRequest, setViewingRequest] = useState<CardRequest | null>(null);
  const [approvingRequest, setApprovingRequest] = useState<CardRequest | null>(null);
  const [rejectingRequest, setRejectingRequest] = useState<CardRequest | null>(null);
  const [suspendingRequest, setSuspendingRequest] = useState<CardRequest | null>(null);
  const [reactivatingRequest, setReactivatingRequest] = useState<CardRequest | null>(null);
  const [editingLimitRequest, setEditingLimitRequest] = useState<CardRequest | null>(null);
  const [cibilViewingRequest, setCibilViewingRequest] = useState<CardRequest | null>(null);
  const [isGeneratingCibil, setIsGeneratingCibil] = useState(false);
  const [previewDocUrl, setPreviewDocUrl] = useState<{ name: string; url: string } | null>(null);

  // Approval / Suspend / Reactivate / Edit Limit Forms
  const [creditLimit, setCreditLimit] = useState<number>(50000);
  const [approveLtvPercent, setApproveLtvPercent] = useState<number>(50);
  const [adminRemarks, setAdminRemarks] = useState<string>('');
  const [suspendReason, setSuspendReason] = useState<string>('');
  const [reactivateLimit, setReactivateLimit] = useState<number>(50000);
  const [reactivateLtvPercent, setReactivateLtvPercent] = useState<number>(50);
  const [reactivateRemarks, setReactivateRemarks] = useState<string>('');
  const [editLimitValue, setEditLimitValue] = useState<number>(50000);
  const [editLtvPercent, setEditLtvPercent] = useState<number>(100);
  const [editLimitRemarks, setEditLimitRemarks] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);

  const openApproveModal = (r: CardRequest, initialLimit = 50000, initialRemarks?: string) => {
    setApprovingRequest(r);
    setCreditLimit(initialLimit);
    setApproveLtvPercent(normalizeLtvPercent(r.ltvLimitPercent ?? r.itvLimitPercent, 50));
    setAdminRemarks(initialRemarks || `Approved for ${r.cardTypeName}. KYC verified.`);
  };

  const openEditLimitModal = (r: CardRequest) => {
    const matched = consumers.find(
      (c) =>
        (r.consumerId && c.id === r.consumerId) ||
        c.mobile === r.phone ||
        (r.email && c.email?.toLowerCase() === r.email.toLowerCase())
    );
    setEditingLimitRequest(r);
    setEditLimitValue(r.creditLimitApproved || matched?.creditLimit || 50000);
    setEditLtvPercent(
      normalizeLtvPercent(r.ltvLimitPercent ?? r.itvLimitPercent ?? matched?.ltvLimitPercent ?? matched?.itvLimitPercent, 100)
    );
    setEditLimitRemarks('');
  };

  const openReactivateModal = (r: CardRequest) => {
    const matched = consumers.find(
      (c) =>
        (r.consumerId && c.id === r.consumerId) ||
        c.mobile === r.phone ||
        (r.email && c.email?.toLowerCase() === r.email.toLowerCase())
    );
    setReactivatingRequest(r);
    setReactivateLimit(r.creditLimitApproved || matched?.creditLimit || 50000);
    setReactivateLtvPercent(
      normalizeLtvPercent(r.ltvLimitPercent ?? r.itvLimitPercent ?? matched?.ltvLimitPercent ?? matched?.itvLimitPercent, 50)
    );
    setReactivateRemarks('Privilege Card reactivated. Credit line restored.');
  };

  // Feedback Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const adminSession = useStore((state) => state.adminSession);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleGenerateCibilReport = async (targetReq: CardRequest) => {
    try {
      setIsGeneratingCibil(true);
      const res = await adminApi.generateCardRequestCibil(targetReq.id);
      const updatedReq: CardRequest = {
        ...targetReq,
        ...res.cardRequest,
        ...(res.cibilReport
          ? {
            cibilReport: res.cibilReport,
            cibilBureau: 'crif',
            cibilScore: res.cibilReport.score,
            cibilScoreBand: res.cibilReport.scoreBand,
            cibilMode: res.cibilReport.mode,
            cibilReferenceNumber: res.cibilReport.referenceNumber,
          }
          : {}),
      };
      setRequests((prev) => prev.map((item) => (item.id === targetReq.id ? updatedReq : item)));
      setCibilViewingRequest(updatedReq);
      if (viewingRequest?.id === targetReq.id) {
        setViewingRequest(updatedReq);
      }
      if (res.noRecord || !res.success) {
        showToast(res.message || 'No CRIF bureau record found for these inputs.');
      } else if (res.cibilReport) {
        showToast(`CRIF Report generated for ${targetReq.fullName} — Score: ${res.cibilReport.score}`);
      }
    } catch (err: any) {
      alert(err.message || 'Failed to generate credit report');
    } finally {
      setIsGeneratingCibil(false);
    }
  };

  const loadRequests = async (showSpinner = false) => {
    try {
      if (showSpinner) setLoading(true);
      const [reqData, consumersData, plansData] = await Promise.all([
        adminApi.getCardRequests().catch(() => []),
        adminApi.getConsumers().catch(() => []),
        adminApi.getDuesPlans().catch(() => []),
      ]);
      setRequests(Array.isArray(reqData) ? reqData : []);
      setConsumers(Array.isArray(consumersData) ? consumersData : []);
      setDuesPlans(Array.isArray(plansData) ? plansData : []);
    } catch (err) {
      console.error('Failed to load card requests', err);
      setRequests([]);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadRequests(false);

    const onFocus = () => {
      loadRequests(false);
    };
    const onRealtimeSync = () => {
      loadRequests(false);
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('akr_consumer_realtime_update', onRealtimeSync);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('akr_consumer_realtime_update', onRealtimeSync);
    };
  }, []);

  // Today in IST (YYYY-MM-DD)
  const todayIST = useMemo(() => formatDateOnlyIST(new Date().toISOString()), []);

  // Filter logic
  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      // 1. Status Filter
      if (statusFilter !== 'all' && r.status !== statusFilter) {
        return false;
      }

      // 2. Card Tier Filter
      if (cardTierFilter !== 'all') {
        const tierName = cardTierFilter.toLowerCase();
        if (!(r.cardTypeName || '').toLowerCase().includes(tierName)) {
          return false;
        }
      }

      // 3. Date Filter (Evaluated against IST timezone)
      const reqDateIST = formatDateOnlyIST(r.createdAt);
      if (datePreset === 'today') {
        if (reqDateIST !== todayIST) return false;
      } else if (datePreset === 'yesterday') {
        const yesterday = new Date(Date.now() - 24 * 3600 * 1000);
        const yesterdayIST = formatDateOnlyIST(yesterday.toISOString());
        if (reqDateIST !== yesterdayIST) return false;
      } else if (datePreset === 'week') {
        const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
        if (new Date(r.createdAt) < weekAgo) return false;
      } else if (datePreset === 'month') {
        const currentMonthIST = todayIST.slice(0, 7); // YYYY-MM
        if (reqDateIST.slice(0, 7) !== currentMonthIST) return false;
      } else if (datePreset === 'custom') {
        if (customDate && reqDateIST !== customDate) return false;
        if (fromDate && reqDateIST < fromDate) return false;
        if (toDate && reqDateIST > toDate) return false;
      }

      // 4. Search Filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          (r.fullName || '').toLowerCase().includes(q) ||
          (r.phone || '').includes(q) ||
          (r.panNumber || '').toLowerCase().includes(q) ||
          (r.referenceNumber || '').toLowerCase().includes(q) ||
          (r.cardTypeName || '').toLowerCase().includes(q) ||
          (r.email && r.email.toLowerCase().includes(q))
        );
      }

      return true;
    });
  }, [requests, statusFilter, datePreset, customDate, fromDate, toDate, searchQuery, todayIST]);

  // Status counts for top summary cards
  const stats = useMemo(() => {
    const total = requests.length;
    const pending = requests.filter((r) => r.status === 'pending').length;
    const approved = requests.filter((r) => r.status === 'approved').length;
    const suspended = requests.filter((r) => r.status === 'suspended').length;
    const rejected = requests.filter((r) => r.status === 'rejected').length;
    const todayCount = requests.filter((r) => formatDateOnlyIST(r.createdAt) === todayIST).length;
    return { total, pending, approved, suspended, rejected, todayCount };
  }, [requests, todayIST]);

  const handleApprove = async () => {
    if (!approvingRequest) return;
    const finalLimit = creditLimit || 50000;
    const finalLtv = normalizeLtvPercent(approveLtvPercent, 50);
    const usableCap = calculateUsableLtvLimit(finalLimit, finalLtv);
    try {
      setIsProcessing(true);
      await adminApi.updateCardRequestStatus(approvingRequest.id, {
        status: 'approved',
        remarks: adminRemarks.trim() || 'KYC verified and approved. Card issuance initiated.',
        creditLimit: finalLimit,
        ltvLimitPercent: finalLtv,
      });

      broadcastLocalRealtimeEvent('CONSUMER_UPDATED', {
        consumerId: approvingRequest.consumerId,
        mobile: approvingRequest.phone,
        creditLimit: finalLimit,
        ltvLimitPercent: finalLtv,
        cardApproved: true,
        cardStatus: 'approved',
      });

      showToast(
        `Card Approved! Limit: ₹${finalLimit.toLocaleString('en-IN')} • LTV: ${finalLtv}% (Max Usable: ₹${usableCap.toLocaleString('en-IN')})`
      );
      setApprovingRequest(null);
      setAdminRemarks('');
      await loadRequests();
    } catch (err: any) {
      alert(err.message || 'Error updating status');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSuspend = async () => {
    if (!suspendingRequest) return;
    try {
      setIsProcessing(true);
      await adminApi.updateCardRequestStatus(suspendingRequest.id, {
        status: 'suspended',
        remarks: suspendReason.trim() || 'Privilege Card suspended by store administration. New EMI plans blocked.',
      });

      broadcastLocalRealtimeEvent('CONSUMER_UPDATED', {
        consumerId: suspendingRequest.consumerId,
        mobile: suspendingRequest.phone,
        cardApproved: false,
        cardStatus: 'suspended',
      });

      showToast(`Privilege Card for ${suspendingRequest.fullName} has been SUSPENDED (User login remains active).`);
      setSuspendingRequest(null);
      setSuspendReason('');
      await loadRequests();
    } catch (err: any) {
      alert(err.message || 'Error suspending card');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReactivate = async () => {
    if (!reactivatingRequest) return;
    try {
      setIsProcessing(true);
      const targetLimit = reactivateLimit || reactivatingRequest.creditLimitApproved || 50000;
      const targetLtv = normalizeLtvPercent(reactivateLtvPercent, 50);
      await adminApi.updateCardRequestStatus(reactivatingRequest.id, {
        status: 'approved',
        remarks: reactivateRemarks.trim() || 'Privilege Card reactivated. Credit line restored.',
        creditLimit: targetLimit,
        ltvLimitPercent: targetLtv,
      });

      broadcastLocalRealtimeEvent('CONSUMER_UPDATED', {
        consumerId: reactivatingRequest.consumerId,
        mobile: reactivatingRequest.phone,
        creditLimit: targetLimit,
        ltvLimitPercent: targetLtv,
        cardApproved: true,
        cardStatus: 'approved',
      });

      showToast(
        `Card REACTIVATED for ${reactivatingRequest.fullName} — ₹${targetLimit.toLocaleString('en-IN')} (${targetLtv}% LTV)`
      );
      setReactivatingRequest(null);
      setReactivateRemarks('');
      await loadRequests();
    } catch (err: any) {
      alert(err.message || 'Error reactivating card');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveCardLimit = async () => {
    if (!editingLimitRequest) return;

    // Detect customer active debt before saving
    const targetConsumer = consumers.find(
      (c) =>
        (editingLimitRequest.consumerId && c.id === editingLimitRequest.consumerId) ||
        c.mobile === editingLimitRequest.phone ||
        (editingLimitRequest.email && c.email?.toLowerCase() === editingLimitRequest.email.toLowerCase())
    );
    const consumerId = targetConsumer?.id || editingLimitRequest.consumerId;
    const consumerActivePlans = duesPlans.filter(
      (p) => p.consumerId === consumerId && p.status === 'active'
    );
    const totalOutstanding = consumerActivePlans.length > 0
      ? consumerActivePlans.reduce((sum, p) => sum + (p.outstandingAmount || 0), 0)
      : (targetConsumer?.totalOutstanding ?? editingLimitRequest.consumerOutstanding ?? 0);

    const normalizedLtv = normalizeLtvPercent(editLtvPercent, 100);
    const newUsableLimit = calculateUsableLtvLimit(editLimitValue, normalizedLtv);

    if (totalOutstanding > 0 && newUsableLimit < totalOutstanding) {
      alert(
        `Cannot reduce usable LTV limit to ₹${newUsableLimit.toLocaleString('en-IN')} (${normalizedLtv}% of ₹${editLimitValue.toLocaleString('en-IN')})! The customer currently has ₹${totalOutstanding.toLocaleString('en-IN')} in active utilized EMI debt (${consumerActivePlans.length || 1} plan(s)) that still must be paid.`
      );
      return;
    }

    try {
      setIsProcessing(true);
      await adminApi.updateCardRequestCreditLimit(editingLimitRequest.id, {
        creditLimit: editLimitValue,
        ltvLimitPercent: normalizedLtv,
        remarks:
          editLimitRemarks.trim() ||
          `Card limit updated to ₹${editLimitValue.toLocaleString('en-IN')} with ${normalizedLtv}% LTV Limit (Max usable: ₹${newUsableLimit.toLocaleString('en-IN')})`,
      });

      setRequests((prev) =>
        prev.map((item) =>
          item.id === editingLimitRequest.id
            ? { ...item, creditLimitApproved: editLimitValue, ltvLimitPercent: normalizedLtv, itvLimitPercent: normalizedLtv }
            : item
        )
      );

      window.dispatchEvent(
        new CustomEvent('akr_limit_updated', {
          detail: { requestId: editingLimitRequest.id, creditLimit: editLimitValue, ltvLimitPercent: normalizedLtv },
        })
      );
      broadcastLocalRealtimeEvent('CONSUMER_UPDATED', {
        consumerId,
        mobile: editingLimitRequest.phone,
        creditLimit: editLimitValue,
        ltvLimitPercent: normalizedLtv,
      });

      showToast(
        `Updated ${editingLimitRequest.fullName}: Limit ₹${editLimitValue.toLocaleString('en-IN')} • LTV ${normalizedLtv}% (Usable: ₹${newUsableLimit.toLocaleString('en-IN')})`
      );
      setEditingLimitRequest(null);
      setEditLimitRemarks('');
      await loadRequests();
    } catch (err: any) {
      alert(err.message || 'Error updating card limit');
    } finally {
      setIsProcessing(false);
    }
  };

  const downloadDocument = (fileName: string, fileUrl?: string) => {
    if (!fileUrl) {
      alert('Document data is not available for download.');
      return;
    }

    try {
      if (fileUrl.startsWith('data:')) {
        const link = document.createElement('a');
        link.href = fileUrl;
        link.download = fileName || 'document.png';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      }

      fetch(fileUrl)
        .then((response) => response.blob())
        .then((blob) => {
          const blobUrl = window.URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = fileName || 'document.png';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          window.URL.revokeObjectURL(blobUrl);
        })
        .catch(() => {
          const link = document.createElement('a');
          link.href = fileUrl;
          link.download = fileName || 'document.png';
          link.target = '_blank';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        });
    } catch (e) {
      console.error('Download error:', e);
      const link = document.createElement('a');
      link.href = fileUrl;
      link.download = fileName || 'document.png';
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handleReject = async () => {
    if (!rejectingRequest) return;
    try {
      setIsProcessing(true);
      await adminApi.updateCardRequestStatus(rejectingRequest.id, {
        status: 'rejected',
        remarks: adminRemarks.trim() || 'Application rejected due to incomplete KYC criteria.',
      });

      showToast(`Card application ${rejectingRequest.referenceNumber} Marked as Rejected.`);
      setRejectingRequest(null);
      setAdminRemarks('');
      await loadRequests();
    } catch (err: any) {
      alert(err.message || 'Error rejecting request');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 p-3.5 rounded-xl bg-emerald-950/90 border border-emerald-600/80 text-emerald-200 text-xs font-semibold shadow-2xl flex items-center gap-2 animate-bounce">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
        <div>
          <h1 className="text-2xl font-serif font-bold text-white tracking-wide flex items-center gap-2">
            <span>Privilege Card Requests</span>
            <span className="text-xs bg-akr-gold/20 text-akr-gold px-2.5 py-0.5 rounded-full border border-akr-gold/30 font-sans font-bold">
              {stats.pending} Pending
            </span>
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Review applicant KYC, verify PAN & Aadhaar details, inspect uploaded documents, and initiate card issuance.
          </p>
        </div>

        {/* Actions & Live IST Clock Badge */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setIsRefreshing(true);
              loadRequests(true);
            }}
            className="p-2.5 rounded-xl bg-[#141418] hover:bg-zinc-800 border border-zinc-800 hover:border-akr-gold/40 text-zinc-300 hover:text-akr-gold text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95"
            title="Refresh Card Requests"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-akr-gold' : ''}`} />
            <span>Refresh</span>
          </button>

          <div className="p-2.5 rounded-xl bg-[#141418] border border-zinc-800 text-right">
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Indian Standard Time (IST)</span>
            <span className="text-xs font-mono font-bold text-akr-gold flex items-center gap-1.5 justify-end">
              <Clock className="w-3.5 h-3.5 text-akr-gold" />
              <span>{formatDateTimeIST(new Date().toISOString())}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Metric Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3.5 rounded-xl bg-[#141418] border border-zinc-800 text-left">
          <span className="text-[10px] uppercase font-bold text-zinc-400 block">Total Requests</span>
          <span className="text-xl font-bold text-white mt-1 block">{stats.total}</span>
          <span className="text-[10px] text-zinc-500">All-time applications</span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#181816] border border-amber-500/30 text-left">
          <span className="text-[10px] uppercase font-bold text-amber-400 block flex items-center gap-1">
            <Clock className="w-3 h-3" />
            <span>Pending Review</span>
          </span>
          <span className="text-xl font-bold text-amber-300 mt-1 block">{stats.pending}</span>
          <span className="text-[10px] text-amber-500/80">Awaiting decision</span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#121814] border border-emerald-500/30 text-left">
          <span className="text-[10px] uppercase font-bold text-emerald-400 block flex items-center gap-1">
            <CheckCircle className="w-3 h-3" />
            <span>Approved & Issued</span>
          </span>
          <span className="text-xl font-bold text-emerald-300 mt-1 block">{stats.approved}</span>
          <span className="text-[10px] text-emerald-500/80">Active credit lines</span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#1F1810] border border-amber-600/40 text-left">
          <span className="text-[10px] uppercase font-bold text-amber-400 block flex items-center gap-1">
            <Ban className="w-3 h-3" />
            <span>Card Suspended</span>
          </span>
          <span className="text-xl font-bold text-amber-300 mt-1 block">{stats.suspended}</span>
          <span className="text-[10px] text-amber-500/80">New EMIs blocked</span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#181212] border border-red-500/30 text-left">
          <span className="text-[10px] uppercase font-bold text-red-400 block flex items-center gap-1">
            <XCircle className="w-3 h-3" />
            <span>Rejected</span>
          </span>
          <span className="text-xl font-bold text-red-300 mt-1 block">{stats.rejected}</span>
          <span className="text-[10px] text-red-500/80">Criteria unmet</span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#141418] border border-akr-gold/30 text-left col-span-2 sm:col-span-1">
          <span className="text-[10px] uppercase font-bold text-akr-gold block flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            <span>Today's Requests</span>
          </span>
          <span className="text-xl font-bold text-white mt-1 block">{stats.todayCount}</span>
          <span className="text-[10px] text-zinc-400">Received today in IST</span>
        </div>
      </div>

      {/* Date-wise & Status Filter Bar (User Explicit Request) */}
      <div className="p-4 rounded-xl bg-[#141417] border border-zinc-800 space-y-3 text-left">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-akr-gold" />
            <span>Date & Timing Filters (IST Timezone)</span>
          </span>
          {datePreset !== 'all' && (
            <button
              onClick={() => {
                setDatePreset('all');
                setCustomDate('');
              }}
              className="text-[11px] text-akr-gold hover:underline"
            >
              Reset to All Dates
            </button>
          )}
        </div>

        {/* Date Presets Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: 'All Dates' },
            { id: 'today', label: `Today (IST: ${todayIST})` },
            { id: 'yesterday', label: 'Yesterday (IST)' },
            { id: 'week', label: 'Last 7 Days' },
            { id: 'month', label: 'This Month (Oct 2026)' },
            { id: 'custom', label: 'Custom Specific Date' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setDatePreset(preset.id)}
              className={`
                px-3 py-1.5 rounded-lg text-xs font-semibold transition-all select-none
                ${datePreset === preset.id
                  ? 'bg-akr-gold text-black shadow-md'
                  : 'bg-[#18181B] text-zinc-300 hover:text-white hover:bg-zinc-800 border border-zinc-700/60'
                }
              `}
            >
              {preset.label}
            </button>
          ))}

          {/* Custom Date Input */}
          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2.5 p-2 rounded-lg bg-[#121215] border border-zinc-700/80">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <span>From:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="bg-[#18181B] border border-zinc-700 text-white rounded-lg px-2 py-1 text-xs outline-none font-mono focus:border-akr-gold"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <span>To:</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="bg-[#18181B] border border-zinc-700 text-white rounded-lg px-2 py-1 text-xs outline-none font-mono focus:border-akr-gold"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <span>Or Day:</span>
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="bg-[#18181B] border border-akr-gold/60 text-white rounded-lg px-2 py-1 text-xs outline-none font-mono"
                />
              </div>
            </div>
          )}
        </div>

        {/* Search, Status & Tier Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-zinc-800/80">
          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Applicant, Phone, PAN, or Ref..."
              className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl pl-9 pr-3 py-2 text-xs outline-none focus:border-akr-gold"
            />
          </div>

          {/* Status Filter */}
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2 text-xs outline-none focus:border-akr-gold appearance-none cursor-pointer"
            >
              <option value="all">All Request Statuses ({requests.length})</option>
              <option value="pending">Pending Review ({stats.pending})</option>
              <option value="approved">Approved & Initiated ({stats.approved})</option>
              <option value="suspended">Suspended Cards ({stats.suspended})</option>
              <option value="rejected">Rejected ({stats.rejected})</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Card Tier Filter */}
          <div className="relative">
            <select
              value={cardTierFilter}
              onChange={(e) => setCardTierFilter(e.target.value)}
              className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2 text-xs outline-none focus:border-akr-gold appearance-none cursor-pointer"
            >
              <option value="all">All Card Tiers</option>
              <option value="gold">AKR Gold Cards</option>
              <option value="platinum">AKR Platinum Cards</option>
              <option value="titanium">AKR Titanium Cards</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Main Table / Requests List */}
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-[#141417] border border-zinc-800 text-zinc-400">
          <CreditCard className="w-10 h-10 mx-auto text-zinc-600 mb-2" />
          <p className="text-sm font-semibold">No card requests found matching criteria.</p>
          <p className="text-xs text-zinc-500 mt-1">
            Try adjusting your date filter or search query.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden lg:block overflow-x-auto rounded-2xl border border-zinc-800 bg-[#121214] shadow-sm">
            <table className="w-full text-left text-xs text-zinc-200">
              <thead className="bg-[#18181B] text-zinc-400 uppercase text-[10px] tracking-wider border-b border-zinc-800 select-none">
                <tr>
                  <th className="py-3 px-4">Ref & Date (IST)</th>
                  <th className="py-3 px-4">Applicant & Contact</th>
                  <th className="py-3 px-4">Card Requested</th>
                  <th className="py-3 px-4">PAN & Aadhaar</th>
                  <th className="py-3 px-4">Uploaded PAN</th>
                  <th className="py-3 px-4">CIBIL Score</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 font-sans">
                {filteredRequests.map((r) => {
                  const isPending = r.status === 'pending';
                  const isApproved = r.status === 'approved';
                  const isSuspended = r.status === 'suspended';
                  const isRejected = r.status === 'rejected';

                  return (
                    <tr key={r.id} className="hover:bg-zinc-800/30 transition-colors">
                      {/* Ref & Date in IST */}
                      <td className="py-3.5 px-4">
                        <span className="font-mono font-bold text-white block">{r.referenceNumber}</span>
                        <span className="text-[11px] text-akr-gold font-mono block mt-0.5">
                          {formatDateTimeIST(r.createdAt)}
                        </span>
                      </td>

                      {/* Applicant & Contact */}
                      <td className="py-3.5 px-4 font-bold text-white">
                        <div className="flex items-center gap-2">
                          {r.profileImage ? (
                            <img
                              src={r.profileImage}
                              alt={r.fullName}
                              className="w-8 h-8 rounded-full object-cover border border-akr-gold/50 flex-shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-akr-gold/15 text-akr-gold font-bold flex items-center justify-center text-xs flex-shrink-0">
                              {r.fullName.charAt(0)}
                            </div>
                          )}
                          <div>
                            <span>{r.fullName}</span>
                            <span className="block text-[11px] font-mono text-zinc-400 font-normal">
                              {r.phone}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Card Requested */}
                      <td className="py-3.5 px-4">
                        <span className="font-semibold text-white block">{r.cardTypeName}</span>
                        {r.monthlyIncome && (
                          <span className="text-[10px] text-zinc-400 block">
                            Income: {formatCurrency(r.monthlyIncome)}/mo
                          </span>
                        )}
                      </td>

                      {/* PAN & Aadhaar */}
                      <td className="py-3.5 px-4 font-mono text-zinc-300">
                        <div>
                          <span className="text-[10px] text-zinc-500 uppercase mr-1">PAN:</span>
                          <strong className="text-white">{r.panNumber}</strong>
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">
                          <span className="text-[10px] text-zinc-500 uppercase mr-1">Aadhaar:</span>
                          <span>{r.aadharNumber}</span>
                        </div>
                      </td>

                      {/* Uploaded PAN Document */}
                      <td className="py-3.5 px-4">
                        {r.panDocName ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDocUrl({
                                  name: r.panDocName || 'PAN_Document',
                                  url: r.panDocData || 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=800&q=80',
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-akr-gold text-[11px] font-medium border border-zinc-700 transition-colors cursor-pointer"
                              title="Click to view uploaded PAN document"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span className="max-w-[110px] truncate">{r.panDocName}</span>
                              <Eye className="w-3 h-3 text-zinc-400" />
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadDocument(r.panDocName || 'PAN_Document', r.panDocData)}
                              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-akr-gold border border-zinc-700 transition-colors cursor-pointer"
                              title="Download attached PAN document"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-zinc-500 text-[11px]">Not Attached</span>
                        )}
                      </td>

                      {/* CIBIL Score Column */}
                      <td className="py-3.5 px-4">
                        {r.cibilScore ? (
                          <button
                            type="button"
                            onClick={() => setCibilViewingRequest(r)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold transition-all cursor-pointer ${r.cibilScore >= 750
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                                : r.cibilScore >= 700
                                  ? 'bg-amber-500/15 border-amber-500/40 text-akr-gold hover:bg-amber-500/25'
                                  : r.cibilScore >= 650
                                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                                    : 'bg-red-500/15 border-red-500/40 text-red-300 hover:bg-red-500/25'
                              }`}
                            title="Click to inspect full CIBIL Credit Report"
                          >
                            <Gauge className="w-3.5 h-3.5" />
                            <span>{r.cibilScore}</span>
                            {r.cibilScoreBand && (
                              <span className="text-[10px] font-normal opacity-80">• {r.cibilScoreBand}</span>
                            )}
                          </button>
                        ) : r.cibilStatus === 'no_record' ? (
                          <button
                            type="button"
                            onClick={() => setCibilViewingRequest(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-[11px] font-medium cursor-pointer"
                            title={r.cibilErrorMessage || 'No Bureau Record Found'}
                          >
                            <AlertCircle className="w-3 h-3" />
                            <span>No Record</span>
                          </button>
                        ) : r.cibilStatus === 'error' ? (
                          <button
                            type="button"
                            onClick={() => setCibilViewingRequest(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-[11px] font-medium cursor-pointer"
                            title={r.cibilErrorMessage || 'CIBIL check error'}
                          >
                            <AlertTriangle className="w-3 h-3" />
                            <span>Retry CIBIL</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCibilViewingRequest(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 text-[11px] font-medium cursor-pointer"
                            title="Open CIBIL Report panel"
                          >
                            <Gauge className="w-3 h-3 text-akr-gold" />
                            <span>Check CIBIL</span>
                          </button>
                        )}
                      </td>

                      {/* Status Badge */}
                      <td className="py-3.5 px-4">
                        {isPending && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold tracking-wider text-amber-300 uppercase bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/30">
                            <Clock className="w-3 h-3" />
                            <span>Pending</span>
                          </span>
                        )}
                        {isApproved && (
                          <div>
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold tracking-wider text-emerald-400 uppercase bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/30">
                              <CheckCircle className="w-3 h-3" />
                              <span>Approved</span>
                            </span>
                            {r.creditLimitApproved ? (
                              <div className="mt-0.5 space-y-0.5">
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-zinc-400 font-mono">
                                    Limit: {formatCurrency(r.creditLimitApproved)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => openEditLimitModal(r)}
                                    className="text-[10px] text-akr-gold hover:text-amber-300 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
                                    title="Edit Card Limit & LTV %"
                                  >
                                    (Edit)
                                  </button>
                                </div>
                                <span className="block text-[10px] text-sky-300 font-mono">
                                  LTV: {normalizeLtvPercent(r.ltvLimitPercent ?? r.itvLimitPercent, 100)}% ({formatCurrency(calculateUsableLtvLimit(r.creditLimitApproved, r.ltvLimitPercent ?? r.itvLimitPercent ?? 100))})
                                </span>
                              </div>
                            ) : null}
                          </div>
                        )}
                        {isSuspended && (
                          <div>
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold tracking-wider text-amber-400 uppercase bg-amber-500/15 px-2.5 py-0.5 rounded-full border border-amber-500/40">
                              <Ban className="w-3 h-3 text-amber-400" />
                              <span>Suspended</span>
                            </span>
                            <div className="mt-0.5 space-y-0.5">
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-zinc-400 font-mono">
                                  Limit: {formatCurrency(r.creditLimitApproved || 50000)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openEditLimitModal(r)}
                                  className="text-[10px] text-akr-gold hover:text-amber-300 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
                                  title="Edit Card Limit & LTV %"
                                >
                                  (Edit)
                                </button>
                              </div>
                              <span className="block text-[10px] text-sky-300 font-mono">
                                LTV: {normalizeLtvPercent(r.ltvLimitPercent ?? r.itvLimitPercent, 100)}% ({formatCurrency(calculateUsableLtvLimit(r.creditLimitApproved || 50000, r.ltvLimitPercent ?? r.itvLimitPercent ?? 100))})
                              </span>
                            </div>
                            <span className="block text-[10px] text-zinc-500 mt-0.5 font-mono">
                              New EMIs blocked
                            </span>
                          </div>
                        )}
                        {isRejected && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold tracking-wider text-red-400 uppercase bg-red-500/10 px-2.5 py-0.5 rounded-full border border-red-500/30">
                            <XCircle className="w-3 h-3" />
                            <span>Rejected</span>
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingRequest(r)}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition-colors flex items-center gap-1"
                            title="View Full Application Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setCibilViewingRequest(r)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/40 text-indigo-300 text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                            title="View Full CRIF Credit Report"
                          >
                            <Gauge className="w-3.5 h-3.5" />
                            <span>CRIF Report</span>
                          </button>

                          {(isApproved || isSuspended) && (
                            <button
                              type="button"
                              onClick={() => openEditLimitModal(r)}
                              className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-akr-gold/40 text-akr-gold hover:text-amber-300 text-xs font-semibold transition-all flex items-center gap-1 shadow-sm cursor-pointer"
                              title="Edit Card Limit & LTV Limit %"
                            >
                              <Sliders className="w-3.5 h-3.5 text-akr-gold" />
                              <span>Edit Limit</span>
                            </button>
                          )}

                          {isApproved && (
                            <button
                              type="button"
                              onClick={() => {
                                setSuspendingRequest(r);
                                setSuspendReason('Customer card temporarily suspended by administration. New EMI plans blocked.');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold transition-all flex items-center gap-1 shadow-sm"
                              title="Suspend Privilege Card (Block New EMIs)"
                            >
                              <Ban className="w-3.5 h-3.5 text-amber-400" />
                              <span>Suspend</span>
                            </button>
                          )}

                          {isSuspended && (
                            <button
                              type="button"
                              onClick={() => openReactivateModal(r)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition-all flex items-center gap-1 shadow-sm"
                              title="Reactivate Privilege Card"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Reactivate</span>
                            </button>
                          )}

                          {isPending && (
                            <>
                              <button
                                type="button"
                                onClick={() => openApproveModal(r, 50000)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1"
                                title="Approve & Initiate Card"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingRequest(r);
                                  setAdminRemarks('Does not meet current credit underwriting guidelines.');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-red-950/60 hover:bg-red-900 text-red-300 text-xs font-semibold border border-red-800/60 transition-colors"
                                title="Reject Application"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Card View */}
          <div className="lg:hidden space-y-3">
            {filteredRequests.map((r) => {
              const isPending = r.status === 'pending';
              const isApproved = r.status === 'approved';
              const isSuspended = r.status === 'suspended';
              const isRejected = r.status === 'rejected';

              return (
                <div
                  key={r.id}
                  className="p-4 rounded-2xl bg-[#141417] border border-zinc-800/80 shadow-card-dark space-y-3 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        {r.profileImage ? (
                          <img
                            src={r.profileImage}
                            alt={r.fullName}
                            className="w-9 h-9 rounded-full object-cover border border-akr-gold/50 flex-shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-akr-gold/15 text-akr-gold font-bold flex items-center justify-center text-xs flex-shrink-0">
                            {r.fullName.charAt(0)}
                          </div>
                        )}
                        <div>
                          <h4 className="text-sm font-bold text-white">{r.fullName}</h4>
                          <span className="text-[10px] font-mono text-zinc-400 block">{r.phone}</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      {isPending && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-amber-300 uppercase bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/30">
                          <Clock className="w-3 h-3" />
                          <span>Pending</span>
                        </span>
                      )}
                      {isApproved && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-emerald-400 uppercase bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/30">
                          <CheckCircle className="w-3 h-3" />
                          <span>Approved</span>
                        </span>
                      )}
                      {isSuspended && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-amber-400 uppercase bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-500/40">
                          <Ban className="w-3 h-3 text-amber-400" />
                          <span>Suspended</span>
                        </span>
                      )}
                      {isRejected && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-red-400 uppercase bg-red-500/10 px-2 py-0.5 rounded-full border border-red-500/30">
                          <XCircle className="w-3 h-3" />
                          <span>Rejected</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Ref & Date Banner */}
                  <div className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-xl bg-[#18181D] border border-zinc-800">
                    <span className="font-mono text-zinc-300 font-semibold">{r.referenceNumber}</span>
                    <span className="text-[10px] text-akr-gold font-mono">{formatDateTimeIST(r.createdAt)}</span>
                  </div>

                  {/* Card & KYC Row */}
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div>
                      <span className="text-[10px] text-zinc-500 uppercase block font-semibold">Card Requested</span>
                      <span className="font-bold text-white text-xs block">{r.cardTypeName}</span>
                      {r.monthlyIncome && (
                        <span className="text-[10px] text-zinc-400">
                          Inc: {formatCurrency(r.monthlyIncome)}/mo
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 uppercase block font-semibold">PAN / Aadhaar</span>
                      <span className="font-mono font-bold text-zinc-200 block">{r.panNumber}</span>
                      <span className="text-[10px] text-zinc-400 font-mono">{r.aadharNumber}</span>
                    </div>
                  </div>

                  {/* PAN Document Button */}
                  {r.panDocName && (
                    <div className="pt-2 border-t border-zinc-800/80 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDocUrl({
                            name: r.panDocName || 'PAN_Document',
                            url: r.panDocData || 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=800&q=80',
                          })
                        }
                        className="flex-1 flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-800 text-akr-gold text-xs font-semibold border border-zinc-700/80"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <FileText className="w-4 h-4 flex-shrink-0" />
                          <span className="truncate">{r.panDocName}</span>
                        </div>
                        <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                          Preview <Eye className="w-3 h-3" />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadDocument(r.panDocName || 'PAN_Document', r.panDocData)}
                        className="p-2.5 rounded-xl bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 hover:text-akr-gold border border-zinc-700/80 transition-colors"
                        title="Download Document"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Actions Row */}
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800/80">
                    <button
                      type="button"
                      onClick={() => setViewingRequest(r)}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Details</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCibilViewingRequest(r)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/40 text-indigo-300 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Gauge className="w-3.5 h-3.5" />
                      <span>{r.cibilScore ? `CIBIL: ${r.cibilScore}` : 'CIBIL'}</span>
                    </button>

                    {(isApproved || isSuspended) && (
                      <button
                        type="button"
                        onClick={() => openEditLimitModal(r)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-akr-gold/40 text-akr-gold text-xs font-semibold flex items-center gap-1 shadow-sm"
                        title="Edit Card Limit & LTV %"
                      >
                        <Sliders className="w-3.5 h-3.5 text-akr-gold" />
                        <span>Limit</span>
                      </button>
                    )}

                    {isApproved && (
                      <button
                        type="button"
                        onClick={() => {
                          setSuspendingRequest(r);
                          setSuspendReason('Customer card temporarily suspended by administration. New EMI plans blocked.');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1"
                      >
                        <Ban className="w-3.5 h-3.5 text-amber-400" />
                        <span>Suspend</span>
                      </button>
                    )}

                    {isSuspended && (
                      <button
                        type="button"
                        onClick={() => openReactivateModal(r)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Reactivate</span>
                      </button>
                    )}

                    {isPending && (
                      <>
                        <button
                          type="button"
                          onClick={() => openApproveModal(r, 50000)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setRejectingRequest(r);
                            setAdminRemarks('Does not meet current credit underwriting guidelines.');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 text-red-300 text-xs font-semibold border border-red-800/60 flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* View Full Application Modal */}
      {viewingRequest && (
        <Modal
          isOpen={!!viewingRequest}
          onClose={() => setViewingRequest(null)}
          title={`Application Details: ${viewingRequest.referenceNumber}`}
          maxWidth="lg"
        >
          <div className="space-y-4 text-left text-xs">
            {/* Top Status & Timestamp Banner */}
            <div className="p-3.5 rounded-xl bg-[#141418] border border-akr-gold/30 flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase text-zinc-500 font-bold block">
                  Application Submission Time (IST)
                </span>
                <span className="font-mono font-bold text-akr-gold text-sm">
                  {formatDateTimeIST(viewingRequest.createdAt)}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-zinc-500 font-bold block mb-1">
                  Current Status
                </span>
                <StatusBadge
                  status={
                    viewingRequest.status === 'approved'
                      ? 'Clear'
                      : viewingRequest.status === 'rejected'
                        ? 'Inactive'
                        : 'Due Soon'
                  }
                  size="sm"
                />
              </div>
            </div>

            {/* Applicant Profile Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-[#18181D] border border-zinc-800">
              <div className="sm:col-span-2 flex items-center gap-3 pb-2 border-b border-zinc-800/80">
                {viewingRequest.profileImage ? (
                  <img
                    src={viewingRequest.profileImage}
                    alt={viewingRequest.fullName}
                    className="w-12 h-12 rounded-full object-cover border-2 border-akr-gold/60 flex-shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-akr-gold/15 text-akr-gold font-bold flex items-center justify-center text-sm flex-shrink-0">
                    {viewingRequest.fullName.charAt(0)}
                  </div>
                )}
                <div>
                  <span className="text-[10px] uppercase text-zinc-500 font-bold block">Applicant Full Name</span>
                  <span className="font-bold text-white text-sm">{viewingRequest.fullName}</span>
                  {viewingRequest.dateOfBirth && (
                    <span className="block text-[11px] font-mono text-zinc-400 mt-0.5">
                      DOB: {viewingRequest.dateOfBirth}
                    </span>
                  )}
                </div>
              </div>
              <div>
                <span className="text-[10px] uppercase text-zinc-500 font-bold block">Contact Mobile</span>
                <span className="font-mono font-semibold text-white">{viewingRequest.phone}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-zinc-500 font-bold block">Email Address</span>
                <span className="text-zinc-300">{viewingRequest.email || 'Not provided'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-zinc-500 font-bold block">Monthly Net Income</span>
                <span className="font-bold text-akr-gold">
                  {viewingRequest.monthlyIncome ? formatCurrency(viewingRequest.monthlyIncome) : 'Not specified'}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-[10px] uppercase text-zinc-500 font-bold block">Communication / Delivery Address</span>
                <span className="text-zinc-200">{viewingRequest.address}</span>
              </div>
            </div>

            {/* Government Identifiers Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-[#18181D] border border-zinc-800">
              <div>
                <span className="text-[10px] uppercase text-zinc-500 font-bold block">PAN Card Number</span>
                <span className="font-mono font-bold text-white text-sm tracking-wider">{viewingRequest.panNumber}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-zinc-500 font-bold block">Aadhaar Number</span>
                <span className="font-mono font-bold text-white text-sm tracking-wider">{viewingRequest.aadharNumber}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-[10px] uppercase text-zinc-500 font-bold block mb-1">Attached PAN Document</span>
                {viewingRequest.panDocName ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-[#101012] border border-zinc-700">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                      <span className="font-mono text-white text-xs truncate">{viewingRequest.panDocName}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDocUrl({
                            name: viewingRequest.panDocName || 'PAN',
                            url: viewingRequest.panDocData || '',
                          })
                        }
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-akr-gold text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadDocument(viewingRequest.panDocName || 'PAN_Document', viewingRequest.panDocData)}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer border border-zinc-700"
                        title="Download attached PAN document"
                      >
                        <Download className="w-3 h-3 text-akr-gold" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <span className="text-zinc-500">No document attached</span>
                )}
              </div>
            </div>

            {/* CIBIL & Mobile OTP Verification Summary Strip */}
            <div className="p-3.5 rounded-xl bg-[#18181D] border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] uppercase text-zinc-500 font-bold block">
                  CRIF High Mark Credit Assessment
                </span>
                {viewingRequest.cibilScore ? (
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-lg font-serif font-extrabold text-white">
                      {viewingRequest.cibilScore} / 900
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/40 text-indigo-300">
                      {viewingRequest.cibilScoreBand || 'Checked'}
                    </span>
                    <span className="text-[10px] text-emerald-400 font-semibold">
                      ✓ Consent Recorded
                    </span>
                  </div>
                ) : (
                  <span className="text-zinc-400 text-xs block mt-1">
                    No CIBIL report generated for this application yet.
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  const r = viewingRequest;
                  setViewingRequest(null);
                  setCibilViewingRequest(r);
                }}
                className="px-3.5 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Gauge className="w-4 h-4" />
                <span>{viewingRequest.cibilReport ? 'Open Full CIBIL Report' : 'Generate CIBIL Report'}</span>
              </button>
            </div>

            {/* Admin Remarks / Decision History */}
            {viewingRequest.adminRemarks && (
              <div className="p-3.5 rounded-xl bg-[#141418] border border-zinc-800">
                <span className="text-[10px] uppercase text-zinc-500 font-bold block mb-1">Admin Audit Remarks</span>
                <p className="text-zinc-300 italic">{viewingRequest.adminRemarks}</p>
                {viewingRequest.creditLimitApproved && (
                  <p className="text-akr-gold font-bold mt-1">
                    Approved Card Limit: {formatCurrency(viewingRequest.creditLimitApproved)} • LTV Limit:{' '}
                    {normalizeLtvPercent(viewingRequest.ltvLimitPercent ?? viewingRequest.itvLimitPercent, 100)}% (Max Usable:{' '}
                    {formatCurrency(
                      calculateUsableLtvLimit(viewingRequest.creditLimitApproved, viewingRequest.ltvLimitPercent ?? viewingRequest.itvLimitPercent ?? 100)
                    )}
                    )
                  </p>
                )}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setViewingRequest(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold"
              >
                Close
              </button>

              {viewingRequest.status === 'pending' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const r = viewingRequest;
                      setViewingRequest(null);
                      openApproveModal(r, 50000);
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>Approve & Initiate Card</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Approve & Initiate Card Modal */}
      {approvingRequest && (
        <Modal
          isOpen={!!approvingRequest}
          onClose={() => setApprovingRequest(null)}
          title={`Approve Card: ${approvingRequest.cardTypeName}`}
          maxWidth="md"
        >
          <div className="space-y-4 text-left text-xs">
            <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-600/50 text-emerald-200">
              <h4 className="font-bold text-white text-sm">Initiate Card for {approvingRequest.fullName}</h4>
              <p className="text-[11px] text-zinc-300 mt-0.5">
                Ref: {approvingRequest.referenceNumber} • PAN: {approvingRequest.panNumber}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-zinc-400 uppercase">
                  Approved Credit Limit (₹) *
                </label>
                <span className="text-[10px] text-akr-gold font-bold">Quick Presets</span>
              </div>

              {/* Quick Limit Preset Chips */}
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[20000, 30000, 40000, 50000, 100000].map((presetAmt) => (
                  <button
                    key={presetAmt}
                    type="button"
                    onClick={() => setCreditLimit(presetAmt)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${creditLimit === presetAmt
                        ? 'bg-akr-gold text-black shadow-sm'
                        : 'bg-[#18181B] border border-zinc-700 text-zinc-300 hover:border-akr-gold'
                      }`}
                  >
                    ₹{presetAmt.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>

              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={creditLimit ? String(creditLimit) : ''}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^0-9]/g, '');
                  setCreditLimit(digits ? Number(digits) : 0);
                }}
                placeholder="50000"
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold font-mono font-bold"
              />
              <span className="text-[10px] text-zinc-500 mt-0.5 block">
                Assign a limit between ₹20,000 and ₹1,00,000 based on applicant profile.
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-zinc-400 uppercase">
                  LTV Limit (% Purchase Cap) *
                </label>
                <span className="text-[10px] text-sky-400 font-bold">
                  Usable: {formatCurrency(calculateUsableLtvLimit(creditLimit, approveLtvPercent))}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 mb-2">
                {[25, 50, 60, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setApproveLtvPercent(pct)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                      approveLtvPercent === pct
                        ? 'bg-sky-400 text-black shadow-sm'
                        : 'bg-[#18181B] border border-zinc-700 text-zinc-300 hover:border-sky-400'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>

              <div className="relative">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={approveLtvPercent}
                  onChange={(e) => setApproveLtvPercent(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl pl-3 pr-8 py-2.5 text-xs outline-none focus:border-sky-400 font-mono font-bold"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sky-400 font-bold text-xs">%</span>
              </div>

              <div className="mt-2 p-2.5 rounded-xl bg-sky-950/30 border border-sky-500/30 text-[11px] text-sky-200 flex items-center justify-between">
                <span>Customer Purchase Cap ({approveLtvPercent}% of Card Limit):</span>
                <strong className="font-mono text-sky-300 text-xs">
                  {formatCurrency(calculateUsableLtvLimit(creditLimit, approveLtvPercent))}
                </strong>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Admin Approval Notes / Remarks
              </label>
              <textarea
                value={adminRemarks}
                onChange={(e) => setAdminRemarks(e.target.value)}
                rows={2}
                placeholder="KYC verified via PAN & Aadhaar. Approved for dispatch."
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl p-2.5 text-xs outline-none focus:border-akr-gold resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setApprovingRequest(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 font-semibold"
              >
                Cancel
              </button>
              <GoldButton onClick={handleApprove} isLoading={isProcessing}>
                Confirm Approval & Dispatch
              </GoldButton>
            </div>
          </div>
        </Modal>
      )}

      {/* Reject Modal */}
      {rejectingRequest && (
        <Modal
          isOpen={!!rejectingRequest}
          onClose={() => setRejectingRequest(null)}
          title={`Reject Card Request: ${rejectingRequest.referenceNumber}`}
          maxWidth="md"
        >
          <div className="space-y-4 text-left text-xs">
            <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-700/50 text-red-200">
              <h4 className="font-bold text-white text-sm">Reject Application for {rejectingRequest.fullName}</h4>
              <p className="text-[11px] text-zinc-300 mt-0.5">
                The applicant will be notified of the decision.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Rejection Reason *
              </label>
              <textarea
                value={adminRemarks}
                onChange={(e) => setAdminRemarks(e.target.value)}
                rows={3}
                placeholder="e.g. Incomplete KYC documentation or insufficient credit history."
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl p-2.5 text-xs outline-none focus:border-akr-gold resize-none"
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setRejectingRequest(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={isProcessing || !adminRemarks.trim()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold transition-colors disabled:opacity-50"
              >
                {isProcessing ? 'Processing...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Suspend Card Modal */}
      {suspendingRequest && (
        <Modal
          isOpen={!!suspendingRequest}
          onClose={() => setSuspendingRequest(null)}
          title={`Suspend Privilege Card: ${suspendingRequest.referenceNumber}`}
          maxWidth="md"
        >
          <div className="space-y-4 text-left text-xs">
            <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-600/50 text-amber-200 space-y-1">
              <div className="flex items-center gap-2">
                <Ban className="w-4 h-4 text-amber-400" />
                <h4 className="font-bold text-white text-sm">
                  Suspend Privilege Card for {suspendingRequest.fullName}
                </h4>
              </div>
              <p className="text-[11px] text-zinc-300">
                Contact: <span className="font-mono text-white">{suspendingRequest.phone}</span> • Card: <span className="text-akr-gold font-semibold">{suspendingRequest.cardTypeName}</span>
              </p>
              <div className="p-2.5 rounded-lg bg-black/40 border border-amber-500/30 text-amber-300 text-[11px] mt-2 leading-relaxed">
                <strong>Enforcement Effect:</strong> Suspending this card immediately locks the customer's credit facility. The customer <strong>CANNOT</strong> be assigned any new EMI plans in the admin panel until the card is reactivated. Existing dues remain recorded.
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Reason for Suspension *
              </label>
              <textarea
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                rows={3}
                placeholder="e.g. Delinquent overdue payments, customer request, or administrative security hold."
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl p-2.5 text-xs outline-none focus:border-amber-500 resize-none"
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setSuspendingRequest(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 font-semibold cursor-pointer hover:bg-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSuspend}
                disabled={isProcessing}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-black font-bold transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>{isProcessing ? 'Suspending...' : 'Confirm Suspend Card'}</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Reactivate Card Modal */}
      {reactivatingRequest && (
        <Modal
          isOpen={!!reactivatingRequest}
          onClose={() => setReactivatingRequest(null)}
          title={`Reactivate Privilege Card: ${reactivatingRequest.referenceNumber}`}
          maxWidth="md"
        >
          <div className="space-y-4 text-left text-xs">
            <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-600/50 text-emerald-200 space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <h4 className="font-bold text-white text-sm">
                  Reactivate Privilege Card for {reactivatingRequest.fullName}
                </h4>
              </div>
              <p className="text-[11px] text-zinc-300">
                Contact: <span className="font-mono text-white">{reactivatingRequest.phone}</span> • Card: <span className="text-akr-gold font-semibold">{reactivatingRequest.cardTypeName}</span>
              </p>
              <p className="text-[11px] text-emerald-300/90 pt-1">
                Reactivating this card will restore borrowing privileges and allow new EMI plans to be assigned immediately.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Approved Credit Limit (₹)
              </label>
              <input
                type="number"
                value={reactivateLimit}
                onChange={(e) => setReactivateLimit(Number(e.target.value))}
                placeholder="50000"
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold font-mono font-bold"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-zinc-400 uppercase">
                  LTV Limit (% Purchase Cap)
                </label>
                <span className="text-[10px] text-sky-400 font-bold">
                  Usable: {formatCurrency(calculateUsableLtvLimit(reactivateLimit, reactivateLtvPercent))}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[25, 50, 60, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setReactivateLtvPercent(pct)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                      reactivateLtvPercent === pct
                        ? 'bg-sky-400 text-black shadow-sm'
                        : 'bg-[#18181B] border border-zinc-700 text-zinc-300 hover:border-sky-400'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={reactivateLtvPercent}
                  onChange={(e) => setReactivateLtvPercent(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl pl-3 pr-8 py-2.5 text-xs outline-none focus:border-sky-400 font-mono font-bold"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sky-400 font-bold text-xs">%</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Reactivation Remarks
              </label>
              <textarea
                value={reactivateRemarks}
                onChange={(e) => setReactivateRemarks(e.target.value)}
                rows={2}
                placeholder="e.g. Account cleared and verified. Credit line restored."
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl p-2.5 text-xs outline-none focus:border-akr-gold resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setReactivatingRequest(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 font-semibold cursor-pointer hover:bg-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReactivate}
                disabled={isProcessing}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isProcessing ? 'Reactivating...' : 'Confirm Reactivate Card'}</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Dynamic Edit Card Limit Modal with Active Debt Detection & Limit Reduction Guard */}
      {editingLimitRequest && (() => {
        // Find matching consumer & active plans
        const targetConsumer = consumers.find(
          (c) =>
            (editingLimitRequest.consumerId && c.id === editingLimitRequest.consumerId) ||
            c.mobile === editingLimitRequest.phone ||
            (editingLimitRequest.email && c.email?.toLowerCase() === editingLimitRequest.email.toLowerCase())
        );

        const consumerId = targetConsumer?.id || editingLimitRequest.consumerId;
        const consumerActivePlans = duesPlans.filter(
          (p) => p.consumerId === consumerId && p.status === 'active'
        );

        const totalOutstanding = consumerActivePlans.length > 0
          ? consumerActivePlans.reduce((sum, p) => sum + (p.outstandingAmount || 0), 0)
          : (targetConsumer?.totalOutstanding ?? editingLimitRequest.consumerOutstanding ?? 0);

        const activePlansCount = consumerActivePlans.length > 0
          ? consumerActivePlans.length
          : (targetConsumer?.activePlansCount ?? editingLimitRequest.activePlansCount ?? 0);

        const currentLimit = editingLimitRequest.creditLimitApproved || targetConsumer?.creditLimit || 50000;
        const currentLtvPercent = normalizeLtvPercent(
          editingLimitRequest.ltvLimitPercent ?? editingLimitRequest.itvLimitPercent ?? targetConsumer?.ltvLimitPercent ?? targetConsumer?.itvLimitPercent,
          100
        );
        const normalizedEditLtv = normalizeLtvPercent(editLtvPercent, currentLtvPercent);
        const currentUsableLimit = calculateUsableLtvLimit(currentLimit, currentLtvPercent);
        const newUsableLimit = calculateUsableLtvLimit(editLimitValue, normalizedEditLtv);

        const delta = editLimitValue - currentLimit;
        const usableDelta = newUsableLimit - currentUsableLimit;
        const isReducing = usableDelta < 0;
        const isBelowOutstanding = totalOutstanding > 0 && newUsableLimit < totalOutstanding;
        const minAllowedLimit = totalOutstanding > 0 ? Math.ceil((totalOutstanding * 100) / normalizedEditLtv) : 0;
        const maxReducibleAmount = Math.max(0, currentUsableLimit - totalOutstanding);
        const remainingCapacityAfterReduction = Math.max(0, newUsableLimit - totalOutstanding);

        return (
          <Modal
            isOpen={!!editingLimitRequest}
            onClose={() => setEditingLimitRequest(null)}
            title={`Edit Card Limit & LTV %: ${editingLimitRequest.fullName}`}
            maxWidth="md"
          >
            <div className="space-y-4 text-left text-xs">
              {/* Customer Details Banner */}
              <div className="p-3.5 rounded-xl bg-[#141418] border border-akr-gold/30 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-akr-gold font-bold text-xs">
                    {editingLimitRequest.referenceNumber}
                  </span>
                  <span className="text-[10px] uppercase font-bold text-zinc-300 bg-zinc-800 px-2 py-0.5 rounded border border-zinc-700">
                    {editingLimitRequest.cardTypeName}
                  </span>
                </div>
                <h4 className="font-bold text-white text-sm">{editingLimitRequest.fullName}</h4>
                <p className="text-[11px] text-zinc-400">
                  Contact: <span className="font-mono text-zinc-200">{editingLimitRequest.phone}</span> • Card Limit:{' '}
                  <strong className="text-white font-mono">
                    ₹{currentLimit.toLocaleString('en-IN')}
                  </strong>{' '}
                  • LTV:{' '}
                  <strong className="text-sky-300 font-mono">
                    {currentLtvPercent}% (₹{currentUsableLimit.toLocaleString('en-IN')})
                  </strong>
                </p>
              </div>

              {/* Debt Utilization & Minimum Limit Card */}
              <div className="p-3 rounded-xl bg-[#18181D] border border-zinc-800 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-400 font-semibold uppercase tracking-wider flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-akr-gold" />
                    <span>LTV Usable Cap & Active Debt to be Paid</span>
                  </span>
                  {totalOutstanding > 0 ? (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                      {activePlansCount} Active EMI Plan{activePlansCount === 1 ? '' : 's'}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                      0 Active Dues
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-zinc-900 border border-sky-500/30">
                    <span className="text-[10px] text-sky-400 uppercase block font-semibold">
                      New LTV Cap
                    </span>
                    <span className="font-mono font-bold text-white text-xs block mt-0.5">
                      ₹{newUsableLimit.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[9px] text-zinc-400 font-mono">
                      ({normalizedEditLtv}% of ₹{(editLimitValue / 1000).toFixed(0)}k)
                    </span>
                  </div>

                  <div className="p-2 rounded-lg bg-zinc-900 border border-amber-500/40">
                    <span className="text-[10px] text-amber-400 uppercase block font-semibold">
                      Still Must Pay
                    </span>
                    <span className="font-mono font-bold text-amber-300 text-xs block mt-0.5">
                      ₹{totalOutstanding.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                    <span className="text-[10px] text-zinc-500 uppercase block font-semibold">
                      Usable Headroom
                    </span>
                    <span className={`font-mono font-bold text-xs block mt-0.5 ${isBelowOutstanding ? 'text-red-400' : 'text-emerald-400'}`}>
                      ₹{remainingCapacityAfterReduction.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[9px] text-zinc-500 font-mono">
                      Max Drop: ₹{maxReducibleAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                {totalOutstanding > 0 && (
                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-zinc-800/80">
                    <span className="text-zinc-400 font-medium">
                      Min Card Limit at {normalizedEditLtv}% LTV:
                    </span>
                    <span className="font-mono font-bold text-akr-gold">
                      ₹{minAllowedLimit.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
              </div>

              {/* Dynamic Detection Alert / Awareness Banners */}
              {isBelowOutstanding ? (
                <div className="p-3.5 rounded-xl bg-red-950/50 border border-red-500/80 text-red-200 space-y-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 animate-bounce" />
                    <span className="font-extrabold text-sm text-red-300">
                      CANNOT REDUCE USABLE LTV CAP BELOW ACTIVE DEBT!
                    </span>
                  </div>
                  <p className="text-xs text-red-200/90 leading-relaxed">
                    New usable cap is <strong className="text-white font-mono">₹{newUsableLimit.toLocaleString('en-IN')}</strong> ({normalizedEditLtv}% of ₹{editLimitValue.toLocaleString('en-IN')}), which is lower than customer's active EMI debt of <strong className="text-white font-mono font-bold">₹{totalOutstanding.toLocaleString('en-IN')}</strong>.
                  </p>
                  <p className="text-[11px] text-red-300 font-semibold">
                    Increase Card Limit to at least <strong className="text-white font-mono">₹{minAllowedLimit.toLocaleString('en-IN')}</strong> or raise the LTV %.
                  </p>
                  <div className="pt-1 flex items-center justify-between">
                    <span className="text-[10px] text-zinc-400">Quick Fix:</span>
                    <button
                      type="button"
                      onClick={() => setEditLimitValue(minAllowedLimit)}
                      className="px-2.5 py-1 rounded-lg bg-red-800 hover:bg-red-700 text-white font-bold text-[11px] font-mono cursor-pointer transition-colors shadow-sm active:scale-95"
                    >
                      Set Card Limit to ₹{minAllowedLimit.toLocaleString('en-IN')}
                    </button>
                  </div>
                </div>
              ) : isReducing ? (
                <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/60 text-amber-200 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-amber-400 flex-shrink-0" />
                    <span className="font-bold text-xs text-amber-300">
                      USABLE LTV CAP REDUCTION (-₹{Math.abs(usableDelta).toLocaleString('en-IN')})
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">
                    Usable cap changes from <span className="font-mono text-zinc-200">₹{currentUsableLimit.toLocaleString('en-IN')}</span> to <strong className="font-mono text-white">₹{newUsableLimit.toLocaleString('en-IN')}</strong>. Customer owes <span className="font-mono text-amber-300 font-semibold">₹{totalOutstanding.toLocaleString('en-IN')}</span>.
                  </p>
                  <p className="text-[11px] text-emerald-400 font-medium">
                    ✓ Safe reduction: Remaining usable headroom is <span className="font-mono font-bold">₹{remainingCapacityAfterReduction.toLocaleString('en-IN')}</span>.
                  </p>
                </div>
              ) : usableDelta > 0 ? (
                <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-emerald-300 text-[11px] flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span>
                    Usable LTV cap increases by +₹{usableDelta.toLocaleString('en-IN')} to ₹{newUsableLimit.toLocaleString('en-IN')} ({normalizedEditLtv}% of ₹{editLimitValue.toLocaleString('en-IN')}).
                  </span>
                </div>
              ) : null}

              {/* Dynamic LTV Limit (%) Selector */}
              <div className="p-3 rounded-xl bg-[#141418] border border-sky-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-sky-300 uppercase">
                    LTV Limit (% Purchase Cap) *
                  </label>
                  <span className="text-[11px] font-mono text-sky-400 font-bold">
                    {normalizedEditLtv}% = ₹{newUsableLimit.toLocaleString('en-IN')} Usable
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[25, 40, 50, 60, 75, 100].map((pct) => {
                    const wouldUsable = calculateUsableLtvLimit(editLimitValue, pct);
                    const isBlocked = totalOutstanding > 0 && wouldUsable < totalOutstanding;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => !isBlocked && setEditLtvPercent(pct)}
                        disabled={isBlocked}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-all border ${
                          normalizedEditLtv === pct
                            ? 'bg-sky-400 text-black border-sky-400 shadow-sm'
                            : isBlocked
                              ? 'bg-zinc-900 text-zinc-600 border-zinc-800 cursor-not-allowed line-through opacity-50'
                              : 'bg-[#18181B] border-zinc-700 text-zinc-300 hover:border-sky-400 cursor-pointer'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={editLtvPercent}
                    onChange={(e) => setEditLtvPercent(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
                    className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl pl-3 pr-8 py-2 text-xs outline-none focus:border-sky-400 font-mono font-bold"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sky-400 font-bold text-xs">%</span>
                </div>
              </div>

              {/* Dynamic Credit Limit Value Input & Live Comparison */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-zinc-400 uppercase">
                    New Credit Limit (₹) *
                  </label>
                  {(() => {
                    if (delta > 0) {
                      const pct = Math.round((delta / currentLimit) * 100);
                      return (
                        <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1 font-mono">
                          ▲ +₹{delta.toLocaleString('en-IN')} (+{pct}%) Limit Increase
                        </span>
                      );
                    } else if (delta < 0) {
                      const pct = Math.round((Math.abs(delta) / currentLimit) * 100);
                      return (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 font-mono border ${isBelowOutstanding
                            ? 'text-red-400 bg-red-500/15 border-red-500/40'
                            : 'text-amber-400 bg-amber-500/15 border-amber-500/30'
                          }`}>
                          ▼ -₹{Math.abs(delta).toLocaleString('en-IN')} (-{pct}%) Limit Decrease
                        </span>
                      );
                    }
                    return (
                      <span className="text-[10px] text-zinc-500 font-mono">
                        No Change
                      </span>
                    );
                  })()}
                </div>

                <div className="relative">
                  <IndianRupee className="w-4 h-4 text-akr-gold absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    value={editLimitValue}
                    onChange={(e) => setEditLimitValue(Math.max(1000, Number(e.target.value) || 0))}
                    min={minAllowedLimit || 1000}
                    step={1000}
                    className={`w-full bg-[#18181B] border rounded-xl pl-9 pr-3 py-2.5 text-sm outline-none font-mono font-bold transition-colors ${isBelowOutstanding
                        ? 'border-red-500 text-red-300 focus:border-red-400'
                        : 'border-zinc-700 text-white focus:border-akr-gold'
                      }`}
                    placeholder="50000"
                    required
                  />
                </div>
                {isBelowOutstanding && (
                  <span className="block text-[11px] text-red-400 mt-1 font-semibold">
                    * Limit cannot be lower than ₹{minAllowedLimit.toLocaleString('en-IN')} (Customer's active EMI debt).
                  </span>
                )}
              </div>

              {/* Quick Adjustments */}
              <div>
                <span className="block text-[10px] text-zinc-500 uppercase font-semibold mb-1.5">
                  Quick Adjustments (Increase / Decrease Dynamically)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Decrements */}
                  {[25000, 10000, 5000].map((amt) => {
                    const wouldBe = editLimitValue - amt;
                    const wouldUsable = calculateUsableLtvLimit(wouldBe, normalizedEditLtv);
                    const isBlocked = wouldBe < 1000 || (totalOutstanding > 0 && wouldUsable < totalOutstanding);
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          if (!isBlocked) {
                            setEditLimitValue(wouldBe);
                          }
                        }}
                        disabled={isBlocked}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition-all border ${isBlocked
                            ? 'bg-zinc-900 text-zinc-600 border-zinc-800 cursor-not-allowed opacity-50 line-through'
                            : 'bg-red-950/40 hover:bg-red-900/60 border border-red-800/50 text-red-300 cursor-pointer'
                          }`}
                        title={
                          isBlocked
                            ? `Cannot reduce below active debt of ₹${totalOutstanding.toLocaleString('en-IN')}`
                            : `Decrease by ₹${amt.toLocaleString('en-IN')}`
                        }
                      >
                        -₹{amt.toLocaleString('en-IN')}
                      </button>
                    );
                  })}

                  {/* Increments */}
                  <button
                    type="button"
                    onClick={() => setEditLimitValue((v) => v + 5000)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/50 text-emerald-300 text-[11px] font-mono font-semibold transition-colors cursor-pointer"
                  >
                    +₹5,000
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditLimitValue((v) => v + 10000)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/50 text-emerald-300 text-[11px] font-mono font-semibold transition-colors cursor-pointer"
                  >
                    +₹10,000
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditLimitValue((v) => v + 25000)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/50 text-emerald-300 text-[11px] font-mono font-semibold transition-colors cursor-pointer"
                  >
                    +₹25,000
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditLimitValue((v) => v + 50000)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/50 text-emerald-300 text-[11px] font-mono font-semibold transition-colors cursor-pointer"
                  >
                    +₹50,000
                  </button>
                </div>
              </div>

              {/* Standard Limit Presets */}
              <div>
                <span className="block text-[10px] text-zinc-500 uppercase font-semibold mb-1.5">
                  Standard Limit Presets
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {[25000, 50000, 75000, 100000, 150000, 200000].map((preset) => {
                    const presetUsable = calculateUsableLtvLimit(preset, normalizedEditLtv);
                    const isBelow = totalOutstanding > 0 && presetUsable < totalOutstanding;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          if (!isBelow) {
                            setEditLimitValue(preset);
                          }
                        }}
                        disabled={isBelow}
                        className={`py-1 px-2 rounded-lg text-[11px] font-mono font-bold transition-all border flex items-center justify-center gap-1 ${editLimitValue === preset
                            ? 'bg-akr-gold text-black border-akr-gold shadow-sm'
                            : isBelow
                              ? 'bg-zinc-900/60 text-zinc-600 border-zinc-800/80 cursor-not-allowed line-through opacity-50'
                              : 'bg-zinc-800/80 text-zinc-300 border-zinc-700/80 hover:bg-zinc-700 cursor-pointer'
                          }`}
                        title={
                          isBelow
                            ? `Locked: Below customer debt of ₹${totalOutstanding.toLocaleString('en-IN')}`
                            : `Set limit to ₹${(preset / 1000).toFixed(0)}k`
                        }
                      >
                        {isBelow && <Lock className="w-2.5 h-2.5 text-zinc-600" />}
                        <span>₹{(preset / 1000).toFixed(0)}k</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Audit Remarks */}
              <div>
                <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                  Admin Audit Remarks (Optional)
                </label>
                <textarea
                  value={editLimitRemarks}
                  onChange={(e) => setEditLimitRemarks(e.target.value)}
                  rows={2}
                  placeholder="e.g. Card limit updated based on customer request and verified repayment track record."
                  className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl p-2.5 text-xs outline-none focus:border-akr-gold resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setEditingLimitRequest(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 font-semibold cursor-pointer hover:bg-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveCardLimit}
                  disabled={isProcessing || isBelowOutstanding}
                  className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 shadow-md ${isBelowOutstanding
                      ? 'bg-zinc-800 text-zinc-500 border border-zinc-700 cursor-not-allowed opacity-60'
                      : 'bg-akr-gold hover:bg-amber-400 text-black cursor-pointer active:scale-95'
                    }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>
                    {isProcessing
                      ? 'Saving Limit...'
                      : isBelowOutstanding
                        ? `Cannot Reduce Below Debt (₹${minAllowedLimit.toLocaleString('en-IN')})`
                        : 'Save & Update Limit'}
                  </span>
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {/* Full CRIF Credit Report Viewer Modal */}
      {cibilViewingRequest && (
        <Modal
          isOpen={!!cibilViewingRequest}
          onClose={() => setCibilViewingRequest(null)}
          title={`CRIF Credit Report: ${cibilViewingRequest.fullName}`}
          maxWidth="2xl"
        >
          {(() => {
            const report = cibilViewingRequest.cibilReport;
            const score = report?.score ?? cibilViewingRequest.cibilScore ?? 0;
            const band = report?.scoreBand ?? cibilViewingRequest.cibilScoreBand ?? 'Not Generated';
            const mode = report?.mode ?? cibilViewingRequest.cibilMode ?? 'test';
            const isPendingReq = cibilViewingRequest.status === 'pending';

            const scoreColorClass =
              score >= 750
                ? 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10'
                : score >= 700
                  ? 'text-akr-gold border-amber-500/40 bg-amber-500/10'
                  : score >= 650
                    ? 'text-amber-300 border-amber-500/30 bg-amber-500/10'
                    : 'text-red-400 border-red-500/40 bg-red-500/10';

            const scorePct = Math.max(0, Math.min(100, ((score - 300) / 600) * 100));
            const totalMonthlyEmi = (report?.tradelines || []).reduce((sum, t) => sum + (t.emiAmount || 0), 0);
            const declaredIncome = cibilViewingRequest.monthlyIncome || 0;
            const foirPct = declaredIncome > 0 ? Math.round((totalMonthlyEmi / declaredIncome) * 100) : null;
            const totalOverdue = report?.summary?.totalOverdueAmount || 0;
            const isHighRisk = score > 0 && (score < 650 || totalOverdue > 0);
            const isLowRisk = score >= 730 && totalOverdue === 0 && (foirPct === null || foirPct <= 45);
            const suggestedLimit =
              score >= 750 && totalOverdue === 0
                ? 150000
                : score >= 700 && totalOverdue === 0
                  ? 100000
                  : score >= 650
                    ? 50000
                    : 25000;

            return (
              <div className="space-y-4 text-left text-xs">
                {/* Top Identity, PDF Actions & Refresh Bar */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#18181D] border border-zinc-800">
                  <div className="flex items-center gap-3">
                    {cibilViewingRequest.profileImage ? (
                      <img
                        src={cibilViewingRequest.profileImage}
                        alt={cibilViewingRequest.fullName}
                        className="w-11 h-11 rounded-full object-cover border-2 border-akr-gold/60 flex-shrink-0"
                      />
                    ) : null}
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white text-sm">{cibilViewingRequest.fullName}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-500/15 border border-indigo-500/40 text-indigo-300">
                          {report?.provider || 'Satmat CRIF High Mark'} • {mode === 'live' ? 'Live' : 'Test Case'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                          ✓ Consent Recorded
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-zinc-400">
                        PAN: <strong className="text-zinc-200">{cibilViewingRequest.panNumber}</strong> • Mobile:{' '}
                        <strong className="text-zinc-200">{cibilViewingRequest.phone}</strong>
                        {cibilViewingRequest.dateOfBirth ? ` • DOB: ${cibilViewingRequest.dateOfBirth}` : ''} • Ref:{' '}
                        <strong className="text-akr-gold">{cibilViewingRequest.referenceNumber}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {report && (
                      <>
                        <button
                          type="button"
                          onClick={() => openCibilReportPdf(cibilViewingRequest, report)}
                          className="px-3 py-2 rounded-xl bg-akr-gold hover:bg-amber-400 text-black font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                          title="Open formatted Credit report in PDF viewer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open in PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadCibilReportPdf(cibilViewingRequest, report)}
                          className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-akr-gold/40 text-akr-gold font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          title="Download Credit report as PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PDF</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleGenerateCibilReport(cibilViewingRequest)}
                      disabled={isGeneratingCibil}
                      className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      title="Refresh CRIF High Mark report (₹18/hit)"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-akr-gold ${isGeneratingCibil ? 'animate-spin' : ''}`} />
                      <span>{isGeneratingCibil ? 'Fetching...' : 'Refresh CRIF (₹18)'}</span>
                    </button>
                  </div>
                </div>

                {!report ? (
                  <div className="p-6 rounded-xl bg-[#141418] border border-zinc-800 text-center space-y-3">
                    <Gauge className="w-10 h-10 text-akr-gold mx-auto opacity-80" />
                    <div>
                      <h4 className="text-sm font-bold text-white">
                        {cibilViewingRequest.cibilStatus === 'no_record'
                          ? 'No Bureau Record Found (New-to-Credit / Mismatch)'
                          : cibilViewingRequest.cibilStatus === 'error'
                            ? 'Credit Report Fetch Failed'
                            : 'No CRIF Credit Report Generated Yet'}
                      </h4>
                      <p className="text-xs text-zinc-400 mt-1 max-w-md mx-auto">
                        {cibilViewingRequest.cibilErrorMessage
                          ? cibilViewingRequest.cibilErrorMessage
                          : 'Click below to pull a live CRIF High Mark credit report (₹18/hit).'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleGenerateCibilReport(cibilViewingRequest)}
                        disabled={isGeneratingCibil}
                        className="px-4 py-2 rounded-xl bg-akr-gold text-black font-bold text-xs hover:bg-akr-gold-light cursor-pointer disabled:opacity-50"
                      >
                        {isGeneratingCibil ? 'Fetching Report...' : 'Pull CRIF Report (₹18)'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* High Risk Overdue Warning Banner */}
                    {isHighRisk && (
                      <div className="p-3 rounded-xl bg-red-950/50 border border-red-600/50 flex items-start gap-2.5 text-red-200">
                        <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                        <div>
                          <strong className="text-xs font-bold text-red-300 block">
                            Underwriting Risk Flag Detected
                          </strong>
                          <span className="text-[11px] text-red-200/90">
                            {totalOverdue > 0
                              ? `Applicant currently carries ${formatCurrency(totalOverdue)} in past-due bureau obligations (${report.summary?.overdueAccountsCount || 1} overdue account(s)). `
                              : ''}
                            {score < 650 ? `CIBIL score (${score}) is below the standard 650 threshold. ` : ''}
                            Verify repayment intent or reject before issuing a credit line.
                          </span>
                        </div>
                      </div>
                    )}

                    {/* CIBIL Score Meter + Underwriting Assessment + Summary Metrics */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className={`p-4 rounded-xl border flex flex-col justify-between ${scoreColorClass}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] uppercase font-bold tracking-wider opacity-90">
                            {report.scoreName || 'PERFORM CONSUMER 2.2'}
                          </span>
                          {report.populationRank && (
                            <span className="text-[10px] font-mono opacity-80">Top {report.populationRank}%</span>
                          )}
                        </div>

                        <div className="my-2 flex items-baseline gap-2">
                          <span className="text-4xl font-serif font-extrabold text-white">{score}</span>
                          <span className="text-xs text-zinc-300 font-mono">/ 900</span>
                        </div>

                        {/* 300 - 900 Visual Score Scale */}
                        <div className="space-y-1 my-1">
                          <div className="relative h-2 rounded-full overflow-hidden bg-zinc-900 flex">
                            <div className="w-[58%] bg-red-500/80" />
                            <div className="w-[8%] bg-amber-400/85" />
                            <div className="w-[9%] bg-akr-gold" />
                            <div className="w-[25%] bg-emerald-500" />
                            <div
                              className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_6px_#fff]"
                              style={{ left: `calc(${scorePct}% - 2px)` }}
                            />
                          </div>
                          <div className="flex justify-between text-[9px] font-mono text-zinc-400">
                            <span>300</span>
                            <span>650</span>
                            <span>700</span>
                            <span>750</span>
                            <span>900</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] pt-2 border-t border-white/10">
                          <span className="font-bold uppercase">{band}</span>
                          <span className="text-[10px] font-mono opacity-90">
                            Suggested Limit: {formatCurrency(suggestedLimit)}
                          </span>
                        </div>
                      </div>

                      <div className="md:col-span-2 flex flex-col gap-2.5">
                        {/* Underwriting FOIR / DTI Recommendation Strip */}
                        <div
                          className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${isHighRisk
                              ? 'bg-red-950/30 border-red-800/60'
                              : isLowRisk
                                ? 'bg-emerald-950/30 border-emerald-700/50'
                                : 'bg-amber-950/25 border-amber-700/50'
                            }`}
                        >
                          <div>
                            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 block">
                              Underwriting Recommendation
                            </span>
                            <span className="text-xs font-bold text-white">
                              {isHighRisk
                                ? 'High Risk — Manual Scrutiny / Reject Recommended'
                                : isLowRisk
                                  ? 'Low Risk — Strong Repayment Profile (Eligible for Approval)'
                                  : 'Moderate Risk — Review Active EMIs & Limit'}
                            </span>
                          </div>
                          <div className="text-left sm:text-right font-mono">
                            <span className="text-[10px] text-zinc-400 block">
                              Active Bureau EMIs: <strong className="text-white">{formatCurrency(totalMonthlyEmi)}/mo</strong>
                            </span>
                            <span className="text-[10px] text-zinc-400 block">
                              {foirPct !== null
                                ? `EMI-to-Income (FOIR): ${foirPct}% of ${formatCurrency(declaredIncome)}`
                                : 'Declared income not specified'}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          <div className="p-3 rounded-xl bg-[#18181D] border border-zinc-800">
                            <span className="text-[10px] uppercase text-zinc-500 block">On-Time Payments</span>
                            <span className="text-base font-bold text-emerald-400 font-mono">
                              {report.summary?.onTimePaymentHistory || 'N/A'}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-[#18181D] border border-zinc-800">
                            <span className="text-[10px] uppercase text-zinc-500 block">Card Utilization</span>
                            <span className="text-base font-bold text-akr-gold font-mono">
                              {report.summary?.creditCardUtilization || 'N/A'}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-[#18181D] border border-zinc-800">
                            <span className="text-[10px] uppercase text-zinc-500 block">Active Accounts</span>
                            <span className="text-base font-bold text-white font-mono">
                              {report.summary?.activeAccountsCount ?? 0} / {report.summary?.totalAccountsCount ?? 0}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-[#18181D] border border-zinc-800">
                            <span className="text-[10px] uppercase text-zinc-500 block">Current Balance</span>
                            <span className="text-base font-bold text-white font-mono">
                              {formatCurrency(report.summary?.totalCurrentBalance || 0)}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-[#18181D] border border-zinc-800">
                            <span className="text-[10px] uppercase text-zinc-500 block">Total Overdue</span>
                            <span
                              className={`text-base font-bold font-mono ${(report.summary?.totalOverdueAmount || 0) > 0 ? 'text-red-400' : 'text-emerald-400'
                                }`}
                            >
                              {formatCurrency(report.summary?.totalOverdueAmount || 0)}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-[#18181D] border border-zinc-800">
                            <span className="text-[10px] uppercase text-zinc-500 block">Credit Inquiries</span>
                            <span className="text-base font-bold text-zinc-200 font-mono">
                              {report.summary?.totalInquiries ?? 0} ({report.summary?.oldestAccountMonths || 0} mo)
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Score Factors */}
                    {Array.isArray(report.scoreFactors) && report.scoreFactors.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#141418] border border-zinc-800 space-y-1.5">
                        <h5 className="text-[10px] uppercase font-bold tracking-wider text-akr-gold flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5" />
                          <span>Key Bureau Score Factors</span>
                        </h5>
                        <ul className="space-y-1 text-zinc-300 text-[11px] list-disc pl-4">
                          {report.scoreFactors.map((factor, idx) => (
                            <li key={idx}>{factor}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Loan & Credit Card Tradelines */}
                    <div className="space-y-2">
                      <h5 className="text-[10px] uppercase font-bold tracking-wider text-zinc-400">
                        Credit Accounts & Repayment History ({report.tradelines?.length || 0})
                      </h5>
                      <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-[#141418]">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-zinc-800 text-[10px] uppercase text-zinc-500 bg-[#18181D]">
                              <th className="py-2 px-3">Institution & Account</th>
                              <th className="py-2 px-3">Type</th>
                              <th className="py-2 px-3">Sanctioned / Limit</th>
                              <th className="py-2 px-3">Balance</th>
                              <th className="py-2 px-3">EMI</th>
                              <th className="py-2 px-3">Past Due</th>
                              <th className="py-2 px-3">Recent DPD</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/70 font-mono text-[11px]">
                            {(report.tradelines || []).map((tl) => (
                              <tr key={tl.id}>
                                <td className="py-2.5 px-3 font-sans">
                                  <span className="font-bold text-white block">{tl.creditorName}</span>
                                  <span className="text-[10px] font-mono text-zinc-400">
                                    {tl.accountNumber} • {tl.status}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 font-sans text-zinc-300">{tl.accountType}</td>
                                <td className="py-2.5 px-3 text-zinc-300">{formatCurrency(tl.sanctionedAmount || 0)}</td>
                                <td className="py-2.5 px-3 text-white font-semibold">
                                  {formatCurrency(tl.currentBalance || 0)}
                                </td>
                                <td className="py-2.5 px-3 text-zinc-300">
                                  {tl.emiAmount ? formatCurrency(tl.emiAmount) : '—'}
                                </td>
                                <td
                                  className={`py-2.5 px-3 font-bold ${tl.amountPastDue > 0 ? 'text-red-400' : 'text-emerald-400'
                                    }`}
                                >
                                  {formatCurrency(tl.amountPastDue || 0)}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="flex flex-wrap gap-1">
                                    {(tl.paymentHistory || []).slice(0, 4).map((m, idx) => (
                                      <span
                                        key={idx}
                                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${Number(m.status) > 0
                                            ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                                          }`}
                                        title={m.date}
                                      >
                                        {Number(m.status) > 0 ? `${m.status}d` : '000'}
                                      </span>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Recent Credit Inquiries */}
                    {Array.isArray(report.inquiries) && report.inquiries.length > 0 && (
                      <div className="space-y-1.5">
                        <h5 className="text-[10px] uppercase font-bold tracking-wider text-zinc-400">
                          Recent Bureau Inquiries ({report.inquiries.length})
                        </h5>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {report.inquiries.map((inq) => (
                            <div
                              key={inq.id}
                              className="p-2.5 rounded-xl bg-[#18181D] border border-zinc-800 flex items-center justify-between"
                            >
                              <div>
                                <span className="font-bold text-white block">{inq.lenderName}</span>
                                <span className="text-[10px] font-mono text-zinc-400">
                                  {inq.inquiryDate || 'Recent'} • Ctrl #{inq.controlNumber || 'N/A'}
                                </span>
                              </div>
                              <span className="font-mono font-bold text-akr-gold">
                                {formatCurrency(inq.amount || 0)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Audit & Consent Footer */}
                    <div className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 text-[10px] text-zinc-400 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Bureau Ref: <strong className="font-mono text-zinc-200">{report.referenceNumber}</strong>
                      </span>
                      <span>
                        Consent: <span className="italic text-zinc-300">{cibilViewingRequest.customerConsent || 'Authorized'}</span>
                      </span>
                    </div>
                  </>
                )}

                {/* Direct Admin Underwriting Decision Footer */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setCibilViewingRequest(null)}
                    className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold cursor-pointer"
                  >
                    Close Report
                  </button>

                  {isPendingReq && (
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          const target = cibilViewingRequest;
                          setCibilViewingRequest(null);
                          setRejectingRequest(target);
                          setAdminRemarks(
                            `Rejected after CIBIL credit assessment (Score: ${score || 'N/A'} / 900).`
                          );
                        }}
                        className="px-4 py-2 rounded-xl bg-red-950/70 hover:bg-red-900 text-red-200 font-bold border border-red-800/70 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                        <span>Reject Card</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = cibilViewingRequest;
                          setCibilViewingRequest(null);
                          openApproveModal(
                            target,
                            score >= 750 ? 100000 : score >= 700 ? 50000 : 30000,
                            `Approved after CRIF review (Score: ${score || 'N/A'} / 900 - ${band}) & KYC verification.`
                          );
                        }}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Check className="w-4 h-4" />
                        <span>Accept & Initiate Card</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* Document Preview Modal */}
      {previewDocUrl && (
        <Modal
          isOpen={!!previewDocUrl}
          onClose={() => setPreviewDocUrl(null)}
          title={`Document Preview: ${previewDocUrl.name}`}
          maxWidth="lg"
        >
          <div className="space-y-3 text-center">
            <div className="p-2 rounded-xl bg-black border border-zinc-800 flex items-center justify-center max-h-[70vh] overflow-hidden">
              <img
                src={previewDocUrl.url}
                alt={previewDocUrl.name}
                className="max-h-[65vh] w-auto object-contain rounded-lg shadow-xl"
              />
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-400 pt-2 border-t border-zinc-800">
              <span className="font-mono text-zinc-300 truncate max-w-full sm:max-w-xs">{previewDocUrl.name}</span>
              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => downloadDocument(previewDocUrl.name, previewDocUrl.url)}
                  className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-akr-gold hover:text-white border border-akr-gold/40 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95"
                  title="Download Document"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDocUrl(null)}
                  className="px-4 py-1.5 rounded-lg bg-akr-gold hover:bg-amber-400 text-black font-bold text-xs transition-colors cursor-pointer"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
