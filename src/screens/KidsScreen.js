// ركن الأطفال: بطاقات كبيرة ملوّنة بألوان جوهرية زاهية مع الحفاظ على هوية
// التطبيق الداكنة والذهبية، وذكر اليوم بعدّاد تفاعلي، واسم اليوم.
// التنقّل عبر props.go(tab, route) كما في HomeScreen.
// البيانات: ../data/azekar.json محلياً
//   [{ id, category, array: [{ id, text, count }] }]
// وأسماء الله الحسنى من نفس مصدر NamesScreen وبنفس مفتاح الكاش.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum, shadowSoft } from '../theme';
import { Icon, IconMedallion } from '../components/ui';
import azekarData from '../data/azekar.json';

const NAMES_URLS = [
  'https://raw.githubusercontent.com/Alsarmad/Names_Of_Allah_Json/main/Names_Of_Allah.json',
  'https://raw.githubusercontent.com/rn0x/Names_Of_Allah_Json/main/asma_allah_alhusna_saeed_alqahtani.json',
];
const NAMES_CACHE_KEY = 'names-of-allah-v1'; // مشترك مع NamesScreen وSearchScreen

// ألوان جوهرية زاهية لكن متناسقة مع الخلفية الداكنة.
const JEWELS = {
  emerald: { main: '#10b981', soft: 'rgba(16,185,129,0.14)' },
  sapphire: { main: '#38bdf8', soft: 'rgba(56,189,248,0.14)' },
  amethyst: { main: '#c084fc', soft: 'rgba(192,132,252,0.14)' },
  ruby: { main: '#fb7185', soft: 'rgba(251,113,133,0.14)' },
  amber: { main: '#fbbf24', soft: 'rgba(251,191,36,0.14)' },
  teal: { main: '#2dd4bf', soft: 'rgba(45,212,191,0.14)' },
};

const CARDS = [
  {
    key: 'quran',
    icon: 'ion:book',
    gradient: G.emerald,
    title: 'القرآن الكريم',
    desc: 'اقرأ السور وتعلّم الآيات',
    color: JEWELS.emerald,
    go: (go) => go('quran'),
  },
  {
    key: 'azekar',
    icon: 'mci:hands-pray',
    gradient: G.sky,
    title: 'الأذكار',
    desc: 'أذكار الصباح والمساء والنوم',
    color: JEWELS.sapphire,
    go: (go) => go('azekar'),
  },
  {
    key: 'tasbih',
    icon: 'mci:counter',
    gradient: G.violet,
    title: 'المسبحة',
    desc: 'سبّح واحسب بسهولة',
    color: JEWELS.amethyst,
    go: (go) => go('tasbih'),
  },
  {
    key: 'stories',
    icon: 'mci:feather',
    gradient: G.rose,
    title: 'قصص الأنبياء',
    desc: 'حكايات جميلة عن الأنبياء',
    color: JEWELS.ruby,
    go: (go) => go('more', 'stories'),
  },
  {
    key: 'names',
    icon: 'ion:sparkles',
    gradient: G.gold,
    title: 'أسماء الله الحسنى',
    desc: 'تعلّم أسماء الله واحفظها',
    color: JEWELS.amber,
    go: (go) => go('more', 'names'),
  },
  {
    key: 'quiz',
    icon: 'ion:help-circle',
    gradient: G.teal,
    title: 'الاختبار',
    desc: 'أسئلة ممتعة، كم ستجيب؟',
    color: JEWELS.teal,
    go: (go) => go('more', 'quiz'),
  },
];

function dayNumber() {
  const now = new Date();
  return Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
  );
}

// أذكار قصيرة مناسبة للأطفال: نص قصير وتكرار معقول.
const KIDS_DHIKR = (Array.isArray(azekarData) ? azekarData : [])
  .flatMap((cat) =>
    (cat.array || []).map((item) => ({
      category: cat.category,
      text: (item.text || '').trim(),
      count: Number(item.count) || 1,
    }))
  )
  .filter((d) => d.text.length >= 8 && d.text.length <= 110 && d.count <= 33);

function dhikrOfDay() {
  if (KIDS_DHIKR.length === 0) return null;
  return KIDS_DHIKR[dayNumber() % KIDS_DHIKR.length];
}

