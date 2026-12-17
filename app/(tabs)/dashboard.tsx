import { Ionicons } from '@expo/vector-icons';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { db, subscribeAuthState } from '../../firebase';

import { COLORS } from '../../constants/colors';
import { useAppTheme } from '../../constants/theme';
import { FONTS, FONT_SIZE } from '../../constants/typography';

type WasteCategory =
  | 'General'
  | 'Mixed'
  | 'Hazardous'
  | 'Clinical'
  | 'ResidualPotential'
  | 'ResidualDisposal'
  | 'NonBiodegradable'
  | 'Special'
  | 'Recycle';

const WASTE_TYPE_LABELS: Record<WasteCategory, string> = {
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

const ORIGIN_LABELS: Record<string, string> = {
  streets: 'Streets',
  clinic: 'Clinic (Clinical Waste)',
  junkyard: 'Junkyard',
  roads: 'Roads',
  markets: 'Markets',
  other: 'Other',
};

// Official LGU Buug MENRO 10-Year Ecological Solid Waste Management WACS Baseline
const MENRO_WACS_TOTAL_KG = '14,914.24 kg/day';
const MENRO_WACS_COMPOSITION = [
  { label: 'Biodegradable', kg: '7,382.55 kg', pct: 49.5, color: COLORS.mint },
  { label: 'Recyclable', kg: '4,235.84 kg', pct: 28.4, color: COLORS.cyan },
  { label: 'Residual (Diversion Potential)', kg: '2,771.07 kg', pct: 18.58, color: '#0EA5E9' },
  { label: 'Residual (For Disposal)', kg: '298.28 kg', pct: 2.0, color: '#64748B' },
  { label: 'Special Waste', kg: '228.70 kg', pct: 1.52, color: '#EC4899' },
] as const;

const MENRO_WACS_SECTORS = [
  { label: 'Residential', kg: '9,343.06 kg/day', pct: '62.64%' },
  { label: 'Commercial', kg: '3,353.00 kg/day', pct: '22.48%' },
  { label: 'Institutional', kg: '1,842.06 kg/day', pct: '12.35%' },
  { label: 'Industrial', kg: '377.36 kg/day', pct: '2.53%' },
] as const;

type Report = {
  id: string;
  wasteType: WasteCategory;
  reporterName?: string | null;
  location?: string;
  status: string;
  deleted?: boolean;
  timestamp: any;
  estimatedKilo?: number | null;
  wasteOrigin?: string | null;
  wasteOriginOther?: string | null;
};

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const [reports, setReports] = useState<Report[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let unsubSnapshot: (() => void) | null = null;

    // Wait for auth before querying — an unauthenticated list query is denied
    // by Firestore rules and would leave the dashboard blank.
    const unsubAuth = subscribeAuthState((user) => {
      if (unsubSnapshot) {
        unsubSnapshot();
        unsubSnapshot = null;
      }
      if (!user) {
        setReports([]);
        setLoaded(true);
        return;
      }
      const q = query(collection(db, 'reports'), orderBy('timestamp', 'desc'));
      unsubSnapshot = onSnapshot(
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
    });
    return () => {
      unsubSnapshot?.();
      unsubAuth();
    };
  }, []);

  const active = reports.filter((r) => r.deleted !== true);

  const totalCount = active.length;
  const generalCount = active.filter((r) => (r.wasteType || 'General') === 'General').length;
  const mixedCount = active.filter((r) => r.wasteType === 'Mixed').length;
  const hazardousCount = active.filter((r) => r.wasteType === 'Hazardous').length;
  const clinicalCount = active.filter((r) => r.wasteType === 'Clinical').length;
  const residualPotentialCount = active.filter((r) => r.wasteType === 'ResidualPotential').length;
  const residualDisposalCount = active.filter((r) => r.wasteType === 'ResidualDisposal').length;
  const nonBiodegradableCount = active.filter((r) => r.wasteType === 'NonBiodegradable').length;
  const specialCount = active.filter((r) => r.wasteType === 'Special').length;
  const recycleCount = active.filter((r) => r.wasteType === 'Recycle').length;

  const pendingCount = active.filter((r) => (r.status || 'pending') === 'pending').length;
  const inProgressCount = active.filter((r) => r.status === 'in-progress').length;
  const resolvedCount = active.filter((r) => r.status === 'resolved').length;

  const resolutionRate =
    totalCount > 0 ? ((resolvedCount / totalCount) * 100).toFixed(1) : '0.0';

  // Estimated kilo calculations
  const totalEstimatedKilo = active.reduce((sum, r) => sum + (r.estimatedKilo || 0), 0);
  const avgEstimatedKilo = totalCount > 0 ? (totalEstimatedKilo / totalCount).toFixed(1) : '0.0';

  // Waste origin breakdown
  const wasteOriginCounts: Record<string, number> = {};
  for (const r of active) {
    const origin = r.wasteOriginOther && r.wasteOrigin === 'other' ? r.wasteOriginOther : r.wasteOrigin;
    if (origin) {
      wasteOriginCounts[origin] = (wasteOriginCounts[origin] || 0) + 1;
    }
  }
  const topWasteOrigin = Object.entries(wasteOriginCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

  const getOriginLabel = (r: Report) => {
    if (!r.wasteOrigin) return 'Not specified';
    if (r.wasteOrigin === 'other') {
      return r.wasteOriginOther ? `Other: ${r.wasteOriginOther}` : 'Other';
    }
    return ORIGIN_LABELS[r.wasteOrigin] || r.wasteOrigin;
  };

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

  // Calculate percentage widths for 9 waste categories
  const getPercent = (count: number) =>
    totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;

  const maxCategoryCount = Math.max(
    generalCount,
    mixedCount,
    hazardousCount,
    clinicalCount,
    residualPotentialCount,
    residualDisposalCount,
    nonBiodegradableCount,
    specialCount,
    recycleCount,
    1
  );
  const pillBars = [
    { label: 'Gen', count: generalCount, color: COLORS.mintBar, active: COLORS.forest },
    { label: 'Mix', count: mixedCount, color: '#D3DCE0', active: '#64748B' },
    { label: 'Haz', count: hazardousCount, color: '#FDE68A', active: COLORS.warning },
    { label: 'Clin', count: clinicalCount, color: '#FECACA', active: COLORS.danger },
    { label: 'ResPot', count: residualPotentialCount, color: '#A5F3FC', active: '#06B6D4' },
    { label: 'ResDisp', count: residualDisposalCount, color: '#FDE68A', active: '#F59E0B' },
    { label: 'NonBio', count: nonBiodegradableCount, color: '#E5E7EB', active: '#9CA3AF' },
    { label: 'Special', count: specialCount, color: '#FCE7F3', active: '#EC4899' },
    { label: 'Recycle', count: recycleCount, color: '#DCFCE7', active: '#22C55E' },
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
        style={[styles.sheetScroll, { backgroundColor: colors.bg }]}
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
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Residual Potential</Text>
              <Text style={styles.statVal}>{residualPotentialCount}</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Residual Disposal</Text>
              <Text style={styles.statVal}>{residualDisposalCount}</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Non-Biodegradable</Text>
              <Text style={styles.statVal}>{nonBiodegradableCount}</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Special Waste</Text>
              <Text style={styles.statVal}>{specialCount}</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Recycle</Text>
              <Text style={styles.statVal}>{recycleCount}</Text>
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
              <Text style={styles.statKey}>Total Est. Kilo</Text>
              <Text style={styles.statVal}>{totalEstimatedKilo.toFixed(1)} kg</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Avg Est. Kilo</Text>
              <Text style={styles.statVal}>{avgEstimatedKilo} kg</Text>
            </View>
            <View style={styles.statLine}>
              <Text style={styles.statKey}>Top Origin</Text>
              <Text style={[styles.statVal, { maxWidth: 85, textAlign: 'right' }]} numberOfLines={1}>
                {topWasteOrigin}
              </Text>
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

        <View style={styles.distItem}>
          <View style={styles.distHeader}>
            <View style={styles.distTitleRow}>
              <Ionicons name="refresh-outline" size={15} color="#06B6D4" />
              <Text style={styles.distName}>Residual Potential</Text>
            </View>
            <Text style={[styles.distPercent, { color: '#06B6D4' }]}>
              {residualPotentialCount} ({getPercent(residualPotentialCount)}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${getPercent(residualPotentialCount)}%`, backgroundColor: '#06B6D4' },
              ]}
            />
          </View>
        </View>

        <View style={styles.distItem}>
          <View style={styles.distHeader}>
            <View style={styles.distTitleRow}>
              <Ionicons name="trash-outline" size={15} color="#F59E0B" />
              <Text style={styles.distName}>Residual Disposal</Text>
            </View>
            <Text style={[styles.distPercent, { color: '#F59E0B' }]}>
              {residualDisposalCount} ({getPercent(residualDisposalCount)}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${getPercent(residualDisposalCount)}%`, backgroundColor: '#F59E0B' },
              ]}
            />
          </View>
        </View>

        <View style={styles.distItem}>
          <View style={styles.distHeader}>
            <View style={styles.distTitleRow}>
              <Ionicons name="remove-circle-outline" size={15} color="#9CA3AF" />
              <Text style={styles.distName}>Non-Biodegradable</Text>
            </View>
            <Text style={[styles.distPercent, { color: '#9CA3AF' }]}>
              {nonBiodegradableCount} ({getPercent(nonBiodegradableCount)}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${getPercent(nonBiodegradableCount)}%`, backgroundColor: '#9CA3AF' },
              ]}
            />
          </View>
        </View>

        <View style={styles.distItem}>
          <View style={styles.distHeader}>
            <View style={styles.distTitleRow}>
              <Ionicons name="alert-circle-outline" size={15} color="#EC4899" />
              <Text style={styles.distName}>Special Waste</Text>
            </View>
            <Text style={[styles.distPercent, { color: '#EC4899' }]}>
              {specialCount} ({getPercent(specialCount)}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${getPercent(specialCount)}%`, backgroundColor: '#EC4899' },
              ]}
            />
          </View>
        </View>

        <View style={styles.distItem}>
          <View style={styles.distHeader}>
            <View style={styles.distTitleRow}>
              <Ionicons name="refresh-outline" size={15} color="#22C55E" />
              <Text style={styles.distName}>Recycle</Text>
            </View>
            <Text style={[styles.distPercent, { color: '#22C55E' }]}>
              {recycleCount} ({getPercent(recycleCount)}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${getPercent(recycleCount)}%`, backgroundColor: '#22C55E' },
              ]}
            />
          </View>
        </View>

        {/* Waste Origin Distribution */}
        <Text style={styles.sectionHeader}>Waste Origin Share</Text>

        <View style={styles.distributionCard}>
          {Object.entries(wasteOriginCounts).map(([origin, count]) => (
            <View key={origin} style={styles.distItem}>
              <View style={styles.distHeader}>
                <View style={styles.distTitleRow}>
                  <Ionicons name="location-outline" size={15} color={COLORS.cyan} />
                  <Text style={styles.distName}>{origin}</Text>
                </View>
                <Text style={[styles.distPercent, { color: COLORS.cyan }]}>
                  {count} ({getPercent(count)}%)
                </Text>
              </View>
              <View style={styles.progressBarTrack}>
                <View
                  style={[
                    styles.progressBarFill,
                    { width: `${getPercent(count)}%`, backgroundColor: COLORS.cyan },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      </View>

        {/* Official Buug MENRO WACS Baseline (Chapter 4 / Figure 13 / Table 20) */}
        <Text style={styles.sectionHeader}>Buug MENRO WACS Baseline</Text>
        <View style={styles.distributionCard}>
          <View style={styles.wacsBanner}>
            <View style={styles.wacsBannerTop}>
              <View style={styles.wacsBadge}>
                <Ionicons name="document-text-outline" size={14} color={COLORS.forest} />
                <Text style={styles.wacsBadgeText}>LGU BUUG 10-YEAR ESWM PLAN</Text>
              </View>
              <Text style={styles.wacsTotal}>{MENRO_WACS_TOTAL_KG}</Text>
            </View>
            <Text style={styles.wacsSub}>
              Municipal waste generation (~14.91 tons/day) • Eco-Park Disposal: Bag-ong Borbon
            </Text>
          </View>

          {MENRO_WACS_COMPOSITION.map((item) => (
            <View key={item.label} style={styles.distItem}>
              <View style={styles.distHeader}>
                <Text style={styles.distName}>{item.label}</Text>
                <Text style={[styles.distPercent, { color: item.color }]}>
                  {item.kg} ({item.pct.toFixed(2)}%)
                </Text>
              </View>
              <View style={styles.progressBarTrack}>
                <View
                  style={[
                    styles.progressBarFill,
                    { width: `${item.pct}%`, backgroundColor: item.color },
                  ]}
                />
              </View>
            </View>
          ))}

          <View style={styles.wacsSectorGrid}>
            {MENRO_WACS_SECTORS.map((sec) => (
              <View key={sec.label} style={styles.wacsSectorPill}>
                <Text style={styles.wacsSectorPct}>{sec.pct}</Text>
                <Text style={styles.wacsSectorName}>{sec.label}</Text>
                <Text style={styles.wacsSectorKg}>{sec.kg}</Text>
              </View>
            ))}
          </View>
        </View>

      {/* Per-Report Breakdown */}
      <Text style={styles.sectionHeader}>Reports Breakdown</Text>
      <View style={styles.distributionCard}>
        {active.map((r) => {
          const kilo = typeof r.estimatedKilo === 'number' ? `${r.estimatedKilo} kg` : '—';
          const reporter = (r.reporterName || 'Anonymous').trim() || 'Anonymous';
          const wasteLabel = WASTE_TYPE_LABELS[r.wasteType] || r.wasteType || 'Unspecified';
          return (
            <View key={r.id} style={styles.reportItem}>
              <View style={styles.reportTopRow}>
                <View style={styles.reporterRow}>
                  <Ionicons name="person-circle-outline" size={16} color={COLORS.textSecondary} />
                  <Text style={styles.reporterName} numberOfLines={1}>
                    {reporter}
                  </Text>
                </View>
                <Text style={styles.reportKilo}>{kilo}</Text>
              </View>
              <View style={styles.reportDetailRow}>
                <Ionicons name="trash-outline" size={13} color={COLORS.textSecondary} />
                <Text style={styles.reportDetailText} numberOfLines={1}>
                  {wasteLabel}
                </Text>
              </View>
              <View style={styles.reportDetailRow}>
                <Ionicons name="location-outline" size={13} color={COLORS.textSecondary} />
                <Text style={styles.reportDetailText} numberOfLines={1}>
                  {r.location || 'No location'}
                </Text>
              </View>
              <View style={styles.reportDetailRow}>
                <Ionicons name="navigate-outline" size={13} color={COLORS.textSecondary} />
                <Text style={styles.reportDetailText} numberOfLines={1}>
                  Origin: {getOriginLabel(r)}
                </Text>
              </View>
            </View>
          );
        })}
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
  reportItem: {
    gap: 5,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  reportTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reporterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    marginRight: 8,
  },
  reporterName: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.extraBold,
    color: COLORS.text,
    flex: 1,
  },
  reportKilo: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.bold,
    color: COLORS.forest,
  },
  reportDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 21,
  },
  reportDetailText: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    flex: 1,
  },
  wacsBanner: {
    backgroundColor: COLORS.forestSoft,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.forestBorder,
    gap: 4,
  },
  wacsBannerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  wacsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  wacsBadgeText: {
    fontSize: 10,
    fontFamily: FONTS.extraBold,
    color: COLORS.forest,
    letterSpacing: 0.6,
  },
  wacsTotal: {
    fontSize: FONT_SIZE.sm,
    fontFamily: FONTS.extraBold,
    color: COLORS.forest,
  },
  wacsSub: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
  },
  wacsSectorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  wacsSectorPill: {
    width: '48%',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  wacsSectorPct: {
    fontSize: FONT_SIZE.base,
    fontFamily: FONTS.extraBold,
    color: COLORS.forest,
  },
  wacsSectorName: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  wacsSectorKg: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
});
