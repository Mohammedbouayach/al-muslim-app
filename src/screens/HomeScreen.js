import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, shadow, shadowSoft } from '../theme';
import { num, normalizeDigits } from '../utils/numbers';
import { Icon, IconMedallion, SectionTitle } from '../components/ui';
import quotesData from '../data/quotesAll.json';

// ---------------------------------------------------------------------------
// Constants & helpers
// ---------------------------------------------------------------------------

const CASABLANCA = { latitude: 33.5731, longitude: -7.5898 };

// نفس مفتاح الحفظ المستعمل في قسم الصلاة: الموقع أو المدينة المحفوظة هناك
// هي التي تُستعمل هنا في «الصلاة القادمة»، ولا تتغير إلا من قسم الصلاة.
const SALAH_LOCATION_KEY = 'salah-location-v1';

const PRAYERS = [
  { key: 'Fajr', name: 'الفجر' },
  { key: 'Dhuhr', name: 'الظهر' },
  { key: 'Asr', name: 'العصر' },
  { key: 'Maghrib', name: 'المغرب' },
  { key: 'Isha', name: 'العشاء' },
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
  for (const p of PRAYERS) {
    const at = parseTime(timings?.[p.key]);
    if (at && at > now) return { ...p, at };
  }
  // All of today's prayers passed -> tomorrow's Fajr (same clock time).
  const fajr = parseTime(timings?.Fajr);
  if (!fajr) return null;
  const at = new Date(fajr.getTime() + 24 * 60 * 60 * 1000);
  return { ...PRAYERS[0], at };
}

function countdownText(target, now) {
  const diff = Math.max(0, Math.floor((target - now) / 1000));
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  const pad = (n) => num(String(n).padStart(2, '0'));
  return h > 0
    ? `بعد ${pad(h)}:${pad(m)}:${pad(s)}`
    : `بعد ${pad(m)}:${pad(s)}`;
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
  const timings = json?.data?.timings;
  if (!timings) throw new Error('bad response');
  return timings;
}

// ---------------------------------------------------------------------------
// Next prayer mini card (own 1s ticker so the whole screen doesn't re-render)
// ---------------------------------------------------------------------------

function NextPrayerCard({ go }) {
  const [timings, setTimings] = useState(null);
  const [place, setPlace] = useState('');
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      try {
        // الموقع المحفوظ من قسم الصلاة أولاً، دون أي تحديث GPS.
        // لا يُحدَّد الموقع الحالي إلا أول مرة إذا لم يوجد حفظ بعد،
        // ثم يُحفظ بنفس الصيغة ليتشاركه قسما الرئيسية والصلاة.
        let loc = await readSavedLocation();
        if (!loc) {
          const coords = await resolveCoords();
          const label = await placeLabel(coords);
          loc = {
            mode: coords.isDefault ? 'default' : 'gps',
            label,
            latitude: coords.latitude,
            longitude: coords.longitude,
            savedAt: Date.now(),
          };
          AsyncStorage.setItem(SALAH_LOCATION_KEY, JSON.stringify(loc)).catch(
            () => {}
          );
        }
        const t = await fetchTimings(loc);
        if (!mounted.current) return;
        setTimings(t);
        setPlace(loc.label);
      } catch (e) {
        if (mounted.current) setError(true);
      }
    })();
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => {
      mounted.current = false;
      clearInterval(id);
    };
  }, []);

  const next = timings ? computeNext(timings, now) : null;

  return (
    <Pressable
      onPress={() => go('salah')}
      style={({ pressed }) => [pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel="مواقيت الصلاة"
    >
      <LinearGradient
        colors={G.emerald}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.prayerCard}
      >
        <View style={styles.prayerCardHead}>
          <View style={styles.prayerCardTitleRow}>
            <IconMedallion icon="mci:mosque" gradient={G.gold} size={42} iconSize={22} />
            <View>
              <Text style={styles.prayerCardTitle}>الصلاة القادمة</Text>
              <View style={styles.placeRow}>
                <Icon name="ion:location" size={13} color="rgba(255,255,255,0.85)" />
                <Text style={styles.prayerCardPlace}>
                  {place || 'جارٍ تحديد الموقع…'}
                </Text>
              </View>
            </View>
          </View>
          <Icon name="ion:chevron-back" size={20} color="rgba(255,255,255,0.85)" />
        </View>

        {!timings && !error && (
          <View style={styles.prayerLoading}>
            <ActivityIndicator color="#fff" />
            <Text style={styles.prayerMuted}>جارٍ تحميل المواقيت…</Text>
          </View>
        )}

        {error && (
          <View style={styles.prayerLoading}>
            <Icon name="ion:cloud-offline-outline" size={20} color="#fff" />
            <Text style={styles.prayerMuted}>
              تعذّر تحميل مواقيت الصلاة، تحقق من الاتصال بالإنترنت.
            </Text>
          </View>
        )}

        {next && (
          <View style={styles.prayerRow}>
            <View style={styles.prayerMain}>
              <Text style={styles.prayerName}>{next.name}</Text>
              <View style={styles.placeRow}>
                <Icon name="ion:time" size={16} color={C.cream} />
                <Text style={styles.prayerTime}>{formatTime(next.at)}</Text>
              </View>
            </View>
            <View style={styles.countdownPill}>
              <Icon name="ion:timer" size={16} color="#fff" />
              <Text style={styles.countdownText}>{countdownText(next.at, now)}</Text>
            </View>
          </View>
        )}
      </LinearGradient>
    </Pressable>
  );
}


