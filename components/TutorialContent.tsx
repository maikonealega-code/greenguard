import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS } from '../constants/colors';
import { FONT_SIZE } from '../constants/typography';

export const TUTORIAL_STORAGE_KEY = '@greenguard_tutorial_seen';

// Session flag ensures the intro guide shows on app launch, then stays dismissed once skipped/finished.
let sessionIntroDone = false;
let persistedIntroDone = false;

// Restore the persisted "seen" flag once at startup so the guide does not replay
// on every app restart. _layout.tsx awaits this before routing.
export const tutorialSeenReady: Promise<void> = AsyncStorage.getItem(TUTORIAL_STORAGE_KEY)
  .then((value) => {
    persistedIntroDone = value === 'true';
  })
  .catch(() => undefined);

/**
 * Returns whether the user has already skipped or finished the intro in this app session.
 */
export function isSessionIntroDone(): boolean {
  return sessionIntroDone || persistedIntroDone;
}

/**
 * Marks the tutorial as completed/skipped for the current session and persists to AsyncStorage.
 */
export async function markTutorialSeen(): Promise<void> {
  sessionIntroDone = true;
  try {
    await AsyncStorage.setItem(TUTORIAL_STORAGE_KEY, 'true');
  } catch {
    // Non-fatal if persistence fails; session flag still allows entering Home.
  }
}

type TutorialTip = {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
};

type TutorialStep = {
  badge: string;
  title: string;
  subtitle: string;
  heroIcon: keyof typeof Ionicons.glyphMap;
  accentColor: string;
  accentBg: string;
  tips: TutorialTip[];
};

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    badge: 'YOUR GREENGUARD GUIDE',
    title: 'Report with confidence',
    subtitle:
      'A few clear details help MENRO Buug understand a waste concern and plan its response.',
    heroIcon: 'leaf',
    accentColor: COLORS.forest,
    accentBg: COLORS.forestSoft,
    tips: [
      {
        icon: 'pricetags-outline',
        text: 'Choose the closest waste category and describe what you see.',
      },
      {
        icon: 'images-outline',
        text: 'Add a clear photo when possible and identify the purok or barangay.',
      },
      {
        icon: 'reader-outline',
        text: 'Follow the report status and tracking code in My Reports.',
      },
    ],
  },
  {
    badge: 'STEP 1 • REGISTER & SIGN IN',
    title: '7-Step Resident Registration',
    subtitle:
      'Registration takes about 3 minutes. MENRO identity review is completed after you submit.',
    heroIcon: 'person-add',
    accentColor: COLORS.forest,
    accentBg: COLORS.forestSoft,
    tips: [
      {
        icon: 'create-outline',
        text: 'Slides 1–5: Name, contact details, barangay/purok, email code, then password and consent.',
      },
      {
        icon: 'scan-outline',
        text: 'Slide 6: Valid ID upload + live Front-Camera Face Verification.',
      },
      {
        icon: 'checkmark-circle-outline',
        text: 'Slide 7: Review your details and submit for MENRO identity review.',
      },
    ],
  },
  {
    badge: 'STEP 2 • REPORT WASTE',
    title: 'Snap, Pin & Send',
    subtitle:
      'Tap "Report Waste Concern" on Home or the green "+" button below to file a new report.',
    heroIcon: 'camera',
    accentColor: COLORS.mint,
    accentBg: '#E6F6EC',
    tips: [
      {
        icon: 'pricetags-outline',
        text: 'Choose the waste category (e.g., General/Bio, Recycle, Hazardous) and enter the estimated kilos.',
      },
      {
        icon: 'images-outline',
        text: 'Take a photo or upload up to 3 photos showing the waste issue clearly.',
      },
      {
        icon: 'location-outline',
        text: 'Tap "Use My Current Location" to auto-pin your exact spot in Buug.',
      },
    ],
  },
  {
    badge: 'STEP 3 • OFFLINE SAFE',
    title: 'Works Even Offline',
    subtitle:
      'Weak mobile signal in your barangay? GreenGuard keeps your report safe until you reconnect.',
    heroIcon: 'cloud-upload',
    accentColor: COLORS.cyan,
    accentBg: '#E0F2FE',
    tips: [
      {
        icon: 'phone-portrait-outline',
        text: 'Offline reports are queued locally on your phone with zero data loss.',
      },
      {
        icon: 'sync-outline',
        text: 'Reports automatically sync to MENRO as soon as internet returns.',
      },
      {
        icon: 'barcode-outline',
        text: 'Every report receives a numeric tracking code (e.g., GG-1047382).',
      },
    ],
  },
  {
    badge: 'STEP 4 • TRACK & ALERTS',
    title: 'Verify Cleanups & Truck Alarms',
    subtitle:
      'Follow MENRO cleanup progress in "My Reports" and never miss garbage collection day.',
    heroIcon: 'notifications',
    accentColor: COLORS.forest,
    accentBg: COLORS.forestSoft,
    tips: [
      {
        icon: 'checkmark-done-outline',
        text: 'Watch status move from Pending → In Progress → Resolved, then tap "I Verified It\'s Clean".',
      },
      {
        icon: 'alarm-outline',
        text: 'Turn on the Truck Schedule alarm on Home and customize your purok day & time.',
      },
      {
        icon: 'bar-chart-outline',
        text: 'Check Community Stats anytime to see Buug\'s overall cleanup rate.',
      },
    ],
  },
  {
    badge: 'READY TO START',
    title: 'Get Started with GreenGuard',
    subtitle:
      'GreenGuard helps residents report waste concerns, track MENRO cleanups, and receive barangay truck alerts.',
    heroIcon: 'rocket',
    accentColor: COLORS.forest,
    accentBg: COLORS.forestSoft,
    tips: [
      {
        icon: 'shield-checkmark-outline',
        text: 'One-Time Setup: Registration takes about 3 minutes. Keep your email and ID ready.',
      },
      {
        icon: 'albums-outline',
        text: '7 steps: Name → Contact → Barangay/Purok → Email code → Password & consent → ID & selfie → Review.',
      },
      {
        icon: 'log-in-outline',
        text: 'Already have an account? Switch to Log in on the next screen using your Gmail and password.',
      },
    ],
  },
];

