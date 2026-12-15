import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
} from '@expo-google-fonts/poppins';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import {
  Stack,
  useRootNavigationState,
  useRouter,
  useSegments,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { isSessionIntroDone, TUTORIAL_STORAGE_KEY } from '../components/TutorialContent';
import { COLORS } from '../constants/colors';
import { ThemeProvider } from '../constants/theme';
import { useAuthSession } from '../hooks/useAuthSession';
import { signOutCitizen, waitForAuthInit } from '../firebase';
import { fetchCitizenProfile, isCitizenProfileComplete } from '../utils/userProfile';

SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  });

  const router = useRouter();
  const segments = useSegments();
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  const rootNavState = useRootNavigationState();
  const { user, ready: authReady, gateReady, signInRequired } = useAuthSession();
  const gateCleared = isSessionIntroDone() || segments[0] === 'welcome';
  const loginRequired = gateReady && authReady && (signInRequired || !user || user.isAnonymous);
  const loginScreenVisible = loginRequired && segments[0] === 'auth';
  const appGateCleared = gateCleared || loginScreenVisible;
  const signedOutRouteBlocked = !gateReady || !authReady || (loginRequired && segments[0] !== 'auth');

  useEffect(() => {
    if (!fontsLoaded || !rootNavState?.key || !gateReady || !authReady) return;
    if (loginRequired && segments[0] !== 'auth') {
      router.replace('/auth');
    }
  }, [authReady, fontsLoaded, gateReady, loginRequired, rootNavState?.key, router, segments, user]);

  useEffect(() => {
    if (!fontsLoaded || gateCleared || !rootNavState?.key || loginRequired) return;
    router.replace('/welcome');
  }, [fontsLoaded, gateCleared, loginRequired, rootNavState?.key, segments, router]);

  useEffect(() => {
    if (fontsLoaded && appGateCleared) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, appGateCleared]);

  if (!fontsLoaded) {
    return <View style={styles.splashFill} />;
  }

  return (
    <ThemeProvider>
      <View style={styles.root}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="welcome" options={{ title: 'Welcome' }} />
          <Stack.Screen name="auth" options={{ title: 'Account' }} />
          <Stack.Screen name="profile" options={{ title: 'Profile' }} />
          <Stack.Screen name="(tabs)" options={{ title: 'GreenGuard' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack>
        {(!appGateCleared || signedOutRouteBlocked) && <View style={[StyleSheet.absoluteFill, styles.splashOverlay]} />}
      </View>
    </ThemeProvider>
  );
}

export default RootLayout;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  splashFill: {
    flex: 1,
    backgroundColor: COLORS.forest,
  },
  splashOverlay: {
    backgroundColor: COLORS.forest,
    zIndex: 99,
  },
});
