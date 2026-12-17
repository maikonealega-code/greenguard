import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { ComponentProps } from 'react';
import { CITIZEN_ID_TYPES } from '../constants/buugBarangays';
import { FONTS, FONT_SIZE } from '../constants/typography';
import { useAppTheme } from '../constants/theme';
import BubbleBackground from '../components/BubbleBackground';
import FaceScannerModal from '../components/FaceScannerModal';
import { useAuthSession } from '../hooks/useAuthSession';
import { checkIsOnline, uploadPhoto } from '../utils/offlineSync';
import { fetchCitizenProfile, updateCitizenLiveSelfie, updateCitizenValidId } from '../utils/userProfile';

const PROFILE_PHOTO_KEY = 'greenguard_profile_photo_uri';

export default function ProfileScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { user } = useAuthSession();
  const styles = makeStyles(colors);
  const [profile, setProfile] = useState<import('../utils/userProfile').CitizenProfile | null>(null);
  const [customAvatarUri, setCustomAvatarUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(false);
  const [draftIdType, setDraftIdType] = useState<string>(CITIZEN_ID_TYPES[0]);
  const [draftIdPhotoUri, setDraftIdPhotoUri] = useState<string | null>(null);
  const [savingId, setSavingId] = useState(false);
  const [faceScannerOpen, setFaceScannerOpen] = useState(false);
  const [savingSelfie, setSavingSelfie] = useState(false);

  const uid = user?.uid;

  useFocusEffect(
    useCallback(() => {
      let active = true;

      const loadProfile = async () => {
        if (!uid) {
          if (active) {
            setProfile(null);
            setCustomAvatarUri(null);
            setLoading(false);
          }
          return;
        }
        if (active) setLoading(true);
        try {
          const [data, localAvatar] = await Promise.all([
            fetchCitizenProfile(uid),
            AsyncStorage.getItem(`${PROFILE_PHOTO_KEY}:${uid}`).catch(() => null),
          ]);
          if (active) {
            setProfile(data);
            setCustomAvatarUri(localAvatar || data?.profilePhotoUrl || null);
          }
        } catch {
          if (active) setProfile(null);
        } finally {
          if (active) setLoading(false);
        }
      };

      void loadProfile();
      return () => {
        active = false;
      };
    }, [uid])
  );

  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const getGenderLabel = (gender: string) => {
    const labels: Record<string, string> = {
      male: 'Male',
      female: 'Female',
      other: 'Other',
      prefer_not_to_say: 'Prefer not to say',
    };
    return labels[gender] || gender;
  };

  const showNotice = (title: string, msg: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}: ${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  };

  const openIdEditor = () => {
    if (!profile) return;
    setDraftIdType(profile.idType || CITIZEN_ID_TYPES[0]);
    setDraftIdPhotoUri(profile.idPhotoUrl || null);
    setEditingId(true);
  };

  const pickUpdatedIdPhoto = async (fromCamera: boolean) => {
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showNotice('Camera needed', 'Allow camera access to take a photo of your Valid ID.');
          return;
        }
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.72,
          allowsEditing: true,
        });
        if (!result.canceled && result.assets[0]?.uri) {
          setDraftIdPhotoUri(result.assets[0].uri);
        }
      } else {
        if (Platform.OS !== 'web') {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            showNotice('Gallery needed', 'Allow photo access to choose your Valid ID.');
            return;
          }
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.72,
          allowsEditing: true,
        });
        if (!result.canceled && result.assets[0]?.uri) {
          setDraftIdPhotoUri(result.assets[0].uri);
        }
      }
    } catch {
      showNotice('Photo error', 'Could not select an ID photo. Please try again.');
    }
  };

  const saveUpdatedId = async () => {
    if (!profile || savingId) return;
    if (!draftIdPhotoUri) {
      showNotice('Missing photo', 'Please take or choose a photo of your Valid ID.');
      return;
    }

    const online = await checkIsOnline(3500);
    if (!online) {
      showNotice('Offline', 'An internet connection is required to update your Valid ID.');
      return;
    }

    setSavingId(true);
    try {
      const nextUrl = draftIdPhotoUri.startsWith('http')
        ? draftIdPhotoUri
        : await uploadPhoto(draftIdPhotoUri);
      if (!nextUrl) {
        showNotice('Upload failed', 'Could not upload your Valid ID photo. Please try again.');
        return;
      }

      await updateCitizenValidId(profile.uid, draftIdType, nextUrl);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              idType: draftIdType,
              idPhotoUrl: nextUrl,
              verificationStatus: 'pending',
              updatedAt: new Date().toISOString(),
            }
          : prev
      );
      setEditingId(false);
      showNotice('Valid ID updated', 'Your Valid ID type and photo have been updated for MENRO review.');
    } catch {
      showNotice('Save failed', 'Could not update your Valid ID right now. Please try again.');
    } finally {
      setSavingId(false);
    }
  };

  const handleUpdatedLiveSelfie = async (res: {
    uri: string;
    faceCheckPassed: boolean;
    faceCheckNote: string;
  }) => {
    setFaceScannerOpen(false);
    if (!profile || savingSelfie) return;

    const online = await checkIsOnline(3500);
    if (!online) {
      showNotice('Offline', 'An internet connection is required to update your live selfie.');
      return;
    }

    setSavingSelfie(true);
    try {
      const nextSelfieUrl = await uploadPhoto(res.uri);
      if (!nextSelfieUrl) {
        showNotice('Upload failed', 'Could not upload your live selfie. Please try again.');
        return;
      }

      await updateCitizenLiveSelfie(profile.uid, nextSelfieUrl, res.faceCheckPassed, res.faceCheckNote);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              selfiePhotoUrl: nextSelfieUrl,
              faceCheckPassed: res.faceCheckPassed,
              faceCheckNote: res.faceCheckNote,
              verificationStatus: 'pending',
              updatedAt: new Date().toISOString(),
            }
          : prev
      );
      showNotice('Live Selfie updated', 'Your live verification selfie has been updated for MENRO review.');
    } catch {
      showNotice('Save failed', 'Could not update your live selfie right now. Please try again.');
    } finally {
      setSavingSelfie(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.page}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/settings'))} accessibilityLabel="Go back">
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <View style={styles.backButton} />
        </View>
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading your profile…</Text>
        </View>
        <BubbleBackground />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.page}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/settings'))} accessibilityLabel="Go back">
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <View style={styles.backButton} />
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.emptyCard}>
            <Ionicons name="person-circle-outline" size={64} color={colors.muted} />
            <Text style={styles.emptyTitle}>No profile found</Text>
            <Text style={styles.emptySubtitle}>
              Your citizen profile has not been completed yet.
            </Text>
            <TouchableOpacity style={styles.completeButton} onPress={() => router.replace('/auth')}>
              <Text style={styles.completeButtonText}>Complete Profile</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
        <BubbleBackground />
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/settings'))} accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Profile</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Profile Header Card */}
        <View style={styles.card}>
          <View style={styles.profileHeader}>
            <View style={styles.avatarLarge}>
              {customAvatarUri || profile.profilePhotoUrl || profile.selfiePhotoUrl ? (
                <Image
                  source={{ uri: customAvatarUri || profile.profilePhotoUrl || profile.selfiePhotoUrl }}
                  style={styles.avatarImageLarge}
                />
              ) : (
                <Ionicons name="person" size={36} color={colors.forest} />
              )}
            </View>
            <View style={styles.headerInfo}>
              <Text style={styles.fullName}>{profile.fullName}</Text>
              <Text style={styles.uidText}>User ID: {profile.uid}</Text>
              <View style={styles.badgesRow}>
                <View style={[
                  styles.badge,
                  { backgroundColor: profile.verificationStatus === 'verified' ? colors.forestSoft : profile.verificationStatus === 'pending' ? '#FEF3C7' : '#FBE3E0' }
                ]}>
                  <Text style={[
                    styles.badgeText,
                    { color: profile.verificationStatus === 'verified' ? colors.forest : profile.verificationStatus === 'pending' ? '#B45309' : '#B03A2E' }
                  ]}>
                    {profile.verificationStatus === 'verified' ? '✓ Verified' : profile.verificationStatus === 'pending' ? '⏳ Pending' : '✗ Rejected'}
                  </Text>
                </View>
                <View style={[styles.badge, { backgroundColor: profile.faceCheckPassed ? colors.forestSoft : '#FBE3E0' }]}>
                  <Text style={[styles.badgeText, { color: profile.faceCheckPassed ? colors.forest : '#B03A2E' }]}>
                    {profile.faceCheckPassed ? '✓ Face Verified' : '✗ Face Pending'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* Personal Information */}
        <Text style={styles.sectionTitle}>Personal Information</Text>
        <View style={styles.card}>
          <ProfileInfoRow icon="person-outline" label="Full Name" value={profile.fullName} colors={colors} styles={styles} />
          <Divider style={styles.divider} styles={styles} />
          <ProfileInfoRow icon="mail-outline" label="Email" value={profile.email} colors={colors} styles={styles} />
          <Divider style={styles.divider} styles={styles} />
          <ProfileInfoRow icon="call-outline" label="Mobile Number" value={profile.phone} colors={colors} styles={styles} />
          <Divider style={styles.divider} styles={styles} />
          <ProfileInfoRow icon="calendar-outline" label="Age" value={`${profile.age} years old`} colors={colors} styles={styles} />
          <Divider style={styles.divider} styles={styles} />
          <ProfileInfoRow icon="person-outline" label="Gender" value={getGenderLabel(profile.gender)} colors={colors} styles={styles} />
        </View>

        {/* Address Information */}
        <Text style={styles.sectionTitle}>Address</Text>
        <View style={styles.card}>
          <ProfileInfoRow icon="location-outline" label="Barangay" value={profile.barangay} colors={colors} styles={styles} />
          <Divider style={styles.divider} styles={styles} />
          <ProfileInfoRow icon="map-outline" label="Purok / Sitio / Street" value={profile.purok} colors={colors} styles={styles} />
          <Divider style={styles.divider} styles={styles} />
          <ProfileInfoRow icon="home-outline" label="Complete Address" value={profile.address} colors={colors} styles={styles} />
        </View>

        {/* ID Verification */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>ID Verification</Text>
          <TouchableOpacity onPress={editingId ? () => setEditingId(false) : openIdEditor}>
            <Text style={styles.editActionText}>{editingId ? 'Cancel' : 'Update Valid ID'}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          {editingId ? (
            <View style={styles.idEditBox}>
              <Text style={styles.photoLabel}>Select Valid ID Type</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.idChipScroll}
              >
                {CITIZEN_ID_TYPES.map((type) => {
                  const active = draftIdType === type;
                  return (
                    <TouchableOpacity
                      key={type}
                      style={[styles.idChip, active && styles.idChipActive]}
                      onPress={() => setDraftIdType(type)}
                    >
                      <Text style={[styles.idChipText, active && styles.idChipTextActive]}>
                        {type}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={[styles.photoLabel, { marginTop: 12 }]}>
                New Valid ID Photo ({draftIdType})
              </Text>
              {draftIdPhotoUri ? (
                <Image source={{ uri: draftIdPhotoUri }} style={styles.photoImageLarge} resizeMode="contain" />
              ) : null}

              <View style={styles.idPickerRow}>
                <TouchableOpacity
                  style={styles.idSecondaryBtn}
                  onPress={() => void pickUpdatedIdPhoto(true)}
                  disabled={savingId}
                >
                  <Ionicons name="camera-outline" size={16} color={colors.forest} />
                  <Text style={styles.idSecondaryBtnText}>Take Photo</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.idSecondaryBtn}
                  onPress={() => void pickUpdatedIdPhoto(false)}
                  disabled={savingId}
                >
                  <Ionicons name="images-outline" size={16} color={colors.forest} />
                  <Text style={styles.idSecondaryBtnText}>Gallery</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.saveIdBtn, savingId && { opacity: 0.6 }]}
                onPress={() => void saveUpdatedId()}
                disabled={savingId}
              >
                {savingId ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveIdBtnText}>Save Valid ID</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <ProfileInfoRow icon="card-outline" label="Valid ID Type" value={profile.idType} colors={colors} styles={styles} />
              <Divider style={styles.divider} styles={styles} />
              <View style={styles.photoBlock}>
                <Text style={styles.photoLabel}>Valid ID Photo</Text>
                {profile.idPhotoUrl ? (
                  <Image source={{ uri: profile.idPhotoUrl }} style={styles.photoImageLarge} resizeMode="contain" />
                ) : (
                  <View style={styles.photoPlaceholderBox}>
                    <Ionicons name="card-outline" size={28} color={colors.muted} />
                    <Text style={styles.photoPlaceholder}>No ID photo uploaded</Text>
                  </View>
                )}
              </View>
            </>
          )}
          <Divider style={styles.divider} styles={styles} />
          <View style={styles.photoBlock}>
            <View style={styles.selfieHeaderRow}>
              <Text style={styles.photoLabel}>Live Selfie</Text>
              <TouchableOpacity
                onPress={() => setFaceScannerOpen(true)}
                disabled={savingSelfie}
              >
                <Text style={styles.editActionText}>
                  {savingSelfie ? 'Saving…' : 'Retake Live Selfie'}
                </Text>
              </TouchableOpacity>
            </View>
            {profile.selfiePhotoUrl ? (
              <Image source={{ uri: profile.selfiePhotoUrl }} style={styles.photoImageLarge} resizeMode="cover" />
            ) : (
              <View style={styles.photoPlaceholderBox}>
                <Ionicons name="camera-outline" size={28} color={colors.muted} />
                <Text style={styles.photoPlaceholder}>No selfie uploaded</Text>
              </View>
            )}
          </View>
        </View>

        {/* Account Information */}
        <Text style={styles.sectionTitle}>Account</Text>
        <View style={styles.card}>
          <ProfileInfoRow icon="shield-outline" label="Auth Provider" value={profile.authProvider === 'google' ? 'Google' : 'Email & Password'} colors={colors} styles={styles} />
          <Divider style={styles.divider} styles={styles} />
          <ProfileInfoRow icon="calendar-outline" label="Account Created" value={formatDate(profile.createdAt)} colors={colors} styles={styles} />
          <Divider style={styles.divider} styles={styles} />
          <ProfileInfoRow icon="refresh-outline" label="Last Updated" value={formatDate(profile.updatedAt)} colors={colors} styles={styles} />
        </View>

        <Text style={styles.footer}>GreenGuard · Buug MENRO · Zamboanga Sibugay</Text>
      </ScrollView>
      <BubbleBackground />
      <FaceScannerModal
        visible={faceScannerOpen}
        idPhotoUri={profile.idPhotoUrl}
        onClose={() => setFaceScannerOpen(false)}
        onVerified={(res) => void handleUpdatedLiveSelfie(res)}
      />
    </View>
  );
}

