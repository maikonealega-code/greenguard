import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZE } from '../constants/typography';
import { db } from '../firebase';

const LAST_SEEN_ADVISORY_KEY = '@greenguard_last_seen_advisory_id';

type ActiveAdvisory = {
  id: string;
  title?: string;
  type?: string;
  affectedArea?: string;
  createdAt?: { toDate?: () => Date };
};

export default function AdvisoryBannerListener({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [bannerAdvisory, setBannerAdvisory] = useState<ActiveAdvisory | null>(null);
  const lastNotifiedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let active = true;
    const q = query(collection(db, 'announcements'), where('status', '==', 'active'));

    const unsub = onSnapshot(
      q,
      async (snap) => {
        if (!active || snap.empty) return;
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ActiveAdvisory));
        docs.sort((a, b) => {
          const ta = a.createdAt?.toDate?.()?.getTime() ?? 0;
          const tb = b.createdAt?.toDate?.()?.getTime() ?? 0;
          return tb - ta;
        });

        const newest = docs[0];
        if (!newest?.id) return;

        const storedSeenId = await AsyncStorage.getItem(LAST_SEEN_ADVISORY_KEY).catch(() => null);
        if (!active) return;

        if (newest.id !== storedSeenId && newest.id !== lastNotifiedIdRef.current) {
          lastNotifiedIdRef.current = newest.id;
          setBannerAdvisory(newest);

          if (Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window) {
            if (window.Notification.permission === 'granted') {
              new window.Notification('MENRO Buug Advisory', {
                body: newest.title || 'A new public advisory has been published.',
              });
            }
          }
        }
      },
      () => {
        // Ignore transient offline snapshot errors
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, [enabled]);

  if (!enabled || !bannerAdvisory) return null;

  const markSeenAndClose = async (openAdvisories: boolean) => {
    const id = bannerAdvisory.id;
    setBannerAdvisory(null);
    await AsyncStorage.setItem(LAST_SEEN_ADVISORY_KEY, id).catch(() => undefined);
    if (openAdvisories) {
      router.push('/announcements');
    }
  };

  return (
    <View style={[styles.wrap, { top: Math.max(insets.top, 10) + 6 }]} pointerEvents="box-none">
      <View style={styles.card}>
        <View style={styles.iconWrap}>
          <Ionicons name="megaphone" size={18} color="#FFFFFF" />
        </View>
        <View style={styles.copy}>
          <Text style={styles.kicker}>NEW MENRO ADVISORY</Text>
          <Text style={styles.title} numberOfLines={2}>
            {bannerAdvisory.title || 'Official update from MENRO Buug'}
          </Text>
          {bannerAdvisory.affectedArea ? (
            <Text style={styles.area} numberOfLines={1}>
              Area: {bannerAdvisory.affectedArea}
            </Text>
          ) : null}
        </View>
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.viewBtn}
            onPress={() => void markSeenAndClose(true)}
            activeOpacity={0.85}
          >
            <Text style={styles.viewBtnText}>View</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void markSeenAndClose(false)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close" size={18} color={COLORS.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 120,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 8,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1 },
  kicker: {
    fontSize: 10,
    fontFamily: FONTS.extraBold,
    color: COLORS.forest,
    letterSpacing: 0.6,
  },
  title: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginTop: 1,
  },
  area: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  viewBtn: {
    backgroundColor: COLORS.forest,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  viewBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: FONTS.bold,
  },
});
