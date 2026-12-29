import React, { useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Bell,
  Edit2,
  LogOut,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { disconnectMobileSocket } from '../core/socket';
import { useMobileStore } from '../core/store';
import { GoldButton } from '../components/Buttons';
import { InputField } from '../components/InputField';
import { StatusBadge } from '../components/StatusBadge';
import { checkForBackendOtaUpdate } from '../services/otaUpdates';
import { COLORS, RADII } from '../theme/colors';

export const ConsumerDetailsScreen: React.FC = () => {
  const consumerSession = useMobileStore((s) => s.consumerSession);
  const expoPushToken = useMobileStore((s) => s.expoPushToken);
  const updateConsumer = useMobileStore((s) => s.updateConsumer);
  const clearSession = useMobileStore((s) => s.clearSession);

  const consumer = consumerSession?.consumer;
  const prefs = consumer?.notificationPreferences || {
    pushEnabled: true,
    smsEnabled: true,
    emailEnabled: true,
    emiReminders: true,
    promotionalOffers: true,
  };

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(consumer?.name || '');
  const [editEmail, setEditEmail] = useState(consumer?.email || '');
  const [editAddress, setEditAddress] = useState(consumer?.address || '');
  const [saving, setSaving] = useState(false);
  const [checkingOta, setCheckingOta] = useState(false);

  const handleSaveProfile = async () => {
    if (!editName.trim()) return Alert.alert('Invalid Name', 'Name cannot be empty.');
    try {
      setSaving(true);
      const updated = await mobileApi.updateProfile({
        name: editName.trim(),
        email: editEmail.trim(),
        address: editAddress.trim(),
      });
      updateConsumer(updated);
      setEditOpen(false);
      Alert.alert('Saved', 'Profile updated successfully.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePref = async (key: keyof typeof prefs, value: boolean) => {
    const nextPrefs = { ...prefs, [key]: value };
    updateConsumer({ notificationPreferences: nextPrefs });
    await mobileApi.updateProfile({ notificationPreferences: nextPrefs }).catch(() => {});
  };

  const handleCheckOta = async () => {
    setCheckingOta(true);
    const res = await checkForBackendOtaUpdate(true);
    setCheckingOta(false);
    if (!res.isAvailable) {
      Alert.alert('App Up To Date', res.message || 'You are running the latest version.');
    }
  };

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          if (expoPushToken) {
            await mobileApi.unregisterPushToken(expoPushToken).catch(() => {});
          }
          disconnectMobileSocket();
          clearSession();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.pageTitle}>My Profile</Text>

        {/* Identity Card */}
        <View style={styles.profileCard}>
          <View style={styles.avatarCircle}>
            {consumer?.avatarUrl ? (
              <Image source={{ uri: consumer.avatarUrl }} style={styles.avatarImg} />
            ) : (
              <User size={28} color={COLORS.gold} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{consumer?.name || 'Customer'}</Text>
            <Text style={styles.accountId}>ID: {consumer?.accountNumber || consumer?.id}</Text>
            <View style={{ marginTop: 6 }}>
              <StatusBadge
                label={
                  consumer?.cardStatus === 'suspended'
                    ? 'Card Suspended'
                    : consumer?.cardApproved
                    ? 'Card Approved'
                    : 'Registered'
                }
                tone={
                  consumer?.cardStatus === 'suspended'
                    ? 'warning'
                    : consumer?.cardApproved
                    ? 'success'
                    : 'neutral'
                }
              />
            </View>
          </View>
          <TouchableOpacity
            onPress={() => {
              setEditName(consumer?.name || '');
              setEditEmail(consumer?.email || '');
              setEditAddress(consumer?.address || '');
              setEditOpen(true);
            }}
            style={styles.editIconBtn}
          >
            <Edit2 size={16} color={COLORS.gold} />
          </TouchableOpacity>
        </View>

        {/* Contact Info */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeader}>Contact Details</Text>
          <View style={styles.infoRow}>
            <Phone size={15} color={COLORS.textMuted} />
            <Text style={styles.infoText}>{consumer?.mobile || '-'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Mail size={15} color={COLORS.textMuted} />
            <Text style={styles.infoText}>{consumer?.email || '-'}</Text>
          </View>
          <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
            <MapPin size={15} color={COLORS.textMuted} />
            <Text style={styles.infoText}>{consumer?.address || 'Not provided'}</Text>
          </View>
        </View>

        {/* Notification Preferences */}
        <View style={styles.sectionCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Bell size={15} color={COLORS.gold} />
            <Text style={[styles.sectionHeader, { marginBottom: 0 }]}>Notification Alerts</Text>
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>External Push Notifications</Text>
            <Switch
              value={prefs.pushEnabled}
              onValueChange={(v) => handleTogglePref('pushEnabled', v)}
              trackColor={{ false: '#3F3F46', true: COLORS.goldDark }}
              thumbColor={prefs.pushEnabled ? COLORS.goldLight : '#A1A1AA'}
            />
          </View>
          <View style={[styles.switchRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.switchLabel}>EMI Due Tomorrow &amp; Overdue Reminders</Text>
            <Switch
              value={prefs.emiReminders}
              onValueChange={(v) => handleTogglePref('emiReminders', v)}
              trackColor={{ false: '#3F3F46', true: COLORS.goldDark }}
              thumbColor={prefs.emiReminders ? COLORS.goldLight : '#A1A1AA'}
            />
          </View>
        </View>

        {/* OTA App Updates */}
        <TouchableOpacity onPress={handleCheckOta} disabled={checkingOta} style={styles.otaRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <RefreshCw size={16} color={COLORS.gold} />
            <View>
              <Text style={styles.otaTitle}>App Version 1.0.0 (Over-The-Air)</Text>
              <Text style={styles.otaSub}>
                {checkingOta ? 'Checking backend for updates...' : 'Tap to check for latest app update'}
              </Text>
            </View>
          </View>
          <ShieldCheck size={16} color={COLORS.successLight} />
        </TouchableOpacity>

        {/* Sign Out */}
        <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
          <LogOut size={16} color={COLORS.dangerLight} />
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal visible={editOpen} animationType="slide" transparent onRequestClose={() => setEditOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalTop}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <TouchableOpacity onPress={() => setEditOpen(false)}>
                <X size={20} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>
            <InputField label="Full Name" value={editName} onChangeText={setEditName} />
            <InputField
              label="Email"
              autoCapitalize="none"
              keyboardType="email-address"
              value={editEmail}
              onChangeText={setEditEmail}
            />
            <InputField label="Address" multiline value={editAddress} onChangeText={setEditAddress} />
            <GoldButton title="Save Changes" onPress={handleSaveProfile} loading={saving} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 18, paddingBottom: 36 },
  pageTitle: { color: '#FFF', fontSize: 22, fontWeight: '800', marginBottom: 16 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    marginBottom: 16,
  },
  avatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#1E180B',
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  name: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  accountId: { color: COLORS.gold, fontSize: 12, fontWeight: '600', marginTop: 2 },
  editIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#121215',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCard: {
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  sectionHeader: { color: COLORS.gold, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginBottom: 10 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  infoText: { color: COLORS.textSecondary, fontSize: 13, flex: 1 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  switchLabel: { color: COLORS.textSecondary, fontSize: 12, flex: 1, paddingRight: 10 },
  otaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  otaTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  otaSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: RADII.button,
    backgroundColor: 'rgba(127,29,29,0.28)',
    borderWidth: 1,
    borderColor: 'rgba(220,38,38,0.45)',
  },
  logoutText: { color: COLORS.dangerLight, fontSize: 14, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 20,
    paddingBottom: 34,
  },
  modalTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { color: '#FFF', fontSize: 17, fontWeight: '800' },
});
