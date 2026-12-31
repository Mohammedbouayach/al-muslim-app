// المناسبات الإسلامية: نفس المناسبات التسع ومنطق الحساب في الموقع
// (~/workspace/islamic-al-muslim/src/components/Salah/EventsTimer.jsx) الذي
// يستعمل moment-hijri (تقويم أم القرى). هنا نستعمل Intl بتقويم
// islamic-umalqura إن دعمه محرك الجهاز، مع احتياط حسابي (التقويم الهجري
// الاصطلاحي) قد يختلف بيوم واحد — وهو ما ينبّه إليه النص أسفل الشاشة أصلاً.
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, Share, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum, shadowSoft } from '../theme';
import { Icon, ScreenHeader, Badge } from '../components/ui';

// أسماء عربية صريحة حتى لا يظهر أي شهر أو يوم بالإنجليزية.
const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_GREGORIAN_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];
const AR_HIJRI_MONTHS = [
  'محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة',
];

const ISLAMIC_EVENTS = [
  {
    name: 'رأس السنة الهجرية', hijriMonth: 1, hijriDay: 1, color: '#0d9488',
    description: 'أول أيام العام الهجري الجديد، ذكرى هجرة النبي ﷺ إلى المدينة المنورة.',
  },
  {
    name: 'عاشوراء', hijriMonth: 1, hijriDay: 10, color: '#0891b2',
    description: 'اليوم العاشر من محرم، صيامه مستحب ويكفّر ذنوب سنة ماضية.',
  },
  {
    name: 'المولد النبوي', hijriMonth: 3, hijriDay: 12, color: '#e11d48',
    description: 'الثاني عشر من ربيع الأول، تاريخ ميلاد النبي محمد ﷺ عند جمهور المؤرخين.',
  },
  {
    name: 'الإسراء والمعراج', hijriMonth: 7, hijriDay: 27, color: '#4f46e5',
    description: 'ليلة أُسري فيها بالنبي ﷺ من المسجد الحرام إلى المسجد الأقصى ثم عُرج به إلى السماوات.',
  },
  {
    name: 'النصف من شعبان', hijriMonth: 8, hijriDay: 15, color: '#0284c7',
    description: 'ليلة النصف من شعبان، تسبق شهر رمضان المبارك بنصف شهر.',
  },
  {
    name: 'أول رمضان', hijriMonth: 9, hijriDay: 1, color: '#059669',
    description: 'بداية شهر رمضان المبارك، شهر الصيام والقيام وتلاوة القرآن.',
  },
  {
    name: 'عيد الفطر', hijriMonth: 10, hijriDay: 1, color: '#d97706',
    description: 'أول أيام شوال، عيد المسلمين بعد إتمام صيام شهر رمضان.',
  },
  {
    name: 'وقفة عرفة', hijriMonth: 12, hijriDay: 9, color: '#ea580c',
    description: 'يوم الوقوف بعرفة للحجاج، وخير أيام الدنيا وصيامه مستحب لغير الحاج.',
  },
  {
    name: 'عيد الأضحى', hijriMonth: 12, hijriDay: 10, color: '#ca8a04',
    description: 'العاشر من ذي الحجة، عيد الأضحى المبارك وأيام التشريق بعده.',
  },
];

const DAY_MS = 86400000;

// ---- تحويل هجري ⇄ ميلادي ----

// أجزاء التاريخ الهجري (أم القرى) عبر Intl، أو null إن لم يدعمه الجهاز.
let hijriFormatter = null;
let hijriFormatterTried = false;
function hijriPartsIntl(date) {
  if (!hijriFormatterTried) {
    hijriFormatterTried = true;
    try {
      hijriFormatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
        day: 'numeric',
        month: 'numeric',
        year: 'numeric',
      });
      // تحقق أن التقويم مطبّق فعلاً (السنة الهجرية الحالية ~١٤٤٨ لا ٢٠٢٦).
      const test = hijriFormatter.formatToParts(new Date());
      const year = Number(test.find((p) => p.type === 'year')?.value);
      if (!year || year > 1600) hijriFormatter = null;
    } catch (e) {
      hijriFormatter = null;
    }
  }
  if (!hijriFormatter) return null;
  try {
    const parts = hijriFormatter.formatToParts(date);
    const get = (type) => Number(parts.find((p) => p.type === type)?.value);
    const day = get('day');
    const month = get('month');
    const year = get('year');
    if (!day || !month || !year) return null;
    return { day, month, year };
  } catch (e) {
    return null;
  }
}

