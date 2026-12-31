// خدمة تنبيهات الصلاة المحلية (expo-notifications).
//
// - الإعدادات محفوظة في AsyncStorage: { enabled, minutesBefore }
// - عند التفعيل تُجدول تنبيهات الصلوات الخمس لليوم وغداً (مواقيت Aladhan
//   بنفس طريقة SalahScreen: method=2، والموقع الحالي أو الدار البيضاء افتراضياً).
// - الإحداثيات والمواقيت تُحفظ مؤقتاً (cache) لتعمل الجدولة دون إنترنت.
// - كل تنبيه صلاة له معرّف يبدأ بـ "prayer-" حتى تُلغى التنبيهات السابقة
//   قبل أي إعادة جدولة دون المساس بتنبيهات أخرى.
// - كل الدوال آمنة على الويب/Expo Go: لا ترمي أخطاء، بل ترجع حالة (status).
//
// الاستعمال من App عند الفتح:  ensureScheduled().catch(() => {});

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { arNum } from './theme';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SETTINGS_KEY = 'prayer-notification-settings-v1';
const CACHE_KEY = 'prayer-notification-cache-v1';
const CHANNEL_ID = 'prayer';
const ADHKAR_CHANNEL_ID = 'adhkar';
const ADHKAR_IDS = { morning: 'adhkar-morning', evening: 'adhkar-evening' };
const ID_PREFIX = 'prayer-';
const TEST_ID = 'prayer-test';

export const MINUTES_OPTIONS = [0, 5, 10, 15, 30];
export const DEFAULT_SETTINGS = {
  enabled: false,
  minutesBefore: 0,
  adhkarMorning: { enabled: false, hour: 6, minute: 0 },
  adhkarEvening: { enabled: false, hour: 17, minute: 0 },
};
export const ADHKAR_MORNING_HOURS = [5, 6, 7, 8, 9];
export const ADHKAR_EVENING_HOURS = [15, 16, 17, 18, 19, 20];

const CASABLANCA = { latitude: 33.5731, longitude: -7.5898 };

const PRAYERS = [
  { key: 'Fajr', name: 'الفجر' },
  { key: 'Dhuhr', name: 'الظهر' },
  { key: 'Asr', name: 'العصر' },
  { key: 'Maghrib', name: 'المغرب' },
  { key: 'Isha', name: 'العشاء' },
];

const isWeb = () => Platform.OS === 'web';

// تسلسل العمليات حتى لا تتداخل إعادة جدولة مع أخرى (فتح التطبيق + حفظ إعدادات).
let queue = Promise.resolve();
function serialized(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function normalizeAdhkar(raw, fallback) {
  const hour = Number(raw?.hour);
  const minute = Number(raw?.minute);
  return {
    enabled: raw?.enabled === true,
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : fallback.hour,
    minute: Number.isInteger(minute) && minute >= 0 && minute <= 59 ? minute : 0,
  };
}

function normalizeSettings(raw) {
  const minutes = Number(raw?.minutesBefore);
  return {
    enabled: raw?.enabled === true,
    minutesBefore: MINUTES_OPTIONS.includes(minutes) ? minutes : 0,
    adhkarMorning: normalizeAdhkar(raw?.adhkarMorning, DEFAULT_SETTINGS.adhkarMorning),
    adhkarEvening: normalizeAdhkar(raw?.adhkarEvening, DEFAULT_SETTINGS.adhkarEvening),
  };
}

export function anyNotificationEnabled(settings) {
  return !!(
    settings?.enabled ||
    settings?.adhkarMorning?.enabled ||
    settings?.adhkarEvening?.enabled
  );
}

export async function loadSettings() {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    return normalizeSettings(raw ? JSON.parse(raw) : null);
  } catch (e) {
    return { ...DEFAULT_SETTINGS };
  }
}

async function persistSettings(settings) {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    // التخزين قد يفشل على الويب/وضع خاص؛ الإعدادات ترجع في النتيجة رغم ذلك.
  }
}

// ---------------------------------------------------------------------------
// Notification handler / channel / permission
// ---------------------------------------------------------------------------

