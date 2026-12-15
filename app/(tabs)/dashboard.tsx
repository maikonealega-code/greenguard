import { Ionicons } from '@expo/vector-icons';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { db } from '../../firebase';

import { COLORS } from '../../constants/colors';
import { FONTS, FONT_SIZE } from '../../constants/typography';

type Report = {
  id: string;
  wasteType: 'General' | 'Mixed' | 'Hazardous' | 'Clinical';
  location?: string;
  status: string;
  deleted?: boolean;
  timestamp: any;
};

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const [reports, setReports] = useState<Report[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'reports'), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: Report[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as any),
        }));
        setReports(items);
        setLoaded(true);
      },
      () => setLoaded(true)
    );
    return unsubscribe;
  }, []);

  const active = reports.filter((r) => r.deleted !== true);

  const totalCount = active.length;
  const generalCount = active.filter((r) => (r.wasteType || 'General') === 'General').length;
  const mixedCount = active.filter((r) => r.wasteType === 'Mixed').length;
  const hazardousCount = active.filter((r) => r.wasteType === 'Hazardous').length;
  const clinicalCount = active.filter((r) => r.wasteType === 'Clinical').length;

  const pendingCount = active.filter((r) => (r.status || 'pending') === 'pending').length;
  const inProgressCount = active.filter((r) => r.status === 'in-progress').length;
  const resolvedCount = active.filter((r) => r.status === 'resolved').length;

  const resolutionRate =
    totalCount > 0 ? ((resolvedCount / totalCount) * 100).toFixed(1) : '0.0';

  const topLocation = (() => {
    const locCounts: Record<string, number> = {};
    for (const r of active) {
      const loc = (r.location || '').trim();
      if (!loc) continue;
      locCounts[loc] = (locCounts[loc] || 0) + 1;
    }
    let top = '';
    let topCount = 0;
    for (const [loc, count] of Object.entries(locCounts)) {
      if (count > topCount) {
        top = loc;
        topCount = count;
      }
    }
    return top || '—';
  })();

  // Calculate percentage widths for 4 waste categories
  const getPercent = (count: number) =>
    totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;

  const maxCategoryCount = Math.max(generalCount, mixedCount, hazardousCount, clinicalCount, 1);
  const pillBars = [
    { label: 'Gen', count: generalCount, color: COLORS.mintBar, active: COLORS.forest },
    { label: 'Mix', count: mixedCount, color: '#D3DCE0', active: '#64748B' },
    { label: 'Haz', count: hazardousCount, color: '#FDE68A', active: COLORS.warning },
    { label: 'Clin', count: clinicalCount, color: '#FECACA', active: COLORS.danger },
  ];

  if (loaded && active.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Ionicons name="bar-chart-outline" size={64} color={COLORS.forest} />
        <Text style={styles.emptyTitle}>No Activity Yet</Text>
        <Text style={styles.emptyText}>
          Submit community reports to see municipal charts and statistics here.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 10 }]}>
        <View style={styles.badgeRow}>
          <View style={styles.battlefieldPill}>
            <Text style={styles.battlefieldPillText}>Community Statistics</Text>
          </View>
          <View style={styles.tagPill}>
            <Text style={styles.tagPillText}>Buug • LGU</Text>
          </View>
        </View>
        <Text style={styles.title}>Municipal Waste Impact</Text>
        <Text style={styles.subtitle}>Clean community operations & resolution record</Text>
      </View>

      <ScrollView
        style={styles.sheetScroll}
        contentContainerStyle={styles.contentSheet}
        showsVerticalScrollIndicator={false}
      >
      {/* 3 Stat Rings Card */}
      <View style={styles.glassPanel}>
        <View style={styles.ringsRow}>
          <View style={styles.ringWrapper}>
            <View style={[styles.circleRing, { borderColor: COLORS.forest, backgroundColor: '#F3F8F4' }]}>
              <Text style={styles.ringValue}>{totalCount}</Text>
            </View>
            <Text style={[styles.ringLabel, { color: COLORS.forest }]}>Reports</Text>
            <Text style={styles.ringSubLabel}>Total Cases</Text>
          </View>

          <View style={styles.ringWrapper}>
            <View style={[styles.circleRing, styles.goldRing, { borderColor: COLORS.mint, backgroundColor: '#F0FBF4' }]}>
              <Text style={[styles.ringValue, { color: COLORS.mint }]}>{resolutionRate}%</Text>
            </View>
            <Text style={[styles.ringLabel, { color: COLORS.mint }]}>Clear Rate</Text>
            <Text style={styles.ringSubLabel}>Resolved</Text>
          </View>

          <View style={styles.ringWrapper}>
            <View style={[styles.circleRing, { borderColor: COLORS.cyan, backgroundColor: '#F0F9FF' }]}>
              <Text style={styles.ringValue}>{resolvedCount}</Text>
            </View>
            <Text style={[styles.ringLabel, { color: COLORS.cyan }]}>Serviced</Text>
            <Text style={styles.ringSubLabel}>Cleaned Up</Text>
          </View>
        </View>

        <View style={styles.statsDivider} />

        <View style={styles.columnsContainer}>
          <View style={styles.statColumn}>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>General / Bio</Text>
              <Text style={styles.statVal}>{generalCount}</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Mixed Waste</Text>
              <Text style={styles.statVal}>{mixedCount}</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Hazardous</Text>
              <Text style={[styles.statVal, { color: COLORS.warning }]}>{hazardousCount}</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Clinical</Text>
              <Text style={[styles.statVal, { color: COLORS.danger }]}>{clinicalCount}</Text>
            </View>
          </View>

          <View style={styles.verticalDivider} />

          <View style={styles.statColumn}>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Pending</Text>
              <Text style={[styles.statVal, { color: COLORS.warning }]}>{pendingCount}</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>In Progress</Text>
              <Text style={[styles.statVal, { color: COLORS.cyan }]}>{inProgressCount}</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Top Area</Text>
              <Text style={[styles.statVal, { maxWidth: 85, textAlign: 'right' }]} numberOfLines={1}>
                {topLocation}
              </Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>LGU Fleet</Text>
              <Text style={[styles.statVal, { color: inProgressCount > 0 ? COLORS.cyan : COLORS.mint }]}>
                {inProgressCount > 0 ? `${inProgressCount} Active` : 'Ready'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Soft-Mint Pill Bar Chart + Breakdown */}
      <View style={styles.pillChartCard}>
        <View style={styles.pillChartHeader}>
          <View>
            <Text style={styles.pillChartTitle}>Reports by Category</Text>
            <Text style={styles.pillChartSub}>{totalCount} total logged</Text>
          </View>
          <View style={styles.pillChartTag}>
            <Text style={styles.pillChartTagText}>All Time</Text>
          </View>
        </View>

        <View style={styles.pillBarsRow}>
          {pillBars.map((bar) => {
            const barHeight = Math.max(Math.round((bar.count / maxCategoryCount) * 76), bar.count > 0 ? 18 : 10);
            return (
              <View key={bar.label} style={styles.pillBarCol}>
                <Text style={styles.pillBarCount}>{bar.count}</Text>
                <View style={styles.pillBarWell}>
                  <View
                    style={[
                      styles.pillBarFill,
                      {
                        height: barHeight,
                        backgroundColor: bar.count > 0 ? bar.color : COLORS.surfaceMuted,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.pillBarLabel}>{bar.label}</Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* Waste Stream Distribution */}
      <Text style={styles.sectionHeader}>Waste Stream Share</Text>

      <View style={styles.distributionCard}>
        <View style={styles.distItem}>
          <View style={styles.distHeader}>
            <View style={styles.distTitleRow}>
              <Ionicons name="leaf-outline" size={15} color={COLORS.mint} />
              <Text style={styles.distName}>General / Biodegradable</Text>
            </View>
            <Text style={[styles.distPercent, { color: COLORS.mint }]}>
              {generalCount} ({getPercent(generalCount)}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${getPercent(generalCount)}%`, backgroundColor: COLORS.mint },
              ]}
            />
          </View>
        </View>

        <View style={styles.distItem}>
          <View style={styles.distHeader}>
            <View style={styles.distTitleRow}>
              <Ionicons name="trash-outline" size={15} color="#64748B" />
              <Text style={styles.distName}>Mixed / Unsegregated</Text>
            </View>
            <Text style={[styles.distPercent, { color: '#64748B' }]}>
              {mixedCount} ({getPercent(mixedCount)}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${getPercent(mixedCount)}%`, backgroundColor: '#64748B' },
              ]}
            />
          </View>
        </View>

        <View style={styles.distItem}>
          <View style={styles.distHeader}>
            <View style={styles.distTitleRow}>
              <Ionicons name="warning-outline" size={15} color={COLORS.warning} />
              <Text style={styles.distName}>Hazardous Waste</Text>
            </View>
            <Text style={[styles.distPercent, { color: COLORS.warning }]}>
              {hazardousCount} ({getPercent(hazardousCount)}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${getPercent(hazardousCount)}%`, backgroundColor: COLORS.warning },
              ]}
            />
          </View>
        </View>

        <View style={styles.distItem}>
          <View style={styles.distHeader}>
            <View style={styles.distTitleRow}>
              <Ionicons name="medkit-outline" size={15} color={COLORS.danger} />
              <Text style={styles.distName}>Clinical & Sharps</Text>
            </View>
            <Text style={[styles.distPercent, { color: COLORS.danger }]}>
              {clinicalCount} ({getPercent(clinicalCount)}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${getPercent(clinicalCount)}%`, backgroundColor: COLORS.danger },
              ]}
            />
          </View>
        </View>
      </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.forest,
  },
  header: {
    backgroundColor: COLORS.forest,
    paddingHorizontal: 20,
    paddingBottom: 30,
  },
  sheetScroll: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -16,
  },
  contentSheet: {
    padding: 18,
    paddingTop: 20,
    paddingBottom: 48,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  battlefieldPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  battlefieldPillText: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
  },
  tagPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
  },
  tagPillText: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.semiBold,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  title: {
    fontSize: FONT_SIZE.xl,
    fontFamily: FONTS.extraBold,
    color: '#FFFFFF',
  },
  subtitle: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 2,
  },
  emptyContainer: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  emptyTitle: {
    fontSize: FONT_SIZE.lg,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginTop: 16,
  },
  emptyText: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  /* Stat Rings Card */
  glassPanel: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
    marginBottom: 14,
  },
  ringsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: 8,
  },
  ringWrapper: {
    alignItems: 'center',
  },
  circleRing: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  goldRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 4.5,
  },
  ringValue: {
    fontSize: 18,
    fontFamily: FONTS.extraBold,
    color: COLORS.text,
  },
  ringLabel: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.2,
  },
  ringSubLabel: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  statsDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 14,
  },
  columnsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statColumn: {
    flex: 1,
    gap: 8,
  },
  verticalDivider: {
    width: 1,
    height: '90%',
    backgroundColor: COLORS.border,
    marginHorizontal: 12,
  },
  statLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statKey: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.semiBold,
    color: COLORS.textSecondary,
  },
  statVal: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.extraBold,
    color: COLORS.text,
  },
  /* Pill Bar Chart Card */
  pillChartCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 18,
  },
  pillChartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  pillChartTitle: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  pillChartSub: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  pillChartTag: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillChartTagText: {
    fontSize: 11.5,
    fontFamily: FONTS.semiBold,
    color: COLORS.textSecondary,
  },
  pillBarsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    paddingTop: 6,
  },
  pillBarCol: {
    alignItems: 'center',
    gap: 6,
  },
  pillBarCount: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  pillBarWell: {
    width: 34,
    height: 80,
    borderRadius: 12,
    backgroundColor: COLORS.bg,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    padding: 2,
  },
  pillBarFill: {
    width: '100%',
    borderRadius: 10,
  },
  pillBarLabel: {
    fontSize: 11.5,
    fontFamily: FONTS.semiBold,
    color: COLORS.textSecondary,
  },
  /* Distribution Progress Bars */
  sectionHeader: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
    marginBottom: 10,
  },
  distributionCard: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 18,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  distItem: {
    gap: 6,
  },
  distHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  distTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  distName: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  distPercent: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.extraBold,
  },
  progressBarTrack: {
    height: 8,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
});
