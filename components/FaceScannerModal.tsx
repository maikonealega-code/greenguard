import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZE } from '../constants/typography';
import { verifyFaceAndIdWithAI } from '../utils/userProfile';

export interface FaceScanResult {
  uri: string;
  faceCheckPassed: boolean;
  faceCheckNote: string;
}

type FaceScannerModalProps = {
  visible: boolean;
  idPhotoUri?: string | null;
  onClose: () => void;
  onVerified: (result: FaceScanResult) => void;
};

/**
 * Live front-camera selfie modal with oval face guide and AI verification.
 * Uses camera-only capture (no gallery upload) as proof of live presence.
 */
export default function FaceScannerModal(props: FaceScannerModalProps) {
  return (
    <Modal
      visible={props.visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={props.onClose}
    >
      {props.visible ? <FaceScannerBody {...props} /> : null}
    </Modal>
  );
}

function FaceScannerBody({ idPhotoUri, onClose, onVerified }: FaceScannerModalProps) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);

  const handleRequestPermission = async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      const res = await requestPermission();
      if (!res.granted && !res.canAskAgain) {
        // Permanently denied — the OS will never show a prompt again, so the
        // only path forward is the app's Settings page.
        Alert.alert(
          'Camera Blocked',
          'Camera access was turned off for GreenGuard. Open Settings, allow Camera, then come back and try again.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
      }
    } catch {
      setErrorMsg('Could not request camera access. Please try again.');
    } finally {
      setRequesting(false);
    }
  };

  const handleCapture = async () => {
    if (!cameraRef.current || !cameraReady || capturing) return;
    setCapturing(true);
    setErrorMsg(null);
    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.72,
        skipProcessing: Platform.OS === 'android',
      });
      if (!pic?.uri) throw new Error('Could not capture photo');

      // Resize cleanly for fast AI check and Cloudinary upload
      let finalUri = pic.uri;
      if (Platform.OS !== 'web') {
        try {
          const ctx = ImageManipulator.manipulate(pic.uri);
          ctx.resize({ width: 900 });
          const rendered = await ctx.renderAsync();
          const saved = await rendered.saveAsync({
            compress: 0.78,
            format: SaveFormat.JPEG,
          });
          finalUri = saved.uri;
        } catch {
          // Keep original captured URI if manipulator resize fails
        }
      }
      setSelfieUri(finalUri);
    } catch {
      setErrorMsg('Could not take selfie. Please hold steady and try again.');
    } finally {
      setCapturing(false);
    }
  };

  const handleVerifyAndUse = async () => {
    if (!selfieUri || verifying) return;
    setVerifying(true);
    setErrorMsg(null);
    try {
      const check = await verifyFaceAndIdWithAI(selfieUri, idPhotoUri);
      if (!check.passed) {
        setErrorMsg(check.note || 'No clear face detected. Please retake in better lighting.');
        return;
      }
      onVerified({
        uri: selfieUri,
        faceCheckPassed: true,
        faceCheckNote: check.note,
      });
    } finally {
      setVerifying(false);
    }
  };

  const topPad = Math.max(insets.top, 14);
  const bottomPad = Math.max(insets.bottom, 18);

  if (!permission) {
    return (
      <View style={styles.permissionWrap}>
        <ActivityIndicator size="large" color={COLORS.forest} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.permissionWrap, { paddingTop: topPad }]}>
        <View style={styles.permCard}>
          <View style={styles.permIconCircle}>
            <Ionicons name="person-circle-outline" size={42} color={COLORS.forest} />
          </View>
          <Text style={styles.permTitle}>Camera Needed for Face Check</Text>
          <Text style={styles.permSub}>
            GreenGuard uses your front camera for a quick live selfie to confirm you are a real resident of Buug.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleRequestPermission}
            disabled={requesting}
            activeOpacity={0.85}
          >
            {requesting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Allow Camera</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghostBtn} onPress={onClose} activeOpacity={0.8}>
            <Text style={styles.ghostBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Top Bar */}
      <View style={[styles.header, { paddingTop: topPad + 6 }]}>
        <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.8}>
          <Ionicons name="close" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Live Face Verification</Text>
          <Text style={styles.headerSub}>Camera-only selfie • No gallery uploads</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {/* Camera or Captured Preview */}
      {!selfieUri ? (
        <View style={styles.cameraStage}>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="front"
            onCameraReady={() => setCameraReady(true)}
          />

          {/* Oval Face Guide Overlay */}
          <View style={styles.overlayLayer} pointerEvents="none">
            <View style={styles.ovalFrame} />
            <View style={styles.guidePill}>
              <Ionicons name="scan-outline" size={16} color="#FFFFFF" />
              <Text style={styles.guideText}>Align your face inside the oval</Text>
            </View>
          </View>

          <View style={[styles.captureFooter, { paddingBottom: bottomPad + 8 }]}>
            {errorMsg ? <Text style={styles.errorBanner}>{errorMsg}</Text> : null}
            <TouchableOpacity
              style={[styles.shutterOuter, (!cameraReady || capturing) && { opacity: 0.6 }]}
              onPress={handleCapture}
              disabled={!cameraReady || capturing}
              activeOpacity={0.85}
            >
              <View style={styles.shutterInner}>
                {capturing ? (
                  <ActivityIndicator color={COLORS.forest} />
                ) : (
                  <Ionicons name="camera" size={26} color={COLORS.forest} />
                )}
              </View>
            </TouchableOpacity>
            <Text style={styles.captureHint}>Look straight ahead in a well-lit area</Text>
          </View>
        </View>
      ) : (
        <View style={[styles.previewStage, { paddingBottom: bottomPad + 12 }]}>
          <View style={styles.previewCard}>
            <Image source={{ uri: selfieUri }} style={styles.previewImage} resizeMode="cover" />
            <View style={styles.previewBadge}>
              <Ionicons name="shield-checkmark" size={15} color={COLORS.mint} />
              <Text style={styles.previewBadgeText}>Live Selfie Captured</Text>
            </View>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
              <Text style={styles.errorBoxText}>{errorMsg}</Text>
            </View>
          ) : (
            <Text style={styles.previewNote}>
              Make sure your face is clear and unobstructed before confirming.
            </Text>
          )}

          <View style={styles.previewActions}>
            <TouchableOpacity
              style={styles.retakeBtn}
              onPress={() => {
                setSelfieUri(null);
                setErrorMsg(null);
              }}
              disabled={verifying}
              activeOpacity={0.85}
            >
              <Ionicons name="refresh" size={18} color={COLORS.text} />
              <Text style={styles.retakeBtnText}>Retake</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.confirmBtn, verifying && { opacity: 0.7 }]}
              onPress={handleVerifyAndUse}
              disabled={verifying}
              activeOpacity={0.85}
            >
              {verifying ? (
                <>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.confirmBtnText}>Checking...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={19} color="#FFFFFF" />
                  <Text style={styles.confirmBtnText}>Use This Selfie</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0E1712',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#0E1712',
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    alignItems: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: FONT_SIZE.base,
    fontFamily: FONTS.bold,
  },
  headerSub: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.regular,
  },
  cameraStage: {
    flex: 1,
    position: 'relative',
    justifyContent: 'space-between',
  },
  overlayLayer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 40,
  },
  ovalFrame: {
    width: 236,
    height: 306,
    borderRadius: 150,
    borderWidth: 3,
    borderColor: '#4ADE80',
    backgroundColor: 'transparent',
  },
  guidePill: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(14, 23, 18, 0.76)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  guideText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontFamily: FONTS.semiBold,
  },
  captureFooter: {
    alignItems: 'center',
    paddingTop: 14,
    backgroundColor: 'rgba(14, 23, 18, 0.72)',
  },
  errorBanner: {
    color: '#FCA5A5',
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    marginBottom: 10,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  shutterInner: {
    width: '100%',
    height: '100%',
    borderRadius: 34,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureHint: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    fontFamily: FONTS.regular,
    marginTop: 10,
  },
  previewStage: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCard: {
    width: 240,
    height: 300,
    borderRadius: 120,
    overflow: 'hidden',
    borderWidth: 4,
    borderColor: COLORS.mint,
    backgroundColor: COLORS.cardBg,
    position: 'relative',
    marginBottom: 18,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewBadge: {
    position: 'absolute',
    bottom: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  previewBadgeText: {
    color: COLORS.text,
    fontSize: 11.5,
    fontFamily: FONTS.bold,
  },
  previewNote: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    textAlign: 'center',
    marginBottom: 22,
    paddingHorizontal: 14,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    marginBottom: 20,
    maxWidth: 340,
  },
  errorBoxText: {
    flex: 1,
    color: '#991B1B',
    fontSize: 12.5,
    fontFamily: FONTS.semiBold,
  },
  previewActions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    maxWidth: 360,
  },
  retakeBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.cardBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  retakeBtnText: {
    color: COLORS.text,
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.bold,
  },
  confirmBtn: {
    flex: 1.4,
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: COLORS.forest,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.bold,
  },
  permissionWrap: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  permCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  permIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.forestSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  permTitle: {
    fontSize: FONT_SIZE.lg,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  permSub: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  primaryBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: FONT_SIZE.base,
    fontFamily: FONTS.bold,
  },
  ghostBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  ghostBtnText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.semiBold,
  },
});