let handlerSet = false;
function ensureHandler() {
  if (handlerSet || isWeb()) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        priority: Notifications.AndroidNotificationPriority?.HIGH,
      }),
    });
    handlerSet = true;
  } catch (e) {
    // Expo Go/بيئات محدودة: التنبيهات المجدولة تبقى تعمل في الخلفية.
  }
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'تنبيهات الصلاة',
      description: 'تنبيه عند دخول وقت الصلاة أو قبله بدقائق',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#f59e0b',
      sound: 'default',
      enableVibrate: true,
    });
    await Notifications.setNotificationChannelAsync(ADHKAR_CHANNEL_ID, {
      name: 'تذكير الأذكار',
      description: 'تذكير يومي بأذكار الصباح والمساء',
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: '#f59e0b',
      sound: 'default',
    });
  } catch (e) {
    // قناة افتراضية ستُستعمل إن فشل الإنشاء.
  }
}

async function currentPermission() {
  if (isWeb()) return { status: 'unsupported', granted: false };
  try {
    const res = await Notifications.getPermissionsAsync();
    return { status: res?.status || 'undetermined', granted: res?.status === 'granted' };
  } catch (e) {
    return { status: 'undetermined', granted: false };
  }
}

// يطلب إذن التنبيهات صراحة (يُستدعى من فعل المستخدم: التفعيل/التجربة).
// على أندرويد 13+ يجب إنشاء القناة قبل الطلب حتى تظهر نافذة الإذن.
export async function requestNotificationPermission() {
  if (isWeb()) return { status: 'unsupported', granted: false };
  ensureHandler();
  await ensureChannel();
  try {
    const existing = await currentPermission();
    if (existing.granted) return existing;
    const res = await Notifications.requestPermissionsAsync();
    return { status: res?.status || 'denied', granted: res?.status === 'granted' };
  } catch (e) {
    return { status: 'denied', granted: false };
  }
}

// ---------------------------------------------------------------------------
// Cache (coords + timings)
// ---------------------------------------------------------------------------

async function loadCache() {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      coords: parsed?.coords || null,
      timingsByDate: parsed?.timingsByDate || {},
    };
  } catch (e) {
    return { coords: null, timingsByDate: {} };
  }
}

async function saveCache(cache) {
  try {
    // الاحتفاظ بمواقيت اليوم وغداً فقط حتى لا يكبر التخزين.
    const keep = [dateKey(new Date()), dateKey(addDays(new Date(), 1))];
    const timingsByDate = {};
    for (const k of keep) {
      if (cache.timingsByDate[k]) timingsByDate[k] = cache.timingsByDate[k];
    }
    await AsyncStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ coords: cache.coords, timingsByDate })
    );
  } catch (e) {
    // تجاهل: الجدولة الحالية لا تعتمد على نجاح الحفظ.
  }
}

// ---------------------------------------------------------------------------
// Coords & timings (نفس منطق SalahScreen/HomeScreen)
// ---------------------------------------------------------------------------

// لا يطلب إذن الموقع من هنا (حتى لا تظهر نافذة عند فتح التطبيق)؛
// يستعمل الموقع إن كان الإذن ممنوحاً أصلاً، وإلا الإحداثيات المحفوظة
// أو الدار البيضاء افتراضياً.
async function resolveCoords(cache) {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm?.status === 'granted') {
      let pos = null;
      try {
        pos = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000)),
        ]);
      } catch (e) {
        pos = await Location.getLastKnownPositionAsync().catch(() => null);
      }
      if (pos?.coords) {
        return {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          isDefault: false,
        };
      }
    }
  } catch (e) {
    // نكمل بالبدائل أسفله.
  }
  if (cache.coords && !cache.coords.isDefault) return { ...cache.coords };
  return { ...CASABLANCA, isDefault: true };
}

