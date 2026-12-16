import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZE } from '../constants/typography';
import {
  DailyScanQuota,
  scanWasteImage,
  ScanWasteCategory,
  WasteScanResult,
} from '../utils/wasteScanner';

type WasteScannerModalProps = {
  visible: boolean;
  initialPhotoUri: string | null;
  quota: DailyScanQuota;
  onClose: () => void;
  onPhotoUpdated?: (uri: string) => void;
  onApplyResult: (result: WasteScanResult, photoUri: string) => void;
  onQuotaUpdated: (quota: DailyScanQuota) => void;
};

const CATEGORY_TITLES: Record<ScanWasteCategory, string> = {
  General: 'General / Bio',
  Mixed: 'Mixed / Unsegregated',
  Hazardous: 'Hazardous Waste',
  Clinical: 'Clinical / Medical',
  ResidualPotential: 'Residual Potential',
  ResidualDisposal: 'Residual Disposal',
  NonBiodegradable: 'Non-Biodegradable',
  Special: 'Special Waste',
  Recycle: 'Recycle',
};

type CropPreset = 'square' | 'tight' | 'landscape';

/**
 * 3-stage AI Waste Scanner modal:
 * 1. 'camera': Live CameraView with an animated target Scanner Box.
 * 2. 'captured': Preview with Crop + Check (✓) + Retake controls.
 * 3. 'result': Rich Details & Analysis meaning card + Safety Precautions + ✓ Confirm.
 */