type TutorialContentProps = {
  mode: 'fullscreen' | 'modal';
  onFinish: () => void;
  // Controlled step index (used by welcome.tsx so the Android back button can step back).
  stepIndex?: number;
  onStepChange?: (index: number) => void;
};

/**
 * Shared 4-step senior-friendly tutorial experience used by both first-launch onboarding
 * (`welcome.tsx`) and the on-demand `App Guide` modal (`TutorialModal.tsx`).
 */
export default function TutorialContent({
  mode,
  onFinish,
  stepIndex: controlledStep,
  onStepChange,
}: TutorialContentProps) {
  const [internalStep, setInternalStep] = useState(0);
  const stepIndex = controlledStep ?? internalStep;
  const setStepIndex = (next: number | ((prev: number) => number)) => {
    const value = typeof next === 'function' ? next(stepIndex) : next;
    if (onStepChange) onStepChange(value);
    else setInternalStep(value);
  };

  const step = TUTORIAL_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;
  const isFullscreen = mode === 'fullscreen';

  const handleNext = () => {
    if (isLast) {
      onFinish();
    } else {
      setStepIndex((prev) => prev + 1);
    }
  };

  const handleBack = () => {
    if (!isFirst) {
      setStepIndex((prev) => prev - 1);
    }
  };

  return (
    <View style={[styles.container, isFullscreen ? styles.fullscreenContainer : styles.modalCard]}>
      {/* Top Bar */}
      <View style={[styles.topRow, isFullscreen && styles.fullscreenTopBar]}>
        <View style={[styles.badgePill, { backgroundColor: isFullscreen ? 'rgba(255, 255, 255, 0.16)' : step.accentBg }]}>
          <Text style={[styles.badgeText, { color: isFullscreen ? '#FFFFFF' : step.accentColor }]}>
            {step.badge}
          </Text>
        </View>
        <TouchableOpacity
          onPress={onFinish}
          style={[styles.skipBtn, isFullscreen && styles.fullscreenSkipBtn]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={[styles.skipText, isFullscreen && styles.fullscreenSkipText]}>
            {isFullscreen ? 'Skip' : 'Close'}
          </Text>
          {isFullscreen && (
            <Ionicons name="play-skip-forward" size={14} color="#FFFFFF" />
          )}
        </TouchableOpacity>
      </View>

      <View style={isFullscreen ? styles.fullscreenSheet : undefined}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.scrollBody,
            isFullscreen && styles.fullscreenScrollBody,
          ]}
        >
          {isFullscreen && isFirst && (
            <Text style={styles.brandHeader}>GREENGUARD • BUUG MENRO</Text>
          )}

          {/* Hero Icon */}
          <View
            style={[
              styles.heroCircle,
              isFullscreen && styles.fullscreenHeroCircle,
              { backgroundColor: step.accentBg, borderColor: step.accentColor },
            ]}
          >
            <Ionicons
              name={step.heroIcon}
              size={isFullscreen ? 50 : 44}
              color={step.accentColor}
            />
          </View>

          {/* Title & Subtitle */}
          <Text style={[styles.title, isFullscreen && styles.fullscreenTitle]}>
            {step.title}
          </Text>
          <Text style={styles.subtitle}>{step.subtitle}</Text>

          {/* Step Tips List */}
          <View style={styles.tipsBox}>
            {step.tips.map((tip, idx) => (
              <View key={idx} style={styles.tipRow}>
                <View style={[styles.tipIconWrap, { backgroundColor: step.accentBg }]}>
                  <Ionicons name={tip.icon} size={22} color={step.accentColor} />
                </View>
                <Text style={styles.tipText}>{tip.text}</Text>
              </View>
            ))}
          </View>
        </ScrollView>

        {/* Progress Dots */}
        <View style={styles.dotsRow}>
          {TUTORIAL_STEPS.map((_, idx) => (
            <TouchableOpacity
              key={idx}
              onPress={() => setStepIndex(idx)}
              style={[
                styles.dot,
                idx === stepIndex && styles.dotActive,
              ]}
            />
          ))}
        </View>

        {/* Footer Navigation */}
        <View style={styles.footerRow}>
          {!isFirst ? (
            <TouchableOpacity
              style={styles.backBtn}
              onPress={handleBack}
              activeOpacity={0.8}
            >
              <Ionicons name="arrow-back" size={18} color={COLORS.text} />
              <Text style={styles.backText}>Back</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.stepCounterWrap}>
              <Text style={styles.stepCounterText}>
                {stepIndex + 1} / {TUTORIAL_STEPS.length}
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={styles.nextBtn}
            onPress={handleNext}
            activeOpacity={0.85}
          >
            <Text style={styles.nextText}>
              {isLast ? (isFullscreen ? 'Continue to Account' : 'Done') : 'Next'}
            </Text>
            <Ionicons
              name={isLast ? 'checkmark-circle' : 'arrow-forward'}
              size={20}
              color="#FFFFFF"
            />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  fullscreenContainer: {
    flex: 1,
    backgroundColor: COLORS.forest,
  },
  fullscreenTopBar: {
    paddingHorizontal: 22,
    paddingTop: 52,
    paddingBottom: 24,
    marginBottom: 0,
  },
  fullscreenSheet: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 28,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  modalCard: {
    maxWidth: 460,
    maxHeight: '92%',
    backgroundColor: COLORS.cardBg,
    borderRadius: 26,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 12,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  badgePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  skipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  fullscreenSkipBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  skipText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  fullscreenSkipText: {
    color: '#FFFFFF',
  },
  scrollBody: {
    alignItems: 'center',
    paddingBottom: 8,
  },
  fullscreenScrollBody: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  brandHeader: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.forest,
    letterSpacing: 1.2,
    marginBottom: 14,
  },
  heroCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  fullscreenHeroCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    marginBottom: 20,
  },
  title: {
    fontSize: FONT_SIZE.xl,
    fontFamily: 'serif',
    fontWeight: '700',
    color: COLORS.text,
    textAlign: 'center',
    lineHeight: 31,
    marginBottom: 10,
  },
  fullscreenTitle: {
    fontSize: 27,
    lineHeight: 35,
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 18,
  },
  tipsBox: {
    width: '100%',
    backgroundColor: COLORS.cardBg,
    borderRadius: 18,
    padding: 16,
    gap: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  tipIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  tipText: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '500',
    color: COLORS.text,
    lineHeight: 23,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    marginVertical: 18,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#CBD6CD',
  },
  dotActive: {
    width: 28,
    backgroundColor: COLORS.forest,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 15,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  backText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  stepCounterWrap: {
    paddingVertical: 15,
    paddingHorizontal: 14,
  },
  stepCounterText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  nextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
    backgroundColor: COLORS.forest,
  },
  nextText: {
    fontSize: FONT_SIZE.md,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
