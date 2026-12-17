import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as MailComposer from 'expo-mail-composer';
import { useRouter } from 'expo-router';
import { collection, doc, setDoc, Timestamp } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WasteScannerModal from '../../components/WasteScannerModal';
import { auth, db, uidReady } from '../../firebase';
import {
  checkIsOnline,
  enqueueOfflineReport,
  generateReportCode,
  syncOfflineReports,
  uploadPhoto,
} from '../../utils/offlineSync';
import { fetchCitizenProfile, getCachedCitizenProfile } from '../../utils/userProfile';
import {
  DAILY_SCAN_LIMIT,
  DailyScanQuota,
  getDailyScanQuota,
  WasteScanResult,
} from '../../utils/wasteScanner';

import { COLORS } from '../../constants/colors';
import { useAppTheme } from '../../constants/theme';
import { FONTS, FONT_SIZE } from '../../constants/typography';

type WasteType = 'General' | 'Mixed' | 'Hazardous' | 'Clinical' | 'ResidualPotential' | 'ResidualDisposal' | 'NonBiodegradable' | 'Special' | 'Recycle';

const MENRO_EMAIL = 'maikonealega690@gmail.com';

// EmailJS credentials
const EMAILJS_SERVICE_ID = 'service_xp5qtbj';
const EMAILJS_TEMPLATE_ID = 'template_wy0l3xn';
const EMAILJS_PUBLIC_KEY = 'Ejdj-UYJuNzV5ztPk';

const BUUG_CENTER = { latitude: 7.7333, longitude: 123.0667 };
const OUTSIDE_TOWNS = [
  'diplahan', 'kumalarang', 'pagadian', 'ipil', 'titay',
  'imelda', 'bayog', 'malangas', 'zamboanga', 'manila',
  'cebu', 'davao', 'cagayan', 'guipos', 'dumalinao', 'san pablo',
];

const WASTE_CATEGORIES: {
  type: WasteType;
  icon: string;
  label: string;
  receiptLabel: string;
  sub: string;
  color: string;
  bg: string;
}[] = [
  { type: 'General', icon: 'leaf', label: 'General / Bio', receiptLabel: '🍃 General / Bio', sub: 'Organic, food, household', color: '#16A34A', bg: 'rgba(22,163,74,0.10)' },
  { type: 'Mixed', icon: 'trash', label: 'Mixed / Unsegregated', receiptLabel: '🗑️ Mixed / Unsegregated', sub: 'Household trash, plastics, sachets', color: '#64748B', bg: 'rgba(100,116,139,0.10)' },
  { type: 'Hazardous', icon: 'warning', label: 'Hazardous', receiptLabel: '⚠️ Hazardous', sub: 'Batteries, chemicals, e-waste', color: '#D97706', bg: 'rgba(217,119,6,0.10)' },
  { type: 'Clinical', icon: 'medkit', label: 'Clinical', receiptLabel: '⚕️ Clinical', sub: 'Syringes, medical items', color: '#DC2626', bg: 'rgba(220,38,38,0.10)' },
  { type: 'ResidualPotential', icon: 'leaf', label: 'Residual Potential', receiptLabel: '♻️ Residual Potential', sub: 'Waste with potential for diversion', color: '#0284C7', bg: 'rgba(2,132,199,0.10)' },
  { type: 'ResidualDisposal', icon: 'trash', label: 'Residual Disposal', receiptLabel: '🗑️ Residual Disposal', sub: 'Waste remaining after diversion', color: '#F97316', bg: 'rgba(249,115,22,0.10)' },
  { type: 'NonBiodegradable', icon: 'alert-circle', label: 'Non Biodegradable', receiptLabel: '❌ Non Biodegradable', sub: 'Plastics, metals, glass, non-organic materials', color: '#DC2626', bg: 'rgba(220,38,38,0.10)' },
  { type: 'Special', icon: 'beaker', label: 'Special', receiptLabel: '🧪 Special', sub: 'Industrial, hazardous, regulated waste', color: '#8B5CF6', bg: 'rgba(139,92,246,0.10)' },
  { type: 'Recycle', icon: 'refresh', label: 'Recycle', receiptLabel: '♻️ Recycle', sub: 'Clean, segregated recyclables', color: '#16A34A', bg: 'rgba(22,163,74,0.10)' },
];

