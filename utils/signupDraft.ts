import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const SIGNUP_DRAFT_KEY = 'greenguard.citizenSignupDraft.v1';

export type CitizenSignupDraft = {
  signupSlide: number;
  firstName: string;
  middleName: string;
  lastName: string;
  suffix: string;
  ageText: string;
  gender: string;
  phone: string;
  barangay: string;
  purok: string;
  email: string;
  consentChecked: boolean;
  otpVerified: boolean;
  useFirebaseLinkFallback: boolean;
};

/** Keep identity details in the device keychain/keystore, never unencrypted AsyncStorage. */
export async function loadCitizenSignupDraft(): Promise<CitizenSignupDraft | null> {
  if (Platform.OS === 'web' || !(await SecureStore.isAvailableAsync())) return null;

  const raw = await SecureStore.getItemAsync(SIGNUP_DRAFT_KEY);
  if (!raw) return null;

  try {
    const value = JSON.parse(raw) as Partial<CitizenSignupDraft>;
    if (typeof value.signupSlide !== 'number' || typeof value.firstName !== 'string') return null;
    return {
      signupSlide: value.signupSlide,
      firstName: value.firstName,
      middleName: typeof value.middleName === 'string' ? value.middleName : '',
      lastName: typeof value.lastName === 'string' ? value.lastName : '',
      suffix: typeof value.suffix === 'string' ? value.suffix : '',
      ageText: typeof value.ageText === 'string' ? value.ageText : '',
      gender: typeof value.gender === 'string' ? value.gender : '',
      phone: typeof value.phone === 'string' ? value.phone : '',
      barangay: typeof value.barangay === 'string' ? value.barangay : '',
      purok: typeof value.purok === 'string' ? value.purok : '',
      email: typeof value.email === 'string' ? value.email : '',
      consentChecked: value.consentChecked === true,
      otpVerified: value.otpVerified === true,
      useFirebaseLinkFallback: value.useFirebaseLinkFallback === true,
    };
  } catch {
    return null;
  }
}

export async function saveCitizenSignupDraft(draft: CitizenSignupDraft): Promise<boolean> {
  if (Platform.OS === 'web' || !(await SecureStore.isAvailableAsync())) return false;
  const serialized = JSON.stringify(draft);
  // SecureStore may reject larger values on some iOS versions; keep drafts small and text-only.
  if (serialized.length > 1800) return false;
  await SecureStore.setItemAsync(SIGNUP_DRAFT_KEY, serialized);
  return true;
}

export async function clearCitizenSignupDraft(): Promise<void> {
  if (Platform.OS === 'web' || !(await SecureStore.isAvailableAsync())) return;
  await SecureStore.deleteItemAsync(SIGNUP_DRAFT_KEY);
}
