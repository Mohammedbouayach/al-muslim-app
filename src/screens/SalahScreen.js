import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  OutlineButton,
  PrimaryButton,
  ScreenHeader,
  SearchBar,
  ErrorState,
  LoadingState,
} from '../components/ui';

// ---------------------------------------------------------------------------
// Constants & helpers
// ---------------------------------------------------------------------------

const CASABLANCA = { latitude: 33.5731, longitude: -7.5898 };

// مفتاح حفظ موقع الصلاة: يُحفظ مرة واحدة ويُستعمل في كل فتح،
// ولا يُحدَّث إلا إذا ضغط المستخدم «تحديث موقعي» أو اختار مدينة أخرى.
const SALAH_LOCATION_KEY = 'salah-location-v1';

// مدن مغربية بإحداثيات مراكزها لحساب مواقيت الصلاة فيها
const MOROCCAN_CITIES = [
  { name: 'الدار البيضاء', latitude: 33.5731, longitude: -7.5898 },
  { name: 'الرباط', latitude: 34.0209, longitude: -6.8416 },
  { name: 'سلا', latitude: 34.0531, longitude: -6.7985 },
  { name: 'تمارة', latitude: 33.9287, longitude: -6.9067 },
  { name: 'مراكش', latitude: 31.6295, longitude: -7.9811 },
  { name: 'فاس', latitude: 34.0181, longitude: -5.0078 },
  { name: 'مكناس', latitude: 33.8935, longitude: -5.5547 },
  { name: 'طنجة', latitude: 35.7595, longitude: -5.8340 },
  { name: 'تطوان', latitude: 35.5889, longitude: -5.3626 },
  { name: 'أكادير', latitude: 30.4278, longitude: -9.5981 },
  { name: 'وجدة', latitude: 34.6814, longitude: -1.9086 },
  { name: 'القنيطرة', latitude: 34.2610, longitude: -6.5802 },
  { name: 'المحمدية', latitude: 33.6866, longitude: -7.3829 },
  { name: 'الجديدة', latitude: 33.2316, longitude: -8.5007 },
  { name: 'آسفي', latitude: 32.2994, longitude: -9.2372 },
  { name: 'خريبكة', latitude: 32.8811, longitude: -6.9063 },
  { name: 'بني ملال', latitude: 32.3373, longitude: -6.3498 },
  { name: 'العيون', latitude: 27.1253, longitude: -13.1625 },
  { name: 'الداخلة', latitude: 23.6848, longitude: -15.9579 },
  { name: 'الحسيمة', latitude: 35.2517, longitude: -3.9372 },
  { name: 'الناظور', latitude: 35.1688, longitude: -2.9335 },
  { name: 'العرائش', latitude: 35.1932, longitude: -6.1557 },
  { name: 'القصر الكبير', latitude: 35.0012, longitude: -5.9039 },
  { name: 'شفشاون', latitude: 35.1688, longitude: -5.2636 },
  { name: 'وزان', latitude: 34.8006, longitude: -5.5786 },
  { name: 'تازة', latitude: 34.2100, longitude: -4.0100 },
  { name: 'إفران', latitude: 33.5228, longitude: -5.1106 },
  { name: 'ميدلت', latitude: 32.6852, longitude: -4.7450 },
  { name: 'الرشيدية', latitude: 31.9314, longitude: -4.4244 },
  { name: 'ورزازات', latitude: 30.9335, longitude: -6.9370 },
  { name: 'زاكورة', latitude: 30.3324, longitude: -5.8384 },
  { name: 'تارودانت', latitude: 30.4703, longitude: -8.8767 },
  { name: 'تزنيت', latitude: 29.6974, longitude: -9.7316 },
  { name: 'كلميم', latitude: 28.9870, longitude: -10.0574 },
  { name: 'طانطان', latitude: 28.4378, longitude: -11.1032 },
  { name: 'بوجدور', latitude: 26.1225, longitude: -14.4845 },
  { name: 'السمارة', latitude: 26.7391, longitude: -11.6707 },
  { name: 'بركان', latitude: 34.9200, longitude: -2.3200 },
  { name: 'جرادة', latitude: 34.3100, longitude: -2.1600 },
  { name: 'تاوريرت', latitude: 34.4100, longitude: -2.8900 },
  { name: 'فكيك', latitude: 32.1167, longitude: -1.2333 },
  { name: 'سطات', latitude: 33.0010, longitude: -7.6167 },
  { name: 'برشيد', latitude: 33.2650, longitude: -7.5870 },
  { name: 'بنسليمان', latitude: 33.6180, longitude: -7.1180 },
  { name: 'الصخيرات', latitude: 33.8527, longitude: -7.0314 },
  { name: 'بوزنيقة', latitude: 33.7897, longitude: -7.1587 },
  { name: 'الخميسات', latitude: 33.8240, longitude: -6.0650 },
  { name: 'سيدي قاسم', latitude: 34.2210, longitude: -5.7070 },
  { name: 'سيدي سليمان', latitude: 34.2614, longitude: -5.9260 },
  { name: 'اليوسفية', latitude: 32.2500, longitude: -8.5333 },
  { name: 'شيشاوة', latitude: 31.5383, longitude: -8.7631 },
  { name: 'قلعة السراغنة', latitude: 32.0583, longitude: -7.4083 },
  { name: 'الفقيه بن صالح', latitude: 32.5000, longitude: -6.6833 },
  { name: 'خنيفرة', latitude: 32.9400, longitude: -5.6700 },
  { name: 'أزيلال', latitude: 31.9667, longitude: -6.5667 },
  { name: 'الحاجب', latitude: 33.6833, longitude: -5.3667 },
  { name: 'صفرو', latitude: 33.8333, longitude: -4.8333 },
  { name: 'جرسيف', latitude: 34.2333, longitude: -3.3500 },
  { name: 'الدريوش', latitude: 35.0167, longitude: -3.4000 },
  { name: 'الفنيدق', latitude: 35.8500, longitude: -5.3500 },
  { name: 'المضيق', latitude: 35.6833, longitude: -5.3167 },
  { name: 'أصيلة', latitude: 35.4667, longitude: -6.0333 },
  { name: 'أزمور', latitude: 33.2833, longitude: -8.3500 },
  { name: 'سيدي بنور', latitude: 32.6500, longitude: -8.4333 },
  { name: 'وادي زم', latitude: 32.8667, longitude: -6.5667 },
  { name: 'أبي الجعد', latitude: 32.7500, longitude: -6.4000 },
  { name: 'قصبة تادلة', latitude: 32.6000, longitude: -6.2667 },
  { name: 'دمنات', latitude: 31.7333, longitude: -7.0000 },
  { name: 'إمنتانوت', latitude: 31.1667, longitude: -8.8500 },
  { name: 'أولاد تايمة', latitude: 30.4167, longitude: -9.2167 },
  { name: 'بيوكرى', latitude: 30.2500, longitude: -9.4667 },
  { name: 'إنزكان', latitude: 30.3667, longitude: -9.5333 },
  { name: 'الصويرة', latitude: 31.5085, longitude: -9.7595 },
  { name: 'تنغير', latitude: 31.5167, longitude: -5.5333 },
  { name: 'أرفود', latitude: 31.4333, longitude: -4.2333 },
  { name: 'الريصاني', latitude: 31.2833, longitude: -4.2667 },
  { name: 'زايو', latitude: 34.9500, longitude: -2.7333 },
  { name: 'العروي', latitude: 35.0333, longitude: -3.0167 },
  { name: 'أحفير', latitude: 34.9500, longitude: -2.1000 },
  { name: 'السعيدية', latitude: 35.0833, longitude: -2.2333 },
];

