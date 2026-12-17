import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  collection,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { db, subscribeAuthState } from '../../firebase';
import { OFFLINE_QUEUE_KEY, OfflineReportItem } from '../../utils/offlineSync';

import { COLORS } from '../../constants/colors';
import { FONTS, FONT_SIZE } from '../../constants/typography';

type ReportItem = {
  id: string;
  reportCode?: string;
  wasteType: string;
  location: string;
  message: string;
  photoUri: string | null;
  photoUrls?: string[];
  status: string;
  adminMessage?: string;
  citizenConfirmed?: boolean;
  deleted?: boolean;
  timestamp: any;
  isOfflineQueued?: boolean;
};

const getTimestampMs = (ts: any): number => {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  const parsed = new Date(ts).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
};

export default function MyReportsScreen() {
  const router = useRouter();
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [offlineReports, setOfflineReports] = useState<ReportItem[]>([]);
  const [showTrash, setShowTrash] = useState(false);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const loadOfflineQueue = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
      if (!raw) {
        setOfflineReports([]);
        return;
      }
      const queued: OfflineReportItem[] = JSON.parse(raw);
      setOfflineReports(
        queued.map((item) => ({
          id: item.id,
          reportCode: item.reportCode,
          wasteType: item.wasteType,
          location: item.location,
          message: item.message,
          photoUri: item.photos?.[0] || null,
          photoUrls: item.photos || [],
          status: 'offline',
          timestamp: item.timestamp,
          isOfflineQueued: true,
        }))
      );
    } catch {
      setOfflineReports([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadOfflineQueue();
    }, [loadOfflineQueue])
  );

  useEffect(() => {
    let unsubSnapshot: (() => void) | null = null;

    const unsubAuth = subscribeAuthState((user) => {
      if (unsubSnapshot) {
        unsubSnapshot();
        unsubSnapshot = null;
      }
      if (!user) {
        setReports([]);
        return;
      }

      // Single-field where() avoids needing a Firestore composite index; sort in JS instead
      const q = query(
        collection(db, 'reports'),
        where('userId', '==', user.uid)
      );
      unsubSnapshot = onSnapshot(
        q,
        (snapshot) => {
          // 🎉 Live celebration pop-up with Personal Verification prompt
          snapshot.docChanges().forEach((change) => {
            if (change.type === 'modified') {
              const updated = change.doc.data();

              // 🚚 LGU Dispatch Alert
              if (updated.status === 'in-progress') {
                Alert.alert(
                  '🚚 MENRO is On the Way!',
                  `Great news! The LGU cleanup crew has been dispatched to your reported site at ${
                    updated.location || 'your area'
                  }!\n\n🕐 Please ensure access to the area is available for the cleanup team.\n\nThank you for your report! 🌱`,
                  [{ text: 'Got it!', style: 'default' }]
                );
              }

              // 🎉 Resolved / Cleanup Complete Alert
              if (updated.status === 'resolved') {
                Alert.alert(
                  '🎉 Cleanup Complete!',
                  `Great news! MENRO has serviced and cleaned up your reported site at ${
                    updated.location || 'your area'
                  }!\n\n👀 Please visit or pass by the site to verify the clean-up for yourself!\n\nThank you for protecting Buug's environment! 🌱`,
                  [{ text: 'Awesome, Thank You!', style: 'default' }]
                );
              }
            }
          });

          const items: ReportItem[] = snapshot.docs
            .map((docSnap) => ({
              id: docSnap.id,
              ...(docSnap.data() as any),
            }))
            .sort((a, b) => getTimestampMs(b.timestamp) - getTimestampMs(a.timestamp));
          setReports(items);
          loadOfflineQueue();
        },
        (err) => console.warn('MyReports listener error:', err)
      );
    });

    return () => {
      unsubAuth();
      if (unsubSnapshot) unsubSnapshot();
    };
  }, [loadOfflineQueue]);

  const syncedIds = new Set(reports.map((r) => r.id));
  const combinedReports = showTrash
    ? reports.filter((r) => r.deleted === true)
    : [
        ...offlineReports.filter((r) => !syncedIds.has(r.id)),
        ...reports.filter((r) => r.deleted !== true),
      ];
  const visibleReports = combinedReports;

  const handleDelete = (id: string) => {
    Alert.alert('Move to Trash?', 'You can restore it later from Trash.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Move to Trash',
        style: 'destructive',
        onPress: async () => {
          try {
            await updateDoc(doc(db, 'reports', id), { deleted: true });
          } catch {
            Alert.alert('Error', 'Could not delete report.');
          }
        },
      },
    ]);
  };

  const handleRestore = async (id: string) => {
    try {
      await updateDoc(doc(db, 'reports', id), { deleted: false });
    } catch {
      Alert.alert('Error', 'Could not restore report.');
    }
  };

  const handleConfirmClean = async (id: string) => {
    try {
      await updateDoc(doc(db, 'reports', id), {
        citizenConfirmed: true,
        confirmedAt: new Date().toISOString(),
      });
      Alert.alert(
        '⭐ Thank You, Citizen!',
        'Your personal verification has been officially recorded for MENRO Buug accomplishment records! Together for a cleaner Buug! 🌱'
      );
    } catch {
      Alert.alert('Notice', 'Could not save confirmation.');
    }
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return 'Just now';
    const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }
    return '';
  };

  const getStatusInfo = (status: string) => {
    switch (status) {
      case 'offline':
        return {
          label: '📡 QUEUED OFFLINE',
          bg: '#F3E8FF',
          text: '#6D28D9',
          sub: 'Saved on device. Will auto-sync to MENRO once connected.',
        };
      case 'in-progress':
        return {
          label: '🚚 LGU ON THE WAY',
          bg: '#DBEAFE',
          text: '#1D4ED8',
          sub: 'Cleanup team has been dispatched by MENRO.',
        };
      case 'resolved':
        return {
          label: '🌱 CLEANED & RESOLVED',
          bg: '#DCFCE7',
          text: '#15803D',
          sub: 'Area successfully cleaned up by MENRO.',
        };
      default:
        return {
          label: '⏳ PENDING REVIEW',
          bg: '#FEF3C7',
          text: '#B45309',
          sub: 'Report received by MENRO Buug. Awaiting team dispatch.',
        };
    }
  };

  const getWasteBadge = (type: string) => {
    switch (type) {
      case 'Hazardous':
        return { icon: '⚠️', bg: '#FEE2E2', text: '#B91C1C' };
      case 'Clinical':
        return { icon: '⚕️', bg: '#DBEAFE', text: '#1D4ED8' };
      case 'Mixed':
        return { icon: '🗑️', bg: '#F1F5F9', text: '#475569' };
      default:
        return { icon: '🍃', bg: '#DCFCE7', text: '#15803D' };
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} style={styles.headerBtn}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.title}>{showTrash ? 'Trash Bin' : 'My Reports'}</Text>
          <Text style={styles.headerSub}>Live Tracking & Resident Verification</Text>
        </View>
        <TouchableOpacity
          onPress={() => setShowTrash(!showTrash)}
          style={styles.headerBtn}
        >
          <Ionicons
            name={showTrash ? 'document-text-outline' : 'trash-outline'}
            size={20}
            color="#FFFFFF"
          />
        </TouchableOpacity>
      </View>

      <View style={styles.sheet}>
      {visibleReports.length === 0 ? (
        <View style={styles.content}>
          <View style={styles.iconCircle}>
            <Ionicons
              name={showTrash ? 'trash' : 'leaf'}
              size={36}
              color={COLORS.forest}
            />
          </View>
          <Text style={styles.emptyTitle}>
            {showTrash ? 'Trash is Empty' : 'No Reports Yet'}
          </Text>
          <Text style={styles.emptySubtitle}>
            {showTrash
              ? 'Deleted reports will appear here.'
              : 'You haven’t submitted any waste reports yet.\nHelp keep Buug clean by filing your first report!'}
          </Text>
          {!showTrash && (
            <TouchableOpacity
              style={styles.submitBtn}
              onPress={() => router.push('/report')}
            >
              <Ionicons name="camera" size={20} color="#FFFFFF" />
              <Text style={styles.submitBtnText}>File a Report Now</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          data={visibleReports}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
          renderItem={({ item }) => {
            const statusInfo = getStatusInfo(item.status);
            const photoCount = item.photoUrls?.length || (item.photoUri ? 1 : 0);
            const mainPhoto = item.photoUrls?.[0] || item.photoUri;
            const wasteBadge = getWasteBadge(item.wasteType);

            return (
              <View style={styles.card}>
                {/* Top Row: Waste Badge + Actions */}
                <View style={styles.cardHeader}>
                  <View style={[styles.typeBadge, { backgroundColor: wasteBadge.bg }]}>
                    <Text style={[styles.typeBadgeText, { color: wasteBadge.text }]}>
                      {wasteBadge.icon} {item.wasteType || 'General'} Waste
                    </Text>
                  </View>
                  {!item.isOfflineQueued && (
                    <TouchableOpacity
                      onPress={() =>
                        showTrash ? handleRestore(item.id) : handleDelete(item.id)
                      }
                      style={styles.deleteBtn}
                    >
                      <Ionicons
                        name={showTrash ? 'refresh' : 'trash-outline'}
                        size={18}
                        color={showTrash ? COLORS.forest : COLORS.danger}
                      />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Report Code Badge */}
                {item.reportCode && (
                  <View style={styles.reportCodeRow}>
                    <Text style={styles.reportCodeText}>📋 {item.reportCode}</Text>
                  </View>
                )}

                {/* Card Body */}
                <View style={styles.cardBody}>
                  {mainPhoto && !imgErrors[item.id] ? (
                    <View style={styles.imageWrap}>
                      <Image
                        source={{ uri: mainPhoto }}
                        style={styles.cardImage}
                        onError={() =>
                          setImgErrors((prev) => ({ ...prev, [item.id]: true }))
                        }
                      />
                      {photoCount > 1 && (
                        <View style={styles.photoCountBadge}>
                          <Text style={styles.photoCountText}>📷 {photoCount}</Text>
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={[styles.cardImage, styles.noPhoto]}>
                      <Ionicons name="image-outline" size={24} color={COLORS.muted} />
                    </View>
                  )}

                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <View style={styles.locationRow}>
                      <Ionicons name="location" size={14} color={COLORS.forest} />
                      <Text style={styles.cardLocation} numberOfLines={1}>
                        {item.location || 'Buug, ZSP'}
                      </Text>
                    </View>
                    <Text style={styles.cardMessage} numberOfLines={2}>
                      {item.message || 'No description provided'}
                    </Text>
                    <Text style={styles.cardDate}>{formatDate(item.timestamp)}</Text>
                  </View>
                </View>

                {/* Status Banner */}
                <View style={[styles.statusBanner, { backgroundColor: statusInfo.bg }]}>
                  <View style={styles.statusRow}>
                    <Text style={[styles.statusLabel, { color: statusInfo.text }]}>
                      {statusInfo.label}
                    </Text>
                  </View>
                  <Text style={styles.statusSubtext}>
                    {item.adminMessage ? `💬 MENRO: "${item.adminMessage}"` : statusInfo.sub}
                  </Text>

                  {/* Citizen Verification Section */}
                  {item.status === 'resolved' && (
                    <View style={styles.verifyBox}>
                      <View style={styles.verifyHeader}>
                        <Ionicons name="shield-checkmark" size={15} color={COLORS.mint} />
                        <Text style={styles.verifyTitle}>CITIZEN SITE VERIFICATION</Text>
                      </View>
                      <Text style={styles.verifyPrompt}>
                        👀 Please visit or pass by the site to verify the clean-up for yourself!
                      </Text>

                      {!item.citizenConfirmed ? (
                        <TouchableOpacity
                          style={styles.verifyBtn}
                          onPress={() => handleConfirmClean(item.id)}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                          <Text style={styles.verifyBtnText}>I Verified It&apos;s Clean 👍</Text>
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.verifiedBadge}>
                          <Text style={styles.verifiedBadgeText}>
                            ⭐ Verified by Resident • Thank you!
                          </Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.forest,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 52,
    paddingBottom: 34,
    backgroundColor: COLORS.forest,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontFamily: FONTS.extraBold,
    color: '#FFFFFF',
  },
  headerSub: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.regular,
    color: 'rgba(255, 255, 255, 0.78)',
    marginTop: 2,
  },
  sheet: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -18,
    overflow: 'hidden',
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingBottom: 100,
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: COLORS.forestSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
  },
  emptyTitle: {
    fontSize: FONT_SIZE.lg,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 28,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.forest,
    paddingVertical: 14,
    paddingHorizontal: 26,
    borderRadius: 14,
    gap: 8,
  },
  submitBtnText: {
    fontSize: FONT_SIZE.base,
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
  },
  card: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  typeBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 20,
  },
  typeBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
  },
  deleteBtn: {
    padding: 4,
  },
  reportCodeRow: {
    marginBottom: 8,
  },
  reportCodeText: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.extraBold,
    color: COLORS.forest,
    letterSpacing: 0.8,
  },
  cardBody: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  imageWrap: {
    position: 'relative',
  },
  cardImage: {
    width: 68,
    height: 68,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  photoCountBadge: {
    position: 'absolute',
    bottom: 3,
    right: 3,
    backgroundColor: 'rgba(20, 28, 22, 0.78)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  photoCountText: {
    color: '#fff',
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.bold,
  },
  noPhoto: {
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cardLocation: {
    color: COLORS.text,
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
  cardMessage: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.regular,
    fontSize: FONT_SIZE.sm,
    marginTop: 3,
    lineHeight: 18,
  },
  cardDate: {
    color: COLORS.muted,
    fontFamily: FONTS.regular,
    fontSize: FONT_SIZE.xs,
    marginTop: 4,
  },
  statusBanner: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  statusLabel: {
    fontFamily: FONTS.extraBold,
    fontSize: 12,
    letterSpacing: 0.5,
  },
  statusSubtext: {
    color: '#2F3D34',
    fontFamily: FONTS.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  verifyBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(21, 128, 61, 0.18)',
  },
  verifyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  verifyTitle: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.extraBold,
    color: '#15803D',
    letterSpacing: 0.8,
  },
  verifyPrompt: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: '#243B2C',
    lineHeight: 17,
    marginBottom: 10,
  },
  verifyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.forest,
    borderRadius: 10,
    paddingVertical: 10,
  },
  verifyBtnText: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.extraBold,
    color: '#FFFFFF',
  },
  verifiedBadge: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  verifiedBadgeText: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.bold,
    color: '#15803D',
  },
});