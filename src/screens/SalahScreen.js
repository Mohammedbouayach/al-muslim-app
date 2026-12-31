import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, shadow, shadowSoft } from '../theme';
import { num } from '../utils/numbers';
import OccasionsSection from '../components/OccasionsSection';
import {
  Icon,
  IconButton,
  IconMedallion,
  ScreenHeader,
  ErrorState,
  LoadingState,
} from '../components/ui';

// ---------------------------------------------------------------------------
// Constants & helpers
// ---------------------------------------------------------------------------

const CASABLANCA = { latitude: 33.5731, longitude: -7.5898 };

const PRAYERS = [
  { key: 'Fajr', name: 'الفجر', icon: 'ion:partly-sunny', gradient: G.orange },
  { key: 'Dhuhr', name: 'الظهر', icon: 'ion:sunny', gradient: G.gold },
  { key: 'Asr', name: 'العصر', icon: 'ion:sunny-outline', gradient: G.sky },
  { key: 'Maghrib', name: 'المغرب', icon: 'mci:weather-sunset', gradient: G.rose },
  { key: 'Isha', name: 'العشاء', icon: 'ion:moon', gradient: G.indigo },
];

const FIVE = PRAYERS;

const GREGORIAN_MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو',
  'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر',
];

// Aladhan timings look like "05:12" (occasionally "05:12 (WEST)").
function parseTime(str) {
  if (!str) return null;
  const m = String(str).match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const d = new Date();
  d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
  return d;
}

function formatTime(date) {
  if (!date) return '--:--';
  let h = date.getHours();
  const suffix = h < 12 ? 'صباحاً' : 'مساءً';
  h = h % 12 || 12;
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${num(h)}:${num(mm)} ${suffix}`;
}

function computeNext(timings, now) {
  for (const p of FIVE) {
    const at = parseTime(timings?.[p.key]);
    if (at && at > now) return { ...p, at };
  }
  // All of today's prayers passed -> tomorrow's Fajr (same clock time).
  const fajr = parseTime(timings?.Fajr);
  if (!fajr) return null;
  return { ...FIVE[0], at: new Date(fajr.getTime() + 24 * 60 * 60 * 1000) };
}

function countdownText(target, now) {
  const diff = Math.max(0, Math.floor((target - now) / 1000));
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  const pad = (n) => num(String(n).padStart(2, '0'));
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

// Aladhan data.date shape:
//   hijri:     { day, month: { number, en, ar }, year, weekday: { en, ar } }
//   gregorian: { day, month: { number, en }, year, weekday: { en } }
function formatDates(dateObj) {
  if (!dateObj) return { hijri: '', gregorian: '', weekday: '' };
  const h = dateObj.hijri || {};
  const g = dateObj.gregorian || {};
  const hijri =
    h.day && h.month?.ar && h.year
      ? `${num(h.day)} ${h.month.ar} ${num(h.year)} هـ`
      : '';
  const gMonth = GREGORIAN_MONTHS_AR[(g.month?.number || 1) - 1] || '';
  const gregorian =
    g.day && gMonth && g.year ? `${num(g.day)} ${gMonth} ${num(g.year)} م` : '';
  return { hijri, gregorian, weekday: h.weekday?.ar || '' };
}

async function resolveCoords() {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { ...CASABLANCA, isDefault: true };
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000)),
    ]);
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      isDefault: false,
    };
  } catch (e) {
    return { ...CASABLANCA, isDefault: true };
  }
}

async function placeLabel(coords) {
  if (coords.isDefault) return 'الدار البيضاء (افتراضي)';
  try {
    const places = await Location.reverseGeocodeAsync({
      latitude: coords.latitude,
      longitude: coords.longitude,
    });
    const p = places?.[0];
    const parts = [p?.city || p?.subregion, p?.region, p?.country].filter(Boolean);
    return parts.length ? parts.join('، ') : 'موقعك الحالي';
  } catch (e) {
    return 'موقعك الحالي';
  }
}

async function fetchTimings(coords) {
  const unix = Math.floor(Date.now() / 1000);
  const url =
    `https://api.aladhan.com/v1/timings/${unix}` +
    `?latitude=${coords.latitude}&longitude=${coords.longitude}&method=2`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const data = json?.data;
  if (!data?.timings) throw new Error('bad response');
  return data; // { timings, date, meta }
}

// ---------------------------------------------------------------------------
// Salah screen
// ---------------------------------------------------------------------------

