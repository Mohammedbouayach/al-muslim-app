import AsyncStorage from '@react-native-async-storage/async-storage';

// ---------------------------------------------------------------------------
// موقع الصلاة المحفوظ + ذاكرة المواقيت
//
// القاعدة: لا يُطلب إذن GPS ولا يُحدَّد الموقع تلقائياً عند فتح التطبيق أبداً.
// الموقع يُحفظ مرة واحدة عندما يضغط المستخدم «تحديث موقعي» أو يختار مدينة،
// ثم يُستعمل كما هو في قسم الصلاة وبطاقة الرئيسية والإشعارات حتى يغيّره
// المستخدم بنفسه. إن لم يوجد حفظ بعد، تُستعمل الدار البيضاء افتراضياً
// دون أي طلب إذن.
// المواقيت أيضاً محفوظة لشهر كامل، فتظهر المعلومات المحفوظة فوراً عند
// الفتح حتى دون إنترنت، وتُحدَّث في الخلفية لنفس الموقع المحفوظ فقط.
// ---------------------------------------------------------------------------

export const SALAH_LOCATION_KEY = 'salah-location-v1';
const TIMINGS_CACHE_KEY = 'salah-timings-cache-v2';
const NOTIFICATION_CACHE_KEY = 'prayer-notification-cache-v1';

export const DEFAULT_SALAH_LOCATION = {
  mode: 'default',
  label: 'الدار البيضاء، المغرب (افتراضي)',
  latitude: 33.5731,
  longitude: -7.5898,
  savedAt: null,
};

function validLocation(loc) {
  return (
    loc &&
    Number.isFinite(Number(loc.latitude)) &&
    Number.isFinite(Number(loc.longitude))
  );
}

function normalizeLocation(loc) {
  return {
    mode: loc.mode || 'gps',
    label: typeof loc.label === 'string' && loc.label ? loc.label : 'موقعك المحفوظ',
    cityName: loc.cityName || null,
    latitude: Number(loc.latitude),
    longitude: Number(loc.longitude),
    savedAt: loc.savedAt || null,
  };
}

// الموقع المحفوظ فقط، دون لمس GPS. يرجع null إن لم يحفظ المستخدم شيئاً بعد.
export async function readSavedLocation() {
  try {
    const raw = await AsyncStorage.getItem(SALAH_LOCATION_KEY);
    if (raw) {
      const loc = JSON.parse(raw);
      if (validLocation(loc)) return normalizeLocation(loc);
    }
  } catch (e) {
    // نكمل للبديل أسفله
  }
  // توافق مع النسخ القديمة: إحداثيات محفوظة من خدمة الإشعارات
  try {
    const raw = await AsyncStorage.getItem(NOTIFICATION_CACHE_KEY);
    const coords = raw ? JSON.parse(raw)?.coords : null;
    if (coords && !coords.isDefault && validLocation(coords)) {
      const loc = normalizeLocation({
        mode: 'gps',
        label: 'موقعك المحفوظ',
        latitude: coords.latitude,
        longitude: coords.longitude,
        savedAt: coords.updatedAt || null,
      });
      saveLocation(loc).catch(() => {});
      return loc;
    }
  } catch (e) {
    // لا حفظ قديم
  }
  return null;
}

// حفظ مع التحقق بالقراءة، حتى لا نعد المستخدم بحفظ لم يحدث.
export async function saveLocation(loc) {
  const normalized = normalizeLocation({ ...loc, savedAt: loc.savedAt || Date.now() });
  await AsyncStorage.setItem(SALAH_LOCATION_KEY, JSON.stringify(normalized));
  const back = await AsyncStorage.getItem(SALAH_LOCATION_KEY);
  if (!back || !validLocation(JSON.parse(back))) {
    throw new Error('location save failed');
  }
  return normalized;
}

function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${date.getMonth() + 1}`;
}

function samePlace(a, b) {
  return (
    a &&
    b &&
    Math.abs(Number(a.latitude) - Number(b.latitude)) < 0.001 &&
    Math.abs(Number(a.longitude) - Number(b.longitude)) < 0.001
  );
}

async function readTimingsCache() {
  try {
    const raw = await AsyncStorage.getItem(TIMINGS_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

// مواقيت اليوم من الذاكرة إن وُجدت لنفس الموقع ونفس الشهر.
export async function cachedSalahDay(loc) {
  const cache = await readTimingsCache();
  if (!cache || cache.month !== monthKey() || !samePlace(cache, loc)) return null;
  const day = cache.days?.[new Date().getDate() - 1];
  return day?.timings ? day : null;
}

async function fetchMonth(loc) {
  const now = new Date();
  const url =
    `https://api.aladhan.com/v1/calendar/${now.getFullYear()}/${now.getMonth() + 1}` +
    `?latitude=${loc.latitude}&longitude=${loc.longitude}&method=2`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const days = Array.isArray(json?.data) ? json.data : null;
  if (!days?.length) throw new Error('bad response');
  const cache = {
    month: monthKey(now),
    latitude: loc.latitude,
    longitude: loc.longitude,
    label: loc.label,
    savedAt: Date.now(),
    days: days.map((d) => ({ timings: d.timings, date: d.date })),
  };
  AsyncStorage.setItem(TIMINGS_CACHE_KEY, JSON.stringify(cache)).catch(() => {});
  return cache.days[now.getDate() - 1];
}

// يعرض المحفوظ فوراً عبر onCached إن وُجد، ثم يجلب الجديد لنفس الموقع.
// عند فشل الشبكة يرجع المحفوظ، ولا يرمي إلا إن لم يوجد شيء إطلاقاً.
export async function loadSalahDay(loc, onCached) {
  const cached = await cachedSalahDay(loc).catch(() => null);
  if (cached && onCached) onCached(cached);
  try {
    return await fetchMonth(loc);
  } catch (e) {
    if (cached) return cached;
    throw e;
  }
}
