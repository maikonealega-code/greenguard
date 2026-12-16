import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { collection, doc, setDoc, Timestamp } from 'firebase/firestore';
import { Alert, Platform } from 'react-native';
import { auth, db, uidReady } from '../firebase';

export const OFFLINE_QUEUE_KEY = 'offline_reports_queue';

const CLOUD_NAME = 'ngc54sn3';
const UPLOAD_PRESET = 'greenguard_reports';

export interface OfflineReportItem {
  id: string;
  wasteType: string;
  location: string;
  coords: { latitude: number; longitude: number; accuracyMeters?: number | null } | null;
  message: string;
  photos: string[];
  timestamp: string;
  userId: string | null;
  reportCode: string;
  estimatedKilo?: number | null;
  wasteOrigin?: string | null;
  wasteOriginOther?: string | null;
  reporterName?: string | null;
  reporterPhone?: string | null;
  reporterEmail?: string | null;
  reporterAddress?: string | null;
  reporterBarangay?: string | null;
  reporterAge?: number | null;
  reporterGender?: string | null;
  reporterIdType?: string | null;
  reporterVerificationStatus?: string | null;
}

let syncingQueue = false;

/**
 * Generate a short random numeric report code like GG-1047382.
 * Uses 7 random digits (0-9) for easy reading and typing by citizens.
 */
export const generateReportCode = (): string => {
  let code = '';
  for (let i = 0; i < 7; i++) {
    code += Math.floor(Math.random() * 10).toString();
  }
  return `GG-${code}`;
};

/**
 * Reliable connectivity check for both Web and React Native native builds.
 * navigator.onLine is unreliable on mobile native, so native does a quick lightweight fetch.
 */
