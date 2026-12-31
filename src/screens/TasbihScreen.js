import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, shadow, shadowSoft, arNum } from '../theme';
import {
  Icon,
  IconMedallion,
  ScreenHeader,
  Chip,
  OutlineButton,
} from '../components/ui';

// ---------------------------------------------------------------------------
// Constants & helpers
// ---------------------------------------------------------------------------

const STORAGE_KEY = 'tasbih:stats';
const BEADS = 33;

const ADHKAR = [
  'سُبْحَانَ الله',
  'الْحَمْدُ لِلّٰه',
  'اللهُ أَكْبَر',
  'لَا إِلٰهَ إِلَّا الله',
  'أَسْتَغْفِرُ الله',
  'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِالله',
  'اللّٰهُمَّ صَلِّ عَلَى مُحَمَّد',
  'سُبْحَانَ اللهِ وَبِحَمْدِهِ',
];

// target: null = open-ended (مفتوح)
const TARGETS = [
  { value: 33, label: '٣٣' },
  { value: 99, label: '٩٩' },
  { value: 100, label: '١٠٠' },
  { value: null, label: 'مفتوح' },
];

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function buzz(kind) {
  try {
    if (kind === 'success') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  } catch (e) {}
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export default function TasbihScreen() {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const [dhikrIndex, setDhikrIndex] = useState(0);
  const [target, setTarget] = useState(33);
  const [count, setCount] = useState(0);
  const [rounds, setRounds] = useState(0); // completed rounds, all time
  const [todayTotal, setTodayTotal] = useState(0);
  const [allTotal, setAllTotal] = useState(0);
  const loadedRef = useRef(false);
  const roundCountedRef = useRef(false); // current round already added to `rounds`

  const dhikr = ADHKAR[dhikrIndex] || ADHKAR[0];
  const completed = target !== null && count >= target;

  // ---- restore stats + session ---------------------------------------------
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const s = JSON.parse(raw);
          if (Number.isFinite(s.allTotal)) setAllTotal(s.allTotal);
          if (Number.isFinite(s.rounds)) setRounds(s.rounds);
          if (s.date === todayKey() && Number.isFinite(s.todayTotal)) {
            setTodayTotal(s.todayTotal);
          }
          if (Number.isInteger(s.dhikrIndex) && ADHKAR[s.dhikrIndex]) {
            setDhikrIndex(s.dhikrIndex);
          }
          if (s.target === null || [33, 99, 100].includes(s.target)) setTarget(s.target);
          if (Number.isFinite(s.count) && s.count >= 0) setCount(s.count);
        }
      } catch (e) {
        // corrupted/unavailable storage — start fresh
      } finally {
        loadedRef.current = true;
      }
    })();
  }, []);

  // ---- persist ---------------------------------------------------------------
  useEffect(() => {
    if (!loadedRef.current) return;
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        date: todayKey(),
        todayTotal,
        allTotal,
        rounds,
        dhikrIndex,
        target,
        count,
      })
    ).catch(() => {});
  }, [todayTotal, allTotal, rounds, dhikrIndex, target, count]);

  // ---- actions ----------------------------------------------------------------
  const increment = useCallback(() => {
    const next = count + 1;
    setCount(next);
    setTodayTotal((t) => t + 1);
    setAllTotal((t) => t + 1);
    if (target !== null && next === target) {
      buzz('success');
      if (!roundCountedRef.current) {
        roundCountedRef.current = true;
        setRounds((r) => r + 1);
      }
    } else if (next % BEADS === 0) {
      // a full circle of beads in open-ended / longer targets
      buzz('success');
    } else {
      buzz('light');
    }
  }, [count, target]);

  const undo = useCallback(() => {
    if (count <= 0) return;
    setCount(count - 1);
    setTodayTotal((t) => Math.max(0, t - 1));
    setAllTotal((t) => Math.max(0, t - 1));
    buzz('light');
  }, [count]);

  const resetCount = useCallback(() => {
    setCount(0);
    roundCountedRef.current = false;
    buzz('light');
  }, []);

  const pickDhikr = useCallback((i) => {
    setDhikrIndex(i);
    setCount(0);
    roundCountedRef.current = false;
  }, []);

  const pickTarget = useCallback((value) => {
    setTarget(value);
    setCount(0);
    roundCountedRef.current = false;
  }, []);

  // ---- beads geometry -----------------------------------------------------------
  // Fixed-size bead circle that also shrinks on short phones; the rest of
  // the screen scrolls, so controls/stats are always reachable.
  const size = Math.max(240, Math.min(330, winW - 48, winH * 0.44));
  const beadSize = 20;
  const radius = size / 2 - beadSize / 2 - 4;
  const lit = count === 0 ? 0 : ((count - 1) % BEADS) + 1;

  const beads = useMemo(
    () =>
      Array.from({ length: BEADS }, (_, i) => {
        const angle = (i / BEADS) * Math.PI * 2 - Math.PI / 2;
        return {
          left: size / 2 + radius * Math.cos(angle) - beadSize / 2,
          top: size / 2 + radius * Math.sin(angle) - beadSize / 2,
        };
      }),
    [size, radius]
  );

  // ---------------------------------------------------------------------------
  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: 32 + insets.bottom },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerWrap}>
        <ScreenHeader
          icon="mci:counter"
          gradient={G.teal}
          title="المسبحة الإلكترونية"
          subtitle="سبّح واذكر الله في أي وقت"
        />
      </View>

      {/* Dhikr picker */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
        style={styles.chipsScroll}
        nestedScrollEnabled
      >
        {ADHKAR.map((d, i) => {
          const active = i === dhikrIndex;
          return (
            <Pressable
              key={d}
              style={({ pressed }) => [pressed && styles.pressed]}
              onPress={() => pickDhikr(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={d}
            >
              {active ? (
                <LinearGradient
                  colors={G.gold}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.chip, styles.chipActive]}
                >
                  <Icon name="mci:star-four-points" size={15} color="#fff" />
                  <Text style={[styles.chipText, styles.chipTextActive]}>{d}</Text>
                </LinearGradient>
              ) : (
                <View style={styles.chip}>
                  <Text style={styles.chipText}>{d}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Target picker */}
      <View style={styles.targetsRow}>
        <View style={styles.targetsLabelRow}>
          <Icon name="mci:counter" size={17} color={C.goldLight} />
          <Text style={styles.targetsLabel}>الهدف:</Text>
        </View>
        {TARGETS.map((t) => (
          <Chip
            key={String(t.value)}
            label={t.label}
            active={target === t.value}
            onPress={() => pickTarget(t.value)}
          />
        ))}
      </View>

      {/* Beads circle — ONLY this area counts taps, so scrolling the page
          (dragging outside / past the beads) never increments by accident */}
      <Pressable
        style={[styles.circleWrap, { width: size, height: size }]}
        onPress={increment}
        accessibilityRole="button"
        accessibilityLabel={`التسبيح: ${dhikr}، العدد ${arNum(count)}`}
      >
        <View style={[styles.beadRing, { width: size, height: size, borderRadius: size / 2 }]} />
        {beads.map((pos, i) => (
          <View
            key={i}
            style={[
              styles.bead,
              { left: pos.left, top: pos.top, width: beadSize, height: beadSize },
              i < lit ? styles.beadLit : styles.beadDim,
              i === lit - 1 && styles.beadCurrent,
            ]}
          />
        ))}
        <LinearGradient
          colors={completed ? G.emerald : G.heroGold}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.center, completed && styles.centerDone]}
        >
          <Text style={styles.dhikrText}>{dhikr}</Text>
          <Text style={[styles.countText, completed && styles.countTextDone]}>
            {arNum(count)}
          </Text>
          {completed ? (
            <View style={styles.countSubRow}>
              <Icon name="ion:checkmark-circle" size={16} color="#fff" />
              <Text style={[styles.countSub, styles.countSubDone]}>
                أتممت {arNum(target)}
              </Text>
            </View>
          ) : (
            <Text style={styles.countSub}>
              {target !== null
                ? `من ${arNum(target)} • المتبقّي ${arNum(target - count)}`
                : 'عدّ مفتوح بلا هدف'}
            </Text>
          )}
        </LinearGradient>
      </Pressable>

      {completed ? (
        <LinearGradient
          colors={G.emerald}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.doneBanner}
        >
          <View style={styles.doneRow}>
            <Icon name="ion:checkmark-circle" size={24} color="#fff" />
            <Text style={styles.doneText}>
              أتممت {arNum(target)} مرة من «{dhikr}» — تقبّل الله منك
            </Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.newRoundBtn, pressed && styles.pressed]}
            onPress={resetCount}
            accessibilityRole="button"
            accessibilityLabel="بدء جولة جديدة"
          >
            <Icon name="ion:refresh" size={17} color="#052e1b" />
            <Text style={styles.newRoundText}>بدء جولة جديدة</Text>
          </Pressable>
        </LinearGradient>
      ) : (
        <View style={styles.tapHintRow}>
          <Icon name="ion:hand-left" size={16} color={C.faint} />
          <Text style={styles.tapHint}>اضغط على دائرة المسبحة للتسبيح، ومرّر للأسفل لبقية الخيارات</Text>
        </View>
      )}

      {/* Controls */}
      <View style={styles.controlsRow}>
        <OutlineButton
          title="تراجع"
          icon="ion:arrow-undo"
          onPress={undo}
          style={count === 0 ? styles.controlDisabled : undefined}
        />
        <OutlineButton title="تصفير العدّاد" icon="ion:refresh" onPress={resetCount} />
      </View>

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <IconMedallion icon="ion:calendar" gradient={G.sky} size={40} iconSize={20} />
          <Text style={styles.statValue}>{arNum(todayTotal)}</Text>
          <Text style={styles.statLabel}>تسبيحة اليوم</Text>
        </View>
        <View style={styles.statBox}>
          <IconMedallion icon="ion:trophy" gradient={G.gold} size={40} iconSize={20} />
          <Text style={styles.statValue}>{arNum(rounds)}</Text>
          <Text style={styles.statLabel}>جولة مكتملة</Text>
        </View>
        <View style={styles.statBox}>
          <IconMedallion icon="mci:counter" gradient={G.teal} size={40} iconSize={20} />
          <Text style={styles.statValue}>{arNum(allTotal)}</Text>
          <Text style={styles.statLabel}>المجموع الكلّي</Text>
        </View>
      </View>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    alignItems: 'center',
    flexGrow: 1,
  },
  pressed: { opacity: 0.82 },
  headerWrap: { alignSelf: 'stretch' },
  chipsScroll: { flexGrow: 0, marginBottom: 12, alignSelf: 'stretch' },
  chipsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 2, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.pill,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  chipActive: { borderColor: 'rgba(255,255,255,0.3)', ...shadowSoft },
  chipText: { fontFamily: F.amiri, fontSize: 17, lineHeight: 24, color: C.muted },
  chipTextActive: { color: '#fff' },
  targetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: 18,
  },
  targetsLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  targetsLabel: { fontFamily: F.cairoBold, fontSize: 14, color: C.muted },
  circleWrap: { position: 'relative', marginBottom: 16 },
  beadRing: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: C.borderSoft,
    backgroundColor: 'rgba(245,158,11,0.04)',
  },
  bead: {
    position: 'absolute',
    borderRadius: 10,
    borderWidth: 1.5,
  },
  beadDim: { backgroundColor: C.surface2, borderColor: C.border },
  beadLit: { backgroundColor: C.gold, borderColor: C.goldLight, ...shadowSoft },
  beadCurrent: {
    backgroundColor: C.goldLight,
    borderColor: C.cream,
    transform: [{ scale: 1.3 }],
  },
  center: {
    position: 'absolute',
    left: '18%',
    right: '18%',
    top: '18%',
    bottom: '18%',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: C.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    overflow: 'hidden',
    ...shadow,
  },
  centerDone: { borderColor: 'rgba(255,255,255,0.35)' },
  dhikrText: {
    fontFamily: F.amiri,
    fontSize: 24,
    lineHeight: 36,
    color: C.cream,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  countText: {
    fontFamily: F.cairoBold,
    fontSize: 52,
    color: C.goldLight,
    lineHeight: 62,
  },
  countTextDone: { color: '#fff' },
  countSubRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  countSub: {
    fontFamily: F.cairo,
    fontSize: 13,
    color: C.muted,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  countSubDone: { color: '#fff', fontFamily: F.cairoBold },
  tapHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 16,
  },
  tapHint: {
    fontFamily: F.cairo,
    fontSize: 13,
    color: C.muted,
    textAlign: 'center',
  },
  doneBanner: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: R.lg,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    marginBottom: 16,
    alignSelf: 'stretch',
    ...shadowSoft,
  },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  doneText: {
    flex: 1,
    fontFamily: F.cairoBold,
    fontSize: 15,
    color: '#fff',
    textAlign: 'center',
    writingDirection: 'rtl',
    lineHeight: 26,
  },
  newRoundBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 10,
    backgroundColor: '#fff',
    borderRadius: R.pill,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  newRoundText: { fontFamily: F.cairoBold, fontSize: 14, color: '#052e1b' },
  controlsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  controlDisabled: { opacity: 0.35 },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    alignSelf: 'stretch',
  },
  statBox: {
    flex: 1,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 4,
    ...shadowSoft,
  },
  statValue: { fontFamily: F.cairoBold, fontSize: 20, color: C.cream },
  statLabel: { fontFamily: F.cairo, fontSize: 11, color: C.muted },
});