// ---------------------------------------------------------------------------
// Daily features: verse of the day, hadith of the day, streak / khatma / wird
// Verse text comes ONLY from the AlQuran Cloud API (cached per day); if the
// fetch fails and nothing is cached we show the local quote instead — a
// verse is never invented. Hadith text comes from hadeethenc, same rule.
// ---------------------------------------------------------------------------

function dateKey(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function dayOfYear() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  return Math.floor((now - start) / 86400000);
}

async function fetchJsonTimeout(url, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (Linux; Android) AlMuslimApp' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function shareText(message) {
  Share.share({ message }).catch(() => {});
}

function SharePill({ onPress, dark }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.sharePill,
        dark && styles.sharePillDark,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel="مشاركة"
      hitSlop={6}
    >
      <Icon name="ion:share-social" size={15} color={dark ? C.goldLight : C.goldDeep} />
      <Text style={[styles.sharePillText, dark && styles.sharePillTextDark]}>مشاركة</Text>
    </Pressable>
  );
}

// Curated references (surah:ayah) rotated deterministically by day of year.
const VERSE_REFS = [
  '2:152', '2:186', '2:286', '3:139', '13:28', '14:7', '40:60', '65:3',
  '94:5', '94:6', '2:45', '3:200', '29:69', '39:53', '8:46', '16:97',
  '2:153', '3:160', '9:51', '14:34', '55:13', '21:87', '28:24', '7:55',
];
const VERSE_CACHE_KEY = 'home:verseOfDay';
const HADITH_CACHE_KEY = 'home:hadithOfDay';