// Visual progress between the previous prayer and the next one (0..1).
function prayerProgress(timings, next, now) {
  if (!timings || !next) return 0;
  let prevAt = null;
  for (const p of FIVE) {
    const at = parseTime(timings[p.key]);
    if (at && at <= now) prevAt = at;
  }
  if (!prevAt) {
    const isha = parseTime(timings.Isha);
    if (isha) prevAt = new Date(isha.getTime() - 24 * 60 * 60 * 1000);
  }
  if (!prevAt || next.at <= prevAt) return 0;
  return Math.min(1, Math.max(0, (now - prevAt) / (next.at - prevAt)));
}

export default function SalahScreen() {
  const insets = useSafeAreaInsets();
  const [data, setData] = useState(null);
  const [place, setPlace] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const mounted = useRef(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const coords = await resolveCoords();
      const [result, label] = await Promise.all([
        fetchTimings(coords),
        placeLabel(coords),
      ]);
      if (!mounted.current) return;
      setData(result);
      setPlace(label);
    } catch (e) {
      if (mounted.current) setError(true);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    load();
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => {
      mounted.current = false;
      clearInterval(id);
    };
  }, [load]);

  const timings = data?.timings;
  const next = timings ? computeNext(timings, now) : null;
  const dates = formatDates(data?.date);
  const progress = prayerProgress(timings, next, now);
  const spotlightGradient =
    next?.key === 'Fajr' ? G.dawn : next?.key === 'Isha' ? G.night : G.heroGold;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: 32 + insets.bottom },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader
        icon="mci:mosque"
        gradient={G.emerald}
        title="مواقيت الصلاة"
        subtitle={dates.weekday || 'أوقات الصلوات الخمس لموقعك'}
      />

      {/* Dates */}
      {(!!dates.hijri || !!dates.gregorian) && (
        <View style={styles.dateRow}>
          {!!dates.hijri && (
            <View style={[styles.dateChip, styles.dateChipGold]}>
              <Icon name="mci:calendar-star" size={15} color={C.goldLight} />
              <Text style={[styles.dateText, styles.dateTextGold]}>{dates.hijri}</Text>
            </View>
          )}
          {!!dates.gregorian && (
            <View style={styles.dateChip}>
              <Icon name="ion:calendar" size={15} color={C.muted} />
              <Text style={styles.dateText}>{dates.gregorian}</Text>
            </View>
          )}
        </View>
      )}

      {/* Location + refresh */}
      <View style={styles.placeRow}>
        <View style={styles.placeMain}>
          <Icon name="ion:location" size={18} color={C.goldLight} />
          <Text style={styles.place} numberOfLines={1}>
            {place || 'جارٍ تحديد الموقع…'}
          </Text>
        </View>
        {loading ? (
          <View style={styles.refreshLoading}>
            <ActivityIndicator color={C.gold} size="small" />
          </View>
        ) : (
          <IconButton icon="ion:refresh" onPress={load} label="تحديث الموقع" />
        )}
      </View>

      {/* Loading */}
      {loading && !data && <LoadingState message="جارٍ تحميل مواقيت الصلاة…" />}

      {/* Error */}
      {error && !loading && (
        <ErrorState
          message="تعذّر تحميل مواقيت الصلاة. تحقق من الاتصال بالإنترنت ثم حاول مجدداً."
          onRetry={load}
        />
      )}

      {/* Next prayer spotlight */}
      {next && (
        <LinearGradient
          colors={spotlightGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.spotlight}
        >
          <View style={styles.spotlightGlow} />
          <IconMedallion icon={next.icon} gradient={next.gradient} size={56} iconSize={28} />
          <Text style={styles.spotlightLabel}>الصلاة القادمة</Text>
          <Text style={styles.spotlightName}>{next.name}</Text>
          <View style={styles.spotlightTimeRow}>
            <Icon name="ion:time" size={18} color={C.goldLight} />
            <Text style={styles.spotlightTime}>{formatTime(next.at)}</Text>
          </View>
          <View style={styles.countdownPill}>
            <Icon name="ion:timer" size={17} color={C.goldLight} />
            <Text style={styles.countdownText}>
              متبقي {countdownText(next.at, now)}
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <LinearGradient
              colors={G.gold}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 0 }}
              style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]}
            />
          </View>
        </LinearGradient>
      )}

      {/* Prayer cards */}
      {timings &&
        PRAYERS.map((p) => {
          const at = parseTime(timings[p.key]);
          const isNext = next?.key === p.key;
          const passed = at && at <= now && !isNext;
          return (
            <View
              key={p.key}
              style={[styles.card, isNext && styles.cardNext, passed && styles.cardPassed]}
            >
              <View style={styles.cardMain}>
                <IconMedallion icon={p.icon} gradient={p.gradient} size={48} iconSize={24} />
                <View>
                  <Text style={[styles.cardName, isNext && styles.cardNameNext]}>
                    {p.name}
                  </Text>
                  {isNext ? (
                    <View style={styles.nextBadge}>
                      <Icon name="ion:timer" size={12} color={C.ink} />
                      <Text style={styles.nextBadgeText}>القادمة</Text>
                    </View>
                  ) : passed ? (
                    <View style={styles.passedRow}>
                      <Icon name="ion:checkmark-circle" size={14} color={C.green} />
                      <Text style={styles.passedText}>حان وقتها</Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={styles.cardTimeWrap}>
                {passed && (
                  <Icon name="ion:checkmark" size={18} color={C.green} />
                )}
                <Text style={[styles.cardTime, isNext && styles.cardTimeNext]}>
                  {formatTime(at)}
                </Text>
              </View>
            </View>
          );
        })}

      {!!timings?.Sunrise && (
        <View style={styles.sunriseRow}>
          <Icon name="ion:sunny-outline" size={17} color={C.goldLight} />
          <Text style={styles.sunriseText}>
            شروق الشمس اليوم: {formatTime(parseTime(timings.Sunrise))}
          </Text>
        </View>
      )}

      {!!timings && (
        <View style={styles.noteRow}>
          <Icon name="ion:information-circle" size={16} color={C.faint} />
          <Text style={styles.note}>
            المواقيت حسب طريقة الحساب المعتمدة (رابطة العالم الإسلامي) وتقريباً
            لموقعك، يُرجى التأكد من مسجد حيّك.
          </Text>
        </View>
      )}

      {/* المناسبات الإسلامية القادمة — كما في الموقع أسفل مواقيت الصلاة */}
      <OccasionsSection now={now} />
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const rtl = { textAlign: 'right', writingDirection: 'rtl' };

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },

  dateRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  dateChipGold: { borderColor: C.borderSoft, backgroundColor: 'rgba(245,158,11,0.08)' },
  dateText: { fontFamily: F.cairoBold, fontSize: 13, color: C.muted, flexShrink: 1 },
  dateTextGold: { color: C.goldLight },

  placeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
    ...shadowSoft,
  },
  placeMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  place: { flex: 1, fontFamily: F.cairo, fontSize: 14, color: C.text, ...rtl },
  refreshLoading: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
  },

  spotlight: {
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.xl,
    paddingVertical: 26,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginBottom: 16,
    overflow: 'hidden',
    ...shadow,
  },
  spotlightGlow: {
    position: 'absolute',
    top: -80,
    alignSelf: 'center',
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(245,158,11,0.13)',
  },
  spotlightLabel: { fontFamily: F.cairo, fontSize: 14, color: C.muted, marginTop: 12 },
  spotlightName: {
    fontFamily: F.amiri,
    fontSize: 52,
    lineHeight: 70,
    color: C.cream,
    textAlign: 'center',
  },
  spotlightTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  spotlightTime: { fontFamily: F.cairoBold, fontSize: 20, color: C.goldLight },
  countdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  countdownText: { fontFamily: F.cairoBold, fontSize: 17, color: C.text },
  progressTrack: {
    alignSelf: 'stretch',
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
    flexDirection: 'row',
    marginTop: 18,
  },
  progressFill: { height: '100%', borderRadius: 3 },

  card: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    ...shadowSoft,
  },
  cardNext: { borderColor: C.gold, backgroundColor: C.surface2, ...shadow },
  cardPassed: { opacity: 0.62 },
  cardMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardName: { fontFamily: F.amiri, fontSize: 24, lineHeight: 36, color: C.text, ...rtl },
  cardNameNext: { color: C.goldLight },
  nextBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: C.gold,
    borderRadius: R.pill,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  nextBadgeText: { fontFamily: F.cairoBold, fontSize: 11, color: C.ink },
  passedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  passedText: { fontFamily: F.cairo, fontSize: 12, color: C.green },
  cardTimeWrap: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cardTime: { fontFamily: F.cairo, fontSize: 17, color: C.muted },
  cardTimeNext: { fontFamily: F.cairoBold, color: C.cream },

  sunriseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginTop: 2,
    marginBottom: 10,
  },
  sunriseText: { flex: 1, fontFamily: F.cairoBold, fontSize: 14, color: C.goldLight, ...rtl },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: 8 },
  note: {
    flex: 1,
    fontFamily: F.cairo,
    fontSize: 12,
    lineHeight: 19,
    color: C.faint,
    ...rtl,
  },
});
