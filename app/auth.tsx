import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { sendEmailVerification } from 'firebase/auth';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import FaceScannerModal from '../components/FaceScannerModal';
import { markTutorialSeen } from '../components/TutorialContent';
import {
  BUUG_BARANGAYS,
  CITIZEN_ID_TYPES,
  CitizenGender,
  GENDER_OPTIONS,
} from '../constants/buugBarangays';
import { COLORS } from '../constants/colors';
import {
  auth,
  isSignInRequired,
  registerWithEmail,
  sendResetEmail,
  signInWithEmail,
  signOutCitizen,
} from '../firebase';
import { generateOtpCode, isGmailOtpConfigured, sendGmailOtpCode } from '../utils/emailOtp';
import { checkIsOnline, uploadPhoto } from '../utils/offlineSync';
import {
  CitizenProfile,
  clearCachedCitizenProfile,
  fetchCitizenProfile,
  isCitizenProfileComplete,
  saveCitizenProfile,
} from '../utils/userProfile';
import {
  clearCitizenSignupDraft,
  loadCitizenSignupDraft,
  saveCitizenSignupDraft,
} from '../utils/signupDraft';

type AuthMode = 'signup' | 'login';
type SignupSlide = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const SLIDE_META: Record<SignupSlide, { title: string; subtitle: string }> = {
  1: {
    title: 'Your Full Name',
    subtitle: 'Enter the name MENRO can use when following up on your reports.',
  },
  2: {
    title: 'Contact Details',
    subtitle: 'Add your callback number and email so MENRO can follow up if needed.',
  },
  3: {
    title: 'Home Area',
    subtitle: 'Choose your barangay and enter your purok or nearest landmark in Buug.',
  },
  4: {
    title: 'Verify Your Gmail',
    subtitle: 'Enter the authentication code sent to your email address.',
  },
  5: {
    title: 'Password & Consent',
    subtitle: 'Create your password and confirm how your account details will be used.',
  },
  6: {
    title: 'ID & Live Selfie',
    subtitle: 'Provide an ID photo and live selfie for MENRO’s identity review.',
  },
  7: {
    title: 'Review Your Details',
    subtitle: 'Check everything before submitting. MENRO review is pending after registration.',
  },
};

