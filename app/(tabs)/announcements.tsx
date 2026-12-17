import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import { db } from '../../firebase';
import { COLORS } from '../../constants/colors';
import { useAppTheme } from '../../constants/theme';
import { FONTS, FONT_SIZE } from '../../constants/typography';

type Advisory = {
  id: string;
  type?: string;
  advisoryNo?: string;
  date?: string;
  title?: string;
  affectedArea?: string;
  body?: string;
  issuedBy?: string;
  createdAt?: { toDate?: () => Date };
};
const TYPE_LABELS: Record<string, string> = {
  power_cut: 'POWER INTERRUPTION', meeting: 'MEETING / ASSEMBLY', alert: 'COMMUNITY ALERT',
  truck: 'WASTE COLLECTION NOTICE', general: 'PUBLIC ADVISORY',
};
const TYPE_ICONS: Record<string, string> = { power_cut: '⚡', meeting: '🏛️', alert: '⚠️', truck: '🚛', general: '📢' };

export default function AnnouncementsScreen() {
  const { colors } = useAppTheme();
  const [items, setItems] = useState<Advisory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const q = query(collection(db, 'announcements'), where('status', '==', 'active'));
    return onSnapshot(q, (snap) => {
      const loaded = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Advisory));
      loaded.sort((a, b) => {
        const time = (item: Advisory) => item.createdAt?.toDate?.()?.getTime() ?? 0;
        return time(b) - time(a);
      });
      setItems(loaded);
      setLoading(false);
      setError('');
    }, () => { setError('Could not load advisories. Please try again later.'); setLoading(false); });
  }, []);

  return (
    <ScrollView style={[s.page, { backgroundColor: colors.bg }]} contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>
      <View style={s.header}>
        <View style={s.heading}>
          <View style={s.headingIcon}><Ionicons name="megaphone" size={22} color="#FFFFFF" /></View>
          <View><Text style={s.title}>Public Advisories</Text><Text style={s.subtitle}>Official updates from MENRO Buug</Text></View>
        </View>
      </View>
      <View style={[s.content, { backgroundColor: colors.bg }]}>
      {loading && <ActivityIndicator color={COLORS.forest} style={{ marginTop: 30 }} />}
      {!!error && <Text style={s.empty}>{error}</Text>}
      {!loading && !error && items.length === 0 && (
        <View style={s.emptyCard}><Text style={s.emptyIcon}>📢</Text><Text style={s.emptyTitle}>No current advisories</Text><Text style={s.emptySub}>Important community updates will appear here.</Text></View>
      )}
      {items.map((a) => {
        const type = a.type || 'general';
        const date = a.date || a.createdAt?.toDate?.().toLocaleDateString() || '';
        return (
          <View key={a.id} style={[s.letter, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <View style={s.letterTop}>
              <Image source={require('../../assets/images/menro-buug-seal.jpeg')} style={s.sealImage} resizeMode="cover" />
              <Text style={s.office}>MUNICIPALITY OF BUUG{ '\n' }OFFICE OF THE MUNICIPAL ENVIRONMENT AND{ '\n' }NATURAL RESOURCES (MENRO)</Text>
            </View>
            <View style={s.rule} />
            <View style={s.metaRow}>
              <Text style={s.advisoryType}>{TYPE_ICONS[type] || '📢'}  {TYPE_LABELS[type] || 'PUBLIC ADVISORY'}</Text>
              {!!date && <Text style={s.date}>{date}</Text>}
            </View>
            {!!a.advisoryNo && <Text style={s.number}>ADVISORY NO. {a.advisoryNo}</Text>}
            <Text style={s.letterTitle}>{a.title || 'Public Advisory'}</Text>
            {!!a.affectedArea && <View style={s.areaBox}><Text style={s.areaLabel}>AFFECTED AREA</Text><Text style={s.area}>{a.affectedArea}</Text></View>}
            <Text style={s.body}>{a.body}</Text>
            <View style={s.signature}><Text style={s.signatureLabel}>Issued by</Text><Text style={s.issuer}>{a.issuedBy || 'MENRO Buug'}</Text></View>
          </View>
        );
      })}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: { paddingBottom: 36 },
  header: { backgroundColor: COLORS.forest, paddingHorizontal: 20, paddingTop: 54, paddingBottom: 38 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headingIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.24)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#FFFFFF', fontSize: FONT_SIZE.xl, fontFamily: FONTS.extraBold },
  subtitle: { color: 'rgba(255,255,255,0.8)', fontSize: FONT_SIZE.sm, fontFamily: FONTS.regular },
  content: { backgroundColor: COLORS.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -22, padding: 18, paddingTop: 22 },
  letter: { backgroundColor: COLORS.cardBg, borderRadius: 18, padding: 22, marginBottom: 16, borderWidth: 1, borderColor: COLORS.border, shadowColor: COLORS.shadow, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 10, elevation: 2 },
  letterTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 14 },
  sealImage: { width: 52, height: 52, borderRadius: 26 }, office: { textAlign: 'center', color: COLORS.forest, fontFamily: FONTS.bold, fontSize: 11, lineHeight: 17, letterSpacing: 0.35 },
  rule: { height: 2, backgroundColor: COLORS.forest, marginBottom: 16 }, metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  advisoryType: { color: COLORS.forest, fontFamily: FONTS.bold, fontSize: 11 }, date: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 12 },
  number: { color: COLORS.textSecondary, fontFamily: FONTS.semiBold, fontSize: 12, marginBottom: 8 }, letterTitle: { color: COLORS.text, fontFamily: FONTS.bold, fontSize: 20, lineHeight: 28, marginBottom: 14 },
  areaBox: { backgroundColor: COLORS.forestSoft, borderLeftWidth: 3, borderLeftColor: COLORS.forest, padding: 10, marginBottom: 14, borderRadius: 6 }, areaLabel: { color: COLORS.textSecondary, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 0.8, marginBottom: 3 }, area: { color: COLORS.text, fontFamily: FONTS.semiBold, fontSize: 13 },
  body: { color: COLORS.text, fontFamily: FONTS.regular, fontSize: 14, lineHeight: 23 }, signature: { marginTop: 22, paddingTop: 13, borderTopWidth: 1, borderTopColor: COLORS.border }, signatureLabel: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 12, marginBottom: 3 }, issuer: { color: COLORS.forest, fontFamily: FONTS.bold, fontSize: 14 },
  emptyCard: { marginTop: 16, alignItems: 'center', padding: 28, backgroundColor: COLORS.cardBg, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border }, emptyIcon: { fontSize: 34, marginBottom: 10 }, emptyTitle: { color: COLORS.text, fontFamily: FONTS.bold, fontSize: FONT_SIZE.md, marginBottom: 5 }, emptySub: { color: COLORS.textSecondary, fontSize: FONT_SIZE.sm, fontFamily: FONTS.regular, textAlign: 'center' }, empty: { color: COLORS.textSecondary, textAlign: 'center', padding: 20 },
});
