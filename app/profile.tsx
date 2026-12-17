import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { ComponentProps } from 'react';
import { FONTS, FONT_SIZE } from '../constants/typography';
import { useAppTheme } from '../constants/theme';
import BubbleBackground from '../components/BubbleBackground';
import { useAuthSession } from '../hooks/useAuthSession';
import { fetchCitizenProfile } from '../utils/userProfile';

export default function ProfileScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { user } = useAuthSession();
  const styles = makeStyles(colors);
  const [profile, setProfile] = useState<import('../utils/userProfile').CitizenProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const uid = user?.uid;

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      if (!uid) {
        if (active) {
          setProfile(null);
          setLoading(false);
        }
        return;
      }
      if (active) setLoading(true);
      try {
        const data = await fetchCitizenProfile(uid);
        if (active) setProfile(data);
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
  }, [uid]);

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

  if (loading) {
    return (
      <View style={styles.page}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()} accessibilityLabel="Go back">
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <View style={styles.backButton} />
        </View>
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading your profileâ€¦</Text>
        </View>
        <BubbleBackground />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.page}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()} accessibilityLabel="Go back">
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
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()} accessibilityLabel="Go back">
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
              {profile.selfiePhotoUrl ? (
                <Image source={{ uri: profile.selfiePhotoUrl }} style={styles.avatarImageLarge} />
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
        <Text style={styles.sectionTitle}>ID Verification</Text>
        <View style={styles.card}>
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
          <Divider style={styles.divider} styles={styles} />
          <View style={styles.photoBlock}>
            <Text style={styles.photoLabel}>Live Selfie</Text>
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
    footer: { textAlign: 'center', color: colors.muted, fontFamily: FONTS.regular, fontSize: FONT_SIZE.xs, marginTop: 18 },
  });
}