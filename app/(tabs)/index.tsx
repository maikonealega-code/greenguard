import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TutorialModal from '../../components/TutorialModal';
import {
  cancelCollectionReminders,
  DAY_NAMES,
  DAY_NAMES_SHORT,
  DEFAULT_SCHEDULE,
  getStoredSchedule,
  isReminderEnabled,
  saveStoredSchedule,
  scheduleWeeklyCollectionReminders,
  sendInstantTestNotification,
  TruckSchedule,
} from '../../utils/notifications';
import { db } from '../../firebase';

import { COLORS } from '../../constants/colors';
import { useAppTheme } from '../../constants/theme';
import { FONTS, FONT_SIZE } from '../../constants/typography';

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const [stats, setStats] = useState({ total: 0, pending: 0, resolved: 0 });

  useEffect(() => {
    // Listen to live community pulse stats from Firestore
    const unsub = onSnapshot(collection(db, 'reports'), (snap) => {
      let total = 0;
      let pending = 0;
      let resolved = 0;
      snap.docs.forEach((d) => {
        const data = d.data();
        if (data.deleted === true) return;
        total++;
        if (data.status === 'resolved') resolved++;
        else pending++;
      });
      setStats({
        total,
        pending,
        resolved,
      });
    }, () => {
      // Ignore transient permission-denied when signed out
    });
    return unsub;
  }, []);

  const [reminderActive, setReminderActive] = useState(false);
  const [countdown, setCountdown] = useState('');
  const [schedule, setSchedule] = useState<TruckSchedule>(DEFAULT_SCHEDULE);
  const [scheduleModalVisible, setScheduleModalVisible] = useState(false);
  const [tutorialVisible, setTutorialVisible] = useState(false);
  const [webAlertModal, setWebAlertModal] = useState<{ title: string; body: string } | null>(null);

  const showPlatformAlert = (title: string, body: string) => {
    if (Platform.OS === 'web') {
      setWebAlertModal({ title, body });
    } else {
      Alert.alert(title, body, [{ text: 'OK' }]);
    }
  };

  // Temp state for editing inside modal
  const [tempDay, setTempDay] = useState(DEFAULT_SCHEDULE.day);
  const [tempHour, setTempHour] = useState(DEFAULT_SCHEDULE.hour);
  const [tempMinute, setTempMinute] = useState(DEFAULT_SCHEDULE.minute);
  const [tempPeriod, setTempPeriod] = useState<'AM' | 'PM'>(DEFAULT_SCHEDULE.period);

  // Check reminder status & load saved schedule on mount
  useEffect(() => {
    isReminderEnabled().then(setReminderActive);
    getStoredSchedule().then((s) => {
      setSchedule(s);
      setTempDay(s.day);
      setTempHour(s.hour);
      setTempMinute(s.minute);
      setTempPeriod(s.period);
    });
  }, []);

  // Compute live countdown to scheduled Day & Time
  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date();
      const currentDay = now.getDay();

      let targetHour = schedule.hour;
      if (schedule.period === 'AM') {
        if (targetHour === 12) targetHour = 0;
      } else {
        if (targetHour < 12) targetHour += 12;
      }
      const targetMinute = schedule.minute;

      const daysUntil = (schedule.day - currentDay + 7) % 7;
      const nextTarget = new Date(now);
      nextTarget.setDate(now.getDate() + daysUntil);
      nextTarget.setHours(targetHour, targetMinute, 0, 0);

      // If today but time has already passed, schedule for next week
      if (daysUntil === 0 && now.getTime() >= nextTarget.getTime()) {
        nextTarget.setDate(nextTarget.getDate() + 7);
      }

      const diffMs = nextTarget.getTime() - now.getTime();
      const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

      if (days === 0 && hours === 0 && mins <= 30) {
        setCountdown('Arriving soon');
      } else if (days === 0 && hours === 0) {
        setCountdown(`Today in ${mins} min${mins > 1 ? 's' : ''}`);
      } else if (days === 0) {
        setCountdown(`Today in ${hours} hr${hours > 1 ? 's' : ''} ${mins > 0 ? `${mins}m` : ''}`);
      } else {
        setCountdown(`In ${days} day${days > 1 ? 's' : ''}, ${hours} hr${hours > 1 ? 's' : ''}`);
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 60000);
    return () => clearInterval(interval);
  }, [schedule]);

  const toggleReminder = async (enabled: boolean) => {
    if (enabled) {
      await scheduleWeeklyCollectionReminders();
      setReminderActive(true);
      const minStr = schedule.minute > 0 ? `:${schedule.minute < 10 ? '0' : ''}${schedule.minute}` : ':00';
      showPlatformAlert(
        'Alarms Active',
        `Collection reminder enabled for every ${DAY_NAMES[schedule.day]} at ${schedule.hour}${minStr} ${schedule.period}.`
      );
    } else {
      await cancelCollectionReminders();
      setReminderActive(false);
      showPlatformAlert('Reminders Paused', 'Weekly collection alarms have been disabled.');
    }
  };

  const handleTestNotification = async () => {
    const content = await sendInstantTestNotification(schedule);
    if (Platform.OS === 'web') {
      setWebAlertModal(content);
    }
  };

  const openScheduleModal = () => {
    setTempDay(schedule.day);
    setTempHour(schedule.hour);
    setTempMinute(schedule.minute);
    setTempPeriod(schedule.period);
    setScheduleModalVisible(true);
  };

  const handleSaveSchedule = async () => {
    const newSched: TruckSchedule = {
      day: tempDay,
      hour: tempHour,
      minute: tempMinute,
      period: tempPeriod,
    };
    await saveStoredSchedule(newSched);
    setSchedule(newSched);
    setScheduleModalVisible(false);
    const minStr = newSched.minute > 0 ? `:${newSched.minute < 10 ? '0' : ''}${newSched.minute}` : ':00';
    showPlatformAlert(
      'Schedule Saved',
      `Your collection alarm is now set to every ${DAY_NAMES[newSched.day]} at ${newSched.hour}${minStr} ${newSched.period}.`
    );
  };

  const getGreeting = () => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Maayong Buntag, Buug';
    if (hr < 18) return 'Maayong Adlaw, Buug';
    return 'Maayong Gabii, Buug';
  };

  const resolutionRate =
    stats.total > 0 ? Math.round((stats.resolved / stats.total) * 100) : 0;

  const minFormatted = schedule.minute > 0 ? `:${schedule.minute < 10 ? '0' : ''}${schedule.minute}` : ':00';

  return (
    <View style={styles.screenRoot}>
      {/* Compact Pinned Top Bar (keeps status bar icons crisp white on scroll) */}
      <View style={[styles.topNavBar, { paddingTop: Math.max(insets.top, 12) + 8 }]}>
        <View style={styles.brandRow}>
          <View style={styles.brandEmblem}>
            <Image
              source={require('../../assets/images/menro-buug-seal.jpeg')}
              style={styles.brandSeal}
              resizeMode="cover"
            />
          </View>
          <View>
            <Text style={styles.brandTitle}>GreenGuard</Text>
            <Text style={styles.brandSub}>Buug MENRO</Text>
          </View>
        </View>

        <View style={styles.topActions}>
          <TouchableOpacity
            style={styles.circleIconBtn}
            onPress={() => router.push('/announcements')}
            activeOpacity={0.8}
            accessibilityLabel="Public Advisories"
          >
            <Ionicons name="notifications-outline" size={19} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.guidePillBtn}
            onPress={() => setTutorialVisible(true)}
            activeOpacity={0.85}
            accessibilityLabel="How to use GreenGuard tutorial"
          >
            <Ionicons name="book-outline" size={15} color={COLORS.forest} />
            <Text style={styles.guidePillText}>Guide</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Warm Editorial Greeting Banner */}
        <View style={styles.heroBanner}>
          <View style={styles.decorCircleLarge} />
          <View style={styles.decorCircleSmall} />
          <Text style={styles.greetingText} numberOfLines={1}>
            {getGreeting()}
          </Text>
          <Text style={styles.heroLead}>
            Keeping our barangays clean starts with one report.
          </Text>
        </View>

        {/* Curved Off-White Content Sheet */}
        <View style={[styles.contentSheet, { backgroundColor: colors.bg }]}>
          {/* 1. Primary Action Banner (Handcrafted Civic CTA) */}
          <TouchableOpacity
            style={styles.reportBanner}
            activeOpacity={0.9}
            onPress={() => router.push('/report')}
          >
            <View style={styles.reportDecorArc} />
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.reportEyebrow}>Citizen Action</Text>
              <Text style={styles.reportHeading}>Report a waste spot</Text>
              <Text style={styles.reportDesc}>
                Take a photo, pin your purok, and send straight to MENRO.
              </Text>
            </View>
            <View style={styles.reportActionBtn}>
              <Ionicons name="camera" size={20} color={COLORS.forest} />
              <Text style={styles.reportActionLabel}>Snap</Text>
            </View>
          </TouchableOpacity>

          {/* 2. Buug Cleanup Pulse (Visual Progress Strip) */}
          <View style={styles.pulseCard}>
            <View style={styles.pulseHeaderRow}>
              <Text style={styles.pulseHeading}>Buug Cleanup Pulse</Text>
              <View style={styles.liveTag}>
                <View style={styles.liveDot} />
                <Text style={styles.liveTagText}>Live</Text>
              </View>
            </View>

            <View style={styles.pulseStatsRow}>
              <View style={styles.pulseStatBlock}>
                <Text style={styles.pulseNumber}>{stats.total}</Text>
                <Text style={styles.pulseCaption}>Filed</Text>
              </View>
              <View style={styles.pulseDivider} />
              <View style={styles.pulseStatBlock}>
                <Text style={[styles.pulseNumber, { color: COLORS.mint }]}>{stats.resolved}</Text>
                <Text style={styles.pulseCaption}>Cleaned</Text>
              </View>
              <View style={styles.pulseDivider} />
              <View style={styles.pulseStatBlock}>
                <Text style={[styles.pulseNumber, { color: COLORS.forest }]}>{resolutionRate}%</Text>
                <Text style={styles.pulseCaption}>Clear Rate</Text>
              </View>
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.max(resolutionRate, stats.total > 0 ? 6 : 0)}%` },
                ]}
              />
            </View>
          </View>

          {/* 3. Collection Day Pass (Calendar Stub Design) */}
          <View style={styles.scheduleCard}>
            <View style={styles.scheduleTopRow}>
              {/* Calendar Day Stub */}
              <View style={styles.dayStub}>
                <View style={styles.dayStubHeader}>
                  <Text style={styles.dayStubMonth}>PICKUP</Text>
                </View>
                <View style={styles.dayStubBody}>
                  <Text style={styles.dayStubDay}>
                    {DAY_NAMES_SHORT[schedule.day].toUpperCase()}
                  </Text>
                  <Text style={styles.dayStubTime}>
                    {schedule.hour}{minFormatted} {schedule.period}
                  </Text>
                </View>
              </View>

              <View style={{ flex: 1, marginLeft: 14 }}>
                <View style={styles.scheduleTitleRow}>
                  <Text style={styles.scheduleLabel}>Truck Schedule</Text>
                  <View style={styles.switchWrap}>
                    <Text style={styles.switchStatus}>
                      {reminderActive ? 'On' : 'Off'}
                    </Text>
                    <Switch
                      value={reminderActive}
                      onValueChange={toggleReminder}
                      trackColor={{ false: '#CBD5CE', true: COLORS.forest }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                </View>
                <Text style={styles.scheduleDayFull} numberOfLines={1}>
                  Every {DAY_NAMES[schedule.day]}
                </Text>
                <Text style={styles.scheduleCountdown} numberOfLines={1}>
                  Next: <Text style={styles.countdownHighlight}>{countdown}</Text>
                </Text>
              </View>
            </View>

            <View style={styles.scheduleActionsRow}>
              <TouchableOpacity
                style={styles.subtleActionLink}
                onPress={openScheduleModal}
                activeOpacity={0.7}
              >
                <Ionicons name="calendar-outline" size={15} color={COLORS.forest} />
                <Text style={styles.subtleActionText}>Change day</Text>
              </TouchableOpacity>

              <View style={styles.actionDot} />

              <TouchableOpacity
                style={styles.subtleActionLink}
                onPress={handleTestNotification}
                activeOpacity={0.7}
              >
                <Ionicons name="notifications-outline" size={15} color={COLORS.forest} />
                <Text style={styles.subtleActionText}>Preview alert</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 4. Two Equal-Height Quick Navigation Cards */}
          <View style={styles.grid}>
            <TouchableOpacity
              style={styles.gridCard}
              activeOpacity={0.85}
              onPress={() => router.push('/my-reports')}
            >
              <View>
                <View style={[styles.gridIconCircle, { backgroundColor: COLORS.forestSoft }]}>
                  <Ionicons name="document-text-outline" size={21} color={COLORS.forest} />
                </View>
                <Text style={styles.gridTitle}>My Reports</Text>
                <Text style={styles.gridSubtitle}>Follow cleanup updates</Text>
              </View>
              <View style={styles.cardFooterLink}>
                <Text style={styles.cardFooterText}>Track</Text>
                <Ionicons name="arrow-forward" size={14} color={COLORS.forest} />
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.gridCard}
              activeOpacity={0.85}
              onPress={() => router.push('/dashboard')}
            >
              <View>
                <View style={[styles.gridIconCircle, { backgroundColor: '#E6F6EC' }]}>
                  <Ionicons name="bar-chart-outline" size={21} color={COLORS.mint} />
                </View>
                <Text style={styles.gridTitle}>Buug Stats</Text>
                <Text style={styles.gridSubtitle}>Waste trends & clear rate</Text>
              </View>
              <View style={styles.cardFooterLink}>
                <Text style={[styles.cardFooterText, { color: COLORS.mint }]}>View</Text>
                <Ionicons name="arrow-forward" size={14} color={COLORS.mint} />
              </View>
            </TouchableOpacity>
          </View>

          {/* 5. Municipal Hotlines Directory */}
          <View style={styles.directoryCard}>
            <Text style={styles.directoryHeading}>Direct Hotlines</Text>

            <TouchableOpacity
              style={styles.contactRow}
              activeOpacity={0.75}
              onPress={() => Linking.openURL('tel:09171234567')}
            >
              <View style={[styles.contactIconWrap, { backgroundColor: '#E6F6EC' }]}>
                <Ionicons name="call-outline" size={18} color={COLORS.mint} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.contactName}>MENRO Operations Desk</Text>
                <Text style={styles.contactRole}>Collection routes & waste concerns</Text>
              </View>
              <View style={styles.callBadge}>
                <Text style={styles.callBadgeText}>Call</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.directoryDivider} />

            <TouchableOpacity
              style={styles.contactRow}
              activeOpacity={0.75}
              onPress={() => Linking.openURL('tel:911')}
            >
              <View style={[styles.contactIconWrap, { backgroundColor: '#FEE2E2' }]}>
                <Ionicons name="flame-outline" size={18} color={COLORS.danger} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.contactName}>BFP Buug Emergency</Text>
                <Text style={styles.contactRole}>Open burning & hazard fires</Text>
              </View>
              <View style={[styles.callBadge, { backgroundColor: '#FEE2E2' }]}>
                <Text style={[styles.callBadgeText, { color: COLORS.danger }]}>911</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Civic Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>
              MENRO • Municipality of Buug, Zamboanga Sibugay
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* ⏰ CHANGE SCHEDULE MODAL */}
      <Modal
        visible={scheduleModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setScheduleModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={styles.modalIconWrap}>
                  <Ionicons name="time" size={20} color={COLORS.forest} />
                </View>
                <Text style={styles.modalTitle}>Set Truck Schedule</Text>
              </View>
              <TouchableOpacity
                onPress={() => setScheduleModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSectionLabel}>1. SELECT DAY OF THE WEEK</Text>
            <View style={styles.daySelectorRow}>
              {[
                { name: 'Mon', day: 1 },
                { name: 'Tue', day: 2 },
                { name: 'Wed', day: 3 },
                { name: 'Thu', day: 4 },
                { name: 'Fri', day: 5 },
                { name: 'Sat', day: 6 },
                { name: 'Sun', day: 0 },
              ].map((item) => {
                const selected = tempDay === item.day;
                return (
                  <TouchableOpacity
                    key={item.day}
                    style={[styles.dayChip, selected && styles.dayChipActive]}
                    onPress={() => setTempDay(item.day)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.dayChipText, selected && styles.dayChipTextActive]}>
                      {item.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.modalSectionLabel}>2. SELECT HOUR (1-12)</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hourScrollContent}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => {
                const selected = tempHour === h;
                return (
                  <TouchableOpacity
                    key={h}
                    style={[styles.numChip, selected && styles.numChipActive]}
                    onPress={() => setTempHour(h)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.numChipText, selected && styles.numChipTextActive]}>
                      {h}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.timeRowBottom}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalSectionLabel}>3. MINUTE</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {[0, 15, 30, 45].map((m) => {
                    const selected = tempMinute === m;
                    return (
                      <TouchableOpacity
                        key={m}
                        style={[styles.minChip, selected && styles.minChipActive]}
                        onPress={() => setTempMinute(m)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.minChipText, selected && styles.minChipTextActive]}>
                          :{m < 10 ? '0' : ''}{m}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={{ marginLeft: 16 }}>
                <Text style={styles.modalSectionLabel}>PERIOD</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {(['AM', 'PM'] as const).map((p) => {
                    const selected = tempPeriod === p;
                    return (
                      <TouchableOpacity
                        key={p}
                        style={[styles.periodChip, selected && styles.periodChipActive]}
                        onPress={() => setTempPeriod(p)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.periodChipText, selected && styles.periodChipTextActive]}>
                          {p}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={styles.previewBox}>
              <Text style={styles.previewLabel}>SCHEDULE PREVIEW</Text>
              <Text style={styles.previewText}>
                Every <Text style={{ color: COLORS.forest, fontFamily: FONTS.extraBold }}>{DAY_NAMES[tempDay]}</Text> at{' '}
                <Text style={{ color: COLORS.mint, fontFamily: FONTS.extraBold }}>
                  {tempHour}:{tempMinute < 10 ? '0' : ''}{tempMinute} {tempPeriod}
                </Text>
              </Text>
            </View>

            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setScheduleModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleSaveSchedule}
                activeOpacity={0.8}
              >
                <Ionicons name="checkmark-circle" size={17} color="#FFFFFF" />
                <Text style={styles.modalSaveText}>Save Schedule</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 🔔 Laptop/Web Alert & Test Notification Modal */}
      <Modal
        visible={!!webAlertModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setWebAlertModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <View style={styles.modalIconWrap}>
                  <Ionicons name="notifications" size={20} color={COLORS.forest} />
                </View>
                <Text style={styles.modalTitle} numberOfLines={2}>
                  {webAlertModal?.title}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setWebAlertModal(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.previewText, { lineHeight: 20, marginBottom: 18 }]}>
              {webAlertModal?.body}
            </Text>
            <TouchableOpacity
              style={[styles.modalSaveBtn, { flex: undefined, width: '100%' }]}
              onPress={() => setWebAlertModal(null)}
              activeOpacity={0.8}
            >
              <Text style={styles.modalSaveText}>OK, Got It</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 📖 First-Launch & On-Demand App Tutorial */}
      <TutorialModal
        visible={tutorialVisible}
        onClose={() => setTutorialVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  topNavBar: {
    backgroundColor: COLORS.forest,
    paddingHorizontal: 20,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandEmblem: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandSeal: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  brandTitle: {
    fontSize: 17,
    fontFamily: FONTS.extraBold,
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  brandSub: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    color: 'rgba(255, 255, 255, 0.78)',
    marginTop: -2,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  circleIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guidePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
  },
  guidePillText: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: COLORS.forest,
  },
  scrollView: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scrollContent: {
    paddingBottom: 32,
  },
  heroBanner: {
    backgroundColor: COLORS.forest,
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 36,
    overflow: 'hidden',
  },
  decorCircleLarge: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    right: -40,
    top: -60,
  },
  decorCircleSmall: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    right: 60,
    bottom: -30,
  },
  greetingText: {
    fontSize: 22,
    fontFamily: FONTS.extraBold,
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  heroLead: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    color: 'rgba(255, 255, 255, 0.84)',
    marginTop: 3,
  },
  contentSheet: {
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -22,
    paddingTop: 20,
    paddingHorizontal: 18,
  },
  /* 1. Handcrafted Report Banner */
  reportBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.forestDark,
    borderRadius: 20,
    padding: 18,
    marginBottom: 14,
    overflow: 'hidden',
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 4,
  },
  reportDecorArc: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    left: -45,
    bottom: -55,
  },
  reportEyebrow: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: COLORS.mintBar,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  reportHeading: {
    fontSize: 18,
    fontFamily: FONTS.extraBold,
    color: '#FFFFFF',
    marginTop: 2,
    letterSpacing: -0.2,
  },
  reportDesc: {
    fontSize: 12.5,
    fontFamily: FONTS.regular,
    color: 'rgba(255, 255, 255, 0.82)',
    marginTop: 3,
    lineHeight: 18,
  },
  reportActionBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 68,
  },
  reportActionLabel: {
    fontSize: 11.5,
    fontFamily: FONTS.extraBold,
    color: COLORS.forest,
  },
  /* 2. Buug Cleanup Pulse Card */
  pulseCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 20,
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
  pulseHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  pulseHeading: {
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  liveTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.mint,
  },
  liveTagText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: COLORS.forest,
  },
  pulseStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  pulseStatBlock: {
    flex: 1,
    alignItems: 'center',
  },
  pulseNumber: {
    fontSize: 20,
    fontFamily: FONTS.extraBold,
    color: COLORS.text,
  },
  pulseCaption: {
    fontSize: 11.5,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  pulseDivider: {
    width: 1,
    height: 24,
    backgroundColor: COLORS.border,
  },
  progressTrack: {
    height: 7,
    backgroundColor: COLORS.forestSoft,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.forest,
    borderRadius: 4,
  },
  /* 3. Collection Day Pass (Calendar Stub) */
  scheduleCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 20,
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
  scheduleTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dayStub: {
    width: 72,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    backgroundColor: COLORS.forestSoft,
  },
  dayStubHeader: {
    backgroundColor: COLORS.forest,
    paddingVertical: 3,
    alignItems: 'center',
  },
  dayStubMonth: {
    fontSize: 9.5,
    fontFamily: FONTS.extraBold,
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  dayStubBody: {
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  dayStubDay: {
    fontSize: 17,
    fontFamily: FONTS.extraBold,
    color: COLORS.forest,
    lineHeight: 20,
  },
  dayStubTime: {
    fontSize: 10.5,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  scheduleTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scheduleLabel: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: COLORS.textSecondary,
  },
  switchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  switchStatus: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
  },
  scheduleDayFull: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
    color: COLORS.text,
    marginTop: 2,
  },
  scheduleCountdown: {
    fontSize: 12.5,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  countdownHighlight: {
    color: COLORS.forest,
    fontFamily: FONTS.bold,
  },
  scheduleActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 12,
  },
  subtleActionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  subtleActionText: {
    fontSize: 12.5,
    fontFamily: FONTS.bold,
    color: COLORS.forest,
  },
  actionDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: COLORS.borderStrong,
  },
  /* 4. Equal-Height Quick Grid */
  grid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  gridCard: {
    flex: 1,
    backgroundColor: COLORS.cardBg,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'space-between',
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  gridIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  gridTitle: {
    fontSize: FONT_SIZE.base,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  gridSubtitle: {
    fontSize: 12.5,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 17,
  },
  cardFooterLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 14,
  },
  cardFooterText: {
    fontSize: 12.5,
    fontFamily: FONTS.bold,
    color: COLORS.forest,
  },
  /* 5. Grouped Hotlines Directory */
  directoryCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  directoryHeading: {
    fontSize: 13.5,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 10,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  directoryDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginLeft: 50,
    marginVertical: 2,
  },
  contactIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactName: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  contactRole: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  callBadge: {
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
  },
  callBadgeText: {
    fontSize: 11.5,
    fontFamily: FONTS.bold,
    color: COLORS.forest,
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  footerText: {
    fontSize: 11.5,
    fontFamily: FONTS.medium,
    color: COLORS.muted,
    textAlign: 'center',
  },
  /* ⏰ Modal Styles */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 36, 25, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: COLORS.cardBg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 36,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  modalIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.forestSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: FONT_SIZE.md,
    fontFamily: FONTS.extraBold,
    color: COLORS.text,
  },
  modalSectionLabel: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.extraBold,
    color: COLORS.forest,
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  daySelectorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  dayChip: {
    flex: 1,
    marginHorizontal: 2,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dayChipActive: {
    backgroundColor: COLORS.forest,
    borderColor: COLORS.forest,
  },
  dayChipText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
  },
  dayChipTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.extraBold,
  },
  hourScrollContent: {
    gap: 6,
    paddingBottom: 16,
  },
  numChip: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  numChipActive: {
    backgroundColor: COLORS.forest,
    borderColor: COLORS.forest,
  },
  numChipText: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  numChipTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.extraBold,
  },
  timeRowBottom: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  minChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  minChipActive: {
    backgroundColor: COLORS.forest,
    borderColor: COLORS.forest,
  },
  minChipText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  minChipTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.extraBold,
  },
  periodChip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  periodChipActive: {
    backgroundColor: COLORS.forest,
    borderColor: COLORS.forest,
  },
  periodChipText: {
    fontSize: 12,
    fontFamily: FONTS.extraBold,
    color: COLORS.text,
  },
  periodChipTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.extraBold,
  },
  previewBox: {
    backgroundColor: COLORS.forestSoft,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
  },
  previewLabel: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.extraBold,
    color: COLORS.textSecondary,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  previewText: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.semiBold,
    color: COLORS.text,
  },
  modalActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
  },
  modalSaveBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: COLORS.forest,
  },
  modalSaveText: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.extraBold,
    color: '#FFFFFF',
  },
});
