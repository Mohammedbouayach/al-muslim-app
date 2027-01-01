import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, shadow, shadowSoft } from '../theme';
import { num } from '../utils/numbers';
import {
  Icon,
  IconMedallion,
  ScreenHeader,
  Chip,
  OutlineButton,
} from '../components/ui';

// المسبحة العائمة فوق التطبيقات الأخرى (أندرويد فقط، لا تعمل في Expo Go)
let TasbihOverlay = null;
let tasbihOverlayError = '';
try {
  // eslint-disable-next-line global-require
  TasbihOverlay = require('../../modules/tasbih-overlay/src/TasbihOverlayModule').default;
} catch (e) {
  TasbihOverlay = null;
  tasbihOverlayError = String(e?.message || e || '');
}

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
  { value: 33, label: '33' },
  { value: 99, label: '99' },
  { value: 100, label: '100' },
  { value: null, label: 'مفتوح' },
];

// ألوان الخرز المتاحة، اختيار المستخدم يُحفظ
const BEAD_COLORS = [
  { key: 'gold', name: 'ذهبي', lit: '#f59e0b', light: '#fbbf24' },
  { key: 'emerald', name: 'زمردي', lit: '#059669', light: '#34d399' },
  { key: 'ruby', name: 'ياقوتي', lit: '#e11d48', light: '#fb7185' },
  { key: 'sapphire', name: 'ياقوت أزرق', lit: '#2563eb', light: '#60a5fa' },
  { key: 'amethyst', name: 'جمشتي', lit: '#9333ea', light: '#c084fc' },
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
  const [beadColorKey, setBeadColorKey] = useState('gold');
  const [hapticsOn, setHapticsOn] = useState(true);
  const [customAdhkar, setCustomAdhkar] = useState([]);
  const [newDhikr, setNewDhikr] = useState('');
  const [perDhikr, setPerDhikr] = useState({});
  const [overlayOn, setOverlayOn] = useState(false);
  const loadedRef = useRef(false);
  const roundCountedRef = useRef(false); // current round already added to `rounds`

  const allAdhkar = [...ADHKAR, ...customAdhkar];
  const dhikr = allAdhkar[dhikrIndex] || ADHKAR[0];
  const beadColor =
    BEAD_COLORS.find((c) => c.key === beadColorKey) || BEAD_COLORS[0];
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
          if (Array.isArray(s.customAdhkar)) {
            setCustomAdhkar(s.customAdhkar.filter((d) => typeof d === 'string' && d));
          }
          if (Number.isInteger(s.dhikrIndex) && s.dhikrIndex >= 0) {
            setDhikrIndex(s.dhikrIndex);
          }
          if (BEAD_COLORS.some((c) => c.key === s.beadColorKey)) {
            setBeadColorKey(s.beadColorKey);
          }
          if (typeof s.hapticsOn === 'boolean') setHapticsOn(s.hapticsOn);
          if (s.perDhikr && typeof s.perDhikr === 'object') setPerDhikr(s.perDhikr);
          if (s.target === null || [33, 99, 100].includes(s.target)) setTarget(s.target);
          if (Number.isFinite(s.count) && s.count >= 0) setCount(s.count);
        }
        // مزامنة عدّ المسبحة العائمة: ما سُبّح خارج التطبيق يُضاف للإحصائيات
        if (TasbihOverlay) {
          try {
            const st = TasbihOverlay.getState();
            setOverlayOn(!!st.running);
            const delta = (st.count || 0) - (st.baseline || 0);
            if (delta > 0) {
              setTodayTotal((t) => t + delta);
              setAllTotal((t) => t + delta);
              if (st.dhikr) {
                setPerDhikr((p) => ({ ...p, [st.dhikr]: (p[st.dhikr] || 0) + delta }));
              }
              setCount(st.count);
              TasbihOverlay.markSynced(st.count);
            }
          } catch (e) {}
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
        beadColorKey,
        hapticsOn,
        customAdhkar,
        perDhikr,
      })
    ).catch(() => {});
    }, [todayTotal, allTotal, rounds, dhikrIndex, target, count, beadColorKey, hapticsOn, customAdhkar, perDhikr]);

  // ---- actions ----------------------------------------------------------------
  const buzzIf = useCallback(
    (kind) => {
      if (hapticsOn) buzz(kind);
    },
    [hapticsOn]
  );

  const increment = useCallback(() => {
    const next = count + 1;
    setCount(next);
    setTodayTotal((t) => t + 1);
    setAllTotal((t) => t + 1);
    setPerDhikr((p) => ({ ...p, [dhikr]: (p[dhikr] || 0) + 1 }));
    if (target !== null && next === target) {
      buzzIf('success');
      if (!roundCountedRef.current) {
        roundCountedRef.current = true;
        setRounds((r) => r + 1);
      }
    } else if (next % BEADS === 0) {
      // a full circle of beads in open-ended / longer targets
      buzzIf('success');
    } else {
      buzzIf('light');
    }
  }, [count, target, dhikr, buzzIf]);

  const undo = useCallback(() => {
    if (count <= 0) return;
    setCount(count - 1);
    setTodayTotal((t) => Math.max(0, t - 1));
    setAllTotal((t) => Math.max(0, t - 1));
    setPerDhikr((p) => ({ ...p, [dhikr]: Math.max(0, (p[dhikr] || 0) - 1) }));
    buzzIf('light');
  }, [count, dhikr, buzzIf]);

  const resetCount = useCallback(() => {
    setCount(0);
    roundCountedRef.current = false;
    buzzIf('light');
  }, [buzzIf]);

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

  const nextDhikr = useCallback(() => {
    setDhikrIndex((i) => (i + 1) % allAdhkar.length);
    setCount(0);
    roundCountedRef.current = false;
  }, [allAdhkar.length]);

  const addCustomDhikr = useCallback(() => {
    const text = newDhikr.trim();
    if (!text || allAdhkar.includes(text)) return;
    const nextList = [...customAdhkar, text];
    setCustomAdhkar(nextList);
    setDhikrIndex(ADHKAR.length + nextList.length - 1);
    setCount(0);
    roundCountedRef.current = false;
    setNewDhikr('');
  }, [newDhikr, customAdhkar, allAdhkar]);

  const removeCustomDhikr = useCallback(
    (text) => {
      setCustomAdhkar((list) => list.filter((d) => d !== text));
      setDhikrIndex(0);
      setCount(0);
      roundCountedRef.current = false;
    },
    []
  );

  // مزامنة حية: عدّ العائمة يدخل التطبيق مباشرة، وحالة زر الإخفاء تنعكس هنا
  const syncFromOverlay = useCallback(() => {
    if (!TasbihOverlay || !loadedRef.current) return;
    try {
      const st = TasbihOverlay.getState();
      setOverlayOn(!!st.running);
      const delta = (st.count || 0) - (st.baseline || 0);
      if (delta > 0) {
        setTodayTotal((t) => t + delta);
        setAllTotal((t) => t + delta);
        if (st.dhikr) {
          setPerDhikr((p) => ({ ...p, [st.dhikr]: (p[st.dhikr] || 0) + delta }));
        }
        setCount(st.count);
        TasbihOverlay.markSynced(st.count);
      }
    } catch (e) {}
  }, []);

  useEffect(() => {
    const id = setInterval(syncFromOverlay, 700);
    return () => clearInterval(id);
  }, [syncFromOverlay]);

  // أي تعديل داخل التطبيق ينعكس على العائمة مباشرة وهي تعمل
  useEffect(() => {
    if (!loadedRef.current || !overlayOn || !TasbihOverlay) return;
    try {
      if (TasbihOverlay.update) {
        TasbihOverlay.update(dhikr, count, target || 0, beadColor.lit, hapticsOn);
      } else {
        TasbihOverlay.start(dhikr, count, target || 0, beadColor.lit, hapticsOn);
      }
    } catch (e) {}
  }, [overlayOn, dhikr, count, target, beadColor, hapticsOn]);

  const toggleOverlay = useCallback(() => {
    if (!TasbihOverlay) return;
    try {
      if (overlayOn) {
        syncFromOverlay();
        TasbihOverlay.stop();
        setOverlayOn(false);
        return;
      }
      if (!TasbihOverlay.hasPermission()) {
        TasbihOverlay.requestPermission();
        return;
      }
      TasbihOverlay.start(dhikr, count, target || 0, beadColor.lit, hapticsOn);
      setOverlayOn(true);
    } catch (e) {}
  }, [overlayOn, dhikr, count, target, beadColor, hapticsOn, syncFromOverlay]);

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
        {allAdhkar.map((d, i) => {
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
        accessibilityLabel={`التسبيح: ${dhikr}، العدد ${num(count)}`}
      >
        <View style={[styles.beadRing, { width: size, height: size, borderRadius: size / 2 }]} />
        {beads.map((pos, i) => (
          <View
            key={i}
            style={[
              styles.bead,
              { left: pos.left, top: pos.top, width: beadSize, height: beadSize },
              i < lit
                ? { backgroundColor: beadColor.lit, borderColor: beadColor.light }
                : styles.beadDim,
              i === lit - 1 && [
                styles.beadCurrent,
                { backgroundColor: beadColor.light },
              ],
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
            {num(count)}
          </Text>
          {completed ? (
            <View style={styles.countSubRow}>
              <Icon name="ion:checkmark-circle" size={16} color="#fff" />
              <Text style={[styles.countSub, styles.countSubDone]}>
                أتممت {num(target)}
              </Text>
            </View>
          ) : (
            <Text style={styles.countSub}>
              {target !== null
                ? `من ${num(target)} • المتبقّي ${num(target - count)}`
                : 'عدّ مفتوح بلا هدف'}
            </Text>
          )}
        </LinearGradient>
      </Pressable>

      {target !== null && (
        <View style={styles.progressWrap}>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, Math.round((count / target) * 100))}%`,
                  backgroundColor: beadColor.lit,
                },
              ]}
            />
          </View>
          <Text style={styles.progressText}>
            {num(Math.min(100, Math.round((count / target) * 100)))}٪ من الهدف
          </Text>
        </View>
      )}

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
              أتممت {num(target)} مرة من «{dhikr}» — تقبّل الله منك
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
          <Pressable
            style={({ pressed }) => [styles.nextDhikrBtn, pressed && styles.pressed]}
            onPress={nextDhikr}
            accessibilityRole="button"
            accessibilityLabel="الذكر التالي"
          >
            <Icon name="ion:arrow-back" size={17} color="#fff" />
            <Text style={styles.nextDhikrText}>الذكر التالي</Text>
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

      {/* المسبحة العائمة فوق التطبيقات الأخرى */}
      <LinearGradient
        colors={G.emerald}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.overlayCard}
      >
        <View style={styles.overlayHead}>
          <View style={styles.overlayTitleRow}>
            <Icon name="mci:counter" size={22} color="#fff" />
            <Text style={styles.overlayTitle}>المسبحة العائمة</Text>
          </View>
          <View style={[styles.overlayStatus, overlayOn && styles.overlayStatusOn]}>
            <View style={[styles.overlayDot, overlayOn && styles.overlayDotOn]} />
            <Text style={[styles.overlayStatusText, overlayOn && styles.overlayStatusTextOn]}>{overlayOn ? 'تعمل الآن' : 'متوقفة'}</Text>
          </View>
        </View>
        <Text style={styles.overlayHintLight}>
          تبقى فوق تطبيقاتك الأخرى، وتتزامن مع التطبيق مباشرة. زر × الصغير
          بجانبها يخفيها دون دخول التطبيق.
        </Text>
        <Pressable
          onPress={toggleOverlay}
          accessibilityRole="button"
          accessibilityLabel={overlayOn ? 'إيقاف المسبحة العائمة' : 'تشغيل المسبحة العائمة'}
          style={({ pressed }) => [styles.overlayBtn, pressed && styles.pressed]}
        >
          <Icon name={overlayOn ? 'ion:stop' : 'ion:play'} size={19} color="#052e1b" />
          <Text style={styles.overlayBtnText}>
            {overlayOn ? 'إيقاف المسبحة العائمة' : 'تشغيل المسبحة العائمة'}
          </Text>
        </Pressable>
      </LinearGradient>

      {/* لون الخرز والاهتزاز */}
      <View style={styles.settingsBox}>
        <View style={styles.settingsRow}>
          <Text style={styles.settingsLabel}>لون الخرز</Text>
          <View style={styles.colorRow}>
            {BEAD_COLORS.map((c) => (
              <Pressable
                key={c.key}
                onPress={() => setBeadColorKey(c.key)}
                accessibilityRole="button"
                accessibilityLabel={`لون ${c.name}`}
                accessibilityState={{ selected: beadColorKey === c.key }}
                style={({ pressed }) => [
                  styles.colorDot,
                  { backgroundColor: c.lit },
                  beadColorKey === c.key && styles.colorDotActive,
                  pressed && styles.pressed,
                ]}
              />
            ))}
          </View>
        </View>
        <View style={styles.settingsRow}>
          <Text style={styles.settingsLabel}>الاهتزاز عند العدّ</Text>
          <Chip
            label={hapticsOn ? 'مفعّل' : 'معطّل'}
            icon={hapticsOn ? 'ion:checkmark-circle' : 'ion:close-circle'}
            active={hapticsOn}
            onPress={() => setHapticsOn((v) => !v)}
          />
        </View>
        {!!perDhikr[dhikr] && (
          <Text style={styles.perDhikrText}>
            مجموع «{dhikr}» منذ البداية: {num(perDhikr[dhikr])} مرة
          </Text>
        )}
      </View>

      {/* ذكر خاص بالمستخدم */}
      <View style={styles.customBox}>
        <Text style={styles.settingsLabel}>أضف ذكرك الخاص</Text>
        <View style={styles.customRow}>
          <TextInput
            value={newDhikr}
            onChangeText={setNewDhikr}
            placeholder="اكتب الذكر هنا…"
            placeholderTextColor={C.faint}
            style={styles.customInput}
            textAlign="right"
            returnKeyType="done"
            onSubmitEditing={addCustomDhikr}
          />
          <OutlineButton title="إضافة" icon="ion:add" onPress={addCustomDhikr} />
        </View>
        {customAdhkar.length > 0 && (
          <View style={styles.customList}>
            {customAdhkar.map((d) => (
              <View key={d} style={styles.customItem}>
                <Text style={styles.customItemText} numberOfLines={1}>
                  {d}
                </Text>
                <Pressable
                  onPress={() => removeCustomDhikr(d)}
                  accessibilityRole="button"
                  accessibilityLabel={`حذف ${d}`}
                  hitSlop={8}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <Icon name="ion:trash-outline" size={18} color={C.rose} />
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <IconMedallion icon="ion:calendar" gradient={G.sky} size={40} iconSize={20} />
          <Text style={styles.statValue}>{num(todayTotal)}</Text>
          <Text style={styles.statLabel}>تسبيحة اليوم</Text>
        </View>
        <View style={styles.statBox}>
          <IconMedallion icon="ion:trophy" gradient={G.gold} size={40} iconSize={20} />
          <Text style={styles.statValue}>{num(rounds)}</Text>
          <Text style={styles.statLabel}>جولة مكتملة</Text>
        </View>
        <View style={styles.statBox}>
          <IconMedallion icon="mci:counter" gradient={G.teal} size={40} iconSize={20} />
          <Text style={styles.statValue}>{num(allTotal)}</Text>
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
  progressWrap: { alignSelf: 'stretch', marginBottom: 14 },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: C.surface2,
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  progressFill: { height: '100%', borderRadius: 4 },
  progressText: {
    fontFamily: F.cairo,
    fontSize: 12,
    color: C.muted,
    textAlign: 'center',
    marginTop: 5,
  },
  nextDhikrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    borderRadius: R.pill,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  nextDhikrText: { fontFamily: F.cairoBold, fontSize: 14, color: '#fff' },
  settingsBox: {
    alignSelf: 'stretch',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    gap: 12,
    ...shadowSoft,
  },
  settingsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  settingsLabel: {
    fontFamily: F.cairoBold,
    fontSize: 14,
    color: C.text,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  colorRow: { flexDirection: 'row', gap: 9 },
  colorDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorDotActive: { borderColor: C.cream, transform: [{ scale: 1.12 }] },
  perDhikrText: {
    fontFamily: F.cairo,
    fontSize: 13,
    color: C.goldLight,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  customBox: {
    alignSelf: 'stretch',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    gap: 10,
    ...shadowSoft,
  },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  customInput: {
    flex: 1,
    minHeight: 46,
    backgroundColor: C.surface2,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.md,
    paddingHorizontal: 12,
    fontFamily: F.cairo,
    fontSize: 15,
    color: C.text,
  },
  customList: { gap: 8 },
  customItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: C.surface2,
    borderRadius: R.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  customItemText: {
    flex: 1,
    fontFamily: F.amiri,
    fontSize: 17,
    color: C.text,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  overlayCard: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: R.lg,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginBottom: 12,
    gap: 10,
    ...shadow,
  },
  overlayHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  overlayTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  overlayTitle: { fontFamily: F.cairoBold, fontSize: 16, color: '#fff', writingDirection: 'rtl' },
  overlayStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    borderRadius: R.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  overlayStatusOn: { backgroundColor: 'rgba(255,255,255,0.92)' },
  overlayDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.6)' },
  overlayDotOn: { backgroundColor: '#059669' },
  overlayStatusText: { fontFamily: F.cairoBold, fontSize: 12, color: '#fff' },
  overlayStatusTextOn: { color: '#052e1b' },
  overlayHintLight: {
    fontFamily: F.cairo,
    fontSize: 13,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.92)',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  overlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: R.pill,
    paddingVertical: 12,
    minHeight: 48,
  },
  overlayBtnText: { fontFamily: F.cairoBold, fontSize: 15, color: '#052e1b' },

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