// التقويم الهجري الاصطلاحي (احتياط): عدد الأيام منذ بداية الهجرة تقريباً.
function hijriDayNumber(year, month, day) {
  return (
    day +
    Math.ceil(29.5 * (month - 1)) +
    (year - 1) * 354 +
    Math.floor((3 + 11 * year) / 30)
  );
}

function hijriPartsTabular(date) {
  // اليوم اليولياني ثم عكس صيغة hijriDayNumber.
  const jd = Math.floor(date.getTime() / DAY_MS) + 2440588;
  const days = jd - 1948440; // ١ محرم ١ هـ = JD 1948440 (اصطلاحي)
  const year = Math.floor((30 * days + 10646) / 10631);
  const month = Math.min(
    12,
    Math.ceil((days - 29 - hijriDayNumber(year, 1, 1) + 1) / 29.5) + 1
  );
  const day = days - hijriDayNumber(year, month, 1) + 2;
  return { day, month, year };
}

function hijriParts(date) {
  return hijriPartsIntl(date) || hijriPartsTabular(date);
}

// تاريخ ميلادي (منتصف الليل المحلي) يقابل تاريخاً هجرياً معطى:
// تقدير اصطلاحي ثم تصحيح يوماً بيوم حتى يطابق تقويم أم القرى إن توفر.
function gregorianFromHijri(year, month, day) {
  const jd = hijriDayNumber(year, month, day) + 1948440 - 1;
  let date = new Date((jd - 2440588) * DAY_MS);
  date = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  for (let i = 0; i < 6; i++) {
    const parts = hijriPartsIntl(date);
    if (!parts) break;
    const diff =
      hijriDayNumber(year, month, day) -
      hijriDayNumber(parts.year, parts.month, parts.day);
    if (diff === 0) break;
    date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + diff);
  }
  return date;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function arabicGregorianDate(date) {
  return `${AR_WEEKDAYS[date.getDay()]}، ${arNum(date.getDate())} ${
    AR_GREGORIAN_MONTHS[date.getMonth()]
  } ${arNum(date.getFullYear())} م`;
}

function arabicHijriDate(day, month, year, weekdayDate) {
  const base = `${arNum(day)} ${AR_HIJRI_MONTHS[month - 1]} ${arNum(year)} هـ`;
  return weekdayDate ? `${AR_WEEKDAYS[weekdayDate.getDay()]}، ${base}` : base;
}

// صياغة عربية سليمة لعدد الأيام المتبقية (نفس الموقع).
function daysRemainingLabel(days) {
  if (days <= 0) return 'اليوم';
  if (days === 1) return 'غداً';
  if (days === 2) return 'بعد يومين';
  if (days <= 10) return `بعد ${arNum(days)} أيام`;
  return `بعد ${arNum(days)} يوماً`;
}

function computeEvents(now) {
  const todayHijri = hijriParts(now);
  const todayStart = startOfDay(now);

  const events = ISLAMIC_EVENTS.map((event) => {
    let hijriYear = todayHijri.year;
    let eventDate = gregorianFromHijri(hijriYear, event.hijriMonth, event.hijriDay);
    // إن مرّت المناسبة هذه السنة الهجرية تنتقل إلى السنة الموالية.
    if (eventDate < todayStart) {
      hijriYear += 1;
      eventDate = gregorianFromHijri(hijriYear, event.hijriMonth, event.hijriDay);
    }
    const calendarDays = Math.round((eventDate - todayStart) / DAY_MS);
    const diff = Math.max(0, eventDate.getTime() - now.getTime());
    return {
      ...event,
      hijriYear,
      eventDate,
      isToday: calendarDays === 0,
      calendarDays,
      hijriLabel: arabicHijriDate(event.hijriDay, event.hijriMonth, hijriYear, eventDate),
      gregorianLabel: arabicGregorianDate(eventDate),
      countdown: {
        days: Math.floor(diff / DAY_MS),
        hours: Math.floor((diff % DAY_MS) / 3600000),
        minutes: Math.floor((diff % 3600000) / 60000),
        seconds: Math.floor((diff % 60000) / 1000),
      },
    };
  });

  // ترتيب زمني: الأقرب أولاً.
  events.sort((a, b) => a.eventDate - b.eventDate);
  return events;
}

