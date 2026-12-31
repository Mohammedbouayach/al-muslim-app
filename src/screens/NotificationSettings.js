// بطاقة إعدادات تنبيهات الصلاة — مكوّن مستقل بلا props، يُدمج في أي شاشة
// (مثلاً أسفل SalahScreen أو في MoreScreen) كما هو:
//   import NotificationSettings from './NotificationSettings';
//   <NotificationSettings />

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { C, F, G, R, arNum, shadowSoft } from '../theme';
import { Icon, IconMedallion } from '../components/ui';
import {
  ADHKAR_EVENING_HOURS,
  ADHKAR_MORNING_HOURS,
  MINUTES_OPTIONS,
  ensureScheduled,
  getNotificationStatus,
  loadSettings,
  requestNotificationPermission,
  saveSettings,
  testNotification,
} from '../notifications';

function chipLabel(minutes) {
  return minutes === 0 ? 'في الوقت' : `قبل ${arNum(minutes)} دقائق`;
}

function formatNotifyAt(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  let h = d.getHours();
  const suffix = h < 12 ? 'صباحاً' : 'مساءً';
  h = h % 12 || 12;
  const mm = String(d.getMinutes()).padStart(2, '0');
  const today = new Date();
  const isToday =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  return `${isToday ? 'اليوم' : 'غداً'} ${arNum(h)}:${arNum(mm)} ${suffix}`;
}

