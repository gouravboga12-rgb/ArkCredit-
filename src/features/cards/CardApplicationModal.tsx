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
  Camera,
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
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [profileImage, setProfileImage] = useState<string>(consumer?.avatarUrl || '');
  const [profileUploading, setProfileUploading] = useState(false);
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

  // Credit Bureau Consent (used silently by Admin underwriting upon submission)
  const DEFAULT_CONSENT =
    'I hereby authorize Pooja Finstock International Limited (PFIL Finance) / AKR Credit Capital to fetch and verify my credit report from authorized credit bureaus for card eligibility assessment.';
  const [consentAccepted, setConsentAccepted] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!card) return null;

  const compressImageToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(reader.result as string);
        img.onload = () => {
          const maxDim = 320;
          const scale = Math.min(1, maxDim / Math.max(img.width || 320, img.height || 320));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(reader.result as string);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    });

  const handleProfileImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      setProfileUploading(true);
      try {
        const s3Url = await consumerApi.uploadProfileImage(file);
        if (s3Url) {
          setProfileImage(s3Url);
          return;
        }
      } catch {
        // Fallback to compressed inline image if S3 upload isn't available
      }
      const compressed = await compressImageToDataUrl(file);
      setProfileImage(compressed);
    } catch (err: any) {
      setError(err.message || 'Could not process profile photo.');
    } finally {
      setProfileUploading(false);
    }
  };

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validations
    const nameParts = fullName.trim().split(/\s+/).filter(Boolean);
    if (nameParts.length < 2 || fullName.trim().length < 3) {
      setError('Please enter both First Name and Last Name as printed on your PAN card (for accurate Credit Bureau check).');
      return;
    }
    if (!dateOfBirth) {
      setError('Please enter your Date of Birth as printed on your PAN card.');
      return;
    }
    const dobDate = new Date(dateOfBirth);
    const ageYears = (Date.now() - dobDate.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
    if (Number.isNaN(dobDate.getTime()) || ageYears < 18 || ageYears > 100) {
      setError('Applicant must be at least 18 years old with a valid Date of Birth.');
      return;
    }
    if (!profileImage) {
      setError('Please upload your Profile Photo so it can be verified and updated on your account.');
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
    if (!consentAccepted) {
      setError('Please authorize credit eligibility verification to submit your application.');
      return;
    }

    try {
      setSubmitting(true);
      const req = await consumerApi.submitCardRequest({
        consumerId: consumer?.id,
        cardTypeId: card.id,
        cardTypeName: card.name,
        fullName: fullName.trim(),
        dateOfBirth,
        profileImage,
        phone: cleanPhone,
        email: email.trim() || undefined,
        address: address.trim(),
        panNumber: cleanPan,
        aadharNumber: cleanAadhar.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3'),
        panDocName,
        panDocData,
        monthlyIncome: monthlyIncome ? Number(monthlyIncome) : undefined,
        customerConsent: DEFAULT_CONSENT,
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
          <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 text-zinc-400">
            <User className="w-3.5 h-3.5 text-akr-gold" />
            <span>1. Personal, Photo & Contact Details</span>
          </h4>

          {/* Profile Image Upload */}
          <div className="p-3 rounded-xl bg-[#16161B] border border-zinc-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {profileImage ? (
                <img
                  src={profileImage}
                  alt="Applicant Profile"
                  className="w-12 h-12 rounded-full object-cover border-2 border-akr-gold/60 flex-shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-400 flex items-center justify-center flex-shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <span className="text-xs font-bold text-white block">
                  Applicant Profile Photo *
                </span>
                <span className="text-[10px] text-zinc-400 block truncate">
                  {profileUploading
                    ? 'Uploading profile photo...'
                    : profileImage
                      ? 'Photo ready — will update your AKR profile'
                      : 'Upload clear passport/selfie photo (JPG/PNG)'}
                </span>
              </div>
            </div>

            <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-akr-gold/40 text-akr-gold text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer flex-shrink-0">
              <Camera className="w-3.5 h-3.5" />
              <span>{profileUploading ? 'Uploading...' : profileImage ? 'Change Photo' : 'Upload Photo'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleProfileImageUpload}
                className="hidden"
                disabled={profileUploading}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Full Name (as on PAN) *
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="First Name & Last Name (as per PAN)"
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
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
                maxLength={10}
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold font-mono"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                Date of Birth (as on PAN) *
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  max={new Date(Date.now() - 18 * 365.25 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)}
                  className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2.5 text-xs outline-none focus:border-akr-gold font-mono [color-scheme:dark]"
                  required
                />
              </div>
            </div>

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
                onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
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

        {/* Credit Eligibility Consent */}
        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#16161B] border border-zinc-800 cursor-pointer text-[11px] text-zinc-300 leading-relaxed">
          <input
            type="checkbox"
            checked={consentAccepted}
            onChange={(e) => setConsentAccepted(e.target.checked)}
            className="mt-0.5 accent-amber-400 rounded flex-shrink-0"
          />
          <span>{DEFAULT_CONSENT}</span>
        </label>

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