export default function KidsScreen({ go }) {
  const navigate = typeof go === 'function' ? go : () => {};
  const dhikr = useMemo(dhikrOfDay, []);
  // ذكر يُقال مرة واحدة نجعله ١٠ مرات ليكون العدّ ممتعاً.
  const target = dhikr ? (dhikr.count > 1 ? dhikr.count : 10) : 10;
  const [count, setCount] = useState(0);
  const [nameOfDay, setNameOfDay] = useState(null);

  const todayKey = useMemo(() => {
    const now = new Date();
    return `kids-dhikr-${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  }, []);

  // استرجاع عدّاد اليوم.
  useEffect(() => {
    AsyncStorage.getItem(todayKey)
      .then((saved) => {
        const n = Number(saved);
        if (Number.isFinite(n) && n > 0) setCount(Math.min(n, target));
      })
      .catch(() => {});
  }, [todayKey, target]);

  // اسم اليوم: من الكاش المشترك أولاً، ثم الشبكة عند الحاجة.
  useEffect(() => {
    let alive = true;
    const pick = (arr) => {
      const names = (Array.isArray(arr) ? arr : [])
        .map((item) => ({
          name: item?.name_arabic || item?.name || '',
          meaning: item?.meaning || '',
        }))
        .filter((n) => n.name);
      if (alive && names.length > 0) {
        setNameOfDay(names[dayNumber() % names.length]);
      }
      return names.length > 0;
    };

    (async () => {
      try {
        const raw = await AsyncStorage.getItem(NAMES_CACHE_KEY);
        if (raw && pick(JSON.parse(raw))) return;
      } catch (e) {
        // لا كاش: نكمل إلى الشبكة.
      }
      for (const url of NAMES_URLS) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const data = await res.json();
          if (pick(data)) {
            AsyncStorage.setItem(NAMES_CACHE_KEY, JSON.stringify(data)).catch(
              () => {}
            );
            return;
          }
        } catch (e) {
          // جرّب الرابط التالي.
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  const done = count >= target;

  const tap = useCallback(() => {
    if (done) return;
    const next = count + 1;
    setCount(next);
    AsyncStorage.setItem(todayKey, String(next)).catch(() => {});
    if (next >= target) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }, [count, done, target, todayKey]);

  const reset = useCallback(() => {
    setCount(0);
    AsyncStorage.setItem(todayKey, '0').catch(() => {});
  }, [todayKey]);

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={G.night}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroStars}>
            <Icon name="ion:star" size={14} color={C.goldLight} />
            <Icon name="ion:sparkles" size={17} color={C.cream} />
            <Icon name="ion:star" size={14} color={C.goldLight} />
          </View>
          <IconMedallion icon="mci:teddy-bear" gradient={G.rose} size={76} iconSize={40} radius={38} />
          <Text style={styles.title}>ركن الأطفال</Text>
          <Text style={styles.subtitle}>أهلاً بك يا بطل! تعلّم دينك باللعب والمرح</Text>
        </LinearGradient>

        <View style={styles.grid}>
          {CARDS.map((card) => (
            <Pressable
              key={card.key}
              onPress={() => card.go(navigate)}
              accessibilityRole="button"
              accessibilityLabel={card.title}
              style={({ pressed }) => [
                styles.card,
                { borderColor: card.color.main, backgroundColor: card.color.soft },
                pressed && styles.cardPressed,
              ]}
            >
              <IconMedallion icon={card.icon} gradient={card.gradient} size={72} iconSize={35} radius={36} />
              <Text style={styles.cardTitle}>{card.title}</Text>
              <Text style={styles.cardDesc}>{card.desc}</Text>
            </Pressable>
          ))}
        </View>

        {dhikr ? (
          <View style={styles.dhikrCard}>
            <View style={styles.eyebrowRow}>
              <Icon name="ion:moon" size={17} color={C.goldLight} />
              <Text style={styles.sectionEyebrow}>ذكر اليوم</Text>
            </View>
            <Text style={styles.dhikrCategory}>{dhikr.category}</Text>
            <Text style={styles.dhikrText}>{dhikr.text}</Text>

            <Pressable
              onPress={tap}
              disabled={done}
              accessibilityRole="button"
              accessibilityLabel={
                done ? 'أحسنت، أكملت ذكر اليوم' : 'اضغط للعدّ'
              }
              style={({ pressed }) => [
                styles.counterBtn,
                done && styles.counterBtnDone,
                pressed && !done && styles.counterBtnPressed,
              ]}
            >
              {done ? (
                <>
                  <Icon name="mci:party-popper" size={42} color={C.green} />
                  <Text style={styles.counterDoneText}>أحسنت يا بطل!</Text>
                </>
              ) : (
                <>
                  <Text style={styles.counterNum}>{arNum(count)}</Text>
                  <View style={styles.eyebrowRow}>
                    <Icon name="ion:happy" size={16} color={C.goldLight} />
                    <Text style={styles.counterHint}>اضغط هنا</Text>
                  </View>
                </>
              )}
            </Pressable>

            <View style={styles.starsRow}>
              {Array.from({ length: 5 }, (_, i) => {
                const lit = count / target >= (i + 1) / 5;
                return (
                  <Icon
                    key={i}
                    name={lit ? 'ion:star' : 'ion:star-outline'}
                    size={27}
                    color={lit ? C.goldLight : C.faint}
                  />
                );
              })}
            </View>
            <Text style={styles.targetText}>
              {done
                ? `أكملتَ ${arNum(target)} مرات، بارك الله فيك`
                : `الهدف: ${arNum(target)} مرات • بقي ${arNum(target - count)}`}
            </Text>
            {count > 0 ? (
              <Pressable
                onPress={reset}
                accessibilityRole="button"
                style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
              >
                <Icon name="ion:refresh" size={15} color={C.goldLight} />
                <Text style={styles.resetText}>ابدأ من جديد</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {nameOfDay ? (
          <Pressable
            onPress={() => navigate('more', 'names')}
            accessibilityRole="button"
            accessibilityLabel={`اسم اليوم: ${nameOfDay.name}`}
            style={({ pressed }) => [styles.nameCard, pressed && styles.pressed]}
          >
            <View style={styles.eyebrowRow}>
              <Icon name="ion:sparkles" size={17} color={C.goldLight} />
              <Text style={styles.sectionEyebrow}>اسم اليوم من أسماء الله</Text>
            </View>
            <Text style={styles.nameText}>{nameOfDay.name}</Text>
            {nameOfDay.meaning ? (
              <Text style={styles.nameMeaning}>{nameOfDay.meaning}</Text>
            ) : null}
            <View style={[styles.eyebrowRow, styles.nameHintRow]}>
              <Text style={styles.nameHint}>اضغط لتعلّم كل الأسماء</Text>
              <Icon name="ion:chevron-back" size={15} color={C.goldLight} />
            </View>
          </Pressable>
        ) : null}

        <View style={styles.footerRow}>
          <Icon name="mci:star-four-points" size={15} color={C.gold} />
          <Text style={styles.footer}>بارك الله فيك يا بطل</Text>
          <Icon name="mci:star-four-points" size={15} color={C.gold} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.7 },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 44 },

  hero: {
    alignItems: 'center',
    borderRadius: R.xl + 4,
    borderWidth: 1,
    borderColor: C.borderSoft,
    paddingVertical: 24,
    paddingHorizontal: 20,
    marginBottom: 18,
    ...shadowSoft,
  },
  heroStars: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  title: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 42,
    lineHeight: 58,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 10,
  },
  subtitle: {
    color: C.muted,
    fontFamily: F.cairoBold,
    fontSize: 15,
    lineHeight: 24,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 2,
  },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: {
    width: '48.4%',
    borderWidth: 1.5,
    borderRadius: 26,
    paddingVertical: 20,
    paddingHorizontal: 14,
    alignItems: 'center',
    ...shadowSoft,
  },
  cardPressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },

  cardTitle: {
    color: C.text,
    fontFamily: F.cairoBold,
    fontSize: 17.5,
    lineHeight: 26,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 12,
  },
  cardDesc: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 3,
  },

  eyebrowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  sectionEyebrow: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 15,
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  dhikrCard: {
    marginTop: 22,
    backgroundColor: C.surface,
    borderWidth: 1.5,
    borderColor: JEWELS.sapphire.main,
    borderRadius: 28,
    paddingVertical: 22,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  dhikrCategory: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 13,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 4,
  },
  dhikrText: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 23,
    lineHeight: 38,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 10,
  },
  counterBtn: {
    width: 168,
    height: 168,
    borderRadius: 84,
    marginTop: 20,
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderWidth: 3,
    borderColor: C.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterBtnPressed: {
    backgroundColor: 'rgba(245,158,11,0.28)',
    transform: [{ scale: 0.96 }],
  },
  counterBtnDone: {
    backgroundColor: 'rgba(16,185,129,0.16)',
    borderColor: C.green,
  },
  counterNum: {
    color: C.cream,
    fontFamily: F.cairoBold,
    fontSize: 56,
    lineHeight: 68,
    textAlign: 'center',
  },
  counterHint: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 14,
    writingDirection: 'rtl',
  },
  counterDoneText: {
    color: C.green,
    fontFamily: F.cairoBold,
    fontSize: 18, lineHeight: 26,
    writingDirection: 'rtl',
  },
  starsRow: { flexDirection: 'row', gap: 6, marginTop: 16 },
  targetText: {
    color: C.muted,
    fontFamily: F.cairoBold,
    fontSize: 13.5,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 6,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface2,
  },
  resetText: {
    color: C.text,
    fontFamily: F.cairoBold,
    fontSize: 13,
    writingDirection: 'rtl',
  },

  nameCard: {
    marginTop: 16,
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderWidth: 1.5,
    borderColor: C.gold,
    borderRadius: 28,
    paddingVertical: 22,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  nameText: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 46,
    lineHeight: 66,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 4,
  },
  nameMeaning: {
    color: C.text,
    fontFamily: F.cairo,
    fontSize: 15,
    lineHeight: 25,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  nameHintRow: { marginTop: 10 },
  nameHint: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 12.5,
    writingDirection: 'rtl',
      },

  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 28,
  },
  footer: { color: C.muted, fontFamily: F.amiriRegular, fontSize: 16, textAlign: 'center' },
});
