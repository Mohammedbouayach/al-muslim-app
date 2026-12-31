// «إنجازاتي»: شارات ومحطات من نشاط المستخدم الفعلي في التطبيق.
// المصادر (AsyncStorage):
//   tasbih:stats          { allTotal, rounds, todayTotal, date }
//   azekar:dailyProgress  { date, data: { [key]: { [id]: count } } }
//   names-memorized       [id]  (من ٩٩)
//   quiz-best-scores      { "slug:level": percent }
//   quran:lastPage        رقم الصفحة (من ٦٠٤) — تقدّم الختمة
//   activity:days         أيام النشاط (السلسلة) عبر ../activity
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum, shadowSoft, BOTTOM_CLEARANCE } from '../theme';
import { Icon, IconMedallion, ScreenHeader, ProgressBar, LoadingState, SectionTitle } from '../components/ui';
import { getStreak, dayKeyOf } from '../activity';

const KEYS = [
  'tasbih:stats',
  'azekar:dailyProgress',
  'names-memorized',
  'quiz-best-scores',
  'quran:lastPage',
];

function parseJson(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

export default function AchievementsScreen() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);

  const load = useCallback(async () => {
    try {
      const pairs = await AsyncStorage.multiGet(KEYS);
      const byKey = {};
      for (const [k, v] of pairs) byKey[k] = v;
      const tasbih = parseJson(byKey['tasbih:stats'], {});
      const azekar = parseJson(byKey['azekar:dailyProgress'], {});
      const memorized = parseJson(byKey['names-memorized'], []);
      const quiz = parseJson(byKey['quiz-best-scores'], {});
      const lastPage = Number(byKey['quran:lastPage']) || 0;
      const { streak, totalDays } = await getStreak();

      // أذكار اليوم: مجموع التكرارات المنجزة وعدد الأقسام المبدوءة.
      let adhkarToday = 0;
      let adhkarSections = 0;
      const today = new Date();
      const azekarKey = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
      if (azekar?.date === azekarKey && azekar?.data) {
        for (const map of Object.values(azekar.data)) {
          const sum = Object.values(map || {}).reduce((a, b) => a + (Number(b) || 0), 0);
          if (sum > 0) adhkarSections += 1;
          adhkarToday += sum;
        }
      }
      const quizScores = Object.values(quiz || {}).map(Number).filter(Number.isFinite);
      setStats({
        streak,
        totalDays,
        tasbihTotal: Number(tasbih?.allTotal) || 0,
        tasbihRounds: Number(tasbih?.rounds) || 0,
        tasbihToday:
          tasbih?.date === azekarKey ? Number(tasbih?.todayTotal) || 0 : 0,
        adhkarToday,
        adhkarSections,
        memorized: Array.isArray(memorized) ? memorized.length : 0,
        quizRounds: quizScores.length,
        quizBest: quizScores.length ? Math.max(...quizScores) : 0,
        lastPage: Math.min(604, Math.max(0, lastPage)),
        today: dayKeyOf(),
      });
    } catch (e) {
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const badges = useMemo(() => {
    if (!stats) return [];
    const defs = [
      { icon: 'ion:flame', gradient: G.orange, title: 'سلسلة ٣ أيام', desc: 'نشاط ثلاثة أيام متتالية', value: stats.streak, target: 3, unit: 'أيام' },
      { icon: 'ion:flame', gradient: G.ruby, title: 'سلسلة ٧ أيام', desc: 'أسبوع كامل من المداومة', value: stats.streak, target: 7, unit: 'أيام' },
      { icon: 'ion:flame', gradient: G.violet, title: 'سلسلة ٣٠ يوماً', desc: 'شهر من المداومة، ما شاء الله', value: stats.streak, target: 30, unit: 'يوماً' },
      { icon: 'mci:counter', gradient: G.teal, title: 'ألف تسبيحة', desc: '١٠٠٠ ذكر في المسبحة', value: stats.tasbihTotal, target: 1000, unit: 'تسبيحة' },
      { icon: 'mci:counter', gradient: G.emerald, title: 'عشرة آلاف تسبيحة', desc: '١٠٠٠٠ ذكر في المسبحة', value: stats.tasbihTotal, target: 10000, unit: 'تسبيحة' },
      { icon: 'mci:hands-pray', gradient: G.gold, title: 'مئة ذكر اليوم', desc: '١٠٠ تكرار من الأذكار اليوم', value: stats.adhkarToday, target: 100, unit: 'ذكراً' },
      { icon: 'mci:star-four-points', gradient: G.indigo, title: 'حفظ ٣٣ اسماً', desc: 'ثلث أسماء الله الحسنى', value: stats.memorized, target: 33, unit: 'اسماً' },
      { icon: 'mci:star-four-points', gradient: G.violet, title: 'حفظ ٩٩ اسماً', desc: 'أسماء الله الحسنى كاملة', value: stats.memorized, target: 99, unit: 'اسماً' },
      { icon: 'mci:book-open-page-variant', gradient: G.emerald, title: 'نصف الختمة', desc: 'الوصول إلى الصفحة ٣٠٢', value: stats.lastPage, target: 302, unit: 'صفحة' },
      { icon: 'mci:book-open-page-variant', gradient: G.gold, title: 'ختمة كاملة', desc: 'الوصول إلى الصفحة ٦٠٤', value: stats.lastPage, target: 604, unit: 'صفحة' },
      { icon: 'ion:trophy', gradient: G.orange, title: 'نتيجة ٨٠٪ في اختبار', desc: 'أفضل نتيجة في الأسئلة', value: stats.quizBest, target: 80, unit: '٪' },
      { icon: 'ion:trophy', gradient: G.rose, title: 'نتيجة كاملة ١٠٠٪', desc: 'علامة كاملة في اختبار', value: stats.quizBest, target: 100, unit: '٪' },
    ];
    return defs.map((b) => ({ ...b, unlocked: b.value >= b.target, ratio: b.target ? b.value / b.target : 0 }));
  }, [stats]);

  if (loading || !stats) {
    return (
      <View style={[styles.root, styles.center]}>
        <LoadingState message="جارٍ حساب إنجازاتك…" />
      </View>
    );
  }

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const tiles = [
    { icon: 'ion:flame', gradient: G.orange, value: stats.streak, label: 'يوم متتالٍ' },
    { icon: 'mci:counter', gradient: G.teal, value: stats.tasbihTotal, label: 'تسبيحة إجمالاً' },
    { icon: 'mci:hands-pray', gradient: G.gold, value: stats.adhkarToday, label: 'ذكر اليوم' },
    { icon: 'mci:star-four-points', gradient: G.indigo, value: stats.memorized, label: 'اسماً محفوظاً' },
    { icon: 'mci:book-open-page-variant', gradient: G.emerald, value: stats.lastPage, label: 'صفحة في الختمة' },
    { icon: 'ion:trophy', gradient: G.rose, value: stats.quizRounds, label: 'جولة اختبار' },
  ];

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          icon="ion:trophy"
          gradient={G.gold}
          title="إنجازاتي"
          subtitle="شاراتك وتقدّمك في العبادة والتعلّم"
        />

        <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroRow}>
            <IconMedallion icon="ion:flame" gradient={G.orange} size={62} iconSize={32} radius={31} />
            <View style={styles.heroText}>
              <Text style={styles.heroTitle}>
                {stats.streak > 0
                  ? `سلسلة ${arNum(stats.streak)} ${stats.streak === 1 ? 'يوم' : 'أيام'}`
                  : 'ابدأ سلسلتك اليوم'}
              </Text>
              <Text style={styles.heroSub}>
                {stats.streak > 0
                  ? 'واصل المداومة، أحبّ الأعمال إلى الله أدومها وإن قلّ'
                  : 'اقرأ أذكارك اليوم لتبدأ سلسلة الأيام المتتالية'}
              </Text>
            </View>
          </View>
          <View style={styles.heroMeta}>
            <Text style={styles.heroMetaText}>
              الشارات المفتوحة: {arNum(unlockedCount)} من {arNum(badges.length)}
            </Text>
            <Text style={styles.heroMetaText}>أيام النشاط: {arNum(stats.totalDays)}</Text>
          </View>
          <ProgressBar ratio={badges.length ? unlockedCount / badges.length : 0} style={styles.heroBar} />
        </LinearGradient>

        <SectionTitle icon="ion:stats-chart" title="أرقامك" />
        <View style={styles.tiles}>
          {tiles.map((t) => (
            <View key={t.label} style={styles.tile}>
              <IconMedallion icon={t.icon} gradient={t.gradient} size={44} iconSize={22} />
              <Text style={styles.tileValue}>{arNum(t.value)}</Text>
              <Text style={styles.tileLabel}>{t.label}</Text>
            </View>
          ))}
        </View>

        <SectionTitle icon="ion:ribbon" title="الشارات" />
        <View style={styles.badgeList}>
          {badges.map((b) => (
            <View key={b.title} style={[styles.badge, !b.unlocked && styles.badgeLocked]}>
              <IconMedallion
                icon={b.unlocked ? b.icon : 'ion:lock-closed'}
                gradient={b.unlocked ? b.gradient : G.hero}
                size={50}
                iconSize={24}
              />
              <View style={styles.badgeText}>
                <View style={styles.badgeTitleRow}>
                  <Text style={styles.badgeTitle}>{b.title}</Text>
                  {b.unlocked && <Icon name="ion:checkmark-circle" size={18} color={C.green} />}
                </View>
                <Text style={styles.badgeDesc}>{b.desc}</Text>
                <ProgressBar ratio={b.ratio} height={7} gradient={b.gradient} style={styles.badgeBar} />
                <Text style={styles.badgeProgress}>
                  {arNum(Math.min(b.value, b.target))} / {arNum(b.target)} {b.unit}
                </Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.footer}>تقبّل الله منّا ومنكم صالح الأعمال</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: BOTTOM_CLEARANCE },
  hero: {
    borderRadius: R.xl, borderWidth: 1, borderColor: C.borderSoft,
    padding: 18, ...shadowSoft,
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroText: { flex: 1 },
  heroTitle: { fontFamily: F.amiri, fontSize: 27, lineHeight: 38, color: C.cream, textAlign: 'right' },
  heroSub: { fontFamily: F.cairo, fontSize: 13, lineHeight: 21, color: C.muted, textAlign: 'right', marginTop: 2 },
  heroMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  heroMetaText: { fontFamily: F.cairoBold, fontSize: 12.5, lineHeight: 19, color: C.goldLight },
  heroBar: { marginTop: 8 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '31.5%', flexGrow: 1, alignItems: 'center', gap: 4,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, paddingVertical: 14, paddingHorizontal: 6, ...shadowSoft,
  },
  tileValue: { fontFamily: F.amiri, fontSize: 24, lineHeight: 32, color: C.cream },
  tileLabel: { fontFamily: F.cairo, fontSize: 11.5, lineHeight: 17, color: C.muted, textAlign: 'center' },
  badgeList: { gap: 10 },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 13,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderSoft,
    borderRadius: R.lg, padding: 14, ...shadowSoft,
  },
  badgeLocked: { opacity: 0.72, borderColor: C.border },
  badgeText: { flex: 1 },
  badgeTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  badgeTitle: { fontFamily: F.cairoBold, fontSize: 15.5, lineHeight: 24, color: C.text, textAlign: 'right' },
  badgeDesc: { fontFamily: F.cairo, fontSize: 12.5, lineHeight: 19, color: C.muted, textAlign: 'right' },
  badgeBar: { marginTop: 8 },
  badgeProgress: { fontFamily: F.cairo, fontSize: 11.5, lineHeight: 17, color: C.faint, textAlign: 'right', marginTop: 4 },
  footer: {
    fontFamily: F.amiriRegular, fontSize: 16, lineHeight: 26, color: C.muted,
    textAlign: 'center', marginTop: 26,
  },
});
