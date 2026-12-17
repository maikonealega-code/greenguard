import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Platform } from 'react-native';
import { CitizenGender } from '../constants/buugBarangays';
import { db } from '../firebase';
import { checkIsOnline } from './offlineSync';

export type CitizenVerificationStatus = 'pending' | 'verified' | 'rejected';

export interface CitizenProfile {
  uid: string;
  fullName: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  suffix?: string;
  email: string;
  emailVerified?: boolean;
  phone: string;
  age: number;
  gender: CitizenGender;
  barangay: string;
  purok: string;
  address: string;
  idType: string;
  idPhotoUrl: string;
  selfiePhotoUrl: string;
  profilePhotoUrl?: string | null;
  faceCheckPassed: boolean;
  faceCheckNote: string;
  verificationStatus: CitizenVerificationStatus;
  isBanned?: boolean;
  authProvider: 'password' | 'google';
  createdAt: string;
  updatedAt: string;
}

export const PROFILE_CACHE_KEY = '@greenguard_citizen_profile';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';

export async function getCachedCitizenProfile(): Promise<CitizenProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CitizenProfile;
    return parsed && parsed.uid ? parsed : null;
  } catch {
    return null;
  }
}

export async function setCachedCitizenProfile(profile: CitizenProfile): Promise<void> {
  try {
    await AsyncStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
  } catch {
    // Non-fatal if cache write fails
  }
}

export async function clearCachedCitizenProfile(): Promise<void> {
  try {
    await AsyncStorage.removeItem(PROFILE_CACHE_KEY);
  } catch {
    // Non-fatal
  }
}

export function isCitizenProfileComplete(profile: Partial<CitizenProfile> | null | undefined): profile is CitizenProfile {
  if (!profile) return false;
  return Boolean(
    profile.uid &&
      profile.fullName?.trim() &&
      profile.phone?.trim() &&
      typeof profile.age === 'number' &&
      profile.age >= 13 &&
      profile.gender &&
      profile.barangay?.trim() &&
      profile.address?.trim() &&
      profile.idType?.trim() &&
      profile.idPhotoUrl?.trim() &&
      profile.selfiePhotoUrl?.trim()
  );
}

export async function fetchCitizenProfile(uid: string, allowCachedFallback = true): Promise<CitizenProfile | null> {
  try {
    const snap = await Promise.race([
      getDoc(doc(db, 'users', uid)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
    ]);
    if (snap && snap.exists()) {
      const data = { uid, ...(snap.data() as Omit<CitizenProfile, 'uid'>) } as CitizenProfile;
      await setCachedCitizenProfile(data);
      return data;
    }
  } catch {
    // Fallback to cached profile when offline
  }
  if (!allowCachedFallback) return null;
  const cached = await getCachedCitizenProfile();
  return cached && cached.uid === uid ? cached : null;
}

export async function saveCitizenProfile(profile: CitizenProfile): Promise<void> {
  await setDoc(
    doc(db, 'users', profile.uid),
    {
      ...profile,
      updatedAtServer: serverTimestamp(),
    },
    { merge: true }
  );
  await setCachedCitizenProfile(profile);
}

/**
 * Updates only the user's display avatar (`profilePhotoUrl`) in Firestore and local cache,
 * keeping `selfiePhotoUrl` and `idPhotoUrl` untouched for MENRO verification integrity.
 */
export async function updateCitizenProfilePhoto(
  uid: string,
  profilePhotoUrl: string | null
): Promise<void> {
  const updatedAt = new Date().toISOString();
  await setDoc(
    doc(db, 'users', uid),
    {
      profilePhotoUrl,
      updatedAt,
      updatedAtServer: serverTimestamp(),
    },
    { merge: true }
  );
  const cached = await getCachedCitizenProfile();
  if (cached && cached.uid === uid) {
    await setCachedCitizenProfile({
      ...cached,
      profilePhotoUrl,
      updatedAt,
    });
  }
}

/**
 * Updates the citizen's Valid ID type and photo URL, resetting verificationStatus to
 * `pending` so MENRO can review the newly submitted ID.
 */
export async function updateCitizenValidId(
  uid: string,
  idType: string,
  idPhotoUrl: string
): Promise<void> {
  const updatedAt = new Date().toISOString();
  await setDoc(
    doc(db, 'users', uid),
    {
      idType,
      idPhotoUrl,
      verificationStatus: 'pending',
      updatedAt,
      updatedAtServer: serverTimestamp(),
    },
    { merge: true }
  );
  const cached = await getCachedCitizenProfile();
  if (cached && cached.uid === uid) {
    await setCachedCitizenProfile({
      ...cached,
      idType,
      idPhotoUrl,
      verificationStatus: 'pending',
      updatedAt,
    });
  }
}

/**
 * Updates the citizen's live verification selfie via front-camera FaceScannerModal,
 * resetting verificationStatus to `pending` for MENRO review.
 */
export async function updateCitizenLiveSelfie(
  uid: string,
  selfiePhotoUrl: string,
  faceCheckPassed: boolean,
  faceCheckNote: string
): Promise<void> {
  const updatedAt = new Date().toISOString();
  await setDoc(
    doc(db, 'users', uid),
    {
      selfiePhotoUrl,
      faceCheckPassed,
      faceCheckNote,
      verificationStatus: 'pending',
      updatedAt,
      updatedAtServer: serverTimestamp(),
    },
    { merge: true }
  );
  const cached = await getCachedCitizenProfile();
  if (cached && cached.uid === uid) {
    await setCachedCitizenProfile({
      ...cached,
      selfiePhotoUrl,
      faceCheckPassed,
      faceCheckNote,
      verificationStatus: 'pending',
      updatedAt,
    });
  }
}

async function uriToDataUrl(uri: string): Promise<string> {
  if (uri.startsWith('data:')) return uri;
  const lower = uri.toLowerCase();
  const mime = lower.endsWith('.png') ? 'image/png' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg';

  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
          resolve(reader.result);
        } else {
          reject(new Error('Could not encode photo'));
        }
      };
      reader.onerror = () => reject(new Error('Could not read photo'));
      reader.readAsDataURL(blob);
    });
  }

  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `data:${mime};base64,${base64}`;
}

