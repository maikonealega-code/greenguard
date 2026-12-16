import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TutorialContent, { markTutorialSeen } from '../components/TutorialContent';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';
import { auth } from '../firebase';
import { getCachedCitizenProfile, isCitizenProfileComplete } from '../utils/userProfile';

/** First-launch welcome screen, followed by the short GreenGuard guide. */
export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [showGuide, setShowGuide] = useState(false);
  const [guideStep, setGuideStep] = useState(0);
  const entrance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.timing(entrance, {
      toValue: 1,
      duration: 520,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });

    animation.start();
    return () => animation.stop();
  }, [entrance]);

  // Android back button: inside the guide it steps back; on step 1 it returns
  // to the Get Started page instead of leaving the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!showGuide) return false;
      if (guideStep > 0) {
        setGuideStep((prev) => prev - 1);
      } else {
        setShowGuide(false);
      }
      return true;
    });
    return () => sub.remove();
  }, [guideStep, showGuide]);

  const finishIntro = async () => {
    await markTutorialSeen();
    const cached = await getCachedCitizenProfile();
    if (auth.currentUser && isCitizenProfileComplete(cached) && !cached.isBanned) {
      router.replace('/(tabs)');
    } else {
      router.replace('/auth');
    }
  };

  if (showGuide) {
    return (
      <TutorialContent
        mode="fullscreen"
        stepIndex={guideStep}
        onStepChange={setGuideStep}
        onFinish={finishIntro}
      />
    );
  }

  const entranceStyle = {
    opacity: entrance,
    transform: [
      {
        translateY: entrance.interpolate({
          inputRange: [0, 1],
          outputRange: [16, 0],
        }),
      },
    ],
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
      showsVerticalScrollIndicator={false}
      bounces={false}
    >
      <View style={styles.hero}>
        <View pointerEvents="none" style={[styles.bubble, styles.bubbleOne]} />
        <View pointerEvents="none" style={[styles.bubble, styles.bubbleTwo]} />
        <View pointerEvents="none" style={[styles.bubble, styles.bubbleThree]} />

        <View style={[styles.brandRow, { paddingTop: Math.max(insets.top, 12) + 10 }]}>
          <View style={styles.brandMark}>
            <Image
              source={require('../assets/images/menro-buug-seal.jpeg')}
              style={styles.brandLogo}
              resizeMode="contain"
              accessibilityLabel="MENRO Buug seal"
            />
          </View>
          <View>
            <Text style={styles.brandName}>GreenGuard</Text>
            <Text style={styles.brandSub}>BUUG MENRO</Text>
          </View>
        </View>

        <Animated.View style={[styles.heroCopy, entranceStyle]}>
          <View style={styles.eyebrow}>
            <View style={styles.eyebrowDot} />
            <Text style={styles.eyebrowText}>A CLEANER BUUG STARTS HERE</Text>
          </View>

          <View style={styles.leafMedallion}>
            <View style={styles.leafInner}>
              <Ionicons name="leaf" size={52} color="#F5F8F3" />
            </View>
            <View style={styles.medallionSparkle}>
              <Ionicons name="sparkles" size={16} color="#D9E8D9" />
            </View>
          </View>

          <Text style={styles.title}>Keep our community clean, together.</Text>
          <Text style={styles.subtitle}>
            Report waste concerns, help MENRO find the site, and follow each cleanup.
          </Text>

          <View style={styles.promiseRow}>
            <View style={styles.promiseItem}>
              <Ionicons name="camera-outline" size={16} color="#D6E8D9" />
              <Text style={styles.promiseText}>Report</Text>
            </View>
            <View style={styles.promiseDivider} />
            <View style={styles.promiseItem}>
              <Ionicons name="location-outline" size={16} color="#D6E8D9" />
              <Text style={styles.promiseText}>Pin the site</Text>
            </View>
            <View style={styles.promiseDivider} />
            <View style={styles.promiseItem}>
              <Ionicons name="checkmark-circle-outline" size={16} color="#D6E8D9" />
              <Text style={styles.promiseText}>Track</Text>
            </View>
          </View>
        </Animated.View>
      </View>

      <View style={[styles.actionPanel, { paddingBottom: Math.max(insets.bottom, 16) + 18 }]}>
        <View style={styles.panelHandle} />
        <Text style={styles.panelTitle}>Ready to make a difference?</Text>
        <Text style={styles.panelSubtitle}>A quick guide will show you how GreenGuard works.</Text>

        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => setShowGuide(true)}
          activeOpacity={0.86}
          accessibilityRole="button"
          accessibilityLabel="Get started and open the GreenGuard guide"
        >
          <Text style={styles.primaryButtonText}>Get Started</Text>
          <View style={styles.buttonIcon}>
            <Ionicons name="arrow-forward" size={18} color={COLORS.forest} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.skipButton}
          onPress={finishIntro}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Skip the guide and open GreenGuard"
        >
          <Text style={styles.skipButtonText}>I know the app — skip the guide</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  screenContent: {
    flexGrow: 1,
  },
  hero: {
    flexGrow: 1,
    minHeight: 440,
    backgroundColor: COLORS.forest,
    paddingHorizontal: 25,
    paddingBottom: 28,
    overflow: 'hidden',
  },
  bubble: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.035)',
  },
  bubbleOne: {
    width: 210,
    height: 210,
    top: 92,
    right: -92,
  },
  bubbleTwo: {
    width: 132,
    height: 132,
    top: 265,
    left: -78,
  },
  bubbleThree: {
    width: 48,
    height: 48,
    top: 185,
    right: 37,
    backgroundColor: 'rgba(210,232,215,0.12)',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  brandMark: {
    width: 54,
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E9F2E8',
    overflow: 'hidden',
  },
  brandLogo: { width: '100%', height: '100%' },
  brandName: {
    color: '#FFFFFF',
    fontSize: 18,
    fontFamily: FONTS.bold,
    letterSpacing: 0.2,
  },
  brandSub: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 10,
    fontFamily: FONTS.semiBold,
    letterSpacing: 1.45,
    marginTop: 1,
  },
  heroCopy: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingTop: 22,
  },
  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 18,
  },
  eyebrowDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#BFE0C5',
  },
  eyebrowText: {
    color: '#D6E8D9',
    fontSize: 10,
    fontFamily: FONTS.bold,
    letterSpacing: 1.55,
  },
  leafMedallion: {
    width: 105,
    height: 105,
    borderRadius: 53,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
    borderWidth: 1,
    borderColor: 'rgba(230,244,232,0.24)',
    backgroundColor: 'rgba(255,255,255,0.075)',
  },
  leafInner: {
    width: 77,
    height: 77,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(226,241,228,0.14)',
  },
  medallionSparkle: {
    position: 'absolute',
    top: 3,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  title: {
    maxWidth: 390,
    color: '#FFFFFF',
    fontFamily: 'serif',
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: -0.55,
    marginBottom: 12,
  },
  subtitle: {
    maxWidth: 390,
    color: 'rgba(255,255,255,0.78)',
    fontFamily: FONTS.regular,
    fontSize: 15,
    lineHeight: 23,
  },
  promiseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 22,
    flexWrap: 'wrap',
  },
  promiseItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  promiseText: {
    color: '#E2EEE3',
    fontFamily: FONTS.medium,
    fontSize: 12,
  },
  promiseDivider: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(220,239,223,0.55)',
  },
  actionPanel: {
    paddingHorizontal: 25,
    paddingTop: 17,
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    marginTop: -20,
    shadowColor: '#12291C',
    shadowOffset: { width: 0, height: -7 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 8,
  },
  panelHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    backgroundColor: '#CAD7CC',
    marginBottom: 17,
  },
  panelTitle: {
    color: COLORS.text,
    fontFamily: FONTS.semiBold,
    fontSize: 17,
    marginBottom: 4,
  },
  panelSubtitle: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 16,
  },
  primaryButton: {
    minHeight: 56,
    borderRadius: 17,
    paddingLeft: 21,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.forest,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 16,
    letterSpacing: 0.15,
  },
  buttonIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E9F2E8',
  },
  skipButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    marginTop: 7,
  },
  skipButtonText: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.medium,
    fontSize: 13,
  },
});
