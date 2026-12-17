import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import { Alert, Image, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { FONTS, FONT_SIZE } from '../../constants/typography';
import { useAppTheme } from '../../constants/theme';
import BubbleBackground from '../../components/BubbleBackground';
import { signOutAndRequireSignIn } from '../../firebase';
import { useAuthSession } from '../../hooks/useAuthSession';
import { cancelCollectionReminders, isReminderEnabled, scheduleWeeklyCollectionReminders } from '../../utils/notifications';
import { uploadPhoto } from '../../utils/offlineSync';
import { fetchCitizenProfile, updateCitizenProfilePhoto } from '../../utils/userProfile';

const PROFILE_PHOTO_KEY = 'greenguard_profile_photo_uri';

export default function SettingsScreen() {
  const router = useRouter();
  const { darkMode, colors, setDarkMode } = useAppTheme();
  const { user } = useAuthSession();
  const styles = makeStyles(colors);
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [choosingPhoto, setChoosingPhoto] = useState(false);

  useEffect(() => {
    isReminderEnabled().then(setRemindersEnabled).catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;

    const loadPhoto = async () => {
      if (!user?.uid) {
        if (active) setProfilePhoto(null);
        return;
      }
      if (active) setProfilePhoto(null);
      try {
        const key = `${PROFILE_PHOTO_KEY}:${user.uid}`;
        let storedPhoto = await AsyncStorage.getItem(key);
        if (!storedPhoto && user.isAnonymous) {
          // Keep guest photos selected by earlier app versions on this device.
          storedPhoto = await AsyncStorage.getItem(PROFILE_PHOTO_KEY);
          if (storedPhoto) {
            await AsyncStorage.setItem(key, storedPhoto);
            await AsyncStorage.removeItem(PROFILE_PHOTO_KEY);
          }
        }
        if (!storedPhoto && !user.isAnonymous) {
          const citizenProfile = await fetchCitizenProfile(user.uid);
          if (citizenProfile?.profilePhotoUrl) {
            storedPhoto = citizenProfile.profilePhotoUrl;
            await AsyncStorage.setItem(key, storedPhoto);
          }
        }
        if (active) setProfilePhoto(storedPhoto);
      } catch {
        if (active) setProfilePhoto(null);
      }
    };

    void loadPhoto();
    return () => { active = false; };
  }, [user?.uid, user?.isAnonymous]);

  const changeProfilePhoto = async () => {
    if (choosingPhoto) return;
    setChoosingPhoto(true);
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Photo access needed', 'Allow photo access to choose a profile picture.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled || !result.assets[0]?.uri) return;
      const uri = result.assets[0].uri;
      if (!user?.uid) throw new Error('Account is not ready');
      await AsyncStorage.setItem(`${PROFILE_PHOTO_KEY}:${user.uid}`, uri);
      setProfilePhoto(uri);

      if (!user.isAnonymous) {
        const uploadedUrl = await uploadPhoto(uri);
        if (uploadedUrl) {
          await AsyncStorage.setItem(`${PROFILE_PHOTO_KEY}:${user.uid}`, uploadedUrl);
          setProfilePhoto(uploadedUrl);
          await updateCitizenProfilePhoto(user.uid, uploadedUrl).catch(() => undefined);
        }
      }
    } catch {
      Alert.alert('Could not update photo', 'Please try again.');
    } finally {
      setChoosingPhoto(false);
    }
  };

  const removeProfilePhoto = () => {
    if (!user?.uid) return;
    Alert.alert('Remove profile picture?', 'Your profile will return to its default icon on this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await AsyncStorage.removeItem(`${PROFILE_PHOTO_KEY}:${user.uid}`).catch(() => undefined);
          setProfilePhoto(null);
          if (!user.isAnonymous) {
            await updateCitizenProfilePhoto(user.uid, null).catch(() => undefined);
          }
        },
      },
    ]);
  };

  const toggleReminders = async (enabled: boolean) => {
    const ok = enabled
      ? await scheduleWeeklyCollectionReminders()
      : (await cancelCollectionReminders(), true);
    if (ok) setRemindersEnabled(enabled);
    else Alert.alert('Could not update notifications', 'Please try again.');
  };

  const showAbout = () => Alert.alert(
    'About GreenGuard',
    'GreenGuard helps residents of Buug report waste concerns and follow community cleanup updates.\n\nMunicipality of Buug · MENRO · Zamboanga Sibugay'
  );

  const copyUserId = async () => {
    if (!user?.uid) return;
    await Clipboard.setStringAsync(user.uid);
    Alert.alert('User ID copied', 'This unique ID can help MENRO identify the account linked to your reports.');
  };

  const performLogout = async () => {
    try {
      await signOutAndRequireSignIn();
      router.replace('/auth');
    } catch {
      const message = 'Check your connection and try again.';
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(`Could not sign out. ${message}`);
      } else {
        Alert.alert('Could not sign out', message);
      }
    }
  };

  const confirmLogout = () => {
    const message = 'Your reports will stay linked to this account. After signing out, GreenGuard will return to the sign-in form.';
    // React Native's Alert.alert is not displayed by React Native Web. Use the
    // browser confirmation dialog there so the web Settings button can proceed.
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Sign out?\n\n${message}`)) void performLogout();
      return;
    }

    Alert.alert('Sign out?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => { void performLogout(); } },
    ]);
  };

  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Account</Text>
        <View style={styles.card}>
          <View style={styles.profileRow}>
            <View style={styles.avatar}>
              {profilePhoto ? <Image source={{ uri: profilePhoto }} style={styles.avatarImage} /> : <Ionicons name="person" size={24} color={colors.forest} />}
            </View>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {user?.isAnonymous ? 'Guest profile' : (user?.displayName || 'GreenGuard account')}
              </Text>
              <Text style={styles.rowSubtitle} numberOfLines={2}>
                {user?.isAnonymous
                  ? 'Guest session · Reports are linked to this device ID'
                  : (user?.email || 'Signed-in account')}
              </Text>
              <TouchableOpacity onPress={copyUserId} accessibilityLabel="Copy unique user ID">
                <Text style={styles.rowSubtitle} numberOfLines={1}>User ID: {user?.uid || 'Loading…'} · Tap to copy</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.photoButton} onPress={changeProfilePhoto} disabled={choosingPhoto} accessibilityLabel="Choose profile picture">
              <Ionicons name="camera-outline" size={18} color={colors.forest} />
            </TouchableOpacity>
          </View>
          {profilePhoto && (
            <TouchableOpacity style={styles.removePhotoButton} onPress={removeProfilePhoto}>
              <Text style={styles.removePhotoText}>Remove picture</Text>
            </TouchableOpacity>
          )}
          {user && !user.isAnonymous ? (
            <>
              <View style={styles.divider} />
              <TouchableOpacity style={styles.settingRow} onPress={() => router.push('/profile')} activeOpacity={0.75}>
                <View style={styles.iconBox}><Ionicons name="person-outline" size={20} color={colors.forest} /></View>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>View Profile</Text>
                  <Text style={styles.rowSubtitle}>See your full citizen profile</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </TouchableOpacity>
              <View style={styles.divider} />
              <TouchableOpacity style={styles.logoutRow} onPress={confirmLogout} activeOpacity={0.75}>
                <View style={styles.logoutIconBox}><Ionicons name="log-out-outline" size={20} color={colors.danger} /></View>
                <Text style={styles.logoutText}>Sign out</Text>
                <Ionicons name="chevron-forward" size={17} color={colors.muted} />
              </TouchableOpacity>
            </>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>Community</Text>
        <View style={styles.card}>
          <SettingRow icon="megaphone-outline" title="Advisories" subtitle="View official MENRO updates" onPress={() => router.push('/announcements')} colors={colors} />
          <View style={styles.divider} />
          <View style={styles.settingRow}>
            <View style={styles.iconBox}><Ionicons name="notifications-outline" size={20} color={colors.forest} /></View>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Collection reminders</Text>
              <Text style={styles.rowSubtitle}>Use your saved truck schedule</Text>
            </View>
            <Switch value={remindersEnabled} onValueChange={toggleReminders} trackColor={{ false: colors.borderStrong, true: colors.forest }} thumbColor="#FFFFFF" accessibilityLabel="Collection reminders" />
          </View>
        </View>

        <Text style={styles.sectionTitle}>Appearance</Text>
        <View style={styles.card}>
          <View style={styles.settingRow}>
            <View style={styles.iconBox}><Ionicons name={darkMode ? 'moon' : 'moon-outline'} size={20} color={colors.forest} /></View>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Dark mode</Text>
              <Text style={styles.rowSubtitle}>Use a darker color theme</Text>
            </View>
            <Switch value={darkMode} onValueChange={setDarkMode} trackColor={{ false: colors.borderStrong, true: colors.forest }} thumbColor="#FFFFFF" accessibilityLabel="Dark mode" />
          </View>
        </View>

        <Text style={styles.sectionTitle}>Support & About</Text>
        <View style={styles.card}>
          <SettingRow icon="information-circle-outline" title="About GreenGuard" subtitle="App and municipality information" onPress={showAbout} colors={colors} />
        </View>

        <Text style={styles.footer}>GreenGuard · Buug MENRO</Text>
      </ScrollView>
      <BubbleBackground />
    </View>
  );
}

function SettingRow({
  icon, title, subtitle, onPress, colors,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle: string;
  onPress: () => void;
  colors: ReturnType<typeof useAppTheme>['colors'];
}) {
  const styles = makeStyles(colors);
  return (
    <TouchableOpacity style={styles.settingRow} onPress={onPress} activeOpacity={0.75}>
      <View style={styles.iconBox}><Ionicons name={icon} size={20} color={colors.forest} /></View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </TouchableOpacity>
  );
}

function makeStyles(colors: ReturnType<typeof useAppTheme>['colors']) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.bg },
    header: { height: 104, paddingTop: 42, paddingHorizontal: 18, backgroundColor: colors.forest, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    backButton: { width: 40, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
    headerTitle: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 19 },
    content: { padding: 18, paddingBottom: 40 },
    sectionTitle: { color: colors.text, fontFamily: FONTS.bold, fontSize: FONT_SIZE.base, marginTop: 15, marginBottom: 9, marginLeft: 3 },
    card: { backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: 17, overflow: 'hidden' },
    profileRow: { minHeight: 82, paddingHorizontal: 13, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 11 },
    avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.forestSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    avatarImage: { width: '100%', height: '100%' },
    photoButton: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.forestSoft, alignItems: 'center', justifyContent: 'center' },
    removePhotoButton: { alignSelf: 'flex-start', marginLeft: 76, marginBottom: 11, paddingVertical: 5, paddingHorizontal: 8 },
    removePhotoText: { color: colors.danger, fontFamily: FONTS.semiBold, fontSize: FONT_SIZE.xs },
    settingRow: { minHeight: 68, paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 11 },
    iconBox: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.forestSoft, alignItems: 'center', justifyContent: 'center' },
    rowCopy: { flex: 1 },
    rowTitle: { color: colors.text, fontFamily: FONTS.semiBold, fontSize: FONT_SIZE.sm },
    rowSubtitle: { color: colors.textSecondary, fontFamily: FONTS.regular, fontSize: FONT_SIZE.xs, marginTop: 2 },
    divider: { height: 1, backgroundColor: colors.border, marginLeft: 62 },
    logoutRow: { minHeight: 58, paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 11 },
    logoutIconBox: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FEE2E2', alignItems: 'center', justifyContent: 'center' },
    logoutText: { flex: 1, color: colors.danger, fontFamily: FONTS.semiBold, fontSize: FONT_SIZE.sm },
    footer: { textAlign: 'center', color: colors.muted, fontFamily: FONTS.regular, fontSize: FONT_SIZE.xs, marginTop: 18 },
  });
}