export default function AuthScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const otpConfigured = isGmailOtpConfigured();

  // Top-level auth mode & active Sign-Up slide (1..7).
  // Returning users (e.g. right after signing out) should see Log in first,
  // not the 7-slide registration wizard.
  const [mode, setMode] = useState<AuthMode>(() => (isSignInRequired() ? 'login' : 'signup'));
  const [signupSlide, setSignupSlide] = useState<SignupSlide>(1);

  // Slide 1 — Legal Name
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [suffix, setSuffix] = useState('');

  // Slide 2 — Age, Gender, Contact & Buug Address
  const [ageText, setAgeText] = useState('');
  const [gender, setGender] = useState<CitizenGender | ''>('');
  const [phone, setPhone] = useState('');
  const [barangay, setBarangay] = useState('');
  const [purok, setPurok] = useState('');
  const [barangayPickerOpen, setBarangayPickerOpen] = useState(false);

  // Slide 3 & Log In — Gmail
  const [email, setEmail] = useState('');

  // Slide 4 — 6-digit Gmail Authentication Code
  const [generatedOtp, setGeneratedOtp] = useState<string | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpResendCooldown, setOtpResendCooldown] = useState(0);
  const [useFirebaseLinkFallback, setUseFirebaseLinkFallback] = useState(!otpConfigured);
  const otpRefs = useRef<(React.ComponentRef<typeof TextInput> | null)[]>([]);

  // Slide 5 & Log In — Password / Redo Password
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Slide 6 — Valid ID & Live Front-Camera Face Verification
  const [idType, setIdType] = useState<string>(CITIZEN_ID_TYPES[0]);
  const [idPhotoUri, setIdPhotoUri] = useState<string | null>(null);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [faceCheckPassed, setFaceCheckPassed] = useState(false);
  const [faceCheckNote, setFaceCheckNote] = useState('');
  const [faceScannerOpen, setFaceScannerOpen] = useState(false);

  // Slide 5 — Account Use Consent
  const [consentChecked, setConsentChecked] = useState(false);

  const [draftReady, setDraftReady] = useState(false);

  // Global feedback / loading / modals
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSending, setResetSending] = useState(false);

  const saveDraftForSlide = useCallback(
    async (slide: SignupSlide) => {
      const hasDraftContent = Boolean(
        firstName.trim() ||
          middleName.trim() ||
          lastName.trim() ||
          suffix.trim() ||
          ageText.trim() ||
          phone.trim() ||
          barangay ||
          purok.trim() ||
          email.trim()
      );

      if (!hasDraftContent) {
        await clearCitizenSignupDraft();
        return true;
      }

      return saveCitizenSignupDraft({
        signupSlide: slide,
        firstName,
        middleName,
        lastName,
        suffix,
        ageText,
        gender,
        phone,
        barangay,
        purok,
        email,
        consentChecked,
        otpVerified,
        useFirebaseLinkFallback,
      });
    },
    [
      ageText,
      barangay,
      consentChecked,
      email,
      firstName,
      gender,
      lastName,
      middleName,
      suffix,
      otpVerified,
      phone,
      purok,
      useFirebaseLinkFallback,
    ]
  );

  // Restore text fields securely after an app restart. Passwords, codes and proof images are never saved.
  useEffect(() => {
    let active = true;
    void loadCitizenSignupDraft()
      .then((draft) => {
        if (!active) return;
        if (draft) {
          setFirstName(draft.firstName);
          setMiddleName(draft.middleName);
          setLastName(draft.lastName);
          setSuffix(draft.suffix);
          setAgeText(draft.ageText);
          setGender(draft.gender as CitizenGender | '');
          setPhone(draft.phone);
          setBarangay(draft.barangay);
          setPurok(draft.purok);
          setEmail(draft.email);
          setConsentChecked(draft.consentChecked);
          setOtpVerified(draft.otpVerified);
          setUseFirebaseLinkFallback(draft.useFirebaseLinkFallback || !otpConfigured);

          const needsFreshCode =
            draft.signupSlide === 4 &&
            otpConfigured &&
            !draft.useFirebaseLinkFallback &&
            !draft.otpVerified;
          const resumeSlide = needsFreshCode ? 3 : Math.min(draft.signupSlide, 5);
          setSignupSlide(resumeSlide as SignupSlide);
          setInfoMsg(
            needsFreshCode
              ? 'Your saved details are restored. Continue to request a fresh email code.'
              : draft.signupSlide >= 5
                ? 'Your saved details are restored. Re-enter your password and provide the ID photo and live selfie again to continue.'
                : 'Your saved details are restored. Continue where you left off.'
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setDraftReady(true);
      });

    return () => {
      active = false;
    };
  }, [otpConfigured]);

  // Debounced autosave keeps personal draft fields in Keychain/Android Keystore.
  useEffect(() => {
    if (!draftReady || mode !== 'signup' || Platform.OS === 'web') return;
    const timer = setTimeout(() => {
      void saveDraftForSlide(signupSlide)
        .then((saved) => {
          if (!saved) {
            setInfoMsg('Could not save this draft securely. Keep this screen open to finish registration.');
          }
        })
        .catch(() => {
          setInfoMsg('Could not save this draft securely. Keep this screen open to finish registration.');
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [draftReady, mode, saveDraftForSlide, signupSlide]);

  // Tick OTP resend cooldown
  useEffect(() => {
    if (otpResendCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpResendCooldown]);

  const formattedFullName = useMemo(() => {
    return [firstName.trim(), middleName.trim(), lastName.trim(), suffix.trim()]
      .filter(Boolean)
      .join(' ');
  }, [firstName, middleName, lastName, suffix]);

  const fullAddress = useMemo(() => {
    if (!barangay) return purok.trim();
    const prefix = purok.trim() ? `${purok.trim()}, ` : '';
    return `${prefix}Brgy. ${barangay}, Buug, Zamboanga Sibugay`;
  }, [barangay, purok]);

  const showNotice = useCallback((title: string, msg: string) => {
    if (Platform.OS === 'web') {
      setInfoMsg(`${title}: ${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  }, []);

  const finishAndGoHome = useCallback(async () => {
    await clearCitizenSignupDraft().catch(() => {});
    await markTutorialSeen();
    router.replace('/(tabs)');
  }, [router]);

  const handleAuthenticatedUser = useCallback(
    async (uid: string, userEmail: string | null, emailVerified: boolean) => {
      const existing = await fetchCitizenProfile(uid);
      const partial = existing as Partial<CitizenProfile> | null;
      if (existing?.isBanned) {
        await signOutCitizen();
        await clearCachedCitizenProfile();
        setErrorMsg('This citizen account has been suspended by MENRO Buug.');
        return;
      }

      if (isCitizenProfileComplete(existing)) {
        await finishAndGoHome();
        return;
      }

      // Prefill whatever the partial profile already has so the citizen only
      // finishes the missing pieces, then resume at the first incomplete slide.
      if (partial) {
        const nameParts = partial.fullName?.trim().split(/\s+/) ?? [];
        setFirstName(partial.firstName || nameParts[0] || '');
        setMiddleName(partial.middleName || (nameParts.length > 2 ? nameParts.slice(1, -1).join(' ') : ''));
        setLastName(partial.lastName || (nameParts.length > 1 ? nameParts[nameParts.length - 1] : ''));
        setEmail(partial.email || userEmail || '');
        setPhone(partial.phone || '');
        if (typeof partial.age === 'number' && partial.age >= 13) {
          setAgeText(String(partial.age));
        }
        if (partial.gender) setGender(partial.gender);
        if (partial.barangay) setBarangay(partial.barangay);
        if (partial.purok) setPurok(partial.purok);
        if (partial.idType) setIdType(partial.idType);
        if (partial.idPhotoUrl) setIdPhotoUri(partial.idPhotoUrl);
        if (partial.selfiePhotoUrl) {
          setSelfieUri(partial.selfiePhotoUrl);
          setFaceCheckPassed(Boolean(partial.faceCheckPassed));
          setFaceCheckNote(partial.faceCheckNote || 'Live face verified.');
        }
      }
      if (userEmail) setEmail((prev) => prev || userEmail);
      if (emailVerified) setOtpVerified(true);
      setConfirmPassword(password);

      const missing: string[] = [];
      if (!partial?.fullName?.trim()) missing.push('your full name');
      if (!partial?.phone?.trim()) missing.push('your mobile number');
      if (!partial?.age || partial.age < 13) missing.push('your age');
      if (!partial?.gender) missing.push('your gender');
      if (!partial?.barangay?.trim()) missing.push('your barangay');
      if (!partial?.address?.trim()) missing.push('your address');
      if (!partial?.idType?.trim()) missing.push('your Valid ID type');
      if (!partial?.idPhotoUrl?.trim()) missing.push('a photo of your Valid ID');
      if (!partial?.selfiePhotoUrl?.trim()) missing.push('a live selfie');

      let resumeSlide: SignupSlide = 6;
      if (!partial?.fullName?.trim()) resumeSlide = 1;
      else if (
        !partial?.phone?.trim() ||
        !partial?.age ||
        partial.age < 13 ||
        !partial?.gender
      ) {
        resumeSlide = 2;
      } else if (!partial?.barangay?.trim() || !partial?.address?.trim()) {
        resumeSlide = 3;
      }

      setMode('signup');
      setSignupSlide(resumeSlide);
      setErrorMsg(null);
      setInfoMsg(
        missing.length
          ? `Your login worked. Your profile is almost done — still needed: ${missing.join(', ')}.`
          : 'Your login worked. Finish your citizen profile details, Valid ID, and live selfie once to continue.'
      );
    },
    [finishAndGoHome, password]
  );


  const validateSlide = (slide: SignupSlide): string | null => {
    switch (slide) {
      case 1: {
        if (firstName.trim().length < 2) return 'Please enter your First Name.';
        if (lastName.trim().length < 2) return 'Please enter your Last Name.';
        return null;
      }
      case 2: {
        const parsedAge = Number.parseInt(ageText.trim(), 10);
        if (!Number.isFinite(parsedAge) || parsedAge < 13 || parsedAge > 120) {
          return 'Please enter a valid age (13–120).';
        }
        if (!gender) return 'Please select your gender.';
        const cleanedPhone = phone.replace(/[^\d+]/g, '');
        if (cleanedPhone.length < 10) {
          return 'Please enter a valid mobile number (e.g., 09171234567).';
        }
        const cleanEmail = email.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return 'Please enter a valid Gmail / email address.';
        }
        return null;
      }
      case 3: {
        if (!barangay) return 'Please scroll and select your Barangay in Buug.';
        if (purok.trim().length < 3) {
          return 'Please enter your Purok, Sitio, Street, or nearest Landmark.';
        }
        return null;
      }
      case 4: {
        if (otpConfigured && !useFirebaseLinkFallback) {
          if (otpVerified) return null;
          const entered = otpDigits.join('');
          if (entered.length !== 6) {
            return 'Enter the 6-digit authentication code sent to your Gmail.';
          }
          if (entered !== generatedOtp) {
            return 'Wrong code, please try again.';
          }
          return null;
        }
        return null;
      }
      case 5: {
        if (password.length < 6) return 'Password must be at least 6 characters long.';
        if (password !== confirmPassword) return 'Passwords do not match. Please redo password.';
        if (!consentChecked) {
          return 'Please confirm that you understand how your details will be used.';
        }
        return null;
      }
      case 6: {
        if (!idPhotoUri) return 'Please upload or capture a clear photo of your Valid ID.';
        if (!selfieUri || !faceCheckPassed) {
          return 'Please complete the live Front-Camera Face Verification scan.';
        }
        return null;
      }
      case 7:
        return null;
    }
  };

  const triggerSendOtpCode = async (targetEmail: string) => {
    const code = generateOtpCode();
    setOtpSending(true);
    setErrorMsg(null);
    setInfoMsg(null);
    const res = await sendGmailOtpCode({
      toEmail: targetEmail.trim(),
      toName: formattedFullName || 'Buug Resident',
      code,
    });
    setOtpSending(false);

    if (res.sent) {
      setGeneratedOtp(code);
      setOtpDigits(['', '', '', '', '', '']);
      setOtpVerified(false);
      setOtpResendCooldown(45);
      setUseFirebaseLinkFallback(false);
      setInfoMsg(`We've sent a 6-digit authentication code to ${targetEmail.trim()}.`);
      return true;
    }

    if (res.notConfigured) {
      setUseFirebaseLinkFallback(true);
      return true;
    }

    setErrorMsg(res.error || 'Could not send Gmail code right now. Try again or use Firebase verification.');
    return false;
  };

  const handleNextSlide = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const err = validateSlide(signupSlide);
    if (err) {
      setErrorMsg(err);
      return;
    }

    // Slide 3 -> send 6-digit OTP (if EmailJS OTP template configured) and move to Slide 4
    if (signupSlide === 3) {
      if (otpConfigured && !useFirebaseLinkFallback) {
        const ok = await triggerSendOtpCode(email);
        if (!ok) return;
      }
      await saveDraftForSlide(4);
      setSignupSlide(4);
      return;
    }

    // Slide 4 -> mark OTP verified when code matches
    if (signupSlide === 4 && otpConfigured && !useFirebaseLinkFallback) {
      setOtpVerified(true);
    }

    if (signupSlide < 7) {
      const nextSlide = (signupSlide + 1) as SignupSlide;
      await saveDraftForSlide(nextSlide);
      setSignupSlide(nextSlide);
    }
  };

  const handlePrevSlide = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (signupSlide > 1) {
      const previousSlide = (signupSlide - 1) as SignupSlide;
      await saveDraftForSlide(previousSlide);
      setSignupSlide(previousSlide);
    }
  };

  const handleBackToWelcome = useCallback(async () => {
    setErrorMsg(null);
    if (mode === 'signup') {
      await saveDraftForSlide(1);
    }
    router.replace('/welcome');
  }, [mode, router, saveDraftForSlide]);

  // Android hardware / browser back from the sign-in form goes to the
  // Get Started page instead of staying on Log in.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void handleBackToWelcome();
      return true;
    });
    return () => sub.remove();
  }, [handleBackToWelcome]);

  const handleOtpDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    setErrorMsg(null);

    // Support pasting full 6 digits into first box or any box
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      chars.forEach((c, idx) => {
        next[idx] = c;
      });
      setOtpDigits(next);
      const focusIdx = Math.min(chars.length, 5);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = cleaned;
    setOtpDigits(next);

    if (cleaned && index < 5) {
      otpRefs.current[index + 1]?.focus();
    } else if (!cleaned && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handlePickIdPhoto = async (fromCamera: boolean) => {
    setErrorMsg(null);
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setErrorMsg('Camera permission is needed to photograph your Valid ID.');
          return;
        }
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.72,
          allowsEditing: true,
        });
        if (!result.canceled && result.assets[0]?.uri) {
          setIdPhotoUri(result.assets[0].uri);
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setErrorMsg('Photo library permission is needed to pick your Valid ID.');
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.72,
          allowsEditing: true,
        });
        if (!result.canceled && result.assets[0]?.uri) {
          setIdPhotoUri(result.assets[0].uri);
        }
      }
    } catch {
      setErrorMsg('Could not capture or select ID photo. Please try again.');
    }
  };

  const handleCompleteSignup = async () => {
    setErrorMsg(null);
    setInfoMsg(null);

    // Validate all slides one last time before creating account
    const slidesToCheck: SignupSlide[] = [1, 2, 3, 4, 5, 6, 7];
    for (const s of slidesToCheck) {
      const checkErr = validateSlide(s);
      if (checkErr) {
        setErrorMsg(checkErr);
        setSignupSlide(s);
        return;
      }
    }

    const online = await checkIsOnline(3500);
    if (!online) {
      setErrorMsg('An internet connection is required to create and verify your citizen account.');
      return;
    }

    setSubmitting(true);
    try {
      const cleanEmail = email.trim();
      const signedInUser = auth.currentUser;
      const user = signedInUser?.email?.toLowerCase() === cleanEmail.toLowerCase()
        ? signedInUser
        : await registerWithEmail(cleanEmail, password, formattedFullName);
      const uid = user.uid;
      // If EmailJS OTP was not configured, send Firebase's real email verification link automatically
      if (useFirebaseLinkFallback && !user.emailVerified) {
        void sendEmailVerification(user).catch(() => {});
      }

      if (!uid) {
        throw new Error('Could not establish user session.');
      }

      // Upload Valid ID and Live Face Selfie to Cloudinary (reuse existing HTTPS URLs if already uploaded)
      const [uploadedIdUrl, uploadedSelfieUrl] = await Promise.all([
        idPhotoUri!.startsWith('http') ? Promise.resolve(idPhotoUri!) : uploadPhoto(idPhotoUri!),
        selfieUri!.startsWith('http') ? Promise.resolve(selfieUri!) : uploadPhoto(selfieUri!),
      ]);

      if (!uploadedIdUrl || !uploadedSelfieUrl) {
        throw new Error(
          'Could not upload your Valid ID or selfie photo. Please check your internet and try again.'
        );
      }

      const nowIso = new Date().toISOString();
      const parsedAge = Number.parseInt(ageText.trim(), 10);
      const profile: CitizenProfile = {
        uid,
        fullName: formattedFullName,
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        suffix: suffix.trim(),
        email: user.email || cleanEmail,
        emailVerified: Boolean(otpVerified || user.emailVerified),
        phone: phone.trim(),
        age: parsedAge,
        gender: gender as CitizenGender,
        barangay,
        purok: purok.trim(),
        address: fullAddress,
        idType,
        idPhotoUrl: uploadedIdUrl,
        selfiePhotoUrl: uploadedSelfieUrl,
        faceCheckPassed: true,
        faceCheckNote: faceCheckNote || 'Live face verified.',
        verificationStatus: 'pending',
        isBanned: false,
        authProvider: 'password',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await saveCitizenProfile(profile);
      await finishAndGoHome();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        setErrorMsg(
          'This Gmail already has an account. Switch to "Log in" above or use Forgot password.'
        );
      } else if (code === 'auth/weak-password') {
        setErrorMsg('Password is too weak. Use at least 6 characters.');
      } else if (code === 'auth/invalid-email') {
        setErrorMsg('Please enter a valid Gmail address.');
      } else {
        const message = err instanceof Error ? err.message : 'Could not complete registration.';
        setErrorMsg(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMsg('Please enter your Gmail and password.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await signInWithEmail(cleanEmail, password);
      await handleAuthenticatedUser(user.uid, user.email, user.emailVerified);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setErrorMsg('Incorrect Gmail or password. Please check and try again.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Too many attempts. Please wait a moment or use "Forgot password?".');
      } else {
        setErrorMsg('Unable to log in right now. Check your connection.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    const target = resetEmail.trim() || email.trim();
    if (!target || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      showNotice('Enter Gmail', 'Please enter a valid Gmail address for password reset.');
      return;
    }
    setResetSending(true);
    try {
      await sendResetEmail(target);
      setResetOpen(false);
      showNotice(
        'Reset Link Sent',
        `If ${target} is registered, a password reset link has been sent to your Gmail.`
      );
    } catch {
      showNotice('Reset Failed', 'Could not send reset email. Check your internet connection.');
    } finally {
      setResetSending(false);
    }
  };

  const progressPct = Math.round((signupSlide / 7) * 100);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View pointerEvents="none" style={styles.loginDecor}>
        <View style={[styles.loginBubble, styles.loginBubbleTop]} />
        <View style={[styles.loginBubble, styles.loginBubbleBottom]} />
        <View style={[styles.loginBubble, styles.loginBubbleSmall]} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: Math.max(insets.top, 14) + 16, paddingBottom: Math.max(insets.bottom, 24) + 16 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          {/* Figma-Style Segmented Mode Tabs: Sign up | Log in */}
          <View style={styles.segmentWrap}>
            <TouchableOpacity
              style={[styles.segmentTab, mode === 'signup' && styles.segmentTabActive]}
              onPress={() => {
                setMode('signup');
                setErrorMsg(null);
              }}
              activeOpacity={0.85}
            >
              <Text style={[styles.segmentText, mode === 'signup' && styles.segmentTextActive]}>
                Sign up
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentTab, mode === 'login' && styles.segmentTabActive]}
              onPress={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              activeOpacity={0.85}
            >
              <Text style={[styles.segmentText, mode === 'login' && styles.segmentTextActive]}>
                Log in
              </Text>
            </TouchableOpacity>
          </View>

          {/* Status Banners */}
          {infoMsg ? (
            <View style={styles.infoBanner}>
              <Ionicons name="information-circle" size={18} color={COLORS.forest} />
              <Text style={styles.infoBannerText}>{infoMsg}</Text>
            </View>
          ) : null}

          {errorMsg ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
              <Text style={styles.errorBannerText}>{errorMsg}</Text>
            </View>
          ) : null}

          {mode === 'login' ? (
            <View>
              <TouchableOpacity
                style={styles.loginBackBtn}
                onPress={() => void handleBackToWelcome()}
                disabled={submitting}
                activeOpacity={0.85}
              >
                <Ionicons name="arrow-back" size={18} color={COLORS.forest} />
                <Text style={styles.loginBackText}>Back to Get Started</Text>
              </TouchableOpacity>
              <Text style={styles.cardHeading}>Hi, Welcome back!</Text>
              <Text style={styles.cardSub}>
                Sign in once — GreenGuard keeps you logged in automatically on this phone.
              </Text>

              <Text style={styles.label}>Gmail / Email address</Text>
              <TextInput
                style={styles.input}
                placeholder="yourname@gmail.com"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
              />

              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordInput}
                  placeholder="Enter your password"
                  placeholderTextColor={COLORS.textMuted}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((v) => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={COLORS.textSecondary}
                  />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.forgotLink}
                onPress={() => {
                  setResetEmail(email);
                  setResetOpen(true);
                }}
              >
                <Text style={styles.forgotLinkText}>Forgot password?</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryBtn, submitting && styles.btnDisabled]}
                onPress={handleLogin}
                disabled={submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Log in</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            /* 7-SLIDE SIGN UP WIZARD */
            <View>
              {/* Slide Progress Header */}
              <View style={styles.slideHeaderRow}>
                <View style={styles.stepPill}>
                  <Text style={styles.stepPillText}>SLIDE {signupSlide} OF 7</Text>
                </View>
                <Text style={styles.progressPctText}>{progressPct}%</Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
              </View>

              <Text style={styles.cardHeading}>{SLIDE_META[signupSlide].title}</Text>
              <Text style={styles.cardSub}>{SLIDE_META[signupSlide].subtitle}</Text>

              {signupSlide === 1 && (
                <View>
                  <View style={styles.timeEstimate}>
                    <Ionicons name="time-outline" size={15} color={COLORS.forest} />
                    <Text style={styles.timeEstimateText}>
                      About 3 minutes · Have your email and ID ready
                    </Text>
                  </View>
                  <View style={styles.privacyNote}>
                    <Ionicons
                      name="information-circle-outline"
                      size={18}
                      color={COLORS.forest}
                    />
                    <Text style={styles.privacyNoteText}>
                      Your name and contact details help MENRO follow up on reports.
                    </Text>
                  </View>
                </View>
              )}

              {/* SLIDE 1: First Name, Middle Name, Last Name */}
              {signupSlide === 1 && (
                <View>
                  <Text style={styles.label}>First Name *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g., Juan"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="words"
                    value={firstName}
                    onChangeText={setFirstName}
                  />

                  <Text style={styles.label}>Middle Name (optional)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g., Santos"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="words"
                    value={middleName}
                    onChangeText={setMiddleName}
                  />

                  <Text style={styles.label}>Last Name *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g., Dela Cruz"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="words"
                    value={lastName}
                    onChangeText={setLastName}
                  />

                  <Text style={styles.label}>Suffix (optional)</Text>
                  <View style={styles.chipRow}>
                    {['', 'Jr.', 'Sr.', 'I', 'II', 'III', 'IV', 'V'].map((option) => {
                      const active = suffix === option;
                      const label = option || 'None';
                      return (
                        <TouchableOpacity
                          key={label}
                          style={[styles.choiceChip, active && styles.choiceChipActive]}
                          onPress={() => setSuffix(option)}
                          activeOpacity={0.85}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.choiceChipText, active && styles.choiceChipTextActive]}>
                            {label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* SLIDE 2: Contact details */}
              {signupSlide === 2 && (
                <View>
                  <View style={styles.rowGap}>
                    <View style={styles.ageCol}>
                      <Text style={styles.label}>Age *</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="e.g., 28"
                        placeholderTextColor={COLORS.textMuted}
                        keyboardType="number-pad"
                        maxLength={3}
                        value={ageText}
                        onChangeText={(t) => setAgeText(t.replace(/\D/g, ''))}
                      />
                    </View>
                    <View style={styles.phoneCol}>
                      <Text style={styles.label}>Mobile Number *</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="0917 123 4567"
                        placeholderTextColor={COLORS.textMuted}
                        keyboardType="phone-pad"
                        value={phone}
                        onChangeText={setPhone}
                      />
                    </View>
                  </View>

                  <Text style={styles.label}>Gender *</Text>
                  <View style={styles.chipRow}>
                    {GENDER_OPTIONS.map((g) => {
                      const active = gender === g;
                      return (
                        <TouchableOpacity
                          key={g}
                          style={[styles.choiceChip, active && styles.choiceChipActive]}
                          onPress={() => setGender(g)}
                          activeOpacity={0.85}
                        >
                          <Text style={[styles.choiceChipText, active && styles.choiceChipTextActive]}>
                            {g}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>Gmail Address *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="yourname@gmail.com"
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={email}
                    onChangeText={(txt) => {
                      setEmail(txt);
                      setOtpVerified(false);
                      setGeneratedOtp(null);
                    }}
                  />

                  <View style={styles.tipBox}>
                    <Ionicons name="mail-outline" size={18} color={COLORS.forest} />
                    <Text style={styles.tipBoxText}>
                      We use this email for account recovery and to send your authentication code.
                    </Text>
                  </View>
                </View>
              )}

              {/* SLIDE 3: Barangay and Purok */}
              {signupSlide === 3 && (
                <View>
                  <Text style={styles.label}>Barangay in Buug (Scroll & Pick) *</Text>
                  <TouchableOpacity
                    style={styles.pickerTrigger}
                    onPress={() => setBarangayPickerOpen(true)}
                    activeOpacity={0.85}
                  >
                    <View style={styles.pickerTriggerLeft}>
                      <Ionicons name="location-outline" size={18} color={COLORS.forest} />
                      <Text style={barangay ? styles.pickerValue : styles.pickerPlaceholder}>
                        {barangay ? `Barangay ${barangay}` : 'Tap to scroll & select your Barangay'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-down" size={18} color={COLORS.textSecondary} />
                  </TouchableOpacity>

                  <Text style={styles.label}>Purok / Street / Nearest Landmark *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g., Purok 3, near Barangay Hall"
                    placeholderTextColor={COLORS.textMuted}
                    value={purok}
                    onChangeText={setPurok}
                  />
                </View>
              )}

              {/* SLIDE 4: Gmail authentication code */}
              {signupSlide === 4 && (
                <View>
                  {otpConfigured && !useFirebaseLinkFallback ? (
                    <View>
                      <Text style={styles.otpSubtitle}>
                        We sent a 6-digit code to <Text style={styles.boldText}>{email.trim()}</Text>.
                      </Text>

                      <View style={styles.otpRow}>
                        {otpDigits.map((digit, idx) => (
                          <TextInput
                            key={idx}
                            ref={(el) => {
                              otpRefs.current[idx] = el;
                            }}
                            style={[
                              styles.otpBox,
                              digit ? styles.otpBoxFilled : null,
                            ]}
                            value={digit}
                            onChangeText={(v) => handleOtpDigitChange(idx, v)}
                            keyboardType="number-pad"
                            maxLength={6}
                            textAlign="center"
                            selectTextOnFocus
                          />
                        ))}
                      </View>

                      <View style={styles.otpActionsRow}>
                        <TouchableOpacity
                          onPress={() => void triggerSendOtpCode(email)}
                          disabled={otpSending || otpResendCooldown > 0}
                        >
                          <Text
                            style={[
                              styles.resendText,
                              (otpSending || otpResendCooldown > 0) && styles.resendDisabled,
                            ]}
                          >
                            {otpSending
                              ? 'Sending code...'
                              : otpResendCooldown > 0
                                ? `Send code again in ${otpResendCooldown}s`
                                : 'Send code again'}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity onPress={() => setSignupSlide(3)}>
                          <Text style={styles.changeEmailText}>Change Gmail</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.otpNoticeCard}>
                      <Ionicons name="mail-unread-outline" size={28} color={COLORS.forest} />
                      <Text style={styles.otpNoticeTitle}>Email Verification via Firebase Link</Text>
                      <Text style={styles.otpNoticeBody}>
                        6-digit Gmail OTP email delivery requires configuring{' '}
                        <Text style={styles.monoText}>EXPO_PUBLIC_EMAILJS_OTP_TEMPLATE_ID</Text>. Meanwhile, GreenGuard will automatically send an official Firebase verification link to{' '}
                        <Text style={styles.boldText}>{email.trim()}</Text> when you confirm your registration.
                      </Text>
                      {otpConfigured && (
                        <TouchableOpacity
                          style={styles.switchOtpBtn}
                          onPress={() => {
                            setUseFirebaseLinkFallback(false);
                            void triggerSendOtpCode(email);
                          }}
                        >
                          <Text style={styles.switchOtpBtnText}>Send 6-Digit Gmail Code Instead</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              )}

              {/* SLIDE 5: Password & Redo Password */}
              {signupSlide === 5 && (
                <View>
                  <Text style={styles.label}>Password *</Text>
                  <View style={styles.passwordWrap}>
                    <TextInput
                      style={styles.passwordInput}
                      placeholder="At least 6 characters"
                      placeholderTextColor={COLORS.textMuted}
                      secureTextEntry={!showPassword}
                      value={password}
                      onChangeText={setPassword}
                    />
                    <TouchableOpacity onPress={() => setShowPassword((v) => !v)}>
                      <Ionicons
                        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={20}
                        color={COLORS.textSecondary}
                      />
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.label}>Redo (Confirm) Password *</Text>
                  <View style={styles.passwordWrap}>
                    <TextInput
                      style={styles.passwordInput}
                      placeholder="Re-enter your password"
                      placeholderTextColor={COLORS.textMuted}
                      secureTextEntry={!showConfirmPassword}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                    />
                    <TouchableOpacity onPress={() => setShowConfirmPassword((v) => !v)}>
                      <Ionicons
                        name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={20}
                        color={COLORS.textSecondary}
                      />
                    </TouchableOpacity>
                  </View>

                  {confirmPassword.length > 0 && (
                    <View style={styles.matchRow}>
                      <Ionicons
                        name={password === confirmPassword ? 'checkmark-circle' : 'close-circle'}
                        size={16}
                        color={password === confirmPassword ? COLORS.mint : COLORS.danger}
                      />
                      <Text
                        style={[
                          styles.matchText,
                          { color: password === confirmPassword ? COLORS.mint : COLORS.danger },
                        ]}
                      >
                        {password === confirmPassword
                          ? 'Passwords match'
                          : 'Passwords do not match yet'}
                      </Text>
                    </View>
                  )}

                  <TouchableOpacity
                    style={styles.consentRow}
                    onPress={() => setConsentChecked((checked) => !checked)}
                    activeOpacity={0.8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: consentChecked }}
                  >
                    <Ionicons
                      name={consentChecked ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={consentChecked ? COLORS.forest : COLORS.textSecondary}
                    />
                    <Text style={styles.consentText}>
                      I confirm these details are accurate and understand they will be used for
                      account review and report follow-up.
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* SLIDE 6: Valid ID & Live Front-Camera Face Verification */}
              {signupSlide === 6 && (
                <View>
                  <Text style={styles.label}>Select Valid ID Type *</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.idTypeScroll}
                  >
                    {CITIZEN_ID_TYPES.map((type) => {
                      const active = idType === type;
                      return (
                        <TouchableOpacity
                          key={type}
                          style={[styles.idTypeChip, active && styles.idTypeChipActive]}
                          onPress={() => setIdType(type)}
                        >
                          <Text style={[styles.idTypeText, active && styles.idTypeTextActive]}>
                            {type}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <Text style={styles.label}>Valid ID Photo ({idType}) *</Text>
                  {idPhotoUri ? (
                    <View style={styles.photoPreviewBox}>
                      <Image source={{ uri: idPhotoUri }} style={styles.previewImg} />
                      <View style={styles.photoActionsRow}>
                        <TouchableOpacity
                          style={styles.smallOutlineBtn}
                          onPress={() => void handlePickIdPhoto(true)}
                        >
                          <Ionicons name="camera-outline" size={16} color={COLORS.forest} />
                          <Text style={styles.smallOutlineText}>Retake Photo</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.smallOutlineBtn}
                          onPress={() => void handlePickIdPhoto(false)}
                        >
                          <Ionicons name="images-outline" size={16} color={COLORS.forest} />
                          <Text style={styles.smallOutlineText}>Choose File</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.uploadBox}>
                      <Ionicons name="card-outline" size={30} color={COLORS.forest} />
                      <Text style={styles.uploadTitle}>Upload Barangay ID or Government ID</Text>
                      <Text style={styles.uploadSub}>
                        Ensure your full name and photo on the ID are readable.
                      </Text>
                      <View style={styles.photoActionsRow}>
                        <TouchableOpacity
                          style={styles.smallGreenBtn}
                          onPress={() => void handlePickIdPhoto(true)}
                        >
                          <Ionicons name="camera" size={16} color="#FFFFFF" />
                          <Text style={styles.smallGreenText}>Take ID Photo</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.smallOutlineBtn}
                          onPress={() => void handlePickIdPhoto(false)}
                        >
                          <Ionicons name="images-outline" size={16} color={COLORS.forest} />
                          <Text style={styles.smallOutlineText}>Gallery</Text>
                        </TouchableOpacity>
                      </View>

                    </View>
                  )}

                  <Text style={[styles.label, { marginTop: 14 }]}>Live Face Verification *</Text>
                  {selfieUri && faceCheckPassed ? (
                    <View style={styles.faceSuccessBox}>
                      <Image source={{ uri: selfieUri }} style={styles.selfieThumb} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.faceSuccessTitle}>Live Selfie Verified</Text>
                        <Text style={styles.faceSuccessNote} numberOfLines={2}>
                          {faceCheckNote || 'Human face captured live via camera.'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={styles.retakeLink}
                        onPress={() => setFaceScannerOpen(true)}
                      >
                        <Text style={styles.retakeLinkText}>Rescan</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.faceScanTrigger}
                      onPress={() => setFaceScannerOpen(true)}
                      activeOpacity={0.85}
                    >
                      <View style={styles.faceIconCircle}>
                        <Ionicons name="scan-outline" size={24} color={COLORS.forest} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.faceTriggerTitle}>Open Front-Camera Face Scanner</Text>
                        <Text style={styles.faceTriggerSub}>
                          Takes a live selfie (gallery uploads disabled for authenticity).
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={20} color={COLORS.forest} />
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {/* SLIDE 7: Review & Verify All Information */}
              {signupSlide === 7 && (
                <View>
                  <View style={styles.summaryCard}>
                    <View style={styles.summaryRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.summaryLabel}>Full Legal Name</Text>
                        <Text style={styles.summaryValue}>{formattedFullName}</Text>
                      </View>
                      <TouchableOpacity onPress={() => setSignupSlide(1)}>
                        <Text style={styles.editLink}>Edit</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.summaryDivider} />

                    <View style={styles.summaryRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.summaryLabel}>Contact Details</Text>
                        <Text style={styles.summaryValue}>
                          Age {ageText} • {gender} • {phone}
                        </Text>
                      </View>
                      <TouchableOpacity onPress={() => setSignupSlide(2)}>
                        <Text style={styles.editLink}>Edit</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.summaryDivider} />

                    <View style={styles.summaryRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.summaryLabel}>Home Area</Text>
                        <Text style={styles.summaryValue}>{fullAddress}</Text>
                      </View>
                      <TouchableOpacity onPress={() => setSignupSlide(3)}>
                        <Text style={styles.editLink}>Edit</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.summaryDivider} />

                    <View style={styles.summaryRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.summaryLabel}>Gmail Account</Text>
                        <Text style={styles.summaryValue}>{email.trim()}</Text>
                        <Text style={styles.summaryBadgeText}>
                          {otpVerified
                            ? 'Verified with 6-digit Gmail code'
                            : 'Firebase verification link will be sent'}
                        </Text>
                      </View>
                      <TouchableOpacity onPress={() => setSignupSlide(2)}>
                        <Text style={styles.editLink}>Edit</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.summaryDivider} />

                    <View style={styles.summaryRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.summaryLabel}>Valid ID & Face Proof</Text>
                        <Text style={styles.summaryValue}>{idType}</Text>
                        <View style={styles.summaryThumbsRow}>
                          {idPhotoUri && (
                            <Image source={{ uri: idPhotoUri }} style={styles.summaryThumb} />
                          )}
                          {selfieUri && (
                            <Image source={{ uri: selfieUri }} style={styles.summaryThumb} />
                          )}
                          <Text style={styles.summarySubValue}>ID + Live Selfie Ready</Text>
                        </View>
                      </View>
                      <TouchableOpacity onPress={() => setSignupSlide(6)}>
                        <Text style={styles.editLink}>Edit</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.reviewNotice}>
                    <Ionicons name="hourglass-outline" size={18} color={COLORS.warning} />
                    <Text style={styles.reviewNoticeText}>
                      After registration, your identity review starts as pending and is completed by
                      MENRO staff.
                    </Text>
                  </View>
                </View>
              )}

              {/* Slide Footer Navigation */}
              <View style={styles.slideFooterRow}>
                {signupSlide > 1 ? (
                  <TouchableOpacity
                    style={styles.backSlideBtn}
                    onPress={() => void handlePrevSlide()}
                    disabled={submitting}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="arrow-back" size={18} color={COLORS.text} />
                    <Text style={styles.backSlideText}>Back</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.backSlideBtn}
                    onPress={() => void handleBackToWelcome()}
                    disabled={submitting}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="arrow-back" size={18} color={COLORS.text} />
                    <Text style={styles.backSlideText}>Back</Text>
                  </TouchableOpacity>
                )}

                {signupSlide < 7 ? (
                  <TouchableOpacity
                    style={[styles.nextSlideBtn, (otpSending || submitting) && styles.btnDisabled]}
                    onPress={() => void handleNextSlide()}
                    disabled={otpSending || submitting}
                    activeOpacity={0.85}
                  >
                    {otpSending ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <>
                        <Text style={styles.primaryBtnText}>
                          {signupSlide === 6 ? 'Review Information' : 'Continue'}
                        </Text>
                        <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                      </>
                    )}
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.nextSlideBtn, submitting && styles.btnDisabled]}
                    onPress={() => void handleCompleteSignup()}
                    disabled={submitting}
                    activeOpacity={0.85}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="checkmark-circle" size={19} color="#FFFFFF" />
                        <Text style={styles.primaryBtnText}>Finish Registration</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Scrollable Barangay Picker Modal (27 Official Buug Barangays) */}
      <Modal
        visible={barangayPickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setBarangayPickerOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setBarangayPickerOpen(false)}
        >
          <Pressable style={styles.barangaySheet} onPress={() => {}}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Select Barangay (Buug)</Text>
              <TouchableOpacity onPress={() => setBarangayPickerOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator>
              {BUUG_BARANGAYS.map((brgy) => {
                const selected = barangay === brgy;
                return (
                  <TouchableOpacity
                    key={brgy}
                    style={[styles.brgyRow, selected && styles.brgyRowActive]}
                    onPress={() => {
                      setBarangay(brgy);
                      setBarangayPickerOpen(false);
                    }}
                  >
                    <Text style={[styles.brgyText, selected && styles.brgyTextActive]}>
                      Barangay {brgy}
                    </Text>
                    {selected && (
                      <Ionicons name="checkmark-circle" size={20} color={COLORS.forest} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Forgot Password Modal */}
      <Modal
        visible={resetOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setResetOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setResetOpen(false)}>
          <Pressable style={styles.resetModalCard} onPress={() => {}}>
            <Text style={styles.resetTitle}>Reset Password</Text>
            <Text style={styles.resetSub}>
              Enter your registered Gmail address and we will send a password reset link.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="yourname@gmail.com"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              value={resetEmail}
              onChangeText={setResetEmail}
            />
            <View style={styles.resetActions}>
              <TouchableOpacity
                style={styles.backSlideBtn}
                onPress={() => setResetOpen(false)}
              >
                <Text style={styles.backSlideText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.nextSlideBtn, resetSending && styles.btnDisabled]}
                onPress={() => void handleResetPassword()}
                disabled={resetSending}
              >
                {resetSending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Send Reset Link</Text>
                )}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Live Front-Camera Face Scanner Modal */}
      <FaceScannerModal
        visible={faceScannerOpen}
        idPhotoUri={idPhotoUri}
        onClose={() => setFaceScannerOpen(false)}
        onVerified={(res) => {
          setSelfieUri(res.uri);
          setFaceCheckPassed(res.faceCheckPassed);
          setFaceCheckNote(res.faceCheckNote);
          setFaceScannerOpen(false);
        }}
      />

    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  loginDecor: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  loginBubble: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(46,90,64,0.08)',
    backgroundColor: 'rgba(46,90,64,0.035)',
  },
  loginBubbleTop: { width: 220, height: 220, top: 132, right: -108 },
  loginBubbleBottom: { width: 176, height: 176, bottom: 44, left: -88 },
  loginBubbleSmall: {
    width: 54,
    height: 54,
    top: 392,
    left: 22,
    backgroundColor: 'rgba(46,90,64,0.06)',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  card: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceMuted,
    padding: 4,
    borderRadius: 14,
    marginBottom: 16,
  },
  segmentTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: 'center',
  },
  segmentTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentText: { color: COLORS.text, fontWeight: '700', fontSize: 14 },
  segmentTextActive: { color: COLORS.forest, fontWeight: '800' },

  slideHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  stepPill: {
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  stepPillText: { color: COLORS.forest, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  progressPctText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  progressTrack: {
    height: 6,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.forest,
    borderRadius: 999,
  },

  cardHeading: {
    fontFamily: 'serif',
    fontSize: 23,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 4,
  },
  cardSub: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19, marginBottom: 14 },
  timeEstimate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
    backgroundColor: COLORS.forestSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 9,
  },
  timeEstimateText: { color: COLORS.forest, fontSize: 11.5, fontWeight: '800' },
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F1F7F2',
    borderColor: COLORS.forestBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  privacyNoteText: { flex: 1, color: COLORS.text, fontSize: 12, lineHeight: 17 },

  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.forestSoft,
    borderColor: COLORS.forestBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  infoBannerText: { flex: 1, color: COLORS.forestDark, fontSize: 12, fontWeight: '600' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  errorBannerText: { flex: 1, color: COLORS.danger, fontSize: 12, fontWeight: '700' },

  label: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: COLORS.text,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 13,
    paddingHorizontal: 14,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14,
    color: COLORS.text,
  },
  loginBackBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingRight: 8,
    marginBottom: 2,
  },
  loginBackText: { color: COLORS.forest, fontSize: 13, fontWeight: '700' },

  forgotLink: { alignSelf: 'flex-end', marginTop: 8, marginBottom: 14 },
  forgotLinkText: { color: COLORS.forest, fontSize: 12, fontWeight: '700' },

  primaryBtn: {
    backgroundColor: COLORS.forest,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  btnDisabled: { opacity: 0.55 },

  rowGap: { flexDirection: 'row', gap: 10 },
  ageCol: { width: 92 },
  phoneCol: { flex: 1 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  choiceChip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bg,
  },
  choiceChipActive: {
    backgroundColor: COLORS.forest,
    borderColor: COLORS.forest,
  },
  choiceChipText: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary },
  choiceChipTextActive: { color: '#FFFFFF' },

  pickerTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  pickerTriggerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  pickerValue: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  pickerPlaceholder: { fontSize: 14, color: COLORS.textMuted },

  tipBox: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: COLORS.surfaceMuted,
    padding: 12,
    borderRadius: 12,
    marginTop: 12,
    alignItems: 'flex-start',
  },
  tipBoxText: { flex: 1, fontSize: 12, color: COLORS.textSecondary, lineHeight: 18 },

  otpSubtitle: { fontSize: 13, color: COLORS.textSecondary, marginBottom: 14 },
  boldText: { fontWeight: '800', color: COLORS.text },
  monoText: { fontWeight: '700', color: COLORS.forest },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  otpBox: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bg,
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.text,
  },
  otpBoxFilled: {
    borderColor: COLORS.forest,
    backgroundColor: '#FFFFFF',
  },
  otpActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  resendText: { fontSize: 13, fontWeight: '700', color: COLORS.forest },
  resendDisabled: { color: COLORS.textMuted },
  changeEmailText: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },

  otpNoticeCard: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    alignItems: 'center',
    gap: 8,
  },
  otpNoticeTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text, textAlign: 'center' },
  otpNoticeBody: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  switchOtpBtn: {
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: COLORS.forest,
    borderRadius: 999,
  },
  switchOtpBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },

  matchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  matchText: { fontSize: 12, fontWeight: '700' },

  idTypeScroll: { gap: 8, paddingVertical: 4 },
  idTypeChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bg,
  },
  idTypeChipActive: { backgroundColor: COLORS.forest, borderColor: COLORS.forest },
  idTypeText: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  idTypeTextActive: { color: '#FFFFFF' },

  uploadBox: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.forestBorder,
    backgroundColor: COLORS.bg,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    gap: 6,
  },
  uploadTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  uploadSub: { fontSize: 12, color: COLORS.textSecondary, textAlign: 'center', marginBottom: 4 },
  photoPreviewBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    backgroundColor: COLORS.bg,
    gap: 10,
  },
  previewImg: { width: '100%', height: 140, borderRadius: 12, resizeMode: 'cover' },
  photoActionsRow: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  smallGreenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.forest,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  smallGreenText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  smallOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  smallOutlineText: { color: COLORS.forest, fontSize: 12, fontWeight: '700' },

  faceScanTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    borderRadius: 16,
    padding: 14,
  },
  faceIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceTriggerTitle: { fontSize: 14, fontWeight: '800', color: COLORS.forest },
  faceTriggerSub: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  faceSuccessBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 16,
    padding: 10,
  },
  selfieThumb: { width: 52, height: 52, borderRadius: 26 },
  faceSuccessTitle: { fontSize: 13, fontWeight: '800', color: '#065F46' },
  faceSuccessNote: { fontSize: 11.5, color: '#047857' },
  retakeLink: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  retakeLinkText: { fontSize: 11, fontWeight: '800', color: '#065F46' },

  summaryCard: {
    backgroundColor: COLORS.bg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  reviewNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FFF9E9',
    borderColor: '#F4E2A8',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
  },
  reviewNoticeText: { flex: 1, color: COLORS.text, fontSize: 12, lineHeight: 17 },
  summaryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  summaryLabel: { fontSize: 11, fontWeight: '800', color: COLORS.textMuted, textTransform: 'uppercase' },
  summaryValue: { fontSize: 14, fontWeight: '800', color: COLORS.text, marginTop: 2 },
  summarySubValue: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  summaryBadgeText: { fontSize: 11.5, color: COLORS.mint, fontWeight: '700', marginTop: 2 },
  summaryDivider: { height: 1, backgroundColor: COLORS.border },
  summaryThumbsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  summaryThumb: { width: 42, height: 42, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
  editLink: { fontSize: 12, fontWeight: '800', color: COLORS.forest, paddingVertical: 2 },

  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 14,
  },
  consentText: { flex: 1, fontSize: 12, color: COLORS.textSecondary, lineHeight: 17 },

  slideFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
  },
  backSlideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  backSlideText: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  nextSlideBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.forest,
    borderRadius: 14,
    paddingVertical: 14,
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  barangaySheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '72%',
    padding: 18,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  brgyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  brgyRowActive: { backgroundColor: COLORS.forestSoft },
  brgyText: { fontSize: 15, fontWeight: '600', color: COLORS.text },
  brgyTextActive: { color: COLORS.forest, fontWeight: '800' },

  resetModalCard: {
    backgroundColor: '#FFFFFF',
    margin: 20,
    marginBottom: 'auto',
    marginTop: 'auto',
    borderRadius: 22,
    padding: 20,
    gap: 10,
  },
  resetTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  resetSub: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 18 },
  resetActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
});