export const checkIsOnline = async (timeoutMs = 3500): Promise<boolean> => {
  if (Platform.OS === 'web') {
    return typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), timeoutMs);
  try {
    const res = await Promise.race([
      fetch('https://clients3.google.com/generate_204', {
        method: 'GET',
        signal: controller?.signal,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Network check timeout')), timeoutMs)
      ),
    ]);
    return Boolean(res);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Upload a single image URI to Cloudinary and return its HTTPS URL.
 */
export const uploadPhoto = async (photoUri: string): Promise<string | null> => {
  try {
    const formData = new FormData();
    // Always ask Cloudinary for a fresh, unique asset path so cached/reused preset IDs
    // cannot make a new report display an older report's image.
    const requestedPublicId = `gg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    if (Platform.OS === 'web') {
      const res = await fetch(photoUri);
      if (!res.ok) throw new Error('Could not read the selected gallery photo.');
      const blob = await res.blob();
      if (!blob.size) throw new Error('The selected gallery photo is empty.');
      formData.append('file', blob, `${requestedPublicId}.jpg`);
    } else {
      const info = await FileSystem.getInfoAsync(photoUri);
      if (!info.exists || info.isDirectory) {
        throw new Error('The selected gallery photo is no longer available on this device.');
      }
      const base64 = await FileSystem.readAsStringAsync(photoUri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (!base64) throw new Error('The selected gallery photo could not be read.');
      formData.append('file', `data:image/jpeg;base64,${base64}`);
    }

    formData.append('upload_preset', UPLOAD_PRESET);
    formData.append('public_id', requestedPublicId);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
      {
        method: 'POST',
        body: formData,
      }
    );

    const data = await response.json();
    if (!response.ok) {
      console.log('Photo upload failed:', data?.error?.message || response.status);
      return null;
    }

    const secureUrl = typeof data.secure_url === 'string' ? data.secure_url : null;
    const returnedPublicId = typeof data.public_id === 'string' ? data.public_id : '';
    // Unsigned preset settings take precedence over some request parameters. Refuse to
    // save a URL if the preset replaced our unique ID with a shared/static asset ID.
    if (!secureUrl || !returnedPublicId.endsWith(requestedPublicId)) {
      console.error('Photo upload preset did not preserve a unique asset ID.');
      return null;
    }

    return secureUrl;
  } catch (error) {
    console.log('Photo upload failed:', error instanceof Error ? error.message : error);
    return null;
  }
};

/**
 * Append a report to the local AsyncStorage outbox queue.
 */
export const enqueueOfflineReport = async (item: OfflineReportItem): Promise<void> => {
  const queueData = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
  const queue: OfflineReportItem[] = queueData ? JSON.parse(queueData) : [];
  if (!queue.some((existing) => existing.id === item.id)) {
    queue.push(item);
    await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  }
};

const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(label)), ms)),
  ]);

/**
 * Auto-sync any reports waiting in the offline queue when online.
 * Uses setDoc with pre-generated doc IDs so retries never create duplicates.
 */
export const syncOfflineReports = async (showAlert = true): Promise<number> => {
  if (syncingQueue) return 0;
  syncingQueue = true;

  let syncedCount = 0;
  try {
    const queueData = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!queueData) return 0;

    const queue: OfflineReportItem[] = JSON.parse(queueData);
    if (queue.length === 0) return 0;

    const online = await checkIsOnline();
    if (!online) return 0;

    // Wait briefly for signed-in auth so synced reports appear in My Reports
    const resolvedUid =
      auth.currentUser?.uid ||
      (await Promise.race([
        uidReady,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]));
    if (!resolvedUid) return 0;

    console.log(`Syncing ${queue.length} offline report(s)...`);

    for (const item of queue) {
      const uploadedUrls: string[] = [];
      if (item.photos && item.photos.length > 0) {
        for (const p of item.photos) {
          const url = await uploadPhoto(p);
          if (url) uploadedUrls.push(url);
        }
        // Keep the queued report until all evidence has uploaded successfully.
        if (uploadedUrls.length !== item.photos.length) {
          if (showAlert) {
            Alert.alert(
              'Report photos still uploading',
              'This saved report is still on your device. GreenGuard will retry when the photo service is available.'
            );
          }
          break;
        }
      }

      const docId = item.id || doc(collection(db, 'reports')).id;
      const reportData = {
        wasteType: item.wasteType,
        location: item.location,
        coords: item.coords,
        message: item.message,
        photoUri: uploadedUrls[0] || null,
        photoUrls: uploadedUrls,
        timestamp: Timestamp.now(),
        status: 'pending',
        userId: item.userId || resolvedUid,
        reportCode: item.reportCode || generateReportCode(),
        ...(item.reporterName ? { reporterName: item.reporterName } : {}),
        ...(item.reporterPhone ? { reporterPhone: item.reporterPhone } : {}),
        ...(item.reporterEmail ? { reporterEmail: item.reporterEmail } : {}),
        ...(item.reporterAddress ? { reporterAddress: item.reporterAddress } : {}),
        ...(item.reporterBarangay ? { reporterBarangay: item.reporterBarangay } : {}),
        ...(typeof item.reporterAge === 'number' ? { reporterAge: item.reporterAge } : {}),
        ...(item.reporterGender ? { reporterGender: item.reporterGender } : {}),
        ...(item.reporterIdType ? { reporterIdType: item.reporterIdType } : {}),
        ...(item.reporterVerificationStatus
          ? { reporterVerificationStatus: item.reporterVerificationStatus }
          : {}),
      };

      await withTimeout(
        setDoc(doc(db, 'reports', docId), reportData),
        10000,
        'Firestore sync timeout'
      );
      console.log('Offline report synced to Firestore:', docId);
      syncedCount++;

      // Re-read latest queue before removing this item so concurrent enqueues are preserved
      const latestRaw = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
      const latestQueue: OfflineReportItem[] = latestRaw ? JSON.parse(latestRaw) : [];
      const remaining = latestQueue.filter((q) => q.id !== item.id);
      if (remaining.length > 0) {
        await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
      } else {
        await AsyncStorage.removeItem(OFFLINE_QUEUE_KEY);
      }
    }

    if (syncedCount > 0 && showAlert) {
      Alert.alert(
        'Synced!',
        `${syncedCount} offline report${syncedCount > 1 ? 's have' : ' has'} been delivered to MENRO!`
      );
    }
  } catch (e) {
    console.log('Offline sync check error:', e);
  } finally {
    syncingQueue = false;
  }

  return syncedCount;
};