// تطبيع عربي للبحث في أسماء المدن
function normalizeAr(str) {
  return String(str || '')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
}

async function readSavedLocation() {
  try {
    const raw = await AsyncStorage.getItem(SALAH_LOCATION_KEY);
    if (!raw) return null;
    const loc = JSON.parse(raw);
    if (
      typeof loc?.latitude === 'number' &&
      typeof loc?.longitude === 'number' &&
      typeof loc?.label === 'string'
    ) {
      return loc;
    }
    return null;
  } catch (e) {
    return null;
  }
}

async function saveLocation(loc) {
  try {
    await AsyncStorage.setItem(SALAH_LOCATION_KEY, JSON.stringify(loc));
  } catch (e) {
    // الحفظ غير متاح: المواقيت تظهر رغم ذلك لهذه المرة
  }
}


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
  const [savedLoc, setSavedLoc] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const mounted = useRef(true);

  // جلب المواقيت لموقع محدد (محفوظ أو مدينة مختارة) دون لمس GPS
  const loadFor = useCallback(async (loc) => {
    setLoading(true);
    setError(false);
    try {
      const result = await fetchTimings(loc);
      if (!mounted.current) return;
      setData(result);
      setPlace(loc.label);
      setSavedLoc(loc);
    } catch (e) {
      if (mounted.current) setError(true);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  // عند الفتح: إن وُجد موقع محفوظ يُستعمل مباشرة دون تحديث GPS،
  // وإلا يُحدَّد الموقع الحالي مرة واحدة ويُحفظ للمرات القادمة.
  const init = useCallback(async () => {
    const saved = await readSavedLocation();
    if (saved) {
      loadFor(saved);
      return;
    }
    setLoading(true);
    setError(false);
    try {
      const coords = await resolveCoords();
      const label = await placeLabel(coords);
      const loc = {
        mode: coords.isDefault ? 'default' : 'gps',
        label,
        latitude: coords.latitude,
        longitude: coords.longitude,
        savedAt: Date.now(),
      };
      await saveLocation(loc);
      loadFor(loc);
    } catch (e) {
      if (mounted.current) {
        setError(true);
        setLoading(false);
      }
    }
  }, [loadFor]);

  // تحديث الموقع الحالي بطلب صريح من المستخدم فقط، ثم حفظ النتيجة
  const refreshLocation = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const coords = await resolveCoords();
      const label = await placeLabel(coords);
      const loc = {
        mode: coords.isDefault ? 'default' : 'gps',
        label,
        latitude: coords.latitude,
        longitude: coords.longitude,
        savedAt: Date.now(),
      };
      await saveLocation(loc);
      loadFor(loc);
    } catch (e) {
      if (mounted.current) {
        setError(true);
        setLoading(false);
      }
    }
  }, [loadFor]);

  // اختيار مدينة مغربية: تُحفظ وتصبح هي موقع المواقيت حتى يغيّرها المستخدم
  const chooseCity = useCallback(
    async (city) => {
      const loc = {
        mode: 'city',
        label: `${city.name}، المغرب`,
        cityName: city.name,
        latitude: city.latitude,
        longitude: city.longitude,
        savedAt: Date.now(),
      };
      setPickerOpen(false);
      setCityQuery('');
      await saveLocation(loc);
      loadFor(loc);
    },
    [loadFor]
  );

  const retry = useCallback(() => {
    if (savedLoc) loadFor(savedLoc);
    else init();
  }, [savedLoc, loadFor, init]);

  useEffect(() => {
    mounted.current = true;
    init();
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => {
      mounted.current = false;
      clearInterval(id);
    };
  }, [init]);

  const filteredCities = MOROCCAN_CITIES.filter((c) =>
    normalizeAr(c.name).includes(normalizeAr(cityQuery))
  );
  const savedDateText = savedLoc?.savedAt
    ? (() => {
        const d = new Date(savedLoc.savedAt);
        return `${num(d.getDate())}/${num(d.getMonth() + 1)}/${num(d.getFullYear())}`;
      })()
    : '';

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

      {/* الموقع المحفوظ + اختيار مدينة / تحديث الموقع */}
      <View style={styles.placeRow}>
        <View style={styles.placeMain}>
          <Icon name="ion:location" size={18} color={C.goldLight} />
          <View style={styles.placeTexts}>
            <Text style={styles.place} numberOfLines={1}>
              {place || 'جارٍ تحديد الموقع…'}
            </Text>
            {!!savedLoc && (
              <Text style={styles.placeSub} numberOfLines={1}>
                {savedLoc.mode === 'city'
                  ? 'مدينة مختارة ومحفوظة'
                  : savedLoc.mode === 'default'
                    ? 'موقع افتراضي محفوظ'
                    : 'موقعك الحالي محفوظ'}
                {savedDateText ? ` • حُفظ في ${savedDateText}` : ''}
              </Text>
            )}
          </View>
        </View>
        {loading && (
          <View style={styles.refreshLoading}>
            <ActivityIndicator color={C.gold} size="small" />
          </View>
        )}
      </View>
      <View style={styles.placeActions}>
        <PrimaryButton
          title="اختيار المدينة "
          icon="ion:business"
          onPress={() => setPickerOpen(true)}
          style={styles.placeActionBtn}
        />
        <OutlineButton
          title="تحديث موقعي"
          icon="ion:navigate"
          onPress={refreshLocation}
          style={styles.placeActionBtn}
        />
      </View>

      {/* نافذة اختيار المدينة */}
      <Modal
        visible={pickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[styles.modalSheet, { paddingBottom: 16 + insets.bottom }]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleWrap}>
                <Text style={styles.modalTitle}>اختر مدينة مغربية</Text>
                <Text style={styles.modalSub}>
                  {num(MOROCCAN_CITIES.length)} مدينة • اختيارك يُحفظ تلقائياً
                </Text>
              </View>
              <IconButton
                icon="ion:close"
                onPress={() => setPickerOpen(false)}
                label="إغلاق"
              />
            </View>
            <SearchBar
              value={cityQuery}
              onChangeText={setCityQuery}
              placeholder="ابحث عن مدينة…"
              style={styles.citySearch}
            />
            <ScrollView
              style={styles.cityList}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {filteredCities.map((city) => {
                const selected =
                  savedLoc?.mode === 'city' && savedLoc?.cityName === city.name;
                return (
                  <Pressable
                    key={city.name}
                    onPress={() => chooseCity(city)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [
                      styles.cityRow,
                      selected && styles.cityRowSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Icon
                      name="ion:location-outline"
                      size={18}
                      color={selected ? C.goldLight : C.faint}
                    />
                    <Text
                      style={[styles.cityName, selected && styles.cityNameSelected]}
                    >
                      {city.name}
                    </Text>
                    {selected && (
                      <Icon name="ion:checkmark-circle" size={20} color={C.gold} />
                    )}
                  </Pressable>
                );
              })}
              {filteredCities.length === 0 && (
                <Text style={styles.cityEmpty}>
                  لا توجد مدينة بهذا الاسم، جرّب كتابة أخرى.
                </Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Loading */}
      {loading && !data && <LoadingState message="جارٍ تحميل مواقيت الصلاة…" />}

      {/* Error */}
      {error && !loading && (
        <ErrorState
          message="تعذّر تحميل مواقيت الصلاة. تحقق من الاتصال بالإنترنت ثم حاول مجدداً."
          onRetry={retry}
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
    marginBottom: 10,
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

  placeTexts: { flex: 1 },
  placeSub: { fontFamily: F.cairo, fontSize: 12, color: C.faint, marginTop: 1, ...rtl },
  placeActions: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  placeActionBtn: { flex: 1 },
  pressed: { opacity: 0.75 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: C.bg,
    borderTopWidth: 1,
    borderColor: C.borderSoft,
    borderTopLeftRadius: R.xl,
    borderTopRightRadius: R.xl,
    paddingHorizontal: 16,
    paddingTop: 16,
    maxHeight: '86%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitleWrap: { flex: 1 },
  modalTitle: { fontFamily: F.amiri, fontSize: 26, lineHeight: 38, color: C.cream, ...rtl },
  modalSub: { fontFamily: F.cairo, fontSize: 12, color: C.faint, ...rtl },
  citySearch: { marginBottom: 10 },
  cityList: { flexGrow: 0 },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 8,
  },
  cityRowSelected: { borderColor: C.gold, backgroundColor: C.surface2 },
  cityName: { flex: 1, fontFamily: F.cairoBold, fontSize: 16, color: C.text, ...rtl },
  cityNameSelected: { color: C.goldLight },
  cityEmpty: {
    fontFamily: F.cairo,
    fontSize: 14,
    color: C.muted,
    textAlign: 'center',
    paddingVertical: 24,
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