function VerseOfDay({ quote, go }) {
  const [verse, setVerse] = useState(null); // {text, surahName, numberInSurah}
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(VERSE_CACHE_KEY);
        const cached = raw ? JSON.parse(raw) : null;
        if (cached?.date === dateKey() && cached?.text) {
          if (alive) setVerse(cached);
          return;
        }
        const ref = VERSE_REFS[dayOfYear() % VERSE_REFS.length];
        const json = await fetchJsonTimeout(
          `https://api.alquran.cloud/v1/ayah/${ref}/quran-uthmani`
        );
        const d = json?.data;
        if (!d?.text || !d?.surah?.name) throw new Error('bad verse');
        const v = {
          date: dateKey(),
          text: d.text,
          surahName: d.surah.name,
          numberInSurah: d.numberInSurah,
        };
        AsyncStorage.setItem(VERSE_CACHE_KEY, JSON.stringify(v)).catch(() => {});
        if (alive) setVerse(v);
      } catch (e) {
        // Offline: reuse any cached verse, else fall back to the quote.
        try {
          const raw = await AsyncStorage.getItem(VERSE_CACHE_KEY);
          const cached = raw ? JSON.parse(raw) : null;
          if (alive && cached?.text) setVerse(cached);
          else if (alive) setFailed(true);
        } catch (err) {
          if (alive) setFailed(true);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (failed && quote) {
    return (
      <View style={styles.verseCard}>
        <View style={styles.dailyHead}>
          <IconMedallion icon="mci:format-quote-open" gradient={G.rose} size={40} iconSize={20} />
          <Text style={styles.dailyLabelDark}>اقتباس اليوم</Text>
          <SharePill
            onPress={() => shareText(`«${quote.text}»${quote.author ? `\n— ${quote.author}` : ''}`)}
          />
        </View>
        <Text style={styles.verseText}>«{quote.text}»</Text>
        {!!quote.author && <Text style={styles.dailyRefDark}>— {quote.author}</Text>}
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => go('quran')}
      style={({ pressed }) => [styles.verseCard, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel="آية اليوم — افتح المصحف"
    >
      <View style={styles.dailyHead}>
        <IconMedallion icon="mci:book-open-page-variant" gradient={G.gold} size={40} iconSize={20} />
        <Text style={styles.dailyLabelDark}>آية اليوم</Text>
        {verse && (
          <SharePill
            onPress={() =>
              shareText(
                `﴿${verse.text}﴾\n[${verse.surahName} — الآية ${verse.numberInSurah}]`
              )
            }
          />
        )}
      </View>
      {verse ? (
        <>
          <Text style={styles.verseText}>﴿{normalizeDigits(verse.text)}﴾</Text>
          <Text style={styles.dailyRefDark}>
            {verse.surahName} • الآية {num(verse.numberInSurah)}
          </Text>
        </>
      ) : (
        <View style={styles.dailyLoading}>
          <ActivityIndicator color={C.goldDeep} />
          <Text style={styles.dailyLoadingTextDark}>جارٍ تحميل آية اليوم…</Text>
        </View>
      )}
    </Pressable>
  );
}

// Bundled fallback hadiths (verbatim from hadeethenc, fetched 2026-12-31)
// so the card is never empty when the network/API fails.
const FALLBACK_HADITHS = [
  {
    "text": "عَنْ أَبِي مُحَمَّدٍ عَبْدِ اللَّهِ بْنِ عَمْرِو بْنِ العَاصِ رَضِيَ اللَّهُ عَنْهُمَا، قَالَ: قَالَ رَسُولُ اللَّهِ صَلَّى اللهُ عَلَيْهِ وَسَلَّمَ: «لَا يُؤْمِنُ أَحَدُكُمْ حَتَّى يَكُونَ هَوَاهُ تَبَعًا لِمَا جِئْتُ بِهِ».",
    "attribution": "رويناه في كتاب الحجة بإسناد صحيح",
    "grade": "قال النووي: حديث صحيح"
  },
  {
    "text": "عن أبي بكرة رضي الله عنه قال: قال النبي صلى الله عليه وسلم: «‌أَلَا ‌أُنَبِّئُكُمْ بِأَكْبَرِ الْكَبَائِرِ؟» ثَلَاثًا، قَالُوا: بَلَى يَا رَسُولَ اللهِ، قَالَ: «الْإِشْرَاكُ بِاللهِ، وَعُقُوقُ الْوَالِدَيْنِ» وَجَلَسَ وَكَانَ مُتَّكِئًا، فَقَالَ: «أَلَا وَقَوْلُ الزُّورِ»، قَالَ: فَمَا زَالَ يُكَرِّرُهَا حَتَّى قُلْنَا: لَيْتَهُ سَكَتَ.",
    "attribution": "متفق عليه",
    "grade": "صحيح"
  },
  {
    "text": "عن المِقدام بن معدي كرب رضي الله عنه عن النبي صلى الله عليه وسلم قال: «إِذَا أَحَبَّ الرَّجُلُ أَخَاهُ فَلْيُخْبِرْهُ أَنَّهُ يُحِبُّهُ».",
    "attribution": "رواه أبو داود والترمذي والنسائي في الكبرى وأحمد",
    "grade": "صحيح"
  },
  {
    "text": "عن عبد الله بن عمرو بن العاص رضي الله عنهما عن النبي صلى الله عليه وسلم قال: «الْكَبَائِرُ: الْإِشْرَاكُ بِاللهِ، وَعُقُوقُ الْوَالِدَيْنِ، وَقَتْلُ النَّفْسِ، وَالْيَمِينُ الْغَمُوسُ».",
    "attribution": "رواه البخاري",
    "grade": "صحيح"
  },
  {
    "text": "عَنْ أَبِي هُرَيْرَةَ قَالَ: قَالَ النَّبِيُّ صَلَّى اللهُ عَلَيْهِ وَسَلَّمَ: «السَّاعِي عَلَى الأَرْمَلَةِ وَالمِسْكِينِ، كَالْمُجَاهِدِ فِي سَبِيلِ اللَّهِ، أَوِ القَائِمِ اللَّيْلَ الصَّائِمِ النَّهَارَ».",
    "attribution": "متفق عليه",
    "grade": "صحيح"
  },
  {
    "text": "عن أبي هريرة رضي الله عنه عن النبي صلى الله عليه وسلم قال: «اجْتَنِبُوا السَّبْعَ الْمُوبِقَاتِ»، قَالُوا: يَا رَسُولَ اللهِ وَمَا هُنَّ؟ قَالَ: «الشِّرْكُ بِاللهِ، وَالسِّحْرُ، وَقَتْلُ النَّفْسِ الَّتِي حَرَّمَ اللهُ إِلَّا بِالْحَقِّ، وَأَكْلُ الرِّبَا، وَأَكْلُ مَالِ الْيَتِيمِ، وَالتَّوَلِّي يَوْمَ الزَّحْفِ، وَقَذْفُ الْمُحْصَنَاتِ الْمُؤْمِنَاتِ الْغَافِلَاتِ».",
    "attribution": "متفق عليه",
    "grade": "صحيح"
  },
  {
    "text": "عن أبي هريرة رضي الله عنه قال: قال رسول الله صلى الله عليه وسلم: «قَالَ اللهُ تَبَارَكَ وَتَعَالَى: أَنَا أَغْنَى الشُّرَكَاءِ عَنِ الشِّرْكِ، مَنْ عَمِلَ عَمَلًا أَشْرَكَ فِيهِ مَعِي غَيْرِي تَرَكْتُهُ وَشِرْكَهُ».",
    "attribution": "رواه مسلم",
    "grade": "صحيح"
  }
];

async function fetchHadithOfDay() {
  let lastError = null;
  // 3 attempts with growing delay; vary page so a bad page doesn't block us.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const page = ((dayOfYear() + attempt) % 12) + 1;
      const list = await fetchJsonTimeout(
        `https://hadeethenc.com/api/v1/hadeeths/list/?language=ar&category_id=5&page=${page}&per_page=20`,
        15000
      );
      const items = Array.isArray(list?.data) ? list.data : [];
      if (!items.length) throw new Error('empty list');
      const pick = items[(dayOfYear() + attempt) % items.length];
      const one = await fetchJsonTimeout(
        `https://hadeethenc.com/api/v1/hadeeths/one/?language=ar&id=${pick.id}`,
        15000
      );
      if (!one?.hadeeth) throw new Error('bad hadith');
      return {
        date: dateKey(),
        text: one.hadeeth,
        attribution: one.attribution || '',
        grade: one.grade || '',
      };
    } catch (e) {
      lastError = e;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  throw lastError || new Error('hadith fetch failed');
}

function HadithOfDay({ go }) {
  const [hadith, setHadith] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      // 1) Today's cache first — instant display.
      try {
        const raw = await AsyncStorage.getItem(HADITH_CACHE_KEY);
        const cached = raw ? JSON.parse(raw) : null;
        if (cached?.date === dateKey() && cached?.text) {
          if (alive) { setHadith(cached); setLoading(false); }
          return;
        }
      } catch (e) {}
      // 2) Network with retries.
      try {
        const h = await fetchHadithOfDay();
        AsyncStorage.setItem(HADITH_CACHE_KEY, JSON.stringify(h)).catch(() => {});
        if (alive) { setHadith(h); setLoading(false); }
        return;
      } catch (e) {}
      // 3) Any older cache, else bundled fallback — card never empty.
      try {
        const raw = await AsyncStorage.getItem(HADITH_CACHE_KEY);
        const cached = raw ? JSON.parse(raw) : null;
        if (cached?.text) {
          if (alive) { setHadith(cached); setLoading(false); }
          return;
        }
      } catch (e) {}
      if (alive) {
        setHadith(FALLBACK_HADITHS[dayOfYear() % FALLBACK_HADITHS.length]);
        setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [reloadKey]);

  return (
    <Pressable
      onPress={() => go('more', 'hadith')}
      style={({ pressed }) => [pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel="حديث اليوم — افتح قسم الأحاديث"
    >
      <LinearGradient
        colors={G.night}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hadithCard}
      >
        <View style={styles.dailyHead}>
          <IconMedallion icon="mci:script-text" gradient={G.violet} size={40} iconSize={20} />
          <Text style={styles.dailyLabel}>حديث اليوم</Text>
          <Pressable
            onPress={() => setReloadKey((k) => k + 1)}
            style={({ pressed }) => [styles.sharePill, styles.sharePillDark, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="تحديث حديث اليوم"
            hitSlop={6}
          >
            <Icon name="ion:refresh" size={15} color={C.goldLight} />
          </Pressable>
          {hadith && (
            <SharePill
              dark
              onPress={() =>
                shareText(
                  `قال رسول الله ﷺ: «${normalizeDigits(hadith.text)}»${hadith.attribution ? `\n[${hadith.attribution}]` : ''}`
                )
              }
            />
          )}
        </View>
        {hadith ? (
          <>
            <Text style={styles.hadithText} numberOfLines={7}>
              «{normalizeDigits(hadith.text)}»
            </Text>
            {!!(hadith.attribution || hadith.grade) && (
              <Text style={styles.dailyRef}>
                {[hadith.attribution, hadith.grade].filter(Boolean).join(' • ')}
              </Text>
            )}
          </>
        ) : (
          <View style={styles.dailyLoading}>
            <ActivityIndicator color={C.goldLight} />
            <Text style={styles.dailyLoadingText}>جارٍ تحميل حديث اليوم…</Text>
          </View>
        )}
      </LinearGradient>
    </Pressable>
  );
}

// Streak + khatma progress + daily wird goal, from real stored progress:
//  - adhkar: 'azekar:dailyProgress' {date, data:{key:{dhikrId:count}}}
//  - tasbih: 'tasbih:stats' {date, todayTotal, ...}
//  - mushaf: 'quran:lastPage' (1..604)
const STREAK_KEY = 'home:streak';
const WIRD_GOAL_KEY = 'home:wirdGoal';
const WIRD_GOALS = [33, 100, 300];

function ProgressCard({ go }) {
  const [streak, setStreak] = useState(0);
  const [page, setPage] = useState(null);
  const [dhikrToday, setDhikrToday] = useState(0);
  const [goal, setGoal] = useState(100);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [azRaw, tasRaw, pageRaw, streakRaw, goalRaw] = await Promise.all([
          AsyncStorage.getItem('azekar:dailyProgress'),
          AsyncStorage.getItem('tasbih:stats'),
          AsyncStorage.getItem('quran:lastPage'),
          AsyncStorage.getItem(STREAK_KEY),
          AsyncStorage.getItem(WIRD_GOAL_KEY),
        ]);
        let adhkar = 0;
        try {
          const az = azRaw ? JSON.parse(azRaw) : null;
          if (az?.date === dateKey() && az?.data) {
            for (const map of Object.values(az.data)) {
              for (const n of Object.values(map || {})) adhkar += Number(n) || 0;
            }
          }
        } catch (e) {}
        let tasbih = 0;
        try {
          const tas = tasRaw ? JSON.parse(tasRaw) : null;
          if (tas?.date === dateKey()) tasbih = Number(tas.todayTotal) || 0;
        } catch (e) {}
        const total = adhkar + tasbih;

        let saved = null;
        try {
          saved = streakRaw ? JSON.parse(streakRaw) : null;
        } catch (e) {}
        let current = 0;
        if (total > 0) {
          if (saved?.lastDate === dateKey()) current = saved.streak || 1;
          else if (saved?.lastDate === dateKey(-1)) current = (saved.streak || 0) + 1;
          else current = 1;
          AsyncStorage.setItem(
            STREAK_KEY,
            JSON.stringify({ lastDate: dateKey(), streak: current })
          ).catch(() => {});
        } else if (saved?.lastDate === dateKey() || saved?.lastDate === dateKey(-1)) {
          current = saved.streak || 0;
        }

        if (!alive) return;
        setDhikrToday(total);
        setStreak(current);
        const p = parseInt(pageRaw, 10);
        if (p >= 1 && p <= 604) setPage(p);
        const g = parseInt(goalRaw, 10);
        if (WIRD_GOALS.includes(g)) setGoal(g);
      } catch (e) {
        // storage unavailable — card still renders with zeros
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const pickGoal = (g) => {
    setGoal(g);
    AsyncStorage.setItem(WIRD_GOAL_KEY, String(g)).catch(() => {});
  };

  const khatmaRatio = page ? page / 604 : 0;
  const wirdRatio = Math.min(1, goal > 0 ? dhikrToday / goal : 0);

  return (
    <View style={styles.progressCard}>
      <View style={styles.dailyHead}>
        <IconMedallion icon="ion:flame" gradient={G.orange} size={40} iconSize={20} />
        <Text style={styles.dailyLabel}>وردك اليومي</Text>
        <View style={styles.streakPill}>
          <Icon name="ion:flame" size={15} color={C.goldLight} />
          <Text style={styles.streakText}>
            {streak > 0 ? `${num(streak)} ${streak === 1 ? 'يوم' : 'أيام'} متتالية` : 'ابدأ سلسلتك اليوم'}
          </Text>
        </View>
      </View>

      <Pressable
        onPress={() => go('quran')}
        style={({ pressed }) => [styles.khatmaRow, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="تقدّم الختمة — افتح المصحف"
      >
        <View style={styles.khatmaRing}>
          <Text style={styles.khatmaPct}>{num(Math.round(khatmaRatio * 100))}%</Text>
        </View>
        <View style={styles.khatmaInfo}>
          <Text style={styles.progressTitle}>تقدّم الختمة</Text>
          <Text style={styles.progressSub}>
            {page
              ? `وصلت إلى الصفحة ${num(page)} من ${num(604)} — اضغط للمتابعة`
              : 'لم تبدأ القراءة بعد — اضغط لفتح المصحف'}
          </Text>
          <View style={styles.progressTrack}>
            <LinearGradient
              colors={G.gold}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 0 }}
              style={[styles.progressFill, { width: `${Math.round(khatmaRatio * 100)}%` }]}
            />
          </View>
        </View>
      </Pressable>

      <View style={styles.wirdHead}>
        <Text style={styles.progressTitle}>هدف الذكر اليوم</Text>
        <Text style={styles.progressSub}>
          {num(dhikrToday)} من {num(goal)}
          {dhikrToday >= goal ? ' — أتممت وردك، تقبّل الله' : ''}
        </Text>
      </View>
      <View style={styles.progressTrack}>
        <LinearGradient
          colors={G.emerald}
          start={{ x: 1, y: 0 }}
          end={{ x: 0, y: 0 }}
          style={[styles.progressFill, { width: `${Math.round(wirdRatio * 100)}%` }]}
        />
      </View>
      <View style={styles.wirdRow}>
        <View style={styles.goalChips}>
          {WIRD_GOALS.map((g) => (
            <Pressable
              key={g}
              onPress={() => pickGoal(g)}
              style={({ pressed }) => [
                styles.goalChip,
                goal === g && styles.goalChipActive,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: goal === g }}
              accessibilityLabel={`هدف ${num(g)}`}
            >
              <Text style={[styles.goalChipText, goal === g && styles.goalChipTextActive]}>
                {num(g)}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={() => go('tasbih')}
          style={({ pressed }) => [styles.wirdBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="افتح المسبحة"
        >
          <Icon name="mci:counter" size={16} color={C.ink} />
          <Text style={styles.wirdBtnText}>سبّح الآن</Text>
        </Pressable>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Home screen
// ---------------------------------------------------------------------------

const SECTIONS = [
  { icon: 'mci:mosque', gradient: G.emerald, title: 'مواقيت الصلاة', sub: 'أوقات الصلوات الخمس', onPress: (go) => go('salah') },
  { icon: 'mci:book-open-page-variant', gradient: G.gold, title: 'القرآن الكريم', sub: 'قراءة السور والآيات', onPress: (go) => go('quran') },
  { icon: 'mci:hands-pray', gradient: G.teal, title: 'الأذكار', sub: 'أذكار الصباح والمساء', onPress: (go) => go('azekar') },
  { icon: 'mci:counter', gradient: G.teal, title: 'المسبحة', sub: 'سبّح واذكر الله', onPress: (go) => go('tasbih') },
  { icon: 'mci:script-text', gradient: G.violet, title: 'الأحاديث', sub: 'أحاديث نبوية شريفة', onPress: (go) => go('more', 'hadith') },
  { icon: 'mci:format-quote-open', gradient: G.rose, title: 'الاقتباسات', sub: 'حِكم وأقوال مأثورة', onPress: (go) => go('more', 'quotes') },
  { icon: 'mci:feather', gradient: G.sky, title: 'القصص', sub: 'قصص الأنبياء والصالحين', onPress: (go) => go('more', 'stories') },
  { icon: 'mci:star-four-points', gradient: G.indigo, title: 'أسماء الله الحسنى', sub: 'معنى وحفظ الأسماء', onPress: (go) => go('more', 'names') },
  { icon: 'ion:help-circle', gradient: G.orange, title: 'الأسئلة', sub: 'اختبر معلوماتك الشرعية', onPress: (go) => go('more', 'quiz') },
  { icon: 'ion:search', gradient: G.ruby, title: 'البحث', sub: 'ابحث في كل الأقسام', onPress: (go) => go('more', 'search') },
  { icon: 'mci:teddy-bear', gradient: G.rose, title: 'ركن الأطفال', sub: 'أذكار وقصص للأطفال', onPress: (go) => go('more', 'kids') },
];

export default function HomeScreen({ go }) {
  const insets = useSafeAreaInsets();
  // Quote of the day: deterministic pick from quotesAll.json `result` array
  // (items: { id, text, author, authorId }).
  const quote = useMemo(() => {
    const list = Array.isArray(quotesData?.result) ? quotesData.result : [];
    if (!list.length) return null;
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((now - start) / 86400000);
    return list[dayOfYear % list.length];
  }, []);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: 32 + insets.bottom },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Hero */}
      <LinearGradient
        colors={G.heroGold}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.heroGlow} />
        <View style={styles.heroMosque}>
          <IconMedallion icon="mci:mosque" gradient={G.emerald} size={44} iconSize={23} />
        </View>
        <View style={styles.heroArchOuter}>
          <View style={styles.heroArch}>
            <Image
              source={require('../../assets/icon.png')}
              style={styles.heroLogo}
              resizeMode="cover"
              accessibilityLabel="شعار تطبيق المسلم"
            />
          </View>
        </View>
        <Text style={styles.heroName}>المسلم</Text>
        <Text style={styles.heroSub}>رفيقك اليومي في العبادة والذكر • تحديث تجريبي 1</Text>
        <View style={styles.heroDivider}>
          <View style={styles.heroLine} />
          <Icon name="mci:star-four-points" size={15} color={C.goldLight} />
          <View style={styles.heroLine} />
        </View>
        <Text style={styles.heroVerse}>
          ﴿إِنَّ الصَّلَاةَ كَانَتْ عَلَى الْمُؤْمِنِينَ كِتَابًا مَّوْقُوتًا﴾
        </Text>
      </LinearGradient>

      {/* Next prayer */}
      <NextPrayerCard go={go} />

      {/* Verse + hadith of the day, streak / khatma / wird */}
      <VerseOfDay quote={quote} go={go} />
      <HadithOfDay go={go} />
      <ProgressCard go={go} />

      {/* Quote of the day */}
      {quote && (
        <Pressable
          onPress={() => go('more', 'quotes')}
          style={({ pressed }) => [styles.quoteCard, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="اقتباس اليوم"
        >
          <View style={styles.quoteHead}>
            <IconMedallion icon="mci:format-quote-open" gradient={G.rose} size={40} iconSize={20} />
            <Text style={styles.quoteLabel}>اقتباس اليوم</Text>
            <Icon name="ion:chevron-back" size={18} color="#b45309" />
          </View>
          <Text style={styles.quoteText}>«{normalizeDigits(quote.text)}»</Text>
          {!!quote.author && <Text style={styles.quoteAuthor}>— {quote.author}</Text>}
        </Pressable>
      )}

      {/* Quick sections */}
      <SectionTitle icon="ion:grid" title="أقسام التطبيق" />
      <View style={styles.grid}>
        {SECTIONS.map((s) => (
          <Pressable
            key={s.title}
            onPress={() => s.onPress(go)}
            style={({ pressed }) => [styles.gridCard, pressed && styles.gridCardPressed]}
            accessibilityRole="button"
            accessibilityLabel={s.title}
          >
            <View style={styles.gridCardTop}>
              <IconMedallion icon={s.icon} gradient={s.gradient} size={52} iconSize={26} />
              <Icon name="ion:chevron-back" size={16} color={C.faint} />
            </View>
            <Text style={styles.gridTitle}>{s.title}</Text>
            <Text style={styles.gridSub}>{s.sub}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const rtl = { textAlign: 'right', writingDirection: 'rtl' };

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  content: { padding: 16, paddingBottom: 32 },
  pressed: { opacity: 0.82 },

  // Hero
  hero: {
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.xl,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginBottom: 16,
    overflow: 'hidden',
    ...shadow,
  },
  heroGlow: {
    position: 'absolute',
    top: -70,
    alignSelf: 'center',
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: 'rgba(245,158,11,0.14)',
  },
  heroMosque: { position: 'absolute', top: 16, left: 16 },
  heroArchOuter: {
    width: 92,
    height: 110,
    borderTopLeftRadius: 46,
    borderTopRightRadius: 46,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    borderWidth: 1,
    borderColor: C.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  heroArch: {
    width: 80,
    height: 98,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    borderWidth: 1.5,
    borderColor: C.gold,
    overflow: 'hidden',
    backgroundColor: C.panel,
  },
  heroLogo: { width: '100%', height: '100%' },
  heroName: {
    fontFamily: F.amiri,
    fontSize: 46,
    lineHeight: 58,
    color: C.cream,
    textAlign: 'center',
  },
  heroSub: {
    fontFamily: F.cairo,
    fontSize: 15,
    color: C.muted,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 2,
  },
  heroDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 14,
    width: '70%',
  },
  heroLine: { flex: 1, height: 1, backgroundColor: C.borderSoft },
  heroVerse: {
    fontFamily: F.amiri,
    fontSize: 18,
    lineHeight: 30,
    color: C.goldLight,
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  // Next prayer card
  prayerCard: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    borderRadius: R.xl,
    padding: 18,
    marginBottom: 16,
    ...shadow,
  },
  prayerCardHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  prayerCardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  prayerCardTitle: { fontFamily: F.cairoBold, fontSize: 16, color: '#fff', ...rtl },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  prayerCardPlace: { fontFamily: F.cairo, fontSize: 12, color: 'rgba(255,255,255,0.85)', ...rtl },
  prayerLoading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  prayerMuted: { fontFamily: F.cairo, fontSize: 14, color: 'rgba(255,255,255,0.9)', flex: 1, ...rtl },
  prayerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  prayerMain: { alignItems: 'flex-start' },
  prayerName: { fontFamily: F.amiri, fontSize: 38, lineHeight: 46, color: '#fff', ...rtl },
  prayerTime: { fontFamily: F.cairoBold, fontSize: 17, color: C.cream, ...rtl },
  countdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    borderRadius: R.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  countdownText: { fontFamily: F.cairoBold, fontSize: 15, color: '#fff' },

  // Quote
  quoteCard: {
    backgroundColor: C.paper,
    borderWidth: 1,
    borderColor: C.paper2,
    borderRadius: R.xl,
    padding: 18,
    marginBottom: 6,
    ...shadowSoft,
  },
  quoteHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  quoteLabel: {
    flex: 1,
    fontFamily: F.cairoBold,
    fontSize: 14,
    color: C.goldDeep,
    ...rtl,
  },
  quoteText: {
    fontFamily: F.amiri,
    fontSize: 20,
    lineHeight: 34,
    color: C.ink,
    ...rtl,
  },
  quoteAuthor: {
    fontFamily: F.cairo,
    fontSize: 13,
    color: C.faint,
    marginTop: 8,
    ...rtl,
  },

  // Daily verse / hadith / progress
  dailyHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  dailyLabel: { flex: 1, fontFamily: F.cairoBold, fontSize: 15, color: C.cream, ...rtl },
  dailyLabelDark: { flex: 1, fontFamily: F.cairoBold, fontSize: 15, color: C.goldDeep, ...rtl },
  dailyRef: { fontFamily: F.cairo, fontSize: 13, color: C.goldLight, marginTop: 10, ...rtl },
  dailyRefDark: { fontFamily: F.cairoBold, fontSize: 13, color: C.goldDeep, marginTop: 10, ...rtl },
  dailyLoading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  dailyLoadingText: { fontFamily: F.cairo, fontSize: 14, color: C.muted, ...rtl },
  dailyLoadingTextDark: { fontFamily: F.cairo, fontSize: 14, color: C.faint, ...rtl },
  sharePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: C.paper2,
    borderRadius: R.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  sharePillDark: { borderColor: C.borderSoft, backgroundColor: 'rgba(0,0,0,0.3)' },
  sharePillText: { fontFamily: F.cairoBold, fontSize: 12, color: C.goldDeep },
  sharePillTextDark: { color: C.goldLight },
  verseCard: {
    backgroundColor: C.paper,
    borderWidth: 1.5,
    borderColor: C.gold,
    borderRadius: R.xl,
    padding: 18,
    marginBottom: 16,
    ...shadowSoft,
  },
  verseText: {
    fontFamily: F.amiriRegular,
    fontSize: 24,
    lineHeight: 46,
    color: C.ink,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  hadithCard: {
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.xl,
    padding: 18,
    marginBottom: 16,
    ...shadow,
  },
  hadithText: {
    fontFamily: F.amiri,
    fontSize: 20,
    lineHeight: 36,
    color: C.cream,
    ...rtl,
  },
  hadithMuted: { fontFamily: F.cairo, fontSize: 14, lineHeight: 24, color: C.muted, ...rtl },
  progressCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.xl,
    padding: 18,
    marginBottom: 16,
    ...shadowSoft,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(245,158,11,0.1)',
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  streakText: { fontFamily: F.cairoBold, fontSize: 12, color: C.goldLight },
  khatmaRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  khatmaRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 5,
    borderColor: C.gold,
    backgroundColor: 'rgba(245,158,11,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  khatmaPct: { fontFamily: F.cairoBold, fontSize: 17, color: C.goldLight },
  khatmaInfo: { flex: 1 },
  progressTitle: { fontFamily: F.cairoBold, fontSize: 15, color: C.text, ...rtl },
  progressSub: { fontFamily: F.cairo, fontSize: 12.5, lineHeight: 20, color: C.muted, marginTop: 2, ...rtl },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
    flexDirection: 'row',
    marginTop: 10,
  },
  progressFill: { height: '100%', borderRadius: 4 },
  wirdHead: { marginTop: 2 },
  wirdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    gap: 10,
  },
  goalChips: { flexDirection: 'row', gap: 7 },
  goalChip: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: C.surface2,
  },
  goalChipActive: { backgroundColor: C.gold, borderColor: C.gold },
  goalChipText: { fontFamily: F.cairoBold, fontSize: 13, color: C.muted },
  goalChipTextActive: { color: C.ink },
  wirdBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.gold,
    borderRadius: R.pill,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  wirdBtnText: { fontFamily: F.cairoBold, fontSize: 14, color: C.ink },

  // Sections grid
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  gridCard: {
    width: '48.5%',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    padding: 16,
    marginBottom: 12,
    ...shadowSoft,
  },
  gridCardPressed: { opacity: 0.82, borderColor: C.borderSoft },
  gridCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  gridTitle: { fontFamily: F.cairoBold, fontSize: 16, color: C.text, ...rtl },
  gridSub: { fontFamily: F.cairo, fontSize: 12, lineHeight: 18, color: C.muted, marginTop: 2, ...rtl },
});
