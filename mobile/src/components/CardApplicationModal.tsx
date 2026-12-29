import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { AlertCircle, Camera, CheckCircle, CreditCard, Upload, X } from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { useMobileStore } from '../core/store';
import { CardRequest, CardType } from '../core/shared';
import { GoldButton } from './Buttons';
import { InputField } from './InputField';
import { COLORS, RADII } from '../theme/colors';

interface Props {
  card: CardType | null;
  visible: boolean;
  onClose: () => void;
  onSuccess: (req: CardRequest) => void;
}

const DEFAULT_CONSENT =
  'I hereby authorize Pooja Finstock International Limited (PFIL Finance) / AKR Credit Capital to fetch and verify my credit report from authorized credit bureaus for card eligibility assessment.';

export const CardApplicationModal: React.FC<Props> = ({ card, visible, onClose, onSuccess }) => {
  const consumer = useMobileStore((s) => s.consumerSession?.consumer);

  const [fullName, setFullName] = useState(consumer?.name || '');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [profileImage, setProfileImage] = useState(consumer?.avatarUrl || '');
  const [phone, setPhone] = useState(consumer?.mobile || '');
  const [email, setEmail] = useState(consumer?.email || '');
  const [address, setAddress] = useState(consumer?.address || '');
  const [panNumber, setPanNumber] = useState('');
  const [aadharNumber, setAadharNumber] = useState('');
  const [monthlyIncome, setMonthlyIncome] = useState('65000');
  const [panDocName, setPanDocName] = useState('');
  const [panDocData, setPanDocData] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!card) return null;

  const pickProfilePhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Required', 'Allow photo library access to upload your profile photo.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.65,
        base64: true,
      });
      if (res.canceled || !res.assets?.[0]) return;

      const asset = res.assets[0];
      setUploadingPhoto(true);
      try {
        const s3Url = await mobileApi.uploadImage(
          asset.uri,
          asset.fileName || 'avatar.jpg',
          asset.mimeType || 'image/jpeg',
          'avatars'
        );
        setProfileImage(s3Url);
      } catch {
        if (asset.base64) {
          setProfileImage(`data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`);
        } else {
          setProfileImage(asset.uri);
        }
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const pickPanDocument = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'application/pdf'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const file = res.assets[0];
      setPanDocName(file.name);
      try {
        const s3Url = await mobileApi.uploadImage(
          file.uri,
          file.name,
          file.mimeType || 'image/jpeg',
          'documents'
        );
        setPanDocData(s3Url);
      } catch {
        setPanDocData(file.uri);
      }
    } catch {}
  };

  const handleSubmit = async () => {
    setError(null);
    if (!fullName.trim()) return setError('Full Name is required.');
    if (!dateOfBirth.trim()) return setError('Date of Birth (YYYY-MM-DD) is required.');
    const dob = new Date(dateOfBirth.trim());
    const age = (Date.now() - dob.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
    if (isNaN(dob.getTime()) || age < 18 || age > 100) {
      return setError('Applicant must be at least 18 years old (format: YYYY-MM-DD).');
    }
    if (!profileImage) return setError('Please upload your Profile Photo.');
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length !== 10) return setError('Enter a valid 10-digit mobile number.');
    if (address.trim().length < 6) return setError('Enter your complete residential address.');
    const cleanPan = panNumber.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      return setError('Enter a valid 10-character PAN (e.g. ABCDE1234F).');
    }
    const cleanAadhar = aadharNumber.replace(/\s/g, '');
    if (!/^\d{12}$/.test(cleanAadhar)) return setError('Enter a valid 12-digit Aadhaar number.');
    if (!panDocName) return setError('Please attach your PAN document.');
    if (!consentAccepted) return setError('Please accept credit bureau consent.');

    try {
      setSubmitting(true);
      const req = await mobileApi.submitCardRequest({
        consumerId: consumer?.id,
        cardTypeId: card.id,
        cardTypeName: card.name,
        fullName: fullName.trim(),
        dateOfBirth: dateOfBirth.trim(),
        profileImage,
        phone: cleanPhone,
        email: email.trim() || undefined,
        address: address.trim(),
        panNumber: cleanPan,
        aadharNumber: cleanAadhar.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3'),
        panDocName,
        panDocData: panDocData || panDocName,
        monthlyIncome: monthlyIncome ? Number(monthlyIncome) : undefined,
        customerConsent: DEFAULT_CONSENT,
      });
      onSuccess(req);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Card Application &amp; KYC</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <X size={18} color="#FFF" />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.cardBanner}>
            <CreditCard size={20} color={COLORS.gold} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTag}>SELECTED PRIVILEGE CARD</Text>
              <Text style={styles.cardTitle}>{card.name}</Text>
            </View>
            <Text style={styles.feeText}>
              {card.charges.annualFee === 0 ? 'FREE' : `₹${card.charges.annualFee}/yr`}
            </Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <AlertCircle size={15} color={COLORS.dangerLight} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {/* Profile Photo Picker */}
          <View style={styles.photoRow}>
            <View style={styles.photoCircle}>
              {profileImage ? (
                <Image source={{ uri: profileImage }} style={styles.photoImg} />
              ) : (
                <Camera size={24} color={COLORS.gold} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.photoTitle}>Applicant Profile Photo *</Text>
              <Text style={styles.photoSub}>Required for card KYC verification</Text>
              <TouchableOpacity onPress={pickProfilePhoto} disabled={uploadingPhoto} style={styles.uploadBtn}>
                {uploadingPhoto ? (
                  <ActivityIndicator size="small" color={COLORS.gold} />
                ) : (
                  <Upload size={14} color={COLORS.gold} />
                )}
                <Text style={styles.uploadBtnText}>
                  {uploadingPhoto ? 'Uploading...' : profileImage ? 'Change Photo' : 'Upload Photo'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <InputField label="Full Name (as on PAN) *" value={fullName} onChangeText={setFullName} />
          <InputField
            label="Date of Birth (YYYY-MM-DD) *"
            placeholder="1996-05-14"
            value={dateOfBirth}
            onChangeText={setDateOfBirth}
          />
          <InputField
            label="Mobile Number *"
            keyboardType="phone-pad"
            maxLength={10}
            value={phone}
            onChangeText={(t) => setPhone(t.replace(/[^0-9]/g, ''))}
          />
          <InputField
            label="Email"
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />
          <InputField label="Residential Address *" multiline value={address} onChangeText={setAddress} />
          <InputField
            label="PAN Number *"
            placeholder="ABCDE1234F"
            autoCapitalize="characters"
            maxLength={10}
            value={panNumber}
            onChangeText={(t) => setPanNumber(t.toUpperCase())}
          />
          <InputField
            label="Aadhaar Number (12 Digits) *"
            placeholder="123456789012"
            keyboardType="numeric"
            maxLength={12}
            value={aadharNumber}
            onChangeText={(t) => setAadharNumber(t.replace(/[^0-9]/g, ''))}
          />
          <InputField
            label="Monthly Income (₹)"
            keyboardType="numeric"
            value={monthlyIncome}
            onChangeText={(t) => setMonthlyIncome(t.replace(/[^0-9]/g, ''))}
          />

          {/* PAN Document Picker */}
          <TouchableOpacity onPress={pickPanDocument} style={styles.docBox}>
            <Upload size={16} color={COLORS.gold} />
            <Text style={styles.docText}>
              {panDocName ? `Attached: ${panDocName}` : 'Tap to Upload PAN Card Image / PDF *'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setConsentAccepted(!consentAccepted)} style={styles.consentRow}>
            <View style={[styles.checkBox, consentAccepted && styles.checkBoxOn]}>
              {consentAccepted && <CheckCircle size={13} color="#000" />}
            </View>
            <Text style={styles.consentText}>{DEFAULT_CONSENT}</Text>
          </TouchableOpacity>

          <GoldButton title="Submit Card Application" onPress={handleSubmit} loading={submitting} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  headerTitle: { color: '#FFF', fontSize: 16, fontWeight: '800' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { padding: 18, paddingBottom: 40 },
  cardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: RADII.button,
    backgroundColor: '#1E1708',
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    marginBottom: 14,
  },
  cardTag: { color: COLORS.gold, fontSize: 9, fontWeight: '800' },
  cardTitle: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  feeText: { color: COLORS.gold, fontSize: 12, fontWeight: '800' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: RADII.button,
    backgroundColor: 'rgba(127,29,29,0.45)',
    borderColor: 'rgba(220,38,38,0.5)',
    borderWidth: 1,
    marginBottom: 14,
  },
  errorText: { color: '#FCA5A5', fontSize: 12, flex: 1 },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderRadius: RADII.button,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  photoCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#1E180B',
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoImg: { width: '100%', height: '100%' },
  photoTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  photoSub: { color: COLORS.textMuted, fontSize: 11, marginBottom: 6 },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    backgroundColor: 'rgba(212,175,55,0.1)',
  },
  uploadBtnText: { color: COLORS.gold, fontSize: 11, fontWeight: '700' },
  docBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: RADII.button,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderGold,
    backgroundColor: 'rgba(212,175,55,0.06)',
    marginBottom: 14,
  },
  docText: { color: COLORS.goldLight, fontSize: 12, fontWeight: '700', flex: 1 },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 16 },
  checkBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkBoxOn: { backgroundColor: COLORS.gold, borderColor: COLORS.gold },
  consentText: { color: COLORS.textMuted, fontSize: 11, lineHeight: 16, flex: 1 },
});
