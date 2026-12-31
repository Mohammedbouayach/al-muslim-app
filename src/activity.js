// سلسلة الأيام المتتالية (streak): نسجّل يوم النشاط عند قراءة الأذكار
// أو فتح قسم «المزيد»، ونحسب الأيام المتتالية حتى اليوم/أمس.
// المفتاح: activity:days -> ["2026-12-31", ...] (آخر ٩٠ يوماً كحد أقصى)
import AsyncStorage from '@react-native-async-storage/async-storage';

export const ACTIVITY_KEY = 'activity:days';

export function dayKeyOf(date = new Date()) {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

async function readDays() {
  try {
    const raw = await AsyncStorage.getItem(ACTIVITY_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((d) => typeof d === 'string') : [];
  } catch (e) {
    return [];
  }
}

// تسجيل نشاط اليوم (آمن للاستدعاء المتكرر، لا يرمي أبداً).
export async function recordActivity() {
  try {
    const today = dayKeyOf();
    const days = await readDays();
    if (days.includes(today)) return days;
    const next = [...days, today].sort().slice(-90);
    await AsyncStorage.setItem(ACTIVITY_KEY, JSON.stringify(next));
    return next;
  } catch (e) {
    return [];
  }
}

// حساب السلسلة الحالية: أيام متتالية تنتهي اليوم أو أمس
// (حتى لا تنكسر السلسلة صباحاً قبل أول نشاط).
export function computeStreak(days, now = new Date()) {
  const set = new Set(days || []);
  const cursor = new Date(now);
  if (!set.has(dayKeyOf(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!set.has(dayKeyOf(cursor))) return 0;
  }
  let streak = 0;
  while (set.has(dayKeyOf(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export async function getStreak() {
  const days = await readDays();
  return { streak: computeStreak(days), totalDays: days.length, days };
}