function ProfileInfoRow({ icon, label, value, colors, styles }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; value: string; colors: ReturnType<typeof useAppTheme>['colors']; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.iconBox}><Ionicons name={icon} size={20} color={colors.forest} /></View>
      <View style={styles.infoCopy}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue} numberOfLines={2}>{value}</Text>
      </View>
    </View>
  );
}

function Divider({ style, styles }: { style?: any; styles: ReturnType<typeof makeStyles> }) {
  return <View style={[styles.divider, style]} />;
}

function makeStyles(colors: ReturnType<typeof useAppTheme>['colors']) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.bg },
    header: { height: 104, paddingTop: 42, paddingHorizontal: 18, backgroundColor: colors.forest, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    backButton: { width: 40, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
    headerTitle: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 19 },
    loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60 },
    loadingText: { color: colors.muted, fontFamily: FONTS.regular, fontSize: FONT_SIZE.base },
    content: { padding: 18, paddingBottom: 40 },
    refreshControl: { padding: 10 },
    sectionTitle: { color: colors.text, fontFamily: FONTS.bold, fontSize: FONT_SIZE.base, marginTop: 15, marginBottom: 9, marginLeft: 3 },
    card: { backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: 17, overflow: 'hidden' },
    profileHeader: { padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 },
    avatarLarge: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.forestSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    avatarImageLarge: { width: '100%', height: '100%' },
    headerInfo: { flex: 1 },
    fullName: { color: colors.text, fontFamily: FONTS.bold, fontSize: FONT_SIZE.lg },
    uidText: { color: colors.muted, fontFamily: FONTS.regular, fontSize: FONT_SIZE.xs, marginTop: 2 },
    badgesRow: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
    badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
    badgeText: { fontFamily: FONTS.semiBold, fontSize: FONT_SIZE.xs },
    infoRow: { minHeight: 56, paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 11 },
    iconBox: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.forestSoft, alignItems: 'center', justifyContent: 'center' },
    infoCopy: { flex: 1 },
    infoLabel: { color: colors.textSecondary, fontFamily: FONTS.regular, fontSize: FONT_SIZE.xs },
    infoValue: { color: colors.text, fontFamily: FONTS.semiBold, fontSize: FONT_SIZE.sm, marginTop: 1 },
    divider: { height: 1, backgroundColor: colors.border, marginLeft: 62 },
    photoBlock: { padding: 13 },
    photoLabel: { color: colors.textSecondary, fontFamily: FONTS.regular, fontSize: FONT_SIZE.sm, marginBottom: 8 },
    photoImageLarge: { width: '100%', height: 220, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.forestSoft },
    photoPlaceholderBox: { height: 140, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 8 },
    photoPlaceholder: { color: colors.muted, fontFamily: FONTS.regular, fontSize: FONT_SIZE.xs, textAlign: 'center' },
    emptyCard: { alignItems: 'center', padding: 40, gap: 12 },
    emptyTitle: { color: colors.text, fontFamily: FONTS.bold, fontSize: FONT_SIZE.base },
    emptySubtitle: { color: colors.muted, fontFamily: FONTS.regular, fontSize: FONT_SIZE.sm, textAlign: 'center' },
    completeButton: { marginTop: 8, paddingVertical: 12, paddingHorizontal: 24, backgroundColor: colors.forest, borderRadius: 10 },
    completeButtonText: { color: '#FFFFFF', fontFamily: FONTS.semiBold, fontSize: FONT_SIZE.sm },
    sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 15, marginBottom: 9, paddingHorizontal: 3 },
    selfieHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
    editActionText: { color: colors.forest, fontFamily: FONTS.bold, fontSize: FONT_SIZE.xs },
    idEditBox: { padding: 14 },
    idChipScroll: { gap: 8, paddingVertical: 4 },
    idChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
    idChipActive: { backgroundColor: colors.forest, borderColor: colors.forest },
    idChipText: { fontSize: FONT_SIZE.xs, fontFamily: FONTS.semiBold, color: colors.textSecondary },
    idChipTextActive: { color: '#FFFFFF' },
    idPickerRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
    idSecondaryBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
    idSecondaryBtnText: { color: colors.forest, fontFamily: FONTS.bold, fontSize: FONT_SIZE.xs },
    saveIdBtn: { marginTop: 12, backgroundColor: colors.forest, borderRadius: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
    saveIdBtnText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: FONT_SIZE.sm },
    footer: { textAlign: 'center', color: colors.muted, fontFamily: FONTS.regular, fontSize: FONT_SIZE.xs, marginTop: 18 },
  });
}