export default function OccasionsScreen() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  const events = useMemo(() => computeEvents(now), [now]);
  const nextEvent = events[0];
  const followingEvents = events.slice(1);
  const todayHijri = hijriParts(now);

  const shareEvent = async (event) => {
    if (!event) return;
    try {
      await Share.share({
        title: 'المناسبات الإسلامية',
        message:
          `${event.name}: ${event.hijriLabel}، الموافق ${event.gregorianLabel} ` +
          `(${daysRemainingLabel(event.calendarDays)}).`,
      });
    } catch (e) {
      // إلغاء المشاركة: لا شيء يُفعل.
    }
  };
  const shareNext = () => shareEvent(nextEvent);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          icon="mci:calendar-star"
          gradient={G.indigo}
          title="المناسبات الإسلامية"
          subtitle="المناسبات القادمة مرتبة من الأقرب"
        />
        <View style={styles.introRow}>
          <Icon name="ion:information-circle" size={18} color={C.goldLight} />
          <Text style={styles.intro}>
            يُحتفل بعيد الفطر والأضحى فقط، والاحتفال بغير ذلك بدعة.
            ذُكرت هذه المناسبات للمعرفة لا للاحتفال.
          </Text>
        </View>
        <View style={styles.todayRow}>
          <View style={styles.todayChip}>
            <Icon name="ion:moon" size={15} color={C.goldLight} />
            <Text style={styles.todayChipText}>
              اليوم: {arabicHijriDate(todayHijri.day, todayHijri.month, todayHijri.year, now)}
            </Text>
          </View>
          <View style={styles.todayChip}>
            <Icon name="ion:calendar" size={15} color={C.goldLight} />
            <Text style={styles.todayChipText}>{arabicGregorianDate(now)}</Text>
          </View>
        </View>

        {nextEvent ? (
          <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.nextCard}>
            <View>
              <Badge
                icon="mci:calendar-star"
                label={nextEvent.isToday ? 'المناسبة اليوم' : 'المناسبة الأقرب'}
              />
            </View>
            <Text style={styles.nextName}>{nextEvent.name}</Text>
            <Text style={styles.nextDesc}>{nextEvent.description}</Text>

            <View style={[styles.archPanel, { backgroundColor: nextEvent.color }]}>
              <Icon name="ion:moon" size={22} color="rgba(255,255,255,0.9)" />
              <Text style={styles.archDay}>{arNum(nextEvent.hijriDay)}</Text>
              <Text style={styles.archMonth}>{AR_HIJRI_MONTHS[nextEvent.hijriMonth - 1]}</Text>
              <Text style={styles.archYear}>{arNum(nextEvent.hijriYear)} هـ</Text>
            </View>

            <View style={styles.dateRow}>
              <Icon name="ion:moon" size={16} color={C.goldLight} />
              <Text style={styles.nextHijri}>{nextEvent.hijriLabel}</Text>
            </View>
            <View style={styles.dateRow}>
              <Icon name="ion:calendar" size={15} color={C.faint} />
              <Text style={styles.nextGregorian}>{nextEvent.gregorianLabel}</Text>
            </View>

            {nextEvent.isToday ? (
              <Text style={styles.todayBig}>اليوم هو {nextEvent.name}</Text>
            ) : (
              <>
              <View style={styles.dateRow}>
                <Icon name="ion:timer" size={16} color={C.goldLight} />
                <Text style={styles.countdownTitle}>الوقت المتبقي</Text>
              </View>
              <View
                style={styles.countdownRow}
                accessibilityLabel={`المتبقي على ${nextEvent.name}: ${daysRemainingLabel(nextEvent.calendarDays)}`}
              >
                <CountdownBox value={nextEvent.countdown.days} label="يوم" />
                <CountdownBox value={nextEvent.countdown.hours} label="ساعة" />
                <CountdownBox value={nextEvent.countdown.minutes} label="دقيقة" />
                <CountdownBox value={nextEvent.countdown.seconds} label="ثانية" />
              </View>
              </>
            )}

            <Pressable
              onPress={shareNext}
              accessibilityRole="button"
              style={({ pressed }) => [styles.shareBtn, pressed && styles.pressed]}
            >
              <Icon name="ion:share-social" size={16} color={C.goldLight} />
              <Text style={styles.shareBtnText}>مشاركة</Text>
            </Pressable>
          </LinearGradient>
        ) : null}

        {followingEvents.map((event) => (
          <Pressable
            key={`${event.name}-${event.hijriYear}`}
            onPress={() => shareEvent(event)}
            accessibilityRole="button"
            accessibilityLabel={`مشاركة ${event.name}`}
            style={({ pressed }) => [styles.eventCard, pressed && styles.pressed]}
          >
            <View style={[styles.eventArch, { backgroundColor: event.color }]}>
              <Icon name="ion:moon" size={16} color="rgba(255,255,255,0.9)" />
              <Text style={styles.eventArchDay}>{arNum(event.hijriDay)}</Text>
              <Text style={styles.eventArchMonth}>
                {AR_HIJRI_MONTHS[event.hijriMonth - 1]}
              </Text>
            </View>
            <View style={styles.eventText}>
              <Text style={styles.eventName}>{event.name}</Text>
              <Text style={styles.eventDesc}>{event.description}</Text>
              <View style={styles.eventDateRow}>
                <Icon name="ion:moon" size={13} color={C.goldLight} />
                <Text style={styles.eventHijri}>{event.hijriLabel}</Text>
              </View>
              <View style={styles.eventDateRow}>
                <Icon name="ion:calendar" size={13} color={C.faint} />
                <Text style={styles.eventGregorian}>{event.gregorianLabel}</Text>
              </View>
            </View>
            <View style={styles.daysChip}>
              <Icon name="ion:timer" size={13} color={C.goldLight} />
              <Text style={styles.daysChipText}>{daysRemainingLabel(event.calendarDays)}</Text>
            </View>
          </Pressable>
        ))}

        <View style={styles.noteRow}>
          <Icon name="ion:information-circle" size={16} color={C.faint} />
          <Text style={styles.note}>
            التواريخ محسوبة بالتقويم الهجري، وقد تختلف بداية الأشهر بيوم واحد
            حسب رؤية الهلال في بلدك.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function CountdownBox({ value, label }) {
  return (
    <View style={styles.countdownBox}>
      <Text style={styles.countdownValue}>{arNum(String(value).padStart(2, '0'))}</Text>
      <Text style={styles.countdownLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.7 },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 44, gap: 12 },

  introRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.lg,
    paddingVertical: 13,
    paddingHorizontal: 15,
  },
  intro: {
    flex: 1,
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 14,
    lineHeight: 23,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  todayRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  todayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  todayChipText: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 13,
    writingDirection: 'rtl',
  },

  nextCard: {
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.xl + 2,
    ...shadowSoft,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },

  nextName: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 40,
    lineHeight: 56,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  nextDesc: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 14.5,
    lineHeight: 25,
    textAlign: 'center',
    writingDirection: 'rtl',
    paddingHorizontal: 6,
  },
  archPanel: {
    width: 150,
    borderTopLeftRadius: 75,
    borderTopRightRadius: 75,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    alignItems: 'center',
    paddingTop: 24,
    paddingBottom: 20,
    marginVertical: 10,
  },
  archDay: { color: '#ffffff', fontFamily: F.amiri, fontSize: 56, lineHeight: 66 },
  archMonth: {
    color: '#fef3c7',
    fontFamily: F.amiri,
    fontSize: 24,
    lineHeight: 34,
    writingDirection: 'rtl',
  },
  archYear: { color: 'rgba(255,255,255,0.85)', fontFamily: F.cairoBold, fontSize: 13 },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  countdownTitle: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5, writingDirection: 'rtl' },
  nextHijri: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 15,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  nextGregorian: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 14,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  todayBig: {
    color: C.goldLight,
    fontFamily: F.amiri,
    fontSize: 28,
    lineHeight: 42,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 8,
  },
  countdownRow: { flexDirection: 'row', gap: 9, marginTop: 4 },
  countdownBox: {
    minWidth: 66,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.lg,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  countdownValue: { color: C.text, fontFamily: F.cairoBold, fontSize: 28, lineHeight: 34 },
  countdownLabel: { color: C.muted, fontFamily: F.cairo, fontSize: 12, writingDirection: 'rtl' },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingVertical: 9,
    paddingHorizontal: 24,
    backgroundColor: 'rgba(245,158,11,0.10)',
  },
  shareBtnText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 14, writingDirection: 'rtl' },

  eventCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.xl,
    paddingVertical: 15,
    paddingHorizontal: 15,
    ...shadowSoft,
  },
  eventArch: {
    width: 74,
    borderTopLeftRadius: 37,
    borderTopRightRadius: 37,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 4,
  },
  eventArchDay: { color: '#ffffff', fontFamily: F.amiri, fontSize: 32, lineHeight: 38 },
  eventArchMonth: {
    color: '#fef3c7',
    fontFamily: F.cairoBold,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  eventText: { flex: 1 },
  eventName: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 22,
    lineHeight: 32,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  eventDesc: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: 2,
  },
  eventDateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  eventHijri: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 13,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  eventGregorian: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 12.5,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  daysChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingVertical: 6,
    paddingHorizontal: 11,
  },
  daysChipText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 12, writingDirection: 'rtl' },

  noteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  note: {
    flex: 1,
    color: C.faint,
    fontFamily: F.cairo,
    fontSize: 13,
    lineHeight: 22,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
});