const notifyUser = (title: string, msg: string) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}\n\n${msg}`);
  } else {
    Alert.alert(title, msg);
  }
};

/**
 * Check whether location text or GPS coordinates fall outside the Municipality of Buug (15 km radius).
 */
const checkBuugBoundary = (
  locationText: string | null,
  gps: { latitude: number; longitude: number } | null
) => {
  const locLower = (locationText || '').toLowerCase();
  for (const town of OUTSIDE_TOWNS) {
    if (locLower.includes(town) && !locLower.includes('buug')) {
      return {
        outside: true,
        reason: `Location indicates ${town.toUpperCase()}, which is outside the jurisdiction of Buug.`,
      };
    }
  }

  if (gps && gps.latitude && gps.longitude) {
    const R = 6371;
    const dLat = (gps.latitude - BUUG_CENTER.latitude) * (Math.PI / 180);
    const dLon = (gps.longitude - BUUG_CENTER.longitude) * (Math.PI / 180);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(BUUG_CENTER.latitude * (Math.PI / 180)) *
        Math.cos(gps.latitude * (Math.PI / 180)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const distanceKm = R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));

    if (distanceKm > 15) {
      return {
        outside: true,
        reason: `Satellite GPS coordinates are ${distanceKm.toFixed(1)} km away from Buug town center (exceeds the 15 km municipal boundary).`,
      };
    }
  }

  return { outside: false, reason: '' };
};

export default function ReportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const [wasteType, setWasteType] = useState<WasteType>('General');
  const [message, setMessage] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [selectedScanIndex, setSelectedScanIndex] = useState(0);
  const [location, setLocation] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number; accuracyMeters?: number | null } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [scanResult, setScanResult] = useState<WasteScanResult | null>(null);
  const [scanQuota, setScanQuota] = useState<DailyScanQuota>({
    date: '',
    used: 0,
    limit: DAILY_SCAN_LIMIT,
    remaining: DAILY_SCAN_LIMIT,
  });
  const [estimatedKilo, setEstimatedKilo] = useState<string>('');
  const [wasteOrigin, setWasteOrigin] = useState<'streets' | 'clinic' | 'junkyard' | 'roads' | 'markets' | 'other' | ''>('');
  const [wasteOriginOther, setWasteOriginOther] = useState<string>('');
  const [showWasteOriginModal, setShowWasteOriginModal] = useState(false);

  const boundary = useMemo(() => checkBuugBoundary(location, coords), [location, coords]);

  useEffect(() => {
    syncOfflineReports();
    getDailyScanQuota().then(setScanQuota);
  }, []);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    trackingId: string;
    wasteType: WasteType;
    location: string;
    photoUrl: string | null;
    timestamp: string;
    estimatedKilo?: number | null;
    wasteOrigin?: string | null;
    wasteOriginOther?: string | null;
  } | null>(null);

  const handleOpenScanner = () => {
    setScannerVisible(true);
  };

  const handleScannerPhotoUpdated = (uri: string) => {
    setPhotos((prev) => {
      if (prev.length === 0) return [uri];
      const next = [...prev];
      next[selectedScanIndex] = uri;
      return next;
    });
  };

  const handleApplyScanResult = (result: WasteScanResult, scannedUri: string) => {
    setScanResult(result);
    setWasteType(result.category);
    setMessage((prev) => (prev.trim() ? prev : result.summary));
    setPhotos((prev) => (prev.includes(scannedUri) ? prev : [scannedUri, ...prev].slice(0, 3)));
    setScannerVisible(false);
  };

  const pickImage = async (fromCamera: boolean) => {
    if (photos.length >= 3) {
      Alert.alert('Limit reached', 'You can upload up to 3 photos per report.');
      return;
    }

    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert('Permission needed', 'Please allow camera/gallery access to continue.');
      return;
    }

    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.6, allowsEditing: true })
      : await ImagePicker.launchImageLibraryAsync({
          quality: 0.6,
          allowsMultipleSelection: true,
          selectionLimit: 3 - photos.length,
        });

    if (!result.canceled && result.assets && result.assets.length) {
      const newUris = result.assets.map((a) => a.uri);
      setPhotos((prev) => [...prev, ...newUris].slice(0, 3));
    }
  };

  const removePhoto = (index: number) => {
    setPhotos((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (next.length === 0) {
        setScanResult(null);
        setSelectedScanIndex(0);
      } else {
        setSelectedScanIndex((curr) => (curr >= next.length ? next.length - 1 : curr));
      }
      return next;
    });
  };

  const getLocation = async () => {
    if (locationLoading) return;
    setLocationLoading(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Permission needed', 'Location access was denied.');
        return;
      }

      // Get a fresh, high-accuracy fix. An arbitrary last-known fix may point to an old location.
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const accuracyMeters = loc.coords.accuracy;
      setCoords({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        accuracyMeters,
      });

      let label = loc.coords.latitude.toFixed(6) + ', ' + loc.coords.longitude.toFixed(6);
      try {
        const places = await Location.reverseGeocodeAsync({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        });
        const place = places[0];
        if (place) {
          label = ((place.street || '') + ' ' + (place.city || place.subregion || '')).trim() || label;
        }
      } catch (geoError) {
        console.log('Reverse geocode failed:', geoError);
      }
      setLocation(label);
    } catch (error) {
      console.log('Location error:', error);
      Alert.alert('Location error', 'Could not get your location. Please try again.');
    } finally {
      setLocationLoading(false);
    }
  };

  const sendEmailNotification = async (finalPhotoUrl: string | null) => {
    try {
      const originLabel = wasteOrigin === 'streets' ? 'Streets' :
                          wasteOrigin === 'clinic' ? 'Clinic (Clinical Waste)' :
                          wasteOrigin === 'junkyard' ? 'Junkyard' :
                          wasteOrigin === 'roads' ? 'Roads' :
                          wasteOrigin === 'markets' ? 'Markets' :
                          wasteOrigin === 'other' ? `Other: ${wasteOriginOther || ''}` :
                          wasteOrigin ? wasteOrigin : 'Not specified';

      await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: EMAILJS_SERVICE_ID,
          template_id: EMAILJS_TEMPLATE_ID,
          user_id: EMAILJS_PUBLIC_KEY,
          template_params: {
            waste_type: wasteType,
            location: location,
            details: message,
            estimated_kilo: estimatedKilo ? `${estimatedKilo} kg` : 'Not specified',
            waste_origin: originLabel,
            photo_url: finalPhotoUrl || 'No photo attached',
          },
        }),
      });
    } catch (error) {
      console.log('Email notification failed:', error);
    }
  };

  const resetForm = () => {
    setWasteType('General');
    setLocation('');
    setCoords(null);
    setMessage('');
    setPhotos([]);
    setSelectedScanIndex(0);
    setScanResult(null);
    setEstimatedKilo('');
    setWasteOrigin('');
    setWasteOriginOther('');
  };

  const handleSubmit = async (method: 'silent' | 'gmail') => {
    if (!wasteType || !location || !message.trim()) {
      notifyUser('Missing info', 'Please fill in all fields');
      return;
    }

    // 🚫 Reject report if outside Buug municipal boundary!
    if (boundary.outside) {
      notifyUser(
        '🚫 Report Rejected: Outside Jurisdiction',
        `GreenGuard is designated for the Municipality of Buug.\n\n⚠️ ${boundary.reason}\n\nMENRO Buug cleanup crews service areas within municipal territory. Please submit reports located within Buug or contact your local municipality.`
      );
      return;
    }

    const saveReportOffline = async (
      reportId: string,
      reportCode: string,
      resolvedUserId: string | null,
      reporterMeta?: Record<string, string | number | null | undefined>
    ) => {
      await enqueueOfflineReport({
        id: reportId,
        wasteType,
        location,
        coords: coords ? { latitude: coords.latitude, longitude: coords.longitude } : null,
        message: message.trim(),
        photos,
        timestamp: new Date().toISOString(),
        userId: resolvedUserId,
        reportCode,
        estimatedKilo: estimatedKilo ? parseFloat(estimatedKilo) : null,
        wasteOrigin: wasteOrigin || null,
        wasteOriginOther: wasteOrigin === 'other' ? wasteOriginOther : null,
        ...reporterMeta,
      });

      const offlineLoc = location || 'Buug, ZSP';
      const offlineType = wasteType;
      const offlinePhoto = photos[0] || null;
      resetForm();

      // 🌟 Pop up the official receipt screen even when offline
      setSubmittedReceipt({
        trackingId: reportCode,
        wasteType: offlineType,
        location: offlineLoc,
        photoUrl: offlinePhoto,
        timestamp: 'Saved to Device Outbox (Offline)',
      });
    };

    setSubmitting(true);
    try {
      // Resolve signed-in citizen UID & cached/Firestore profile
      const [userId, isOnline, cachedProfile] = await Promise.all([
        auth.currentUser?.uid
          ? Promise.resolve(auth.currentUser.uid)
          : Promise.race([
              uidReady,
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
            ]),
        checkIsOnline(),
        getCachedCitizenProfile(),
      ]);

      const profile = userId && isOnline
        ? await fetchCitizenProfile(userId, false)
        : cachedProfile;

      if (profile?.isBanned) {
        notifyUser(
          'Account Suspended',
          'Your citizen account has been restricted by MENRO Buug and cannot submit new reports.'
        );
        return;
      }

      const reporterMeta = profile
        ? {
            reporterName: profile.fullName,
            reporterPhone: profile.phone,
            reporterEmail: profile.email,
            reporterAddress: profile.address,
            reporterBarangay: profile.barangay,
            reporterAge: profile.age,
            reporterGender: profile.gender,
            reporterIdType: profile.idType,
            reporterVerificationStatus: profile.verificationStatus,
          }
        : {};

      const reportCode = generateReportCode();
      const reportRef = doc(collection(db, 'reports'));

      // 📡 IF OFFLINE (or uidReady timed out): Save to Outbox!
      if (!isOnline || userId === null) {
        await saveReportOffline(reportRef.id, reportCode, userId, reporterMeta);
        return;
      }

      // Keep attached evidence intact: do not silently submit a report if any photo upload fails.
      const photoUploadResults = photos.length
        ? await Promise.all(photos.map((photo) => uploadPhoto(photo)))
        : [];
      const uploadedUrls = photoUploadResults.filter((url): url is string => Boolean(url));
      const failedPhotoCount = photos.length - uploadedUrls.length;

      if (failedPhotoCount > 0) {
        if (!(await checkIsOnline())) {
          await saveReportOffline(reportRef.id, reportCode, userId, reporterMeta);
          return;
        }

        notifyUser(
          'Photo upload failed',
          `${failedPhotoCount} photo${failedPhotoCount === 1 ? '' : 's'} could not be uploaded. Your report was not sent. Your details and photos are still here; try again or remove the photo that keeps failing.`
        );
        return;
      }

      const reportData = {
        wasteType,
        location,
        coords: coords ? { latitude: coords.latitude, longitude: coords.longitude } : null,
        message: message.trim(),
        photoUri: uploadedUrls[0] || null, // Primary photo for compatibility
        photoUrls: uploadedUrls,           // All photos (up to 3)
        timestamp: Timestamp.now(),
        status: 'pending',
        userId,
        reportCode,
        estimatedKilo: estimatedKilo ? parseFloat(estimatedKilo) : null,
        wasteOrigin: wasteOrigin || null,
        wasteOriginOther: wasteOrigin === 'other' ? wasteOriginOther : null,
        ...reporterMeta,
      };

      try {
        await Promise.race([
          setDoc(reportRef, reportData),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Firestore submit timeout')), 10000)
          ),
        ]);
      } catch (writeErr) {
        const stillOnline = await checkIsOnline();
        if (!stillOnline || (writeErr instanceof Error && writeErr.message.includes('timeout'))) {
          await saveReportOffline(reportRef.id, reportCode, userId, reporterMeta);
          return;
        }
        throw writeErr;
      }
      console.log('Report saved to Firestore:', reportRef.id);

      const localReports = await AsyncStorage.getItem('reports');
      const reports = localReports ? JSON.parse(localReports) : [];
      reports.push({ id: reportRef.id, ...reportData });
      await AsyncStorage.setItem('reports', JSON.stringify(reports));

      if (method === 'silent') {
        void sendEmailNotification(uploadedUrls[0] || null);
      } else {
        const isAvailable = await MailComposer.isAvailableAsync().catch(() => false);
        const emailSubject = `GreenGuard Waste Report: ${wasteType} Waste`;
        const originLabel = wasteOrigin === 'streets' ? 'Streets' :
                            wasteOrigin === 'clinic' ? 'Clinic (Clinical Waste)' :
                            wasteOrigin === 'junkyard' ? 'Junkyard' :
                            wasteOrigin === 'roads' ? 'Roads' :
                            wasteOrigin === 'markets' ? 'Markets' :
                            wasteOrigin === 'other' ? `Other: ${wasteOriginOther || ''}` :
                            wasteOrigin ? wasteOrigin : 'Not specified';
        const emailBody = `Waste Category: ${wasteType}\nLocation: ${location}\nDescription: ${message}\nEst. Weight: ${estimatedKilo ? `${estimatedKilo} kg` : 'Not specified'}\nOrigin: ${originLabel}\n\nEvidence Photos:\n${uploadedUrls.length > 0 ? uploadedUrls.join('\n') : 'No photo uploaded'}`;

        if (isAvailable) {
          await MailComposer.composeAsync({
            recipients: [MENRO_EMAIL],
            subject: emailSubject,
            body: emailBody,
            attachments: uploadedUrls,
          }).catch(async () => {
            const gmailWeb = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(MENRO_EMAIL)}&su=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;
            await Linking.openURL(gmailWeb).catch(() => Linking.openURL(`mailto:${MENRO_EMAIL}`));
          });
        } else {
          const gmailWeb = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(MENRO_EMAIL)}&su=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;
          await Linking.openURL(gmailWeb).catch(async () => {
            await Linking.openURL(`mailto:${MENRO_EMAIL}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`).catch((err) => {
              console.log('Could not open mail client on laptop:', err);
              notifyUser('Email Notice', `Report was saved in database! You can also email MENRO directly at: ${MENRO_EMAIL}`);
            });
          });
        }
      }

      // Sync any older offline reports in the background without blocking receipt display
      void syncOfflineReports(false);

      const submittedLocation = location || 'Buug, ZSP';
      const submittedType = wasteType;
      const primaryPhoto = uploadedUrls[0] || null;
      const submissionTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      resetForm();

      setSubmittedReceipt({
        trackingId: reportCode,
        wasteType: submittedType,
        location: submittedLocation,
        photoUrl: primaryPhoto,
        timestamp: submissionTime,
        estimatedKilo: estimatedKilo ? parseFloat(estimatedKilo) : null,
        wasteOrigin: wasteOrigin || null,
        wasteOriginOther: wasteOrigin === 'other' ? wasteOriginOther : null,
      });
    } catch (error) {
      console.error('Error submitting report:', error);
      notifyUser('Error', 'Failed to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 12 }]}>
        <Text style={styles.title}>Report Waste Issue</Text>
        <Text style={styles.subtitle}>Help keep Buug clean and safe.</Text>
      </View>

      <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <Text style={[styles.label, { marginTop: 4 }]}>Select Waste Category</Text>
      <View style={styles.categoryGrid}>
        {WASTE_CATEGORIES.map((item) => {
          const isSelected = wasteType === item.type;
          return (
            <TouchableOpacity
              key={item.type}
              activeOpacity={0.8}
              style={[
                styles.categoryCard,
                isSelected && { borderColor: item.color, backgroundColor: item.bg, borderWidth: 2 },
              ]}
              onPress={() => setWasteType(item.type)}
            >
              <View style={[styles.categoryIconWrap, { backgroundColor: item.color }]}>
                <Ionicons name={item.icon as any} size={18} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.categoryTitle, isSelected && { color: item.color, fontFamily: FONTS.extraBold }]}>
                  {item.label}
                </Text>
                <Text style={styles.categorySub}>{item.sub}</Text>
              </View>
              {isSelected && (
                <Ionicons name="checkmark-circle" size={20} color={item.color} />
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.label}>Describe the Issue</Text>
      <TextInput
        style={styles.textArea}
        placeholder="e.g. Overflowing bin behind the health center..."
        placeholderTextColor={COLORS.muted}
        multiline
        numberOfLines={4}
        value={message}
        onChangeText={setMessage}
      />

      <Text style={styles.label}>Photos ({photos.length}/3)</Text>

      {/* Row of attached photo thumbnails */}
      {photos.length > 0 && (
        <View style={styles.thumbnailRow}>
          {photos.map((uri, idx) => {
            const isTarget = idx === selectedScanIndex;
            return (
              <TouchableOpacity
                key={idx}
                activeOpacity={0.85}
                onPress={() => setSelectedScanIndex(idx)}
                style={[styles.thumbnailWrap, isTarget && photos.length > 1 && styles.thumbnailSelected]}
              >
                <Image source={{ uri }} style={styles.thumbnail} />
                {photos.length > 1 && isTarget && (
                  <View style={styles.scanTargetTag}>
                    <Text style={styles.scanTargetText}>AI</Text>
                  </View>
                )}
                <TouchableOpacity
                  onPress={() => removePhoto(idx)}
                  style={styles.removeBadge}
                >
                  <Ionicons name="close-circle" size={24} color={COLORS.danger} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Camera and Gallery buttons (visible if less than 3 photos) */}
      {photos.length < 3 && (
        <View style={styles.photoRow}>
          <TouchableOpacity style={styles.photoButton} onPress={() => pickImage(true)}>
            <Ionicons name="camera" size={20} color={COLORS.forest} />
            <Text style={styles.photoButtonText}>Camera</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.photoButton} onPress={() => pickImage(false)}>
            <Ionicons name="image" size={20} color={COLORS.forest} />
            <Text style={styles.photoButtonText}>Gallery</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 🤖 Groq AI Waste Scanner & Daily Token Allowance */}
      <View style={styles.scannerCard}>
        <View style={styles.scannerTopRow}>
          <View style={styles.scannerTitleGroup}>
            <View style={styles.scannerIconWrap}>
              <Ionicons name="scan-outline" size={18} color={COLORS.forest} />
            </View>
            <View>
              <Text style={styles.scannerTitle}>AI Waste Scanner</Text>
              <Text style={styles.scannerSub}>Auto-detects waste type & safety hazards</Text>
            </View>
          </View>
          <View
            style={[
              styles.tokenBadge,
              scanQuota.remaining === 0
                ? styles.tokenBadgeEmpty
                : scanQuota.remaining === 1
                ? styles.tokenBadgeLow
                : null,
            ]}
          >
            <Ionicons
              name="flash"
              size={12}
              color={
                scanQuota.remaining === 0
                  ? COLORS.danger
                  : scanQuota.remaining === 1
                  ? COLORS.warning
                  : COLORS.forest
              }
            />
            <Text
              style={[
                styles.tokenBadgeText,
                scanQuota.remaining === 0
                  ? { color: COLORS.danger }
                  : scanQuota.remaining === 1
                  ? { color: '#B45309' }
                  : null,
              ]}
            >
              {scanQuota.remaining}/{scanQuota.limit} left
            </Text>
          </View>
        </View>

        {photos.length > 1 && (
          <Text style={styles.scannerHint}>
            Tap any photo above to choose which image to scan.
          </Text>
        )}

        <TouchableOpacity
          style={[
            styles.scanBtn,
            scanQuota.remaining <= 0 && styles.scanBtnDisabled,
          ]}
          onPress={handleOpenScanner}
          disabled={scanQuota.remaining <= 0}
          activeOpacity={0.85}
        >
          {scanQuota.remaining <= 0 ? (
            <>
              <Ionicons name="time-outline" size={18} color="#FFFFFF" />
              <Text style={styles.scanBtnText}>Daily limit reached (resets tomorrow)</Text>
            </>
          ) : (
            <>
              <Ionicons
                name={photos.length > 0 ? 'sparkles-outline' : 'scan'}
                size={18}
                color="#FFFFFF"
              />
              <Text style={styles.scanBtnText}>
                {photos.length === 0
                  ? 'Open AI Waste Scanner'
                  : scanResult
                  ? 'Scan Again in AI Scanner'
                  : 'Scan Photo in AI Scanner'}
              </Text>
            </>
          )}
        </TouchableOpacity>

        {scanResult && (
          <View style={styles.scanResultBox}>
            <View style={styles.scanResultHeader}>
              <View style={styles.scanMatchBadge}>
                <Ionicons name="checkmark-circle" size={15} color={COLORS.forest} />
                <Text style={styles.scanMatchText} numberOfLines={1}>
                  {scanResult.itemTitle} ({WASTE_CATEGORIES.find((c) => c.type === scanResult.category)?.label || scanResult.category})
                </Text>
              </View>
              <Text style={styles.scanConfText}>{scanResult.confidence} conf.</Text>
            </View>

            {scanResult.detectedItems.length > 0 && (
              <View style={styles.detectedChipsRow}>
                {scanResult.detectedItems.map((item, idx) => (
                  <View key={idx} style={styles.detectedChip}>
                    <Text style={styles.detectedChipText}>{item}</Text>
                  </View>
                ))}
              </View>
            )}

            <Text style={styles.scanSummary}>{scanResult.summary}</Text>

            {message.trim() !== scanResult.summary && (
              <TouchableOpacity
                style={styles.useSummaryBtn}
                onPress={() => setMessage(scanResult.summary)}
                activeOpacity={0.75}
              >
                <Ionicons name="create-outline" size={14} color={COLORS.forest} />
                <Text style={styles.useSummaryText}>Use AI summary as description</Text>
              </TouchableOpacity>
            )}

            {scanResult.safetyWarning && (
              <View
                style={[
                  styles.safetyWarningBox,
                  scanResult.severity === 'danger' && styles.safetyDangerBox,
                ]}
              >
                <Ionicons
                  name={scanResult.severity === 'danger' ? 'medkit' : 'warning'}
                  size={17}
                  color={scanResult.severity === 'danger' ? COLORS.danger : '#B45309'}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.safetyWarningTitle,
                      scanResult.severity === 'danger' && { color: COLORS.danger },
                    ]}
                  >
                    {scanResult.severity === 'danger'
                      ? 'Medical & Animal Safety Precaution'
                      : 'Safety Precaution'}
                  </Text>
                  <Text
                    style={[
                      styles.safetyWarningText,
                      scanResult.severity === 'danger' && { color: '#991B1B' },
                    ]}
                  >
                    {scanResult.safetyWarning}
                  </Text>
                </View>
              </View>
            )}

            <View style={styles.disposalTipRow}>
              <Ionicons name="leaf-outline" size={15} color={COLORS.forest} />
              <Text style={styles.disposalTipText}>{scanResult.disposalTip}</Text>
            </View>
          </View>
        )}
      </View>

            <Text style={styles.label}>Location (Purok / Barangay)</Text>
      
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <TextInput
          style={[
            styles.textArea,
            { flex: 1, minHeight: 50, height: 50, paddingVertical: 12, paddingHorizontal: 14 }
          ]}
          placeholder="e.g. Purok Maganay, Buug, ZSP"
          placeholderTextColor={COLORS.muted}
          value={location || ''}
          onChangeText={(txt) => { setLocation(txt); setCoords(null); }}
        />
        
        <TouchableOpacity
          style={[styles.locationButton, { height: 50, paddingHorizontal: 16 }]}
          onPress={getLocation}
          disabled={locationLoading}
        >
          <Ionicons name="location" size={18} color="#FFFFFF" />
          <Text style={styles.locationText}>
            {locationLoading ? '...' : 'GPS'}
          </Text>
        </TouchableOpacity>
      </View>
      <Text style={{ color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 12, marginTop: 6 }}>
        {coords
          ? `Fresh GPS pin saved${typeof coords.accuracyMeters === 'number' ? ` (about ±${Math.round(coords.accuracyMeters)} m)` : ''}. Editing the address clears the pin.`
          : 'Address only. Tap GPS at the waste site to add a map pin.'}
      </Text>

      {/* ⚠️ Real-time Boundary Warning Banner */}
      {boundary.outside && (
        <View style={styles.boundaryWarningBox}>
          <Ionicons name="warning" size={16} color={COLORS.danger} />
          <Text style={styles.boundaryWarningText}>
            ⚠️ Notice: Location is outside Buug municipal boundary. Reports outside Buug will be rejected upon submission.
          </Text>
        </View>
      )}

      {/* Estimated Kilo Field */}
      <Text style={styles.label}>Estimated Kilograms</Text>
      <TextInput
        style={styles.textArea}
        placeholder="e.g. 5.5"
        placeholderTextColor={COLORS.muted}
        keyboardType="decimal-pad"
        value={estimatedKilo}
        onChangeText={setEstimatedKilo}
      />

      {/* Waste Origin Dropdown */}
      <Text style={styles.label}>Waste Origin Classification</Text>
      <View style={styles.originPickerWrap}>
        <TouchableOpacity
          style={styles.originPicker}
          onPress={() => setShowWasteOriginModal(true)}
          activeOpacity={0.8}
        >
          <Ionicons name="location" size={18} color={COLORS.forest} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.originPickerText}
            placeholder={wasteOrigin ? '' : 'Select waste origin...'}
            placeholderTextColor={COLORS.muted}
            editable={false}
            value={
              wasteOrigin === 'streets' ? '🛣️ Streets' :
              wasteOrigin === 'clinic' ? '🏥 Clinic (Clinical Waste)' :
              wasteOrigin === 'junkyard' ? '🏭 Junkyard' :
              wasteOrigin === 'roads' ? '🛣️ Roads' :
              wasteOrigin === 'markets' ? '🏪 Markets' :
              wasteOrigin === 'other' ? `📝 Other: ${wasteOriginOther}` :
              ''
            }
          />
          <Ionicons name="chevron-down" size={18} color={COLORS.muted} />
        </TouchableOpacity>
        <Modal
          visible={showWasteOriginModal}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setShowWasteOriginModal(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.originPickerModal}>
              <Text style={styles.originPickerTitle}>Select Waste Origin</Text>
              {[
                { value: 'streets', label: '🛣️ Streets', sub: 'Public streets and sidewalks' },
                { value: 'clinic', label: '🏥 Clinic (Clinical Waste)', sub: 'Medical facilities, health centers' },
                { value: 'junkyard', label: '🏭 Junkyard', sub: 'Scrap yards, waste collection points' },
                { value: 'roads', label: '🛣️ Roads', sub: 'Highways, main roads, thoroughfares' },
                { value: 'markets', label: '🏪 Markets', sub: 'Public markets, wet markets' },
                { value: 'other', label: '📝 Other', sub: 'Specify custom origin' },
              ].map((opt) => (
                <TouchableOpacity
                  key={opt.value}
                  style={[
                    styles.originPickerOption,
                    wasteOrigin === opt.value && styles.originPickerOptionSelected,
                  ]}
                  onPress={() => {
                    if (opt.value === 'other') {
                      setWasteOrigin('other');
                      setWasteOriginOther('');
                    } else {
                      setWasteOrigin(opt.value as any);
                    }
                    setShowWasteOriginModal(false);
                  }}
                  activeOpacity={0.8}
                >
                  <View style={styles.originPickerOptionContent}>
                    <Text style={[styles.originPickerOptionLabel, wasteOrigin === opt.value && { color: COLORS.forest }]}>{opt.label}</Text>
                    <Text style={[styles.originPickerOptionSub, wasteOrigin === opt.value && { color: COLORS.forest }]}>{opt.sub}</Text>
                  </View>
                  {wasteOrigin === opt.value && <Ionicons name="checkmark" size={20} color={COLORS.forest} />}
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={styles.originPickerCancel}
                onPress={() => setShowWasteOriginModal(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.originPickerCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>

      {/* Other Waste Origin Input (when "Other" is selected) */}
      {wasteOrigin === 'other' && (
        <TextInput
          style={styles.textArea}
          placeholder="Specify waste origin..."
          placeholderTextColor={COLORS.muted}
          value={wasteOriginOther}
          onChangeText={setWasteOriginOther}
        />
      )}

      <TouchableOpacity
        style={[styles.submitButton, submitting && { opacity: 0.6 }]}
        onPress={() => handleSubmit('silent')}
        disabled={submitting}
      >
        <Text style={styles.submitButtonText}>
          {submitting ? 'Submitting...' : 'Submit Report'}
        </Text>
      </TouchableOpacity>

      <Text style={styles.orText}>or</Text>

      <TouchableOpacity
        style={[styles.emailButton, submitting && { opacity: 0.6 }]}
        onPress={() => handleSubmit('gmail')}
        disabled={submitting}
      >
        <Ionicons name="mail-outline" size={16} color={COLORS.forest} />
        <Text style={styles.emailButtonText}>Submit through Email</Text>
      </TouchableOpacity>
      </View>
    </ScrollView>

    {/* 🎉 Official "Report Submitted!" Pop-Up Screen */}
    <Modal
      visible={!!submittedReceipt}
      transparent={true}
      animationType="fade"
      onRequestClose={() => setSubmittedReceipt(null)}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          {/* Top Close Button */}
          <TouchableOpacity
            style={styles.modalCloseBtn}
            onPress={() => setSubmittedReceipt(null)}
            activeOpacity={0.7}
          >
            <Ionicons name="close" size={20} color="#7A8577" />
          </TouchableOpacity>

          {/* Glowing Success Badge */}
          <View style={styles.modalBadgeOuter}>
            <Ionicons name="checkmark-circle" size={48} color="#10B981" />
          </View>

          <Text style={styles.modalTitle}>Report Submitted!</Text>
          <Text style={styles.modalSubtitle}>
            Delivered directly to MENRO Buug Command Center 🌱
          </Text>

          {/* Official Digital Ticket / Receipt Box */}
          {submittedReceipt && (
            <View style={styles.receiptBox}>
              <View style={styles.receiptHeader}>
                <Text style={styles.receiptTitle}>OFFICIAL DISPATCH RECEIPT</Text>
                <View style={styles.trackingPill}>
                  <Text style={styles.trackingPillText}>#{submittedReceipt.trackingId}</Text>
                </View>
              </View>

              {/* Details List */}
              <View style={styles.receiptRow}>
                <Text style={styles.receiptKey}>Category</Text>
                <Text style={styles.receiptVal}>
                  {WASTE_CATEGORIES.find((c) => c.type === submittedReceipt.wasteType)?.receiptLabel || submittedReceipt.wasteType} Waste
                </Text>
              </View>

              {submittedReceipt.estimatedKilo && (
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptKey}>Est. Weight</Text>
                  <Text style={styles.receiptVal}>⚖️ {submittedReceipt.estimatedKilo} kg</Text>
                </View>
              )}

              {submittedReceipt.wasteOrigin && (
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptKey}>Origin</Text>
                  <Text style={styles.receiptVal}>
                    {submittedReceipt.wasteOrigin === 'streets' ? '🛣️ Streets' :
                     submittedReceipt.wasteOrigin === 'clinic' ? '🏥 Clinic (Clinical Waste)' :
                     submittedReceipt.wasteOrigin === 'junkyard' ? '🏭 Junkyard' :
                     submittedReceipt.wasteOrigin === 'roads' ? '🛣️ Roads' :
                     submittedReceipt.wasteOrigin === 'markets' ? '🏪 Markets' :
                     submittedReceipt.wasteOrigin === 'other' ? `📝 Other: ${submittedReceipt.wasteOriginOther || ''}` :
                     submittedReceipt.wasteOrigin}
                  </Text>
                </View>
              )}

              <View style={styles.receiptRow}>
                <Text style={styles.receiptKey}>Location</Text>
                <Text style={[styles.receiptVal, { flex: 1, textAlign: 'right', marginLeft: 8 }]} numberOfLines={1}>
                  📍 {submittedReceipt.location}
                </Text>
              </View>

              <View style={styles.receiptRow}>
                <Text style={styles.receiptKey}>Status</Text>
                <View style={styles.statusPill}>
                  <Text style={styles.statusPillText}>⏳ PENDING REVIEW</Text>
                </View>
              </View>

              <View style={[styles.receiptRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.receiptKey}>Time Logged</Text>
                <Text style={styles.receiptVal}>{submittedReceipt.timestamp}</Text>
              </View>

              {submittedReceipt.photoUrl && (
                <View style={styles.receiptPhotoWrap}>
                  <Image source={{ uri: submittedReceipt.photoUrl }} style={styles.receiptPhoto} />
                  <Text style={styles.receiptPhotoTag}>📷 Evidence Photo Attached</Text>
                </View>
              )}
            </View>
          )}

          {/* Civic Guarantee Notice */}
          <View style={styles.modalNoticeBox}>
            <Ionicons name="shield-checkmark" size={16} color="#047857" />
            <Text style={styles.modalNoticeText}>
              MENRO Buug will review this incident and dispatch a sanitation crew.
            </Text>
          </View>

          {/* Action Buttons */}
          <TouchableOpacity
            style={styles.modalTrackBtn}
            onPress={() => {
              setSubmittedReceipt(null);
              router.push('/my-reports');
            }}
            activeOpacity={0.85}
          >
            <Ionicons name="document-text" size={18} color="#FFFFFF" />
            <Text style={styles.modalTrackBtnText}>Track in My Reports ➔</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.modalDismissBtn}
            onPress={() => setSubmittedReceipt(null)}
            activeOpacity={0.7}
          >
            <Text style={styles.modalDismissBtnText}>Submit Another Report</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>

    {/* 🔬 2-Stage Captured -> Result AI Waste Scanner Modal */}
    <WasteScannerModal
      visible={scannerVisible}
      initialPhotoUri={photos[selectedScanIndex] || photos[0] || null}
      quota={scanQuota}
      onClose={() => setScannerVisible(false)}
      onPhotoUpdated={handleScannerPhotoUpdated}
      onApplyResult={handleApplyScanResult}
      onQuotaUpdated={setScanQuota}
    />
  </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: COLORS.forest,
    paddingHorizontal: 20,
    paddingTop: 54,
    paddingBottom: 38,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -22,
    padding: 20,
  },
  title: {
    fontSize: FONT_SIZE.xl,
    fontFamily: FONTS.extraBold,
    color: '#FFFFFF',
  },
  subtitle: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 4,
  },
  label: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.semiBold,
    color: COLORS.text,
    marginBottom: 8,
    marginTop: 16,
  },
  categoryGrid: {
    gap: 8,
    marginBottom: 6,
  },
  categoryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBg,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  categoryIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryTitle: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  categorySub: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  textArea: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 12,
    padding: 14,
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    minHeight: 100,
  },
  thumbnailRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  thumbnailWrap: {
    position: 'relative',
    width: 88,
    height: 88,
    borderRadius: 12,
  },
  thumbnailSelected: {
    borderWidth: 2.5,
    borderColor: COLORS.forest,
  },
  scanTargetTag: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    backgroundColor: COLORS.forest,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  scanTargetText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontFamily: FONTS.extraBold,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  removeBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
  },
  photoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  /* 🤖 AI Waste Scanner Styles */
  scannerCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
    padding: 14,
    marginTop: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  scannerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  scannerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  scannerIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.forestSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannerTitle: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  scannerSub: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  tokenBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  tokenBadgeLow: {
    backgroundColor: COLORS.amberSoft,
    borderColor: '#FDE68A',
  },
  tokenBadgeEmpty: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  tokenBadgeText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: COLORS.forest,
  },
  scannerHint: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.forest,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  scanBtnDisabled: {
    backgroundColor: '#8CA396',
  },
  scanBtnText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: FONT_SIZE.sm,
  },
  scanResultBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  scanResultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  scanMatchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 5,
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  scanMatchText: {
    flexShrink: 1,
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: COLORS.forest,
  },
  scanConfText: {
    fontSize: 11.5,
    fontFamily: FONTS.semiBold,
    color: COLORS.textSecondary,
  },
  detectedChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  detectedChip: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  detectedChipText: {
    fontSize: 11.5,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  scanSummary: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    lineHeight: 19,
  },
  useSummaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingVertical: 4,
  },
  useSummaryText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: COLORS.forest,
  },
  safetyWarningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1,
    borderColor: '#FCD34D',
    padding: 10,
    borderRadius: 10,
  },
  safetyDangerBox: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  safetyWarningTitle: {
    fontSize: 12,
    fontFamily: FONTS.extraBold,
    color: '#92400E',
    marginBottom: 2,
  },
  safetyWarningText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: '#78350F',
    lineHeight: 17,
  },
  disposalTipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: COLORS.forestSoft,
    padding: 9,
    borderRadius: 10,
  },
  disposalTipText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: COLORS.forestDark,
    lineHeight: 17,
  },
  photoButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    paddingVertical: 12,
    borderRadius: 12,
    gap: 8,
  },
  photoButtonText: {
    color: COLORS.forest,
    fontFamily: FONTS.bold,
  },
  locationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.forest,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    gap: 6,
  },
  locationText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: FONT_SIZE.sm,
  },
  submitButton: {
    backgroundColor: COLORS.forest,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 28,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 3,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 16,
  },
  orText: {
    textAlign: 'center',
    color: COLORS.muted,
    fontFamily: FONTS.regular,
    fontSize: 12,
    marginTop: 10,
    marginBottom: 4,
  },
  emailButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1.5,
    borderColor: COLORS.forest,
    paddingVertical: 12,
    borderRadius: 12,
  },
  emailButtonText: {
    color: COLORS.forest,
    fontFamily: FONTS.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  boundaryWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    padding: 10,
    borderRadius: 10,
    marginTop: 8,
  },
  boundaryWarningText: {
    flex: 1,
    fontSize: 12,
    color: '#B91C1C',
    fontFamily: FONTS.semiBold,
    lineHeight: 16,
  },
  /* 🎉 Report Submitted Modal Styles */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 36, 25, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 10,
    position: 'relative',
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    padding: 6,
    borderRadius: 50,
    backgroundColor: COLORS.bg,
    zIndex: 10,
  },
  modalBadgeOuter: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#E6F6EC',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    marginTop: 4,
  },
  modalTitle: {
    fontSize: 22,
    fontFamily: FONTS.extraBold,
    color: COLORS.text,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  receiptBox: {
    width: '100%',
    backgroundColor: COLORS.bg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 14,
  },
  receiptHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  receiptTitle: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.extraBold,
    color: COLORS.muted,
    letterSpacing: 0.6,
  },
  trackingPill: {
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
  },
  trackingPillText: {
    fontSize: 12,
    fontFamily: FONTS.extraBold,
    color: COLORS.forest,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  receiptKey: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontFamily: FONTS.semiBold,
  },
  receiptVal: {
    fontSize: 12,
    color: COLORS.text,
    fontFamily: FONTS.bold,
  },
  statusPill: {
    backgroundColor: COLORS.amberSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.extraBold,
    color: '#B45309',
  },
  receiptPhotoWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  receiptPhoto: {
    width: 38,
    height: 38,
    borderRadius: 6,
  },
  receiptPhotoTag: {
    fontSize: FONT_SIZE.xs,
    color: COLORS.textSecondary,
    fontFamily: FONTS.semiBold,
  },
  modalNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 16,
    width: '100%',
  },
  modalNoticeText: {
    flex: 1,
    fontSize: FONT_SIZE.xs,
    color: COLORS.forestDark,
    fontFamily: FONTS.semiBold,
    lineHeight: 16,
  },
  modalTrackBtn: {
    width: '100%',
    backgroundColor: COLORS.forest,
    paddingVertical: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 3,
  },
  modalTrackBtnText: {
    color: '#FFFFFF',
    fontFamily: FONTS.extraBold,
    fontSize: FONT_SIZE.base,
  },
  modalDismissBtn: {
    paddingVertical: 10,
    marginTop: 6,
  },
  modalDismissBtnText: {
    color: '#6B7280',
    fontFamily: FONTS.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  // Notice popup styles
  noticeBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
  },
  noticeBox: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 28,
    paddingHorizontal: 36,
    borderRadius: 18,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  noticeText: {
    fontSize: FONT_SIZE.md,
    fontFamily: FONTS.bold,
    color: '#065F46',
    textAlign: 'center',
    marginTop: 10,
  },
  /* Waste Origin Picker Styles */
  originPickerWrap: {
    position: 'relative',
  },
  originPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBg,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    minHeight: 52,
  },
  originPickerText: {
    flex: 1,
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    color: COLORS.text,
  },
  originPickerModal: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginHorizontal: 20,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 10,
    maxHeight: 400,
  },
  originPickerTitle: {
    fontSize: FONT_SIZE.base,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 12,
    textAlign: 'center',
  },
  originPickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  originPickerOptionSelected: {
    backgroundColor: COLORS.forestSoft,
  },
  originPickerOptionContent: {
    flex: 1,
  },
  originPickerOptionLabel: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.semiBold,
    color: COLORS.text,
  },
  originPickerOptionSub: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  originPickerCancel: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  originPickerCancelText: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.semiBold,
    color: COLORS.forest,
  },
});
