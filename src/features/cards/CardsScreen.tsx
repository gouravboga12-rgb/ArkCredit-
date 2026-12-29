import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  ShieldCheck,
  Check,
  Info,
  FileCheck,
  ArrowRight,
  CreditCard,
  Layers,
  Lock,
  Clock,
  CheckCircle2,
  TrendingDown,
  Calendar,
  ExternalLink,
  Receipt,
  Landmark,
  Wallet,
} from 'lucide-react';
import { consumerApi } from '../../core/api';
import { CardType, CardRequest, DuesPlan, Consumer } from '../../core/types';
import { formatCurrency, formatDisplayDate } from '../../core/formatters';
import { calculateLtvSummary, normalizeLtvPercent } from '../../core/domain';
import { useStore } from '../../store';
import {
  PageHeader,
  BottomNav,
  Modal,
  Skeleton,
  Toast,
  ToastMessage,
  GoldButton,
  StatusBadge,
} from '../../components/ui';
import { CardApplicationModal } from './CardApplicationModal';

export const CardsScreen: React.FC = () => {
  const navigate = useNavigate();
  const [cards, setCards] = useState<CardType[]>([]);
  const [myCardRequests, setMyCardRequests] = useState<CardRequest[]>([]);
  const [duesData, setDuesData] = useState<{
    creditLimit?: number;
    ltvLimitPercent?: number;
    itvLimitPercent?: number;
    usableCreditLimit?: number;
    availableCredit?: number;
    totalOutstanding: number;
    plans: DuesPlan[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isApplicationModalOpen, setIsApplicationModalOpen] = useState(false);
  const [submittedRequest, setSubmittedRequest] = useState<CardRequest | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Store data
  const consumers = useStore((state) => state.consumers);
  const consumerSession = useStore((state) => state.consumerSession);
  const duesPlans = useStore((state) => state.duesPlans);
  const cardRequests = useStore((state) => state.cardRequests || []);

  // Always resolve freshest consumer record from master consumers list or session
  const consumer = useMemo(() => {
    if (!consumerSession?.consumer) return null;
    const live = consumers.find(
      (c) => c.id === consumerSession.consumer.id || c.mobile === consumerSession.consumer.mobile
    );
    return live || consumerSession.consumer;
  }, [consumers, consumerSession]);

  // Keep store rehydrated and in sync when switching tabs or periodically
  useEffect(() => {
    const handleSync = async () => {
      try {
        await useStore.persist.rehydrate();
        const [myReqs, profile, dues] = await Promise.all([
          consumerApi.getMyCardRequests().catch(() => null),
          consumerApi.getProfile().catch(() => null),
          consumerApi.getDues().catch(() => null),
        ]);
        if (Array.isArray(myReqs)) setMyCardRequests(myReqs);
        if (dues) setDuesData(dues);
        if (profile) {
          useStore.getState().updateConsumerProfile(profile.id, profile);
        }
      } catch (e) {}
    };

    const handleRealtimeConsumer = (e: any) => {
      const detail = e.detail;
      const myId = consumerSession?.consumer?.id;
      const myMobile = consumerSession?.consumer?.mobile;
      if (!detail || (detail.consumerId !== myId && detail.mobile !== myMobile)) return;

      const updates: Partial<Consumer> = {};
      if (detail.creditLimit !== undefined) updates.creditLimit = Number(detail.creditLimit);
      const nextLtv = detail.ltvLimitPercent ?? detail.itvLimitPercent;
      if (nextLtv !== undefined) {
        updates.ltvLimitPercent = Number(nextLtv);
        updates.itvLimitPercent = Number(nextLtv);
      }
      if (detail.cardStatus) updates.cardStatus = detail.cardStatus;
      if (detail.cardApproved !== undefined) updates.cardApproved = detail.cardApproved;
      if (detail.status) updates.status = detail.status;
      if (Object.keys(updates).length > 0) {
        useStore.getState().updateConsumerProfile(myId || '', updates);
      }
      handleSync();
    };

    window.addEventListener('focus', handleSync);
    window.addEventListener('akr_consumer_realtime_update', handleRealtimeConsumer);
    window.addEventListener('akr_dues_realtime_update', handleSync);
    window.addEventListener('akr_payment_realtime_update', handleSync);

    return () => {
      window.removeEventListener('focus', handleSync);
      window.removeEventListener('akr_consumer_realtime_update', handleRealtimeConsumer);
      window.removeEventListener('akr_dues_realtime_update', handleSync);
      window.removeEventListener('akr_payment_realtime_update', handleSync);
    };
  }, [consumerSession?.consumer?.id, consumerSession?.consumer?.mobile]);

  const addToast = (message: string) => {
    const id = Date.now().toString();
    setToasts((prev) => [...prev, { id, type: 'success', message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  useEffect(() => {
    async function fetchCardsData() {
      try {
        setLoading(true);
        const [data, myReqs, profile, dues] = await Promise.all([
          consumerApi.getCards().catch(() => []),
          consumerApi.getMyCardRequests().catch(() => []),
          consumerApi.getProfile().catch(() => null),
          consumerApi.getDues().catch(() => null),
        ]);
        if (data) setCards(data);
        if (Array.isArray(myReqs)) setMyCardRequests(myReqs);
        if (dues) setDuesData(dues);
        if (profile) {
          useStore.getState().updateConsumerProfile(profile.id, profile);
          if (consumerSession) {
            useStore.setState({
              consumerSession: {
                ...consumerSession,
                consumer: { ...consumerSession.consumer, ...profile },
              },
            });
            try {
              localStorage.setItem(
                'akr_consumer_session',
                JSON.stringify({
                  ...consumerSession,
                  consumer: { ...consumerSession.consumer, ...profile },
                })
              );
            } catch (e) {}
          }
        }
      } catch (err) {
        console.error('Failed to load cards', err);
      } finally {
        setLoading(false);
      }
    }
    fetchCardsData();
  }, [consumerSession?.consumer?.id]);

  // Single EMI Card definition
  const singleCard: CardType = cards[0] || {
    id: 'card_emi_privilege',
    name: 'AKR EMI Privilege Card',
    imageUrl: 'https://images.unsplash.com/photo-1589758438368-0ad531db3366?auto=format&fit=crop&w=600&q=80',
    features: [
      'Flexible Limit: Up to ₹50,000 / ₹1,00,000',
      '0% Interest on Silk Sarees & Store Purchases',
      'Convenient Weekly EMI Repayment Cycles',
      'Zero Hidden Charges & Instant Store Approval',
    ],
    benefits: [
      'Pre-approved credit limit customized to your retail purchase needs',
      'Direct store financing for bridal sarees, handlooms, and jewellery',
      'Pay in flexible 4 to 26 weekly installments at 0% APR on-time',
      'Transparent tracking of used limit, paid weeks, and remaining dues',
    ],
    charges: {
      joiningFee: 0,
      annualFee: 0,
      interestRate: '0% APR (On-Time)',
    },
    enabled: true,
  };

  // Combine live card requests from AWS API and local store
  const allCardRequests = useMemo(() => {
    const combined = [...myCardRequests, ...cardRequests];
    const map = new Map<string, CardRequest>();
    combined.forEach((r) => map.set(r.id, r));
    return Array.from(map.values());
  }, [myCardRequests, cardRequests]);

  // Check card requests for current user: prioritize APPROVED > PENDING > any
  const userCardRequests = useMemo(() => {
    if (!consumer) return allCardRequests;
    return allCardRequests.filter(
      (r) =>
        r.consumerId === consumer.id ||
        r.phone === consumer.mobile ||
        (consumer.email && r.email?.toLowerCase() === consumer.email.toLowerCase())
    );
  }, [allCardRequests, consumer]);

  const approvedCardRequest = useMemo(() => {
    return userCardRequests.find((r) => r.status === 'approved') || null;
  }, [userCardRequests]);

  const pendingCardRequest = useMemo(() => {
    return userCardRequests.find((r) => r.status === 'pending') || null;
  }, [userCardRequests]);

  const userCardRequest = approvedCardRequest || pendingCardRequest || userCardRequests[0] || null;

  const isAccountBlocked =
    consumer?.status === 'blocked' || consumer?.status === 'inactive';

  const isSuspended =
    isAccountBlocked ||
    consumer?.cardStatus === 'suspended' ||
    userCardRequest?.status === 'suspended' ||
    myCardRequests.some((r) => r.status === 'suspended');

  // Card Approval State
  const isApproved =
    !isSuspended &&
    (consumer?.cardApproved === true ||
      consumer?.cardStatus === 'approved' ||
      approvedCardRequest !== null ||
      userCardRequest?.status === 'approved');

  const isPending =
    !isApproved &&
    !isSuspended &&
    (consumer?.cardStatus === 'pending' ||
      pendingCardRequest !== null ||
      userCardRequest?.status === 'pending' ||
      myCardRequests.some((r) => r.status === 'pending'));

  // Active dues plans linked to consumer
  const activePlans = useMemo(() => {
    if (duesData?.plans && Array.isArray(duesData.plans)) {
      return duesData.plans.filter((p) => p.status === 'active');
    }
    if (!consumer) return [];
    return duesPlans.filter((p) => p.consumerId === consumer.id && p.status === 'active');
  }, [duesData, duesPlans, consumer]);

  // Financial Calculations (Card Limit × Admin-Controlled LTV Limit %)
  const approvedLimit = approvedCardRequest?.creditLimitApproved || userCardRequest?.creditLimitApproved;
  const totalCreditLimit =
    duesData?.creditLimit && duesData.creditLimit > 0
      ? duesData.creditLimit
      : consumer?.creditLimit && consumer.creditLimit > 0
        ? consumer.creditLimit
        : (approvedLimit && approvedLimit > 0 ? approvedLimit : 30000);

  const ltvLimitPercent = normalizeLtvPercent(
    duesData?.ltvLimitPercent ??
      duesData?.itvLimitPercent ??
      consumer?.ltvLimitPercent ??
      consumer?.itvLimitPercent ??
      approvedCardRequest?.ltvLimitPercent ??
      approvedCardRequest?.itvLimitPercent ??
      userCardRequest?.ltvLimitPercent ??
      userCardRequest?.itvLimitPercent,
    100
  );

  const usedAmount = duesData?.totalOutstanding !== undefined
    ? duesData.totalOutstanding
    : activePlans.reduce((sum, p) => sum + (p.outstandingAmount || 0), 0);

  const ltvSummary = calculateLtvSummary(totalCreditLimit, ltvLimitPercent, usedAmount);
  const usableLtvLimit = ltvSummary.usableLimit;
  const availableBalance = ltvSummary.availableCredit;
  const utilizationRate = ltvSummary.usagePercent;

  const handleApplicationSuccess = (req: CardRequest) => {
    setSubmittedRequest(req);
    setMyCardRequests((prev) => [req, ...prev]);

    // Immediately update store and local session so the card status & avatar update on user side
    if (consumerSession?.consumer) {
      const updatedConsumer = {
        ...consumerSession.consumer,
        cardStatus: 'pending' as const,
        ...(req.profileImage ? { avatarUrl: req.profileImage } : {}),
      };
      useStore.setState((state) => ({
        cardRequests: [req, ...cardRequests.filter((r) => r.id !== req.id)],
        consumers: state.consumers.map((c) =>
          c.id === updatedConsumer.id || c.mobile === updatedConsumer.mobile ? updatedConsumer : c
        ),
        consumerSession: {
          ...consumerSession,
          consumer: updatedConsumer,
        },
      }));
      try {
        localStorage.setItem(
          'akr_consumer_session',
          JSON.stringify({
            ...consumerSession,
            consumer: updatedConsumer,
          })
        );
      } catch (e) {}
    }

    setIsApplicationModalOpen(false);
    addToast(`EMI Card application submitted! Ref: ${req.referenceNumber}`);
  };

  useEffect(() => {
    if (consumer?.cardStatus === 'suspended') return;
    if (approvedCardRequest && consumer) {
      if (!consumer.cardApproved || !consumer.creditLimit) {
        const targetLimit = approvedCardRequest?.creditLimitApproved || 50000;
        const resolvedLimit = consumer.creditLimit && consumer.creditLimit > 0 ? consumer.creditLimit : targetLimit;
        const cardNum = consumer.cardNumber || `5123 •••• •••• ${consumer.mobile.slice(-4)}`;
        const updatedConsumer: Consumer = {
          ...consumer,
          cardApproved: true,
          cardStatus: 'approved',
          creditLimit: resolvedLimit,
          cardNumber: cardNum,
        };

        useStore.setState((state) => ({
          consumers: state.consumers.map((c) =>
            c.id === consumer.id || c.mobile === consumer.mobile ? updatedConsumer : c
          ),
          consumerSession: state.consumerSession
            ? { ...state.consumerSession, consumer: updatedConsumer }
            : null,
        }));

        try {
          const raw = localStorage.getItem('akr_consumer_session');
          if (raw) {
            const parsed = JSON.parse(raw);
            parsed.consumer = updatedConsumer;
            localStorage.setItem('akr_consumer_session', JSON.stringify(parsed));
          }
        } catch (e) {}
      }
    }
  }, [approvedCardRequest, consumer]);

  const maskedCardNumber =
    consumer?.cardNumber ||
    (consumer?.mobile
      ? `5123 •••• •••• ${consumer.mobile.slice(-4)}`
      : '5123 •••• •••• 8842');

  const cardholderName = (consumer?.name || 'Valued Member').toUpperCase();

  return (
    <div className="flex-1 flex flex-col justify-between bg-akr-bg text-white pb-28 relative overflow-y-auto">
      <div>
        <PageHeader title="EMI Card" showBack={false} />

        <div className="p-4 space-y-4 text-left">
          {/* Header Title */}
          <div>
            <h2 className="text-base font-serif font-bold text-white flex items-center gap-1.5">
              <span>AKR EMI Privilege Card</span>
              <Sparkles className="w-4 h-4 text-akr-gold" />
            </h2>
            <p className="text-xs text-akr-text-muted mt-0.5">
              Your unified credit limit for instant silk sarees, bridal wear, and store product EMIs.
            </p>
          </div>

          {loading ? (
            <Skeleton className="h-60 w-full rounded-card" />
          ) : (
            <div className="space-y-4">
              {/* Visual Single EMI Card */}
              {/* Visual Single All-in-One EMI Privilege Card */}
              <div className="relative w-full min-h-[240px] sm:min-h-[260px] aspect-[1.48/1] max-w-md mx-auto rounded-2xl p-4 sm:p-5 flex flex-col justify-between overflow-hidden shadow-2xl bg-gradient-to-tr from-[#141008] via-[#2A1F0B] to-[#4A3714] border border-[#D4AF37]/60 group">
                {/* Decorative Metallic Sheen Overlay */}
                <div className="absolute inset-0 bg-gold-card-sheen opacity-70 pointer-events-none" />

                {/* Card Top: Branding & Chip & Status Pill */}
                <div className="relative z-10 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-akr-gold via-amber-400 to-akr-gold-dark text-black flex items-center justify-center font-serif font-black text-sm shadow-md">
                      AKR
                    </div>
                    <div className="flex flex-col text-left">
                      <span className="font-serif font-bold text-sm sm:text-base tracking-wider text-[#F3D98B] leading-tight">
                        AKR CREDIT CAPITAL
                      </span>
                      <span className="text-[7.5px] sm:text-[8px] uppercase tracking-widest text-zinc-300">
                        Store EMI Privilege Card
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Status Pill on Card */}
                    {isSuspended ? (
                      <span className={`flex items-center gap-1.5 text-[8.5px] sm:text-[9.5px] font-bold px-2.5 py-0.5 rounded-full shadow-sm backdrop-blur-md border ${
                        isAccountBlocked
                          ? 'bg-red-500/25 text-red-200 border-red-500/50'
                          : 'bg-amber-500/25 text-amber-300 border-amber-500/50'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isAccountBlocked ? 'bg-red-400' : 'bg-amber-400'}`} />
                        {isAccountBlocked ? 'BLOCKED' : 'SUSPENDED'}
                      </span>
                    ) : isApproved ? (
                      <span className="flex items-center gap-1.5 text-[8.5px] sm:text-[9.5px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm backdrop-blur-md">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        ACTIVE
                      </span>
                    ) : isPending ? (
                      <span className="flex items-center gap-1.5 text-[8.5px] sm:text-[9.5px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 backdrop-blur-md">
                        <Clock className="w-2.5 h-2.5" />
                        IN REVIEW
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-[8.5px] sm:text-[9.5px] font-bold px-2.5 py-0.5 rounded-full bg-akr-gold/20 text-akr-gold-light border border-akr-gold/40 backdrop-blur-md">
                        <Sparkles className="w-2.5 h-2.5" />
                        PRE-APPROVED
                      </span>
                    )}

                    {/* Golden EMV Chip */}
                    <div className="w-8 h-6 sm:w-9 sm:h-7 rounded bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 border border-amber-600/70 flex items-center justify-center opacity-95 shadow-inner">
                      <div className="w-6 h-4 sm:w-7 sm:h-5 border border-amber-700/60 rounded-xs" />
                    </div>
                  </div>
                </div>

                {/* Card Middle: Card Number & Cardholder */}
                <div className="relative z-10 flex items-center justify-between my-auto py-1">
                  <div>
                    <div className="text-[8px] sm:text-[9px] uppercase tracking-widest text-amber-200/80 font-mono mb-0.5">
                      EMI CARD NUMBER
                    </div>
                    <p className="text-base sm:text-xl text-white font-mono font-bold tracking-widest drop-shadow">
                      {isApproved || isSuspended ? maskedCardNumber : '•••• •••• •••• ••••'}
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="text-[7.5px] sm:text-[8px] uppercase tracking-wider text-zinc-400 block font-mono">
                      CARDHOLDER
                    </span>
                    <span className="text-xs sm:text-sm font-bold font-mono tracking-wide text-white drop-shadow block">
                      {cardholderName}
                    </span>
                    <span className="text-[8px] text-zinc-300 font-mono">
                      VALID THRU 11/29
                    </span>
                  </div>
                </div>

                {/* Card Bottom: Integrated Dashboard Panel on the face of the card */}
                {isSuspended ? (
                  <div className={`relative z-10 rounded-xl p-2.5 sm:p-3 bg-black/85 backdrop-blur-md border shadow-inner text-left ${
                    isAccountBlocked ? 'border-red-500/60' : 'border-amber-500/50'
                  }`}>
                    <div className={`flex items-center justify-between font-bold text-xs ${
                      isAccountBlocked ? 'text-red-300' : 'text-amber-300'
                    }`}>
                      <span className="flex items-center gap-1.5">
                        <Lock className={`w-3.5 h-3.5 ${isAccountBlocked ? 'text-red-400' : 'text-amber-400'}`} />
                        <span>{isAccountBlocked ? 'Card Blocked by Administration' : 'Card Temporarily Suspended'}</span>
                      </span>
                      <span className="text-[10px] font-mono text-zinc-300">
                        Limit: {formatCurrency(totalCreditLimit)}
                      </span>
                    </div>
                    <p className="text-[9px] sm:text-[10px] text-zinc-300 mt-1">
                      {userCardRequest?.adminRemarks
                        ? userCardRequest.adminRemarks
                        : 'New EMI purchases are paused by administration. Existing dues remain payable.'}
                    </p>
                  </div>
                ) : isApproved ? (
                  <div className="relative z-10 rounded-xl p-2.5 sm:p-3 bg-black/70 backdrop-blur-md border border-akr-gold/40 shadow-inner space-y-2">
                    <div className="grid grid-cols-3 gap-2 items-center">
                      {/* Total Card Limit */}
                      <div className="text-left">
                        <span className="text-[8px] sm:text-[9px] text-zinc-400 uppercase font-bold tracking-wider block">
                          Card Limit
                        </span>
                        <span className="text-xs sm:text-base font-bold text-akr-gold font-sans tracking-tight">
                          {formatCurrency(totalCreditLimit)}
                        </span>
                      </div>

                      {/* Admin-Controlled LTV Limit (Purchase %) — Distinct from Usage % */}
                      <div className="text-center border-x border-zinc-700/60 px-1">
                        <span className="text-[8px] sm:text-[9px] text-sky-300 uppercase font-bold tracking-wider block">
                          LTV Limit
                        </span>
                        <span className="text-xs sm:text-base font-extrabold text-sky-300 font-sans tracking-tight block leading-tight">
                          {ltvSummary.ltvPercent}%
                        </span>
                        <span className="text-[8px] sm:text-[9px] text-zinc-300 font-mono block">
                          Cap: {formatCurrency(usableLtvLimit)}
                        </span>
                      </div>

                      {/* Available Purchase Balance */}
                      <div className="text-right">
                        <span className="text-[8px] sm:text-[9px] text-zinc-400 uppercase font-bold tracking-wider block">
                          Available
                        </span>
                        <span className="text-xs sm:text-base font-bold text-emerald-400 font-sans tracking-tight block leading-tight">
                          {formatCurrency(availableBalance)}
                        </span>
                        <span className="text-[8px] sm:text-[9px] text-amber-300/90 font-mono block">
                          0% Weekly EMI
                        </span>
                      </div>
                    </div>

                    {/* Separate Usage % Bar (against Usable LTV Cap) */}
                    <div className="pt-1.5 border-t border-zinc-800/80 space-y-1">
                      <div className="flex items-center justify-between text-[8.5px] sm:text-[9.5px] font-mono">
                        <span className="text-zinc-300">
                          Used: <strong className="text-white">{formatCurrency(usedAmount)}</strong>{' '}
                          <span className="text-amber-300 font-bold">({utilizationRate}% Usage)</span>
                        </span>
                        <span className="text-sky-300 font-semibold">
                          Purchase %: {ltvSummary.ltvPercent}% LTV
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-zinc-800 border border-zinc-700/60 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-akr-gold rounded-full transition-all duration-500"
                          style={{ width: `${Math.max(usedAmount > 0 ? 5 : 0, utilizationRate)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="relative z-10 flex items-center justify-between text-[10px] text-amber-200/90 font-medium pt-1">
                    <span>AKR Store Privilege Financing</span>
                    <span>0% Interest Weekly EMIs</span>
                  </div>
                )}
              </div>

              {/* CARD STATUS & CONTROLS SECTION */}
              {isSuspended ? (
                /* SUSPENDED / BLOCKED STATE: Clear Card Status & Existing EMIs Payable */
                <div className="space-y-4">
                  <div className={`p-4 rounded-card bg-akr-surface border space-y-2.5 ${
                    isAccountBlocked ? 'border-red-500/50' : 'border-amber-500/50'
                  }`}>
                    <div className="flex items-center justify-between">
                      <h4 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                        isAccountBlocked ? 'text-red-300' : 'text-amber-300'
                      }`}>
                        <Lock className="w-3.5 h-3.5" />
                        <span>{isAccountBlocked ? 'Privilege Card Blocked' : 'Privilege Card Suspended'}</span>
                      </h4>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold uppercase ${
                        isAccountBlocked
                          ? 'bg-red-500/15 text-red-300 border-red-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}>
                        {isAccountBlocked ? 'Blocked' : 'Suspended'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Your AKR EMI Privilege Card is currently{' '}
                      <strong>{isAccountBlocked ? 'blocked' : 'temporarily suspended'}</strong> by store administration.
                      New EMI purchases are disabled, while existing dues can still be viewed and paid on time.
                    </p>
                    {userCardRequest?.adminRemarks && (
                      <div className="p-2.5 rounded-xl bg-black/50 border border-zinc-800 text-[11px] text-zinc-300">
                        <span className="text-zinc-500 font-semibold block text-[10px] uppercase">Admin Reason:</span>
                        {userCardRequest.adminRemarks}
                      </div>
                    )}
                  </div>

                  {/* Active EMIs remain visible & payable */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-akr-text-muted flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-akr-gold" />
                        <span>Existing EMIs (Still Payable)</span>
                      </h4>
                      {activePlans.length > 0 && (
                        <button
                          onClick={() => navigate('/app/pay')}
                          className="text-[11px] font-bold text-akr-gold hover:underline cursor-pointer"
                        >
                          Pay EMI Now
                        </button>
                      )}
                    </div>

                    {activePlans.length > 0 ? (
                      <div className="space-y-2">
                        {activePlans.map((plan) => (
                          <div
                            key={plan.id}
                            className="p-3.5 rounded-xl bg-akr-surface border border-akr-border/60 flex items-center justify-between"
                          >
                            <div className="space-y-0.5">
                              <span className="text-xs font-bold text-white block">{plan.title}</span>
                              <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                                <span>Ref: {plan.referenceNumber}</span>
                                <span>•</span>
                                <span>Due: {formatDisplayDate(plan.nextEmiDate)}</span>
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="text-xs font-bold text-akr-gold block">
                                {formatCurrency(plan.emiAmount)} /wk
                              </span>
                              <span className="text-[10px] text-zinc-400 font-mono">
                                {plan.remainingEmis} wks left • Bal: {formatCurrency(plan.outstandingAmount)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-akr-surface border border-akr-border/60 text-center text-xs text-zinc-400">
                        No active EMI dues on this card. Please contact store administration to reactivate your card.
                      </div>
                    )}
                  </div>
                </div>
              ) : isApproved ? (
                /* APPROVED STATE: LTV Purchase Limit, Card Controls & Active EMIs */
                <div className="space-y-4">
                  {/* Admin-Controlled LTV Limit Breakdown Card */}
                  <div className="p-4 rounded-card bg-akr-surface border border-sky-500/30 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                        <span>LTV Purchase Limit & Usage Breakdown</span>
                      </h4>
                      <span className="text-[10px] bg-sky-500/15 text-sky-300 px-2 py-0.5 rounded-full border border-sky-500/30 font-bold">
                        LTV: {ltvSummary.ltvPercent}%
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="p-2 rounded-xl bg-akr-bg border border-akr-border/60">
                        <span className="text-[9px] text-zinc-400 uppercase block">Total Card Limit</span>
                        <span className="font-bold text-akr-gold font-mono">{formatCurrency(totalCreditLimit)}</span>
                      </div>
                      <div className="p-2 rounded-xl bg-akr-bg border border-sky-500/30">
                        <span className="text-[9px] text-sky-300 uppercase block">LTV Limit ({ltvSummary.ltvPercent}%)</span>
                        <span className="font-bold text-sky-300 font-mono">{formatCurrency(usableLtvLimit)}</span>
                      </div>
                      <div className="p-2 rounded-xl bg-akr-bg border border-akr-border/60">
                        <span className="text-[9px] text-zinc-400 uppercase block">Current Usage</span>
                        <span className="font-bold text-white font-mono">{utilizationRate}%</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Based on your store-approved <strong className="text-sky-300">{ltvSummary.ltvPercent}% LTV Limit</strong>, up to{' '}
                      <strong className="text-white">{formatCurrency(usableLtvLimit)}</strong> of your{' '}
                      {formatCurrency(totalCreditLimit)} card can be used for store EMI purchases.
                    </p>
                  </div>
                  {/* Card In-Store Security & Usage Controls */}
                  <div className="p-4 rounded-card bg-akr-surface border border-akr-border/80 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-akr-text-muted flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-akr-gold" />
                        <span>Card Security & In-Store Controls</span>
                      </h4>
                      <span className="text-[10px] bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-500/20 font-bold">
                        Protected
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-akr-bg border border-akr-border/60 flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-white text-[11px]">In-Store Purchases</p>
                          <p className="text-[9px] text-zinc-400">Silk sarees & retail</p>
                        </div>
                        <span className="text-[10px] font-bold text-emerald-400">Active</span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-akr-bg border border-akr-border/60 flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-white text-[11px]">Contactless Tap</p>
                          <p className="text-[9px] text-zinc-400">Store POS machine tap</p>
                        </div>
                        <span className="text-[10px] font-bold text-emerald-400">Active</span>
                      </div>
                    </div>
                  </div>

                  {/* Active EMIs using this card */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-akr-text-muted flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-akr-gold" />
                        <span>Active EMIs on this Card</span>
                      </h4>
                      <button
                        onClick={() => navigate('/app/pay')}
                        className="text-[11px] font-bold text-akr-gold hover:underline cursor-pointer"
                      >
                        Pay EMI Now
                      </button>
                    </div>

                    {activePlans.length > 0 ? (
                      <div className="space-y-2">
                        {activePlans.map((plan) => (
                          <div
                            key={plan.id}
                            className="p-3.5 rounded-xl bg-akr-surface border border-akr-border/60 flex items-center justify-between hover:border-akr-gold/40 transition-colors"
                          >
                            <div className="space-y-0.5">
                              <span className="text-xs font-bold text-white block">
                                {plan.title}
                              </span>
                              <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                                <span>Ref: {plan.referenceNumber}</span>
                                <span>•</span>
                                <span>Due: {formatDisplayDate(plan.nextEmiDate)}</span>
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="text-xs font-bold text-akr-gold block">
                                {formatCurrency(plan.emiAmount)} /wk
                              </span>
                              <span className="text-[10px] text-zinc-400 font-mono">
                                {plan.remainingEmis} wks left • Bal: {formatCurrency(plan.outstandingAmount)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-akr-surface border border-akr-border/60 text-center text-xs text-zinc-400">
                        No active EMIs currently. Your usable LTV balance of {formatCurrency(usableLtvLimit)} ({ltvSummary.ltvPercent}% of {formatCurrency(totalCreditLimit)} card limit) is ready for store purchases!
                      </div>
                    )}
                  </div>
                </div>
              ) : isPending ? (
                /* PENDING APPROVAL STATE */
                <div className="p-4 rounded-card bg-akr-surface border border-amber-500/40 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 flex-shrink-0">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        Application Under Verification
                      </h3>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Your application for the AKR EMI Privilege Card is currently being verified by the admin team.
                      </p>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#141418] border border-zinc-800 text-xs space-y-1.5 font-mono">
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Reference Number:</span>
                      <span className="font-bold text-akr-gold">
                        {userCardRequest?.referenceNumber || submittedRequest?.referenceNumber || 'CR-2026-IN-REVIEW'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Applicant:</span>
                      <span className="text-white">
                        {userCardRequest?.fullName || consumer?.name || 'Applicant'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Status:</span>
                      <span className="text-amber-400 font-bold uppercase">Pending Admin Approval</span>
                    </div>
                  </div>

                  <p className="text-[11px] text-zinc-500">
                    Once the admin verifies your KYC and sets your credit limit, your card will become immediately active here.
                  </p>
                </div>
              ) : (
                /* NOT APPLIED STATE: Apply Now Banner & Limit Range */
                <div className="p-4 rounded-card bg-akr-surface border border-akr-gold/40 space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-akr-gold block">
                        Pre-Approved Credit Range
                      </span>
                      <h3 className="text-lg font-bold text-white mt-0.5">
                        Up to ₹50,000 – ₹1,00,000 Limit
                      </h3>
                      <p className="text-xs text-zinc-400 mt-1">
                        Apply in less than 2 minutes. Instant verification and approval by AKR Credit Capital.
                      </p>
                    </div>
                  </div>

                  {/* Highlights */}
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center gap-2 text-zinc-300">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Zero joining fee & zero annual maintenance charges</span>
                      </div>
                      <div className="flex items-center gap-2 text-zinc-300">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Direct in-store financing for bridal sarees, handlooms & jewellery</span>
                      </div>
                      <div className="flex items-center gap-2 text-zinc-300">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Flexible 4, 6, 8, 10, 12 to 26 weekly installments at 0% APR on-time</span>
                      </div>
                    </div>

                  {/* Apply Now Button */}
                  <GoldButton
                    onClick={() => setIsApplicationModalOpen(true)}
                    className="w-full py-3.5 flex items-center justify-center gap-2 text-sm font-bold shadow-gold-glow"
                  >
                    <span>Apply Now for EMI Card</span>
                    <ArrowRight className="w-4 h-4" />
                  </GoldButton>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Card Application Modal */}
      <CardApplicationModal
        card={singleCard}
        isOpen={isApplicationModalOpen}
        onClose={() => setIsApplicationModalOpen(false)}
        onSuccess={handleApplicationSuccess}
      />

      {/* Celebratory Application Submitted Confirmation Modal */}
      {submittedRequest && (
        <Modal
          isOpen={!!submittedRequest}
          onClose={() => setSubmittedRequest(null)}
          title="Application Submitted! 🎉"
          maxWidth="sm"
        >
          <div className="text-center space-y-4 py-2">
            <div className="w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto shadow-lg">
              <FileCheck className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-base font-bold text-white">
                Application Received Successfully
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Your request for <strong className="text-akr-gold">{submittedRequest.cardTypeName}</strong> has been
                routed to the AKR Credit Capital Admin verification queue.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#141418] border border-zinc-800 text-xs space-y-1.5 text-left font-mono">
              <div className="flex justify-between">
                <span className="text-zinc-500">Ref Number:</span>
                <span className="font-bold text-akr-gold">{submittedRequest.referenceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Applicant:</span>
                <span className="text-white">{submittedRequest.fullName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">PAN Card:</span>
                <span className="text-white">{submittedRequest.panNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Status:</span>
                <span className="text-amber-400 font-bold uppercase">Pending Admin Review</span>
              </div>
            </div>

            <p className="text-[11px] text-zinc-500">
              The admin team will verify your KYC documents and determine your credit limit shortly.
            </p>

            <button
              type="button"
              onClick={() => setSubmittedRequest(null)}
              className="w-full py-2.5 rounded-xl bg-akr-gold text-black font-bold text-xs hover:bg-akr-gold-light transition-all shadow-md cursor-pointer"
            >
              Done & Return
            </button>
          </div>
        </Modal>
      )}

      {/* Floating Toast */}
      <Toast toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />

      <BottomNav />
    </div>
  );
};