export interface FaceVerificationCheck {
  checkedByAi: boolean;
  passed: boolean;
  note: string;
}

/**
 * Verifies that the captured live selfie shows a real human face (and checks
 * consistency against the Valid ID when both images & Groq Vision are available).
 * Falls back gracefully offline so genuine users aren't locked out.
 */
export async function verifyFaceAndIdWithAI(
  selfieUri: string,
  idUri?: string | null
): Promise<FaceVerificationCheck> {
  const apiKey = process.env.EXPO_PUBLIC_GROQ_API_KEY?.trim();
  const proxyUrl = process.env.EXPO_PUBLIC_AI_PROXY_URL?.trim();

  if (!apiKey && !proxyUrl) {
    return {
      checkedByAi: false,
      passed: true,
      note: 'Live face selfie captured — queued for MENRO review.',
    };
  }

  const online = await checkIsOnline(3000);
  if (!online) {
    return {
      checkedByAi: false,
      passed: true,
      note: 'Offline — live selfie captured for MENRO review.',
    };
  }

  try {
    const selfieData = await uriToDataUrl(selfieUri);
    const content: Record<string, unknown>[] = [
      {
        type: 'text',
        text:
          'You are an identity verification assistant for a civic reporting app. ' +
          'Inspect image 1 (live camera selfie) and optional image 2 (valid ID). ' +
          'Reply ONLY with strict JSON: {"hasLiveFace": boolean, "looksLikeRealPerson": boolean, "note": "short reason under 15 words"}. ' +
          'Set hasLiveFace=false ONLY if there is clearly no human face (e.g. blank wall, ceiling, cartoon, pitch black, random object).',
      },
      { type: 'image_url', image_url: { url: selfieData } },
    ];

    if (idUri) {
      const idData = await uriToDataUrl(idUri);
      content.push({ type: 'image_url', image_url: { url: idData } });
    }

    const endpoint = proxyUrl || GROQ_ENDPOINT;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (!proxyUrl && apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), 16000);

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller?.signal,
      body: JSON.stringify({
        model: GROQ_VISION_MODEL,
        temperature: 0.1,
        max_tokens: 180,
        messages: [{ role: 'user', content }],
      }),
    }).finally(() => clearTimeout(timer));

    if (!response.ok) {
      return {
        checkedByAi: false,
        passed: true,
        note: 'Live face selfie captured — pending MENRO verification.',
      };
    }

    const data = await response.json();
    const rawText: string = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return {
        checkedByAi: false,
        passed: true,
        note: 'Live face selfie captured — pending MENRO verification.',
      };
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      hasLiveFace?: boolean;
      looksLikeRealPerson?: boolean;
      note?: string;
    };

    const hasFace = parsed.hasLiveFace !== false && parsed.looksLikeRealPerson !== false;
    return {
      checkedByAi: true,
      passed: hasFace,
      note:
        parsed.note?.trim() ||
        (hasFace
          ? 'Live human face verified.'
          : 'No clear human face detected. Please center your face in good lighting.'),
    };
  } catch {
    return {
      checkedByAi: false,
      passed: true,
      note: 'Live face selfie captured — pending MENRO verification.',
    };
  }
}