export default function WasteScannerModal(props: WasteScannerModalProps) {
  return (
    <Modal
      visible={props.visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={props.onClose}
    >
      {props.visible ? <WasteScannerBody {...props} /> : null}
    </Modal>
  );
}

function WasteScannerBody({
  initialPhotoUri,
  quota,
  onClose,
  onPhotoUpdated,
  onApplyResult,
  onQuotaUpdated,
}: WasteScannerModalProps) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [stage, setStage] = useState<'camera' | 'captured' | 'result'>(
    initialPhotoUri ? 'captured' : 'camera'
  );
  const [photoUri, setPhotoUri] = useState<string | null>(initialPhotoUri);
  const [cameraReady, setCameraReady] = useState(false);
  const [flashOn, setFlashOn] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const [cropMode, setCropMode] = useState(false);
  const [cropPreset, setCropPreset] = useState<CropPreset>('square');
  const [cropping, setCropping] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<WasteScanResult | null>(null);

  // Smooth animated scan line inside the live scanner box
  const [scanLineAnim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (stage !== 'camera') return;
    scanLineAnim.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(scanLineAnim, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [stage, scanLineAnim]);

  const scanLineTranslateY = scanLineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 240],
  });

  const handleCaptureFromScanner = async () => {
    if (capturing || !cameraRef.current || !cameraReady) return;
    setCapturing(true);
    setScanError(null);
    try {
      const shot = await cameraRef.current.takePictureAsync({
        quality: 0.7,
        skipProcessing: false,
      });
      if (shot?.uri) {
        setPhotoUri(shot.uri);
        setCropMode(false);
        setScanResult(null);
        setStage('captured');
        onPhotoUpdated?.(shot.uri);
      }
    } catch {
      Alert.alert('Capture Failed', 'Could not capture photo. Try picking from Gallery instead.');
    } finally {
      setCapturing(false);
    }
  };

  const handlePickFromGallery = async () => {
    if (scanning || capturing) return;
    const libPerm = await ImagePicker.requestMediaLibraryPermissionsAsync().catch(() => ({
      granted: false,
    }));
    if (!libPerm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to pick a waste photo.');
      return;
    }

    try {
      const pickerRes = await ImagePicker.launchImageLibraryAsync({
        quality: 0.7,
        allowsEditing: true,
      });
      if (!pickerRes.canceled && pickerRes.assets && pickerRes.assets.length > 0) {
        const nextUri = pickerRes.assets[0].uri;
        setPhotoUri(nextUri);
        setCropMode(false);
        setScanError(null);
        setScanResult(null);
        setStage('captured');
        onPhotoUpdated?.(nextUri);
      }
    } catch {
      Alert.alert('Gallery Error', 'Could not open photo library.');
    }
  };

  const getImageDimensions = (uri: string): Promise<{ width: number; height: number }> =>
    new Promise((resolve, reject) => {
      Image.getSize(
        uri,
        (width, height) => resolve({ width, height }),
        (err) => reject(err)
      );
    });

  const handleApplyCrop = async (preset: CropPreset = cropPreset) => {
    if (!photoUri || cropping) return;
    setCropping(true);
    setScanError(null);
    try {
      const { width, height } = await getImageDimensions(photoUri);
      const minSide = Math.min(width, height);

      let cropWidth = minSide;
      let cropHeight = minSide;

      if (preset === 'tight') {
        cropWidth = Math.round(minSide * 0.72);
        cropHeight = Math.round(minSide * 0.72);
      } else if (preset === 'landscape') {
        cropWidth = Math.round(width * 0.88);
        cropHeight = Math.round(Math.min(height * 0.65, cropWidth * 0.75));
      }

      const originX = Math.max(0, Math.round((width - cropWidth) / 2));
      const originY = Math.max(0, Math.round((height - cropHeight) / 2));

      const ctx = ImageManipulator.manipulate(photoUri);
      ctx.crop({
        originX,
        originY,
        width: Math.max(100, cropWidth),
        height: Math.max(100, cropHeight),
      });
      const rendered = await ctx.renderAsync();
      const saved = await rendered.saveAsync({
        compress: 0.75,
        format: SaveFormat.JPEG,
      });

      setPhotoUri(saved.uri);
      setCropMode(false);
      onPhotoUpdated?.(saved.uri);
    } catch {
      Alert.alert('Crop Notice', 'Could not crop this image. You can still scan it directly.');
      setCropMode(false);
    } finally {
      setCropping(false);
    }
  };

  const handleRotate = async () => {
    if (!photoUri || cropping) return;
    setCropping(true);
    try {
      const ctx = ImageManipulator.manipulate(photoUri);
      ctx.rotate(90);
      const rendered = await ctx.renderAsync();
      const saved = await rendered.saveAsync({
        compress: 0.75,
        format: SaveFormat.JPEG,
      });
      setPhotoUri(saved.uri);
      onPhotoUpdated?.(saved.uri);
    } catch {
      Alert.alert('Rotate Notice', 'Could not rotate this image.');
    } finally {
      setCropping(false);
    }
  };

  const handleAnalyze = async () => {
    if (scanning || cropping || !photoUri) return;
    if (quota.remaining <= 0) {
      setScanError(
        `Daily limit reached (${quota.limit}/${quota.limit} scans used today). Go back to choose a category manually.`
      );
      return;
    }

    setScanning(true);
    setScanError(null);
    try {
      const { result, quota: nextQuota } = await scanWasteImage(photoUri);
      setScanResult(result);
      onQuotaUpdated(nextQuota);
      setStage('result');
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Could not analyze waste photo right now.'
      );
    } finally {
      setScanning(false);
    }
  };

  const getStatusColors = (result: WasteScanResult) => {
    if (result.severity === 'danger') {
      return {
        border: '#DC2626',
        bg: '#FEF2F2',
        text: '#B91C1C',
        icon: 'medkit' as const,
        panelBg: '#FEE2E2',
        panelBorder: '#FCA5A5',
        panelTitle: '#B91C1C',
        panelText: '#7F1D1D',
      };
    }
    if (result.severity === 'caution') {
      return {
        border: '#D97706',
        bg: '#FFFBEB',
        text: '#B45309',
        icon: 'warning' as const,
        panelBg: '#FEF3C7',
        panelBorder: '#FCD34D',
        panelTitle: '#92400E',
        panelText: '#78350F',
      };
    }
    return {
      border: '#16A34A',
      bg: '#F0FDF4',
      text: '#15803D',
      icon: 'leaf' as const,
      panelBg: '#EFF5F0',
      panelBorder: '#CFE0D3',
      panelTitle: COLORS.forest,
      panelText: COLORS.text,
    };
  };

  const renderScannerBrackets = (size: number) => (
    <View style={[styles.scannerBox, { width: size, height: size }]}>
      <View style={[styles.corner, styles.cornerTL]} />
      <View style={[styles.corner, styles.cornerTR]} />
      <View style={[styles.corner, styles.cornerBL]} />
      <View style={[styles.corner, styles.cornerBR]} />
      {stage === 'camera' && (
        <Animated.View
          style={[
            styles.scanLaser,
            { transform: [{ translateY: scanLineTranslateY }] },
          ]}
        />
      )}
    </View>
  );

  return (
    <View style={styles.backdrop}>
      {/* STAGE 1: LIVE CAMERA VIEWFINDER WITH ACTUAL SCANNER BOX */}
      {stage === 'camera' && (
        <View style={styles.cameraRoot}>
          {Platform.OS !== 'web' && permission?.granted ? (
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing="back"
              flash={flashOn ? 'on' : 'off'}
              onCameraReady={() => setCameraReady(true)}
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.cameraFallbackBg]} />
          )}

          {/* Dimmed Viewfinder Overlay + Center Scanner Box */}
          <View
            style={[
              styles.cameraOverlay,
              {
                paddingTop: Math.max(insets.top, 14) + 8,
                paddingBottom: Math.max(insets.bottom, 16) + 12,
              },
            ]}
          >
            {/* Top Bar */}
            <View style={styles.topHeader}>
              <TouchableOpacity
                style={styles.topCircleBtn}
                onPress={onClose}
                activeOpacity={0.8}
              >
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </TouchableOpacity>

              <View style={styles.stagePill}>
                <Ionicons name="scan" size={15} color="#C5E17A" />
                <Text style={styles.stagePillText}>AI Scanner</Text>
              </View>

              {Platform.OS !== 'web' && permission?.granted ? (
                <TouchableOpacity
                  style={styles.topCircleBtn}
                  onPress={() => setFlashOn((prev) => !prev)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={flashOn ? 'flash' : 'flash-off'}
                    size={19}
                    color={flashOn ? '#FDE68A' : '#FFFFFF'}
                  />
                </TouchableOpacity>
              ) : (
                <View style={styles.tokenPill}>
                  <Ionicons name="flash" size={12} color="#FDE68A" />
                  <Text style={styles.tokenPillText}>
                    {quota.remaining}/{quota.limit}
                  </Text>
                </View>
              )}
            </View>

            {/* Center Target Scanner Box or Permission Prompt */}
            {Platform.OS !== 'web' && permission?.granted ? (
              <View style={styles.scannerTargetArea}>
                <View style={styles.scannerInstructionPill}>
                  <Text style={styles.scannerInstructionText}>
                    Align waste object inside the scanner box
                  </Text>
                </View>
                {renderScannerBrackets(260)}
                <View style={styles.tokenOverlayBadge}>
                  <Ionicons name="flash" size={12} color="#FDE68A" />
                  <Text style={styles.tokenPillText}>
                    {quota.remaining}/{quota.limit} scans left today
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.permissionCard}>
                <View style={styles.permissionIconCircle}>
                  <Ionicons name="camera-outline" size={34} color="#C5E17A" />
                </View>
                <Text style={styles.permissionTitle}>
                  {Platform.OS === 'web'
                    ? 'Select a Waste Photo to Scan'
                    : 'Camera Access Needed'}
                </Text>
                <Text style={styles.permissionSub}>
                  {Platform.OS === 'web'
                    ? 'Choose an image from your device to frame, crop, and scan with AI.'
                    : 'Enable camera access to use the live waste scanner box, or pick a photo from Gallery.'}
                </Text>
                {Platform.OS !== 'web' && (
                  <TouchableOpacity
                    style={styles.permissionBtn}
                    onPress={requestPermission}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.permissionBtnText}>Allow Camera</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.permissionGalleryBtn}
                  onPress={handlePickFromGallery}
                  activeOpacity={0.85}
                >
                  <Ionicons name="images-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.permissionGalleryText}>Choose from Gallery</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Bottom Shutter Bar */}
            <View style={styles.cameraBottomBar}>
              <TouchableOpacity
                style={styles.sideControlBtn}
                onPress={handlePickFromGallery}
                activeOpacity={0.8}
              >
                <Ionicons name="images-outline" size={22} color="#FFFFFF" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.shutterOuter,
                  (!cameraReady || capturing || Platform.OS === 'web' || !permission?.granted) && {
                    opacity: 0.45,
                  },
                ]}
                onPress={handleCaptureFromScanner}
                disabled={!cameraReady || capturing || Platform.OS === 'web' || !permission?.granted}
                activeOpacity={0.85}
              >
                <View style={styles.shutterInner}>
                  {capturing ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="scan" size={28} color="#FFFFFF" />
                  )}
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.sideControlBtn}
                onPress={onClose}
                activeOpacity={0.8}
              >
                <Ionicons name="chevron-down" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* STAGE 2: CAPTURED PREVIEW WITH CROP + CHECK (✓) CONTROLS */}
      {stage === 'captured' && (
        <View
          style={[
            styles.capturedScreen,
            {
              paddingTop: Math.max(insets.top, 14) + 8,
              paddingBottom: Math.max(insets.bottom, 16) + 10,
            },
          ]}
        >
          {/* Top Bar */}
          <View style={styles.topHeader}>
            <TouchableOpacity
              style={styles.topCircleBtn}
              onPress={() => (initialPhotoUri ? onClose() : setStage('camera'))}
              activeOpacity={0.8}
            >
              <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            </TouchableOpacity>

            <View style={styles.stagePill}>
              <Ionicons name="scan" size={15} color="#A7F3D0" />
              <Text style={styles.stagePillText}>{cropMode ? 'Crop Frame' : 'Captured'}</Text>
            </View>

            <View style={styles.tokenPill}>
              <Ionicons name="flash" size={12} color="#FDE68A" />
              <Text style={styles.tokenPillText}>
                {quota.remaining}/{quota.limit}
              </Text>
            </View>
          </View>

          {/* Framed Photo Preview + Interactive Crop Guide */}
          <View style={styles.previewFrame}>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.previewImage} resizeMode="cover" />
            ) : (
              <View style={styles.emptyPreview}>
                <Ionicons name="image-outline" size={48} color="rgba(255,255,255,0.45)" />
                <Text style={styles.emptyPreviewText}>No photo selected</Text>
              </View>
            )}

            {/* Scanner/Crop Frame Guide Overlay */}
            {photoUri && !scanning && (
              <View style={[StyleSheet.absoluteFill, styles.cropGuideOverlay]} pointerEvents="none">
                <View
                  style={[
                    styles.cropGuideBox,
                    cropMode && styles.cropGuideBoxActive,
                    cropPreset === 'tight' && cropMode && { width: 175, height: 175 },
                    cropPreset === 'landscape' && cropMode && { width: 255, height: 175 },
                  ]}
                >
                  <View style={[styles.corner, styles.cornerTL]} />
                  <View style={[styles.corner, styles.cornerTR]} />
                  <View style={[styles.corner, styles.cornerBL]} />
                  <View style={[styles.corner, styles.cornerBR]} />
                </View>
              </View>
            )}

            {(scanning || cropping) && (
              <View style={[StyleSheet.absoluteFill, styles.analyzingOverlay]}>
                <View style={styles.analyzingSpinnerWrap}>
                  <ActivityIndicator size="large" color="#FFFFFF" />
                </View>
                <Text style={styles.analyzingTitle}>
                  {cropping ? 'Cropping photo...' : 'Analyzing waste...'}
                </Text>
                <Text style={styles.analyzingSub}>
                  {cropping
                    ? 'Framing the selected region'
                    : 'Identifying object, meaning & safety hazards'}
                </Text>
              </View>
            )}
          </View>

          {/* Crop Preset Strip when Crop Mode is toggled */}
          {cropMode && (
            <View style={styles.cropToolbar}>
              <View style={styles.cropPresetsRow}>
                {(
                  [
                    { id: 'square', label: 'Square 1:1' },
                    { id: 'tight', label: 'Zoom Center' },
                    { id: 'landscape', label: 'Wide 4:3' },
                  ] as const
                ).map((p) => {
                  const active = cropPreset === p.id;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      style={[styles.cropPresetChip, active && styles.cropPresetChipActive]}
                      onPress={() => setCropPreset(p.id)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.cropPresetText,
                          active && styles.cropPresetTextActive,
                        ]}
                      >
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  style={styles.cropPresetChip}
                  onPress={handleRotate}
                  activeOpacity={0.8}
                >
                  <Ionicons name="sync" size={14} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <View style={styles.cropActionRow}>
                <TouchableOpacity
                  style={styles.cropCancelBtn}
                  onPress={() => setCropMode(false)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.cropCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.cropApplyBtn}
                  onPress={() => handleApplyCrop(cropPreset)}
                  activeOpacity={0.85}
                >
                  <Ionicons name="checkmark" size={17} color="#0E2B1B" />
                  <Text style={styles.cropApplyText}>Apply Crop</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {scanError && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={17} color="#FDE68A" />
              <Text style={styles.errorBannerText}>{scanError}</Text>
            </View>
          )}

          {/* Bottom Controls: Back | Crop | ✓ Check (Analyze) | Retake */}
          {!cropMode && (
            <View style={styles.bottomControls}>
              <View style={styles.controlButtonsRow}>
                <TouchableOpacity
                  style={styles.labeledControlWrap}
                  onPress={() => setStage('camera')}
                  disabled={scanning || cropping}
                  activeOpacity={0.8}
                >
                  <View style={styles.sideControlBtn}>
                    <Ionicons name="refresh" size={21} color="#FFFFFF" />
                  </View>
                  <Text style={styles.controlMiniLabel}>Retake</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.labeledControlWrap}
                  onPress={() => setCropMode(true)}
                  disabled={!photoUri || scanning || cropping}
                  activeOpacity={0.8}
                >
                  <View style={styles.sideControlBtn}>
                    <Ionicons name="crop" size={21} color="#C5E17A" />
                  </View>
                  <Text style={[styles.controlMiniLabel, { color: '#C5E17A' }]}>Crop</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.labeledControlWrap}
                  onPress={handleAnalyze}
                  disabled={!photoUri || scanning || cropping || quota.remaining <= 0}
                  activeOpacity={0.85}
                >
                  <View
                    style={[
                      styles.analyzeMainBtn,
                      (!photoUri || scanning || cropping || quota.remaining <= 0) &&
                        styles.analyzeMainBtnDisabled,
                    ]}
                  >
                    <Ionicons name="checkmark" size={34} color="#FFFFFF" />
                  </View>
                  <Text style={[styles.controlMiniLabel, { color: '#FFFFFF', fontFamily: FONTS.bold }]}>
                    Check
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.hintCaption}>
                {quota.remaining <= 0
                  ? 'Daily scan limit reached — tap back to pick manually'
                  : 'Crop to frame the object, then tap ✓ Check to scan'}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* STAGE 3: RESULT SHEET WITH MEANING DESCRIPTION & ✓ CONFIRM */}
      {stage === 'result' && scanResult && (
        <View style={styles.resultScreen}>
          {/* Top Green Photo Header */}
          <View style={[styles.resultTopWrap, { paddingTop: Math.max(insets.top, 14) + 8 }]}>
            <View style={styles.topHeader}>
              <TouchableOpacity
                style={styles.topCircleBtn}
                onPress={() => setStage('captured')}
                activeOpacity={0.8}
              >
                <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
              </TouchableOpacity>

              <View style={styles.stagePill}>
                <Ionicons name="leaf" size={15} color="#A7F3D0" />
                <Text style={styles.stagePillText}>Result</Text>
              </View>

              <View style={styles.tokenPill}>
                <Ionicons name="flash" size={12} color="#FDE68A" />
                <Text style={styles.tokenPillText}>
                  {quota.remaining}/{quota.limit}
                </Text>
              </View>
            </View>

            {photoUri && (
              <View style={styles.resultPhotoFrame}>
                <Image source={{ uri: photoUri }} style={styles.resultPhoto} resizeMode="cover" />
              </View>
            )}
          </View>

          {/* Overlapping Curved Light Sheet */}
          <View style={styles.resultSheet}>
            <View style={styles.sheetHandle} />

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetScrollContent}
            >
              {(() => {
                const palette = getStatusColors(scanResult);
                return (
                  <>
                    {/* Identified Tag */}
                    <View style={styles.identifiedTagRow}>
                      <View style={styles.identifiedPill}>
                        <Ionicons name="sparkles" size={13} color="#B45309" />
                        <Text style={styles.identifiedPillText}>Identified</Text>
                      </View>
                      <Text style={styles.confidenceText}>
                        {scanResult.confidence} confidence
                      </Text>
                    </View>

                    {/* Bold Item Name + Category & Items Subtitle */}
                    <Text style={styles.resultTitle}>{scanResult.itemTitle}</Text>
                    <Text style={styles.detectedSubtitle}>
                      {CATEGORY_TITLES[scanResult.category]}
                      {scanResult.detectedItems.length > 0
                        ? ` • ${scanResult.detectedItems.join(', ')}`
                        : ''}
                    </Text>

                    {/* Status Outline Pill */}
                    <View
                      style={[
                        styles.statusOutlinePill,
                        { borderColor: palette.border, backgroundColor: palette.bg },
                      ]}
                    >
                      <Ionicons name={palette.icon} size={15} color={palette.text} />
                      <Text style={[styles.statusOutlineText, { color: palette.text }]}>
                        Status: {scanResult.safetyStatus}
                      </Text>
                    </View>

                    {/* Rich Meaning Description (DETAILS & ANALYSIS) */}
                    <Text style={styles.sectionLabel}>DETAILS & ANALYSIS</Text>
                    <Text style={styles.analysisBody}>{scanResult.summary}</Text>

                    {/* Precautions & Disposal Recommendations */}
                    <Text style={styles.sectionLabel}>PRECAUTIONS & RECOMMENDATIONS</Text>
                    <View
                      style={[
                        styles.recommendationBox,
                        {
                          backgroundColor: palette.panelBg,
                          borderColor: palette.panelBorder,
                        },
                      ]}
                    >
                      {scanResult.safetyWarning && (
                        <View style={styles.warningBlock}>
                          <View style={styles.warningTitleRow}>
                            <Ionicons
                              name={scanResult.severity === 'danger' ? 'medkit' : 'warning'}
                              size={16}
                              color={palette.panelTitle}
                            />
                            <Text style={[styles.warningTitle, { color: palette.panelTitle }]}>
                              {scanResult.severity === 'danger'
                                ? 'Health & Animal Safety Warning'
                                : 'Handling Precaution'}
                            </Text>
                          </View>
                          <Text style={[styles.warningBody, { color: palette.panelText }]}>
                            {scanResult.safetyWarning}
                          </Text>
                        </View>
                      )}

                      <View style={styles.tipRow}>
                        <Ionicons name="leaf-outline" size={16} color={COLORS.forest} />
                        <Text style={styles.tipBody}>{scanResult.disposalTip}</Text>
                      </View>
                    </View>
                  </>
                );
              })()}
            </ScrollView>

            {/* Bottom Action Footer with Check Button */}
            <View
              style={[
                styles.sheetFooter,
                { paddingBottom: Math.max(insets.bottom, 12) + 4 },
              ]}
            >
              <TouchableOpacity
                style={styles.rescanFooterBtn}
                onPress={() => setStage('camera')}
                activeOpacity={0.8}
              >
                <Ionicons name="scan-outline" size={18} color={COLORS.forest} />
                <Text style={styles.rescanFooterText}>Rescan</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.applyBtn}
                onPress={() => {
                  if (photoUri) {
                    onApplyResult(scanResult, photoUri);
                  }
                }}
                activeOpacity={0.85}
              >
                <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />
                <Text style={styles.applyBtnText}>Use Result in Report</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#0E2B1B',
  },
  /* Live Camera Scanner Box */
  cameraRoot: {
    flex: 1,
    backgroundColor: '#091A10',
  },
  cameraFallbackBg: {
    backgroundColor: '#0E2B1B',
  },
  cameraOverlay: {
    flex: 1,
    paddingHorizontal: 18,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(6, 20, 12, 0.25)',
  },
  scannerTargetArea: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  scannerInstructionPill: {
    backgroundColor: 'rgba(14, 43, 27, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(197, 225, 122, 0.4)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 18,
  },
  scannerInstructionText: {
    color: '#FFFFFF',
    fontFamily: FONTS.semiBold,
    fontSize: 12.5,
  },
  scannerBox: {
    position: 'relative',
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    overflow: 'hidden',
  },
  corner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: '#C5E17A',
    borderWidth: 3.5,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderTopLeftRadius: 18,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderLeftWidth: 0,
    borderBottomWidth: 0,
    borderTopRightRadius: 18,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderRightWidth: 0,
    borderTopWidth: 0,
    borderBottomLeftRadius: 18,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderLeftWidth: 0,
    borderTopWidth: 0,
    borderBottomRightRadius: 18,
  },
  scanLaser: {
    position: 'absolute',
    left: 12,
    right: 12,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#C5E17A',
    shadowColor: '#C5E17A',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 4,
  },
  tokenOverlayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(14, 43, 27, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
  },
  permissionCard: {
    backgroundColor: 'rgba(19, 53, 34, 0.95)',
    borderRadius: 22,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(197, 225, 122, 0.3)',
  },
  permissionIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(197, 225, 122, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  permissionTitle: {
    color: '#FFFFFF',
    fontFamily: FONTS.extraBold,
    fontSize: 17,
    textAlign: 'center',
  },
  permissionSub: {
    color: 'rgba(255,255,255,0.78)',
    fontFamily: FONTS.regular,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 16,
    lineHeight: 19,
  },
  permissionBtn: {
    backgroundColor: '#2E7D32',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 22,
    marginBottom: 10,
  },
  permissionBtnText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
  permissionGalleryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 18,
  },
  permissionGalleryText: {
    color: '#FFFFFF',
    fontFamily: FONTS.semiBold,
    fontSize: 13.5,
  },
  cameraBottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 8,
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 3.5,
    borderColor: '#FFFFFF',
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: '100%',
    height: '100%',
    borderRadius: 34,
    backgroundColor: '#2E7D32',
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* Captured Screen */
  capturedScreen: {
    flex: 1,
    paddingHorizontal: 18,
    justifyContent: 'space-between',
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  topCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(14, 43, 27, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(184, 216, 190, 0.35)',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
  },
  stagePillText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
  tokenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  tokenPillText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 12,
  },
  previewFrame: {
    flex: 1,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(205, 215, 130, 0.55)',
    backgroundColor: '#133522',
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  cropGuideOverlay: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropGuideBox: {
    width: 225,
    height: 225,
    position: 'relative',
  },
  cropGuideBoxActive: {
    backgroundColor: 'rgba(197, 225, 122, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(197, 225, 122, 0.65)',
    borderRadius: 18,
  },
  cropToolbar: {
    marginTop: 12,
    backgroundColor: 'rgba(19, 53, 34, 0.96)',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(197, 225, 122, 0.35)',
    gap: 10,
  },
  cropPresetsRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
  },
  cropPresetChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropPresetChipActive: {
    backgroundColor: '#C5E17A',
    borderColor: '#C5E17A',
  },
  cropPresetText: {
    color: '#FFFFFF',
    fontFamily: FONTS.semiBold,
    fontSize: 12,
  },
  cropPresetTextActive: {
    color: '#0E2B1B',
    fontFamily: FONTS.bold,
  },
  cropActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cropCancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
  },
  cropCancelText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 13,
  },
  cropApplyBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#C5E17A',
  },
  cropApplyText: {
    color: '#0E2B1B',
    fontFamily: FONTS.extraBold,
    fontSize: 13.5,
  },
  emptyPreview: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  emptyPreviewText: {
    color: 'rgba(255,255,255,0.7)',
    fontFamily: FONTS.medium,
    fontSize: FONT_SIZE.sm,
  },
  analyzingOverlay: {
    backgroundColor: 'rgba(10, 28, 18, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  analyzingSpinnerWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(46, 90, 64, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  analyzingTitle: {
    color: '#FFFFFF',
    fontFamily: FONTS.extraBold,
    fontSize: 18,
  },
  analyzingSub: {
    color: 'rgba(255,255,255,0.8)',
    fontFamily: FONTS.regular,
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(180, 83, 9, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.45)',
    borderRadius: 14,
    padding: 11,
    marginTop: 12,
  },
  errorBannerText: {
    flex: 1,
    color: '#FEF3C7',
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    lineHeight: 17,
  },
  bottomControls: {
    paddingTop: 16,
    alignItems: 'center',
  },
  controlButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  labeledControlWrap: {
    alignItems: 'center',
    gap: 5,
  },
  controlMiniLabel: {
    fontSize: 11.5,
    fontFamily: FONTS.medium,
    color: 'rgba(255,255,255,0.78)',
  },
  sideControlBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  analyzeMainBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#2E7D32',
    borderWidth: 2.5,
    borderColor: '#C5E17A',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  analyzeMainBtnDisabled: {
    opacity: 0.45,
  },
  hintCaption: {
    color: '#C5E17A',
    fontFamily: FONTS.medium,
    fontSize: 12,
    marginTop: 10,
    textAlign: 'center',
  },
  /* Result Stage */
  resultScreen: {
    flex: 1,
    backgroundColor: '#0E2B1B',
  },
  resultTopWrap: {
    paddingHorizontal: 18,
  },
  resultPhotoFrame: {
    height: 205,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(205, 215, 130, 0.45)',
    backgroundColor: '#133522',
  },
  resultPhoto: {
    width: '100%',
    height: '100%',
  },
  resultSheet: {
    flex: 1,
    backgroundColor: '#FAFBF8',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -24,
    paddingTop: 10,
    overflow: 'hidden',
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D4DCD6',
    alignSelf: 'center',
    marginBottom: 10,
  },
  sheetScrollContent: {
    paddingHorizontal: 22,
    paddingBottom: 24,
  },
  identifiedTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  identifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 14,
  },
  identifiedPillText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: '#B45309',
  },
  confidenceText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: COLORS.textSecondary,
  },
  resultTitle: {
    fontSize: 25,
    fontFamily: FONTS.extraBold,
    color: COLORS.text,
    letterSpacing: -0.4,
  },
  detectedSubtitle: {
    fontSize: 13.5,
    fontFamily: FONTS.medium,
    fontStyle: 'italic',
    color: COLORS.forest,
    marginTop: 2,
    marginBottom: 12,
  },
  statusOutlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    borderWidth: 1.2,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 18,
  },
  statusOutlineText: {
    fontSize: 12.5,
    fontFamily: FONTS.bold,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
    letterSpacing: 0.9,
    marginBottom: 8,
  },
  analysisBody: {
    fontSize: 14.5,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    lineHeight: 22,
    marginBottom: 18,
  },
  recommendationBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  warningBlock: {
    gap: 4,
  },
  warningTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  warningTitle: {
    fontSize: 13,
    fontFamily: FONTS.extraBold,
  },
  warningBody: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    lineHeight: 19,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  tipBody: {
    flex: 1,
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    lineHeight: 19,
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 22,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: '#FAFBF8',
  },
  rescanFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
  },
  rescanFooterText: {
    color: COLORS.forest,
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
  applyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.forest,
    paddingVertical: 14,
    borderRadius: 14,
  },
  applyBtnText: {
    color: '#FFFFFF',
    fontFamily: FONTS.extraBold,
    fontSize: 15,
  },
});