export default function NotificationSettings() {
  const [settings, setSettings] = useState({
    enabled: false,
    minutesBefore: 0,
    adhkarMorning: { enabled: false, hour: 6, minute: 0 },
    adhkarEvening: { enabled: false, hour: 17, minute: 0 },
  });
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const mounted = useRef(true);

  const applyStatus = useCallback((next) => {
    if (!mounted.current || !next) return;
    if (next.settings) setSettings(next.settings);
    setStatus(next);
  }, []);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      try {
        const saved = await loadSettings();
        if (mounted.current) setSettings(saved);
        // تجديد جدولة اليوم وغداً إن كانت مفعّلة (دون طلب إذن).
        applyStatus(await ensureScheduled());
      } catch (e) {
        applyStatus(await getNotificationStatus().catch(() => null));
      } finally {
        if (mounted.current) setBusy(false);
      }
    })();
    return () => {
      mounted.current = false;
    };
  }, [applyStatus]);

  const onToggle = async (value) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (value) {
        const permission = await requestNotificationPermission();
        if (!permission.granted) {
          setMessage(
            permission.status === 'unsupported'
              ? 'التنبيهات غير مدعومة على الويب، جرّب التطبيق على الهاتف.'
              : 'لم يُمنح إذن التنبيهات. فعّله من إعدادات الهاتف ثم حاول مجدداً.'
          );
          applyStatus(await getNotificationStatus());
          return;
        }
      }
      const next = await saveSettings({ ...settings, enabled: value });
      applyStatus(next);
      if (value && next.error === 'timings-unavailable') {
        setMessage('تعذّر تحميل مواقيت الصلاة الآن، تحقق من الإنترنت وسيُجدول التنبيه عند فتح التطبيق مجدداً.');
      } else if (value && next.scheduledCount > 0) {
        setMessage('تم تفعيل تنبيهات الصلاة بنجاح.');
      } else if (!value) {
        setMessage('تم إيقاف تنبيهات الصلاة.');
      }
    } catch (e) {
      setMessage('حدث خطأ غير متوقع، حاول مجدداً.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const onPickMinutes = async (minutesBefore) => {
    if (busy || minutesBefore === settings.minutesBefore) return;
    setBusy(true);
    setMessage('');
    try {
      const next = await saveSettings({ ...settings, minutesBefore });
      applyStatus(next);
      if (settings.enabled && next.error === 'timings-unavailable') {
        setMessage('حُفظ الإعداد، وستُعاد الجدولة عند توفر المواقيت.');
      }
    } catch (e) {
      setMessage('حدث خطأ غير متوقع، حاول مجدداً.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const saveAdhkar = async (period, patch) => {
    if (busy) return;
    const key = period === 'morning' ? 'adhkarMorning' : 'adhkarEvening';
    const nextCfg = { ...settings[key], ...patch };
    if (nextCfg.enabled === settings[key]?.enabled && nextCfg.hour === settings[key]?.hour) return;
    setBusy(true);
    setMessage('');
    try {
      if (nextCfg.enabled) {
        const permission = await requestNotificationPermission();
        if (!permission.granted) {
          setMessage(
            permission.status === 'unsupported'
              ? 'التنبيهات غير مدعومة على الويب، جرّب التطبيق على الهاتف.'
              : 'لم يُمنح إذن التنبيهات. فعّله من إعدادات الهاتف ثم حاول مجدداً.'
          );
          applyStatus(await getNotificationStatus());
          return;
        }
      }
      const next = await saveSettings({ ...settings, [key]: nextCfg });
      applyStatus(next);
      setMessage(
        nextCfg.enabled
          ? `تم تفعيل تذكير أذكار ${period === 'morning' ? 'الصباح' : 'المساء'} يومياً.`
          : `تم إيقاف تذكير أذكار ${period === 'morning' ? 'الصباح' : 'المساء'}.`
      );
    } catch (e) {
      setMessage('حدث خطأ غير متوقع، حاول مجدداً.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const onTest = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await testNotification();
      if (result.ok) {
        setMessage('أُرسل التنبيه التجريبي، تحقق من أعلى الشاشة.');
      } else if (result.error === 'unsupported') {
        setMessage('التنبيهات غير مدعومة على الويب، جرّب التطبيق على الهاتف.');
      } else if (result.error === 'permission-denied') {
        setMessage('لم يُمنح إذن التنبيهات. فعّله من إعدادات الهاتف ثم حاول مجدداً.');
      } else {
        setMessage('تعذّر إرسال التنبيه التجريبي في هذه البيئة.');
      }
      applyStatus(await getNotificationStatus());
    } catch (e) {
      setMessage('حدث خطأ غير متوقع، حاول مجدداً.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const scheduledCount = status?.scheduledCount ?? 0;
  const statusIcon = !status
    ? 'ion:timer'
    : !status.supported
      ? 'ion:cloud-offline-outline'
      : !settings.enabled
        ? 'mci:bell-outline'
        : !status.granted
          ? 'ion:warning'
          : scheduledCount > 0
            ? 'ion:checkmark-circle'
            : 'ion:time';
  const statusColor =
    status?.supported && settings.enabled && status?.granted && scheduledCount > 0
      ? C.green
      : C.goldLight;
  const next = status?.nextNotification;
  const statusText = !status
    ? 'جارٍ التحقق من حالة التنبيهات…'
    : !status.supported
      ? 'التنبيهات غير مدعومة على الويب.'
      : !settings.enabled
        ? 'التنبيهات متوقفة حالياً.'
        : !status.granted
          ? 'التنبيهات مفعّلة في الإعدادات لكن إذن الهاتف غير ممنوح.'
          : scheduledCount > 0
            ? `التنبيهات المجدولة: ${arNum(scheduledCount)} (اليوم وغداً)` +
              (next?.prayerName
                ? ` — التالي: صلاة ${next.prayerName} ${formatNotifyAt(next.notifyAt)}`
                : '')
            : 'لا تنبيهات مجدولة بعد، ستُجدول عند توفر المواقيت.';

  const adhkarRow = (period, title, sub, icon, gradient, hours) => {
    const cfg = period === 'morning' ? settings.adhkarMorning : settings.adhkarEvening;
    return (
      <View style={styles.adhkarBlock}>
        <View style={styles.headRow}>
          <IconMedallion icon={icon} gradient={gradient} size={46} iconSize={23} />
          <View style={styles.headText}>
            <Text style={styles.adhkarTitle}>{title}</Text>
            <Text style={styles.sub}>{sub}</Text>
          </View>
          <Switch
            value={!!cfg?.enabled}
            onValueChange={(v) => saveAdhkar(period, { enabled: v })}
            disabled={busy}
            trackColor={{ false: C.border, true: C.gold }}
            thumbColor={cfg?.enabled ? C.cream : C.muted}
            accessibilityLabel={`تفعيل ${title}`}
          />
        </View>
        {!!cfg?.enabled && (
          <View style={[styles.chipsRow, styles.adhkarChips]}>
            {hours.map((hour) => {
              const selected = cfg.hour === hour;
              const label = `${arNum(hour % 12 || 12)}:٠٠ ${hour < 12 ? 'صباحاً' : 'مساءً'}`;
              return (
                <Pressable
                  key={hour}
                  onPress={() => saveAdhkar(period, { hour, minute: 0 })}
                  disabled={busy}
                  style={({ pressed }) => [
                    styles.chip,
                    selected && styles.chipSelected,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: busy }}
                  accessibilityLabel={label}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
    <View style={styles.card}>
      <View style={styles.headRow}>
        <IconMedallion icon="ion:notifications" gradient={G.violet} size={50} iconSize={25} />
        <View style={styles.headText}>
          <Text style={styles.title}>تنبيهات الصلاة</Text>
          <Text style={styles.sub}>تنبيه عند دخول وقت كل صلاة أو قبله بدقائق</Text>
        </View>
        {busy ? (
          <ActivityIndicator color={C.gold} />
        ) : (
          <Switch
            value={settings.enabled}
            onValueChange={onToggle}
            trackColor={{ false: C.border, true: C.gold }}
            thumbColor={settings.enabled ? C.cream : C.muted}
            accessibilityLabel="تفعيل تنبيهات الصلاة"
          />
        )}
      </View>

      <View style={styles.labelRow}>
        <Icon name="ion:time" size={17} color={C.goldLight} />
        <Text style={styles.label}>وقت التنبيه</Text>
      </View>
      <View style={styles.chipsRow}>
        {MINUTES_OPTIONS.map((minutes) => {
          const selected = settings.minutesBefore === minutes;
          return (
            <Pressable
              key={minutes}
              onPress={() => onPickMinutes(minutes)}
              disabled={busy}
              style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: busy }}
              accessibilityLabel={chipLabel(minutes)}
            >
              <Icon name="ion:time" size={14} color={selected ? C.ink : C.goldLight} />
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {chipLabel(minutes)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.statusRow}>
        <Icon name={statusIcon} size={18} color={statusColor} />
        <Text style={styles.status}>{statusText}</Text>
      </View>
      {!!status?.isDefaultCoords && settings.enabled && (
        <View style={styles.statusRow}>
          <Icon name="ion:location-outline" size={17} color={C.faint} />
          <Text style={styles.status}>
            المواقيت محسوبة على الدار البيضاء افتراضياً، فعّل إذن الموقع لدقة أكبر.
          </Text>
        </View>
      )}
      {!!message && (
        <View style={styles.statusRow}>
          <Icon name="ion:information-circle" size={17} color={C.goldLight} />
          <Text style={styles.message}>{message}</Text>
        </View>
      )}

      <Pressable
        onPress={onTest}
        disabled={busy}
        style={({ pressed }) => [styles.testBtn, pressed && styles.pressed, busy && styles.disabled]}
        accessibilityRole="button"
        accessibilityLabel="إرسال تنبيه تجريبي"
      >
        <Icon name="mci:bell-ring" size={19} color={C.goldLight} />
        <Text style={styles.testText}>إرسال تنبيه تجريبي</Text>
      </Pressable>

      <View style={styles.noteRow}>
        <Icon name="ion:information-circle" size={16} color={C.faint} />
        <Text style={styles.note}>
        ملاحظة: التنبيهات المحلية تعمل للتجربة في Expo Go، لكن الاعتماد الكامل
        عليها يكون في نسخة التطبيق النهائية على الهاتف. تُجدول تنبيهات اليوم
        وغداً وتتجدد تلقائياً عند فتح التطبيق، لذا افتحه من حين لآخر حتى لا
        تتوقف بعد يومين.
        </Text>
      </View>
    </View>

    <View style={styles.card}>
      <View style={styles.headRow}>
        <IconMedallion icon="mci:hands-pray" gradient={G.teal} size={50} iconSize={25} />
        <View style={styles.headText}>
          <Text style={styles.title}>تذكير الأذكار</Text>
          <Text style={styles.sub}>تنبيه يومي ثابت لأذكار الصباح والمساء</Text>
        </View>
      </View>
      {adhkarRow('morning', 'أذكار الصباح', 'حصّن بداية يومك', 'ion:sunny', G.orange, ADHKAR_MORNING_HOURS)}
      {adhkarRow('evening', 'أذكار المساء', 'اختم يومك بالذكر', 'ion:moon', G.indigo, ADHKAR_EVENING_HOURS)}
    </View>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const rtl = { textAlign: 'right', writingDirection: 'rtl' };

const styles = StyleSheet.create({
  scrollContent: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 44 },
  adhkarBlock: { marginTop: 18 },
  adhkarTitle: { fontFamily: F.cairoBold, fontSize: 16, lineHeight: 24, color: C.text, ...rtl },
  adhkarChips: { marginTop: 12 },
  card: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.xl,
    padding: 18,
    marginBottom: 16,
    ...shadowSoft,
  },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.5 },

  headRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  headText: { flex: 1 },
  title: { fontFamily: F.amiri, fontSize: 23, lineHeight: 32, color: C.cream, ...rtl },
  sub: { fontFamily: F.cairo, fontSize: 13, lineHeight: 20, color: C.muted, marginTop: 2, ...rtl },

  labelRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, marginTop: 18, marginBottom: 10 },
  label: { fontFamily: F.cairoBold, fontSize: 14, color: C.goldLight, ...rtl },
  chipsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: C.surface2,
  },
  chipSelected: { borderColor: C.gold, backgroundColor: C.gold },
  chipText: { fontFamily: F.cairoBold, fontSize: 13, color: C.muted },
  chipTextSelected: { color: C.ink },

  statusRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8, marginTop: 14 },
  status: { flex: 1, fontFamily: F.cairo, fontSize: 13, lineHeight: 21, color: C.muted, ...rtl },
  message: { flex: 1, fontFamily: F.cairoBold, fontSize: 13, lineHeight: 21, color: C.goldLight, ...rtl },

  testBtn: {
    flexDirection: 'row-reverse',
    gap: 8,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    backgroundColor: C.surface2,
  },
  testText: { fontFamily: F.cairoBold, fontSize: 15, color: C.goldLight },

  noteRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 7, marginTop: 14 },
  note: { flex: 1, fontFamily: F.cairo, fontSize: 12, lineHeight: 19, color: C.faint, ...rtl },
});
