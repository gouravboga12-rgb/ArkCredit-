import React, { useState } from 'react';
import {
  CreditCard,
  User,
  Phone,
  Mail,
  MapPin,
  FileText,
  Upload,
  CheckCircle,
  AlertCircle,
  Sparkles,
  ShieldCheck,
  FileCheck,
  X,
  KeyRound,
  Gauge,
  RefreshCw,
} from 'lucide-react';
import { CardType, CardRequest } from '../../core/types';
import { consumerApi } from '../../core/api';
import { useStore } from '../../store';
import { Modal, GoldButton, InputField } from '../../components/ui';

interface CardApplicationModalProps {
  card: CardType | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (request: CardRequest) => void;
}

export const CardApplicationModal: React.FC<CardApplicationModalProps> = ({
  card,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const consumerSession = useStore((state) => state.consumerSession);
  const consumer = consumerSession?.consumer;

  // Form State
  const [fullName, setFullName] = useState(consumer?.name || '');
  const [phone, setPhone] = useState(consumer?.mobile || '');
  const [email, setEmail] = useState(consumer?.email || '');
  const [address, setAddress] = useState(consumer?.address || '');
  const [panNumber, setPanNumber] = useState('');
  const [aadharNumber, setAadharNumber] = useState('');
  const [monthlyIncome, setMonthlyIncome] = useState('65000');
  const [panDocName, setPanDocName] = useState<string>('PAN_Document_Self.pdf');
  const [panDocData, setPanDocData] = useState<string>(
    'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=800&q=80'
  );

  // Phone OTP & CIBIL Check State
  const DEFAULT_CONSENT =
    'I hereby authorize Pooja Finstock International Limited (PFIL Finance) to fetch and verify my credit report from authorized credit bureaus';
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [testOtpHint, setTestOtpHint] = useState<string | null>(null);
  const [otpInfoMsg, setOtpInfoMsg] = useState<string | null>(null);
  const [verifyingCibil, setVerifyingCibil] = useState(false);
  const [cibilResult, setCibilResult] = useState<{
    verified: boolean;
    cibilScore: number;
    cibilScoreBand: string;
    cibilMode: 'test' | 'live';
    cibilReferenceNumber: string;
    phoneOtpVerifiedAt: string;
    customerConsent: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!card) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setPanDocName(file.name);
      // Read data URL for preview
      const reader = new FileReader();
      reader.onload = () => {
        setPanDocData(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const useSamplePan = () => {
    setPanDocName('Official_PAN_Card_Sample.pdf');
    setPanDocData(
      'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=800&q=80'
    );
  };

  const handleSendCibilOtp = async () => {
    setError(null);
    const cleanPhone = phone.trim().replace(/\D/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      setError('Please enter a valid 10-digit mobile number first.');
      return;
    }
    const cleanPan = panNumber.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      setError('Please enter a valid 10-character PAN card number before requesting CIBIL OTP.');
      return;
    }
    if (!consentAccepted) {
      setError('Please accept the CIBIL credit report authorization consent.');
      return;
    }

    try {
      setSendingOtp(true);
      setCibilResult(null);
      const res = await consumerApi.sendCibilOtp({
        phone: cleanPhone,
        email: email.trim() || undefined,
        fullName: fullName.trim() || undefined,
      });
      setOtpSent(true);
      setOtpInfoMsg(res.message);
      setTestOtpHint(res.testOtp || null);
      if (res.testOtp) {
        setOtpCode(res.testOtp);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to send verification OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtpAndCheckCibil = async () => {
    setError(null);
    const cleanPhone = phone.trim().replace(/\D/g, '').slice(-10);
    const cleanPan = panNumber.trim().toUpperCase();
    const cleanOtp = otpCode.trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Please enter the 6-digit OTP.');
      return;
    }

    try {
      setVerifyingCibil(true);
      const res = await consumerApi.verifyCibilOtpAndFetch({
        phone: cleanPhone,
        otp: cleanOtp,
        fullName: fullName.trim() || 'Applicant',
        panNumber: cleanPan,
        address: address.trim(),
        customerConsent: DEFAULT_CONSENT,
      });
      setCibilResult(res);
    } catch (err: any) {
      setError(err.message || 'OTP verification or CIBIL check failed.');
    } finally {
      setVerifyingCibil(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validations
    if (!fullName.trim() || fullName.trim().length < 2) {
      setError('Please provide your full legal name as per PAN card.');
      return;
    }
    const cleanPhone = phone.trim().replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!address.trim() || address.trim().length < 6) {
      setError('Please provide a complete residential/communication address.');
      return;
    }
    const cleanPan = panNumber.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      setError('Please enter a valid 10-character PAN card number (e.g. ABCDE1234F).');
      return;
    }
    const cleanAadhar = aadharNumber.trim().replace(/\s/g, '');
    if (!/^\d{12}$/.test(cleanAadhar)) {
      setError('Please enter a valid 12-digit Aadhaar number.');
      return;
    }
    if (!panDocName) {
      setError('Please upload your PAN card document or attach a sample.');
      return;
    }
    if (!cibilResult?.verified) {
      setError('Please complete Mobile OTP verification to check your CIBIL score before submitting.');
      return;
    }

    try {
      setSubmitting(true);
      const req = await consumerApi.submitCardRequest({
        consumerId: consumer?.id,
        cardTypeId: card.id,
        cardTypeName: card.name,
        fullName: fullName.trim(),
        phone: cleanPhone,
        email: email.trim() || undefined,
        address: address.trim(),
        panNumber: cleanPan,
        aadharNumber: cleanAadhar.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3'),
        panDocName,
        panDocData,
        monthlyIncome: monthlyIncome ? Number(monthlyIncome) : undefined,
        phoneOtpVerified: true,
        phoneOtpVerifiedAt: cibilResult.phoneOtpVerifiedAt,
        customerConsent: cibilResult.customerConsent,
        cibilScore: cibilResult.cibilScore,
        cibilScoreBand: cibilResult.cibilScoreBand,
        cibilMode: cibilResult.cibilMode,
        cibilReferenceNumber: cibilResult.cibilReferenceNumber,
      });

      onSuccess(req);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to submit card application. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Card Application & Inquiry" maxWidth="lg">
      <form onSubmit={handleSubmit} className="space-y-4 text-left">
        {/* Selected Card Banner */}
        <div className="p-3 rounded-xl bg-gradient-to-r from-[#1E1708] via-[#2A200B] to-[#141418] border border-akr-gold/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-akr-gold/20 text-akr-gold flex items-center justify-center font-bold">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-akr-gold tracking-wider block">
                Selected Privilege Card
              </span>
              <h3 className="text-sm font-bold text-white">{card.name}</h3>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-zinc-400 block uppercase">Annual Fee</span>
            <span className="text-xs font-bold text-akr-gold">
              {card.charges.annualFee === 0 ? 'FREE' : `₹${card.charges.annualFee}/yr`}
            </span>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Section 1: Basic Applicant Details */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5 text-zinc-400">
            <User className="w-3.5 h-3.5 text-akr-gold" />
            <span>1. Personal & Contact Details</span>
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Full Name (as on PAN) *
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name as per Aadhaar"
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                10-Digit Mobile Number *
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (cibilResult) {
                    setCibilResult(null);
                    setOtpSent(false);
                    setOtpCode('');
                    setTestOtpHint(null);
                  }
                }}
                placeholder="9876543210"
                maxLength={10}
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold font-mono"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="user@example.com"
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Monthly Net Income (₹)
              </label>
              <input
                type="number"
                value={monthlyIncome}
                onChange={(e) => setMonthlyIncome(e.target.value)}
                placeholder="e.g. 75000"
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
              Residential / Card Delivery Address *
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Flat/House No., Street, Landmark, City & Pincode"
              className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold"
              required
            />
          </div>
        </div>

        {/* Section 2: KYC & Government Identifiers */}
        <div className="space-y-3 pt-2 border-t border-zinc-800">
          <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5 text-zinc-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>2. Government KYC Identifiers</span>
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                PAN Card Number *
              </label>
              <input
                type="text"
                value={panNumber}
                onChange={(e) => {
                  setPanNumber(e.target.value.toUpperCase());
                  if (cibilResult) {
                    setCibilResult(null);
                    setOtpSent(false);
                    setOtpCode('');
                    setTestOtpHint(null);
                  }
                }}
                placeholder="ABCDE1234F"
                maxLength={10}
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold font-mono uppercase tracking-wider"
                required
              />
              <span className="text-[10px] text-zinc-500 mt-0.5 block">Format: 5 letters, 4 numbers, 1 letter</span>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                12-Digit Aadhaar Number *
              </label>
              <input
                type="text"
                value={aadharNumber}
                onChange={(e) => {
                  const raw = e.target.value.replace(/\D/g, '').slice(0, 12);
                  const formatted = raw.replace(/(\d{4})(\d{0,4})(\d{0,4})/, (m, p1, p2, p3) =>
                    [p1, p2, p3].filter(Boolean).join(' ')
                  );
                  setAadharNumber(formatted);
                }}
                placeholder="4821 9920 1823"
                maxLength={14}
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold font-mono tracking-wider"
                required
              />
              <span className="text-[10px] text-zinc-500 mt-0.5 block">12 digits government Aadhaar ID</span>
            </div>
          </div>
        </div>

        {/* Section 3: PAN Upload */}
        <div className="space-y-2 pt-2 border-t border-zinc-800">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-zinc-400 uppercase">
              Upload PAN Card Document (Image or PDF) *
            </label>
            <button
              type="button"
              onClick={useSamplePan}
              className="text-[11px] text-akr-gold hover:underline flex items-center gap-1 font-semibold cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>Use Sample PAN Document</span>
            </button>
          </div>

          <div className="border-2 border-dashed border-zinc-700 hover:border-akr-gold/60 rounded-xl p-4 text-center bg-[#151518] transition-colors relative">
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={handleFileUpload}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              title="Upload PAN Card Document"
            />
            {panDocName ? (
              <div className="flex items-center justify-center gap-2 text-emerald-400">
                <FileCheck className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                <div className="text-left">
                  <span className="text-xs font-bold text-white block">{panDocName}</span>
                  <span className="text-[10px] text-zinc-400">Document attached & ready for admin verification</span>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <Upload className="w-6 h-6 text-zinc-400 mx-auto mb-1" />
                <p className="text-xs font-semibold text-zinc-300">
                  Click or drag PAN document here to upload
                </p>
                <p className="text-[10px] text-zinc-500">Supported formats: JPG, PNG, PDF up to 5MB</p>
              </div>
            )}
          </div>
        </div>

        {/* Section 4: Phone OTP & CIBIL Credit Score Verification */}
        <div className="space-y-3 pt-2 border-t border-zinc-800">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 text-zinc-300">
              <Gauge className="w-3.5 h-3.5 text-akr-gold" />
              <span>4. Mobile OTP & CIBIL Credit Score Check *</span>
            </h4>
            {cibilResult?.verified && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                <CheckCircle className="w-3 h-3" />
                Verified
              </span>
            )}
          </div>

          {!cibilResult?.verified ? (
            <div className="p-3.5 rounded-xl bg-[#16161B] border border-zinc-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-zinc-800/80">
                <div>
                  <span className="text-[10px] uppercase text-zinc-500 block font-semibold">
                    OTP Verification Mobile Number
                  </span>
                  <span className="text-xs font-mono font-bold text-white">
                    +91 {phone.trim() ? phone.trim().replace(/\D/g, '').slice(-10) : 'Enter mobile above'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSendCibilOtp}
                  disabled={sendingOtp}
                  className="px-3.5 py-2 rounded-xl bg-akr-gold text-black font-bold text-xs hover:bg-akr-gold-light transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{sendingOtp ? 'Sending OTP...' : otpSent ? 'Resend OTP' : 'Send OTP for CIBIL Check'}</span>
                </button>
              </div>

              <label className="flex items-start gap-2 cursor-pointer text-[11px] text-zinc-400 leading-relaxed">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 accent-amber-400 rounded"
                />
                <span>{DEFAULT_CONSENT}</span>
              </label>

              {otpSent && (
                <div className="space-y-2.5 pt-1">
                  {otpInfoMsg && (
                    <p className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">
                      {otpInfoMsg}
                    </p>
                  )}

                  {testOtpHint && (
                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                      <span>
                        Satmat Test Case OTP: <strong className="font-mono text-sm text-akr-gold">{testOtpHint}</strong>
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold">Test Mode</span>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Enter 6-digit OTP"
                      maxLength={6}
                      className="flex-1 bg-[#121216] border border-zinc-700 text-white rounded-xl px-3 py-2 text-xs font-mono tracking-[0.25em] outline-none focus:border-akr-gold"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyOtpAndCheckCibil}
                      disabled={verifyingCibil || otpCode.trim().length !== 6}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{verifyingCibil ? 'Checking CIBIL...' : 'Verify OTP & Check Score'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-emerald-950/50 via-[#15181C] to-[#141418] border border-emerald-500/40 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-400 block">
                    CIBIL Credit Score Checked ({cibilResult.cibilMode === 'live' ? 'Live Bureau' : 'Test Case'})
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="text-2xl font-serif font-extrabold text-white">
                      {cibilResult.cibilScore}
                    </span>
                    <span className="text-xs text-zinc-400 font-mono">/ 900</span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                        cibilResult.cibilScore >= 750
                          ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/40'
                          : cibilResult.cibilScore >= 700
                            ? 'text-akr-gold bg-amber-500/15 border-amber-500/40'
                            : cibilResult.cibilScore >= 650
                              ? 'text-amber-300 bg-amber-500/10 border-amber-500/30'
                              : 'text-red-300 bg-red-500/15 border-red-500/40'
                      }`}
                    >
                      {cibilResult.cibilScoreBand}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCibilResult(null);
                    setOtpSent(false);
                    setOtpCode('');
                  }}
                  className="text-[11px] text-zinc-400 hover:text-akr-gold inline-flex items-center gap-1 cursor-pointer"
                  title="Re-verify mobile OTP & re-check CIBIL"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Re-check</span>
                </button>
              </div>

              <div className="text-[11px] text-zinc-400 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-500/20">
                <span>
                  Mobile OTP Verified • Ref: <strong className="font-mono text-zinc-200">{cibilResult.cibilReferenceNumber}</strong>
                </span>
                <span className="text-emerald-300">Full credit report attached for Admin approval</span>
              </div>
            </div>
          )}
        </div>

        {/* Notice of IST Timings & Redirection */}
        <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-400 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-akr-gold flex-shrink-0 mt-0.5" />
          <span>
            Upon submission, your application will be routed to the AKR Credit Capital Admin team under the{' '}
            <strong className="text-white">Card Requests</strong> portal for verification and card dispatch.
          </span>
        </div>

        {/* Sticky Action Buttons */}
        <div className="sticky bottom-0 bg-[#141417]/95 backdrop-blur-md pt-3 pb-3 sm:pb-2 -mx-4 sm:-mx-5 px-4 sm:px-5 border-t border-zinc-800 flex items-center justify-end gap-2.5 mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-semibold hover:bg-zinc-700 transition-colors"
          >
            Cancel
          </button>
          <GoldButton type="submit" isLoading={submitting} className="flex-1 sm:flex-none">
            Submit Card Application
          </GoldButton>
        </div>
      </form>
    </Modal>
  );
};