function dateKey(d) {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function addDays(d, n) {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}

function sameArea(a, b) {
  return (
    a &&
    b &&
    Math.abs(a.latitude - b.latitude) < 0.05 &&
    Math.abs(a.longitude - b.longitude) < 0.05
  );
}

async function fetchTimingsForDate(date, coords) {
  // منتصف النهار حتى لا يختلف اليوم بسبب المنطقة الزمنية.
  const noon = new Date(date);
  noon.setHours(12, 0, 0, 0);
  const unix = Math.floor(noon.getTime() / 1000);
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

// مواقيت يوم معيّن: من الشبكة، وعند الفشل من الذاكرة المؤقتة إن وُجدت
// لنفس اليوم ونفس المنطقة تقريباً.
async function timingsForDate(date, coords, cache) {
  const key = dateKey(date);
  const cached = cache.timingsByDate[key];
  try {
    const timings = await fetchTimingsForDate(date, coords);
    cache.timingsByDate[key] = {
      timings,
      latitude: coords.latitude,
      longitude: coords.longitude,
      fetchedAt: Date.now(),
    };
    return timings;
  } catch (e) {
    if (cached?.timings && sameArea(cached, coords)) return cached.timings;
    return null;
  }
}

// Aladhan timings look like "05:12" (occasionally "05:12 (WEST)").
function prayerDateOn(date, timeStr) {
  const m = String(timeStr || '').match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(date);
  d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
  return d;
}

function formatTime(date) {
  let h = date.getHours();
  const suffix = h < 12 ? 'صباحاً' : 'مساءً';
  h = h % 12 || 12;
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${arNum(h)}:${arNum(mm)} ${suffix}`;
}

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

async function cancelPrayerNotifications() {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const ours = (scheduled || []).filter((n) =>
      String(n?.identifier || '').startsWith(ID_PREFIX)
    );
    await Promise.all(
      ours.map((n) =>
        Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})
      )
    );
    return ours.length;
  } catch (e) {
    return 0;
  }
}

export async function getScheduledPrayerNotifications() {
  if (isWeb()) return [];
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    return (scheduled || [])
      .filter(
        (n) =>
          String(n?.identifier || '').startsWith(ID_PREFIX) &&
          n.identifier !== TEST_ID
      )
      .map((n) => ({
        identifier: n.identifier,
        title: n.content?.title || '',
        body: n.content?.body || '',
        prayerKey: n.content?.data?.prayerKey || null,
        prayerName: n.content?.data?.prayerName || null,
        prayerTime: n.content?.data?.prayerTime || null,
        notifyAt: n.content?.data?.notifyAt || null,
      }))
      .sort((a, b) => String(a.notifyAt || '').localeCompare(String(b.notifyAt || '')));
  } catch (e) {
    return [];
  }
}

// تذكير يومي متكرر بأذكار الصباح/المساء (trigger يومي، لا يحتاج تجديداً).
async function syncAdhkarNotifications(settings) {
  const items = [
    {
      id: ADHKAR_IDS.morning,
      cfg: settings.adhkarMorning,
      title: 'أذكار الصباح',
      body: 'ابدأ يومك بذكر الله: اقرأ أذكار الصباح الآن',
    },
    {
      id: ADHKAR_IDS.evening,
      cfg: settings.adhkarEvening,
      title: 'أذكار المساء',
      body: 'اختم يومك بذكر الله: اقرأ أذكار المساء الآن',
    },
  ];
  let count = 0;
  for (const item of items) {
    await Notifications.cancelScheduledNotificationAsync(item.id).catch(() => {});
    if (!item.cfg?.enabled) continue;
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: item.id,
        content: {
          title: item.title,
          body: item.body,
          sound: 'default',
          color: '#f59e0b',
          data: { type: 'adhkar', period: item.id },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: item.cfg.hour,
          minute: item.cfg.minute,
          channelId: ADHKAR_CHANNEL_ID,
        },
      });
      count += 1;
    } catch (e) {
      // فشل تذكير واحد لا يوقف البقية.
    }
  }
  return count;
}

async function buildStatus(settings, extra = {}) {
  const permission = extra.permission || (await currentPermission());
  const scheduled = extra.scheduled || (await getScheduledPrayerNotifications());
  const nowIso = new Date().toISOString();
  const next =
    scheduled.find((n) => !n.notifyAt || n.notifyAt > nowIso) || scheduled[0] || null;
  return {
    settings,
    supported: !isWeb(),
    permissionStatus: permission.status,
    granted: permission.granted,
    scheduledCount: scheduled.length,
    adhkarScheduledCount: extra.adhkarScheduledCount ?? null,
    nextNotification: next,
    coords: extra.coords || null,
    isDefaultCoords: extra.coords ? !!extra.coords.isDefault : false,
    error: extra.error || null,
  };
}

// الجدولة الفعلية. لا تطلب إذناً (askPermission=false عند فتح التطبيق).
async function reschedule(settings, { askPermission }) {
  ensureHandler();

  if (isWeb()) {
    return buildStatus(settings, {
      permission: { status: 'unsupported', granted: false },
      scheduled: [],
      error: 'unsupported',
    });
  }

  if (!anyNotificationEnabled(settings)) {
    await cancelPrayerNotifications();
    await syncAdhkarNotifications(settings).catch(() => 0);
    return buildStatus(settings, { adhkarScheduledCount: 0 });
  }

  await ensureChannel();
  const permission = askPermission
    ? await requestNotificationPermission()
    : await currentPermission();
  if (!permission.granted) {
    // الإعداد يبقى مفعّلاً كنية للمستخدم، لكن لا شيء يُجدول دون إذن.
    await cancelPrayerNotifications();
    await syncAdhkarNotifications({ ...settings, adhkarMorning: { enabled: false }, adhkarEvening: { enabled: false } }).catch(() => 0);
    return buildStatus(settings, { permission, error: 'permission-denied', adhkarScheduledCount: 0 });
  }

  // الأذكار تُجدول دائماً (حتى لو تنبيهات الصلاة متوقفة).
  const adhkarScheduledCount = await syncAdhkarNotifications(settings).catch(() => 0);

  if (!settings.enabled) {
    await cancelPrayerNotifications();
    return buildStatus(settings, { permission, adhkarScheduledCount });
  }

  const cache = await loadCache();
  const coords = await resolveCoords(cache);
  cache.coords = { ...coords, updatedAt: Date.now() };

  const today = new Date();
  const tomorrow = addDays(today, 1);
  const [todayTimings, tomorrowTimingsRaw] = await Promise.all([
    timingsForDate(today, coords, cache),
    timingsForDate(tomorrow, coords, cache),
  ]);
  // إن تعذّر جلب مواقيت غداً نستعمل مواقيت اليوم تقريباً (كما في computeNext).
  const tomorrowTimings = tomorrowTimingsRaw || todayTimings;
  await saveCache(cache);

  if (!todayTimings && !tomorrowTimings) {
    // لا مواقيت إطلاقاً (لا شبكة ولا ذاكرة): نحتفظ بالتنبيهات السابقة
    // بدل إلغائها، ونُعلم الواجهة بالخطأ.
    return buildStatus(settings, { permission, coords, error: 'timings-unavailable', adhkarScheduledCount });
  }

  const now = new Date();
  const plan = [];
  const days = [
    { date: today, timings: todayTimings },
    { date: tomorrow, timings: tomorrowTimings },
  ];
  for (const { date, timings } of days) {
    if (!timings) continue;
    for (const prayer of PRAYERS) {
      const at = prayerDateOn(date, timings[prayer.key]);
      if (!at) continue;
      const notifyAt = new Date(at.getTime() - settings.minutesBefore * 60000);
      if (notifyAt <= now) continue; // فات وقت التنبيه
      plan.push({ prayer, at, notifyAt, dayKey: dateKey(date) });
    }
  }

  // إلغاء تنبيهات الصلاة السابقة قبل الجدولة الجديدة.
  await cancelPrayerNotifications();

  let scheduledCount = 0;
  for (const item of plan) {
    const { prayer, at, notifyAt, dayKey } = item;
    const title =
      settings.minutesBefore === 0
        ? `حان وقت صلاة ${prayer.name}`
        : `بعد ${arNum(settings.minutesBefore)} دقائق صلاة ${prayer.name}`;
    const body =
      settings.minutesBefore === 0
        ? `صلاة ${prayer.name} على الساعة ${formatTime(at)}`
        : `تذكير: صلاة ${prayer.name} على الساعة ${formatTime(at)}`;
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: `${ID_PREFIX}${dayKey}-${prayer.key}`,
        content: {
          title,
          body,
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority?.HIGH,
          color: '#f59e0b',
          data: {
            type: 'prayer',
            prayerKey: prayer.key,
            prayerName: prayer.name,
            prayerTime: at.toISOString(),
            notifyAt: notifyAt.toISOString(),
            minutesBefore: settings.minutesBefore,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: notifyAt,
          channelId: CHANNEL_ID,
        },
      });
      scheduledCount += 1;
    } catch (e) {
      // تنبيه واحد فاشل لا يوقف البقية.
    }
  }

  const status = await buildStatus(settings, { permission, coords, adhkarScheduledCount });
  // بعض البيئات (Expo Go) قد لا تُرجع القائمة كاملة؛ نعتمد العدد الفعلي.
  if (status.scheduledCount === 0 && scheduledCount > 0) {
    status.scheduledCount = scheduledCount;
  }
  return status;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

// حفظ الإعدادات + إعادة الجدولة فوراً. عند التفعيل يُطلب الإذن إن لزم.
// يرجع كائن حالة: { settings, granted, permissionStatus, scheduledCount,
// nextNotification, isDefaultCoords, error } ولا يرمي أبداً.
export function saveSettings(next) {
  return serialized(async () => {
    const current = await loadSettings();
    const settings = normalizeSettings({
      ...current,
      ...next,
      adhkarMorning: { ...current.adhkarMorning, ...(next?.adhkarMorning || {}) },
      adhkarEvening: { ...current.adhkarEvening, ...(next?.adhkarEvening || {}) },
    });
    await persistSettings(settings);
    try {
      return await reschedule(settings, { askPermission: anyNotificationEnabled(settings) });
    } catch (e) {
      return buildStatus(settings, { error: 'schedule-failed' }).catch(() => ({
        settings,
        supported: !isWeb(),
        granted: false,
        permissionStatus: 'undetermined',
        scheduledCount: 0,
        nextNotification: null,
        coords: null,
        isDefaultCoords: false,
        error: 'schedule-failed',
      }));
    }
  });
}

// تُستدعى عند فتح التطبيق: إن كانت التنبيهات مفعّلة والإذن ممنوحاً
// تُعاد جدولة اليوم وغداً (تجديد يومي)، دون أي نافذة إذن.
export function ensureScheduled() {
  return serialized(async () => {
    const settings = await loadSettings();
    try {
      return await reschedule(settings, { askPermission: false });
    } catch (e) {
      return {
        settings,
        supported: !isWeb(),
        granted: false,
        permissionStatus: 'undetermined',
        scheduledCount: 0,
        nextNotification: null,
        coords: null,
        isDefaultCoords: false,
        error: 'schedule-failed',
      };
    }
  });
}

// حالة التنبيهات الحالية دون تغيير أي شيء (للعرض في الإعدادات).
export async function getNotificationStatus() {
  const settings = await loadSettings();
  try {
    return await buildStatus(settings);
  } catch (e) {
    return {
      settings,
      supported: !isWeb(),
      granted: false,
      permissionStatus: 'undetermined',
      scheduledCount: 0,
      nextNotification: null,
      coords: null,
      isDefaultCoords: false,
      error: 'status-failed',
    };
  }
}

// تنبيه تجريبي فوري (يطلب الإذن إن لزم لأنه فعل صريح من المستخدم).
export async function testNotification() {
  if (isWeb()) return { ok: false, error: 'unsupported' };
  const permission = await requestNotificationPermission();
  if (!permission.granted) return { ok: false, error: 'permission-denied' };
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: TEST_ID,
      content: {
        title: 'تنبيه تجريبي',
        body: 'هكذا ستصلك تنبيهات الصلاة بإذن الله',
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority?.HIGH,
        color: '#f59e0b',
        data: { type: 'prayer-test' },
      },
      // trigger بقناة فقط = تسليم فوري على أندرويد عبر قناة الصلاة.
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: 'schedule-failed' };
  }
}
