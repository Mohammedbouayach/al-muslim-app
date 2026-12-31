// بحث موحّد في أقسام التطبيق: السور، أسماء الله الحسنى، الأذكار،
// قصص الأنبياء، والاقتباسات. النتائج مجمّعة حسب القسم مع العدد،
// والضغط على نتيجة ينقلك إلى قسمها عبر props.go(tab, route)
// (لا توجد روابط عميقة لعنصر بعينه حالياً).
// البيانات المحلية:
//   surahs.json    [{ number, name, englishName, numberOfAyahs, revelationType }]
//   azekar.json    [{ id, category, array: [{ id, text, count }] }]
//   stories.json   [{ id, name, data: [{ title, data }] }]
//   quotesAll.json { authors: [...], result: [{ id, text, author, authorId }] }
// الأسماء من نفس مصدر NamesScreen وبنفس مفتاح الكاش.
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { C, F, G, R, arNum, shadowSoft } from '../theme';
import {
  Icon,
  IconMedallion,
  ScreenHeader,
  SearchBar,
  Chip,
  EmptyState,
  SectionTitle,
  Badge,
} from '../components/ui';
import surahsData from '../data/surahs.json';
import azekarData from '../data/azekar.json';
import storiesData from '../data/stories.json';
import quotesData from '../data/quotesAll.json';

const NAMES_URLS = [
  'https://raw.githubusercontent.com/Alsarmad/Names_Of_Allah_Json/main/Names_Of_Allah.json',
  'https://raw.githubusercontent.com/rn0x/Names_Of_Allah_Json/main/asma_allah_alhusna_saeed_alqahtani.json',
];
const NAMES_CACHE_KEY = 'names-of-allah-v1'; // مشترك مع NamesScreen وKidsScreen
const MAX_PER_GROUP = 8;

const SECTIONS = [
  { key: 'surahs', label: 'السور', icon: 'ion:book', gradient: G.emerald, go: (go) => go('quran') },
  { key: 'names', label: 'أسماء الله الحسنى', icon: 'mci:star-four-points', gradient: G.gold, go: (go) => go('more', 'names') },
  { key: 'azekar', label: 'الأذكار', icon: 'mci:hands-pray', gradient: G.teal, go: (go) => go('azekar') },
  { key: 'stories', label: 'قصص الأنبياء', icon: 'mci:feather', gradient: G.violet, go: (go) => go('more', 'stories') },
  { key: 'quotes', label: 'الاقتباسات', icon: 'mci:format-quote-open', gradient: G.rose, go: (go) => go('more', 'quotes') },
];

// تطبيع عربي: حذف التشكيل والتطويل وتوحيد الهمزات والتاء المربوطة والألف المقصورة.
function normalize(text) {
  return (text || '')
    .toString()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .trim();
}

function entry(section, title, subtitle, extraSearch) {
  return {
    section,
    title: title || '',
    subtitle: subtitle || '',
    titleNorm: normalize(title),
    haystack: normalize(`${title || ''} ${subtitle || ''} ${extraSearch || ''}`),
  };
}

// فهرس البيانات المحلية يُبنى مرة واحدة (النصوص المطبّعة جاهزة للبحث الفوري).
const LOCAL_INDEX = [
  ...(Array.isArray(surahsData) ? surahsData : []).map((s) =>
    entry(
      'surahs',
      s.name,
      `السورة ${arNum(s.number)} • ${arNum(s.numberOfAyahs)} آية • ${
        s.revelationType === 'Meccan' ? 'مكية' : 'مدنية'
      }`,
      s.englishName
    )
  ),
  ...(Array.isArray(azekarData) ? azekarData : []).flatMap((cat) => [
    entry(
      'azekar',
      cat.category,
      `${arNum((cat.array || []).length)} أذكار`,
      ''
    ),
    ...(cat.array || []).map((item) =>
      entry('azekar', item.text, cat.category, '')
    ),
  ]),
  ...(Array.isArray(storiesData) ? storiesData : []).map((story) =>
    entry(
      'stories',
      story.name,
      `${arNum((story.data || []).length)} أقسام${
        story.data?.[0]?.title ? ` • يبدأ بـ: ${story.data[0].title}` : ''
      }`,
      (story.data || []).map((s) => s.title).join(' ')
    )
  ),
  ...(Array.isArray(quotesData?.result) ? quotesData.result : []).map((q) =>
    entry('quotes', q.text, q.author, '')
  ),
];

function namesToIndex(arr) {
  return (Array.isArray(arr) ? arr : [])
    .map((item) =>
      entry(
        'names',
        item?.name_arabic || item?.name || '',
        item?.meaning || '',
        item?.name || ''
      )
    )
    .filter((e) => e.title);
}

export default function SearchScreen({ go }) {
  const navigate = typeof go === 'function' ? go : () => {};
  const [query, setQuery] = useState('');
  const [namesIndex, setNamesIndex] = useState([]);

  // أسماء الله: الكاش المشترك أولاً، ثم الشبكة عند الحاجة (دون حجب البحث).
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(NAMES_CACHE_KEY);
        if (raw) {
          const idx = namesToIndex(JSON.parse(raw));
          if (idx.length > 0) {
            if (alive) setNamesIndex(idx);
            return;
          }
        }
      } catch (e) {
        // لا كاش صالح: نكمل إلى الشبكة.
      }
      for (const url of NAMES_URLS) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const data = await res.json();
          const idx = namesToIndex(data);
          if (idx.length > 0) {
            if (alive) setNamesIndex(idx);
            AsyncStorage.setItem(NAMES_CACHE_KEY, JSON.stringify(data)).catch(
              () => {}
            );
            return;
          }
        } catch (e) {
          // جرّب الرابط التالي؛ البحث المحلي يعمل على أي حال.
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const index = useMemo(
    () => [...LOCAL_INDEX, ...namesIndex],
    [namesIndex]
  );

  const q = normalize(query);
  const searching = q.length >= 2;

  const groups = useMemo(() => {
    if (!searching) return [];
    const bySection = new Map(SECTIONS.map((s) => [s.key, []]));
    for (const e of index) {
      if (e.haystack.includes(q)) bySection.get(e.section)?.push(e);
    }
    return SECTIONS.map((section) => {
      const all = bySection.get(section.key) || [];
      // مطابقة العنوان أولاً.
      const sorted = [...all].sort((a, b) => {
        const aTitle = a.titleNorm.includes(q) ? 0 : 1;
        const bTitle = b.titleNorm.includes(q) ? 0 : 1;
        return aTitle - bTitle;
      });
      return { section, total: all.length, shown: sorted.slice(0, MAX_PER_GROUP) };
    }).filter((g) => g.total > 0);
  }, [index, q, searching]);

  const totalResults = groups.reduce((sum, g) => sum + g.total, 0);

  const sectionTotals = useMemo(() => {
    const totals = {};
    for (const e of index) totals[e.section] = (totals[e.section] || 0) + 1;
    return totals;
  }, [index]);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.headerWrap}>
        <ScreenHeader
          icon="ion:search"
          gradient={G.indigo}
          title="البحث الشامل"
          subtitle="ابحث في كل أقسام التطبيق دفعة واحدة"
        />
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="ابحث في القرآن والأذكار والقصص…"
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {!searching ? (
          <>
            <Text style={styles.hint}>
              {query
                ? 'اكتب حرفين على الأقل للبحث.'
                : 'ابحث بكلمة واحدة في كل أقسام التطبيق دفعة واحدة، دون الحاجة لكتابة التشكيل.'}
            </Text>
            <SectionTitle icon="ion:grid" title="تصفّح الأقسام" />
            <View style={styles.chipsRow}>
              {SECTIONS.map((section) => (
                <Chip
                  key={section.key}
                  icon={section.icon}
                  label={`${section.label}${
                    sectionTotals[section.key]
                      ? ` (${arNum(sectionTotals[section.key])})`
                      : ''
                  }`}
                  onPress={() => section.go(navigate)}
                />
              ))}
            </View>
          </>
        ) : totalResults === 0 ? (
          <EmptyState
            icon="ion:search-outline"
            title={`لا نتائج عن «${query.trim()}»`}
            message="جرّب كلمة أخرى أو تحقّق من الإملاء، فالبحث يتجاهل التشكيل والهمزات تلقائياً."
          />
        ) : (
          <>
            <Text style={styles.resultsSummary}>
              {arNum(totalResults)} نتيجة في {arNum(groups.length)}{' '}
              {groups.length === 1 ? 'قسم' : 'أقسام'}
            </Text>
            {groups.map(({ section, total, shown }) => (
              <View key={section.key} style={styles.group}>
                <View style={styles.groupHeader}>
                  <IconMedallion icon={section.icon} gradient={section.gradient} size={42} iconSize={21} />
                  <Text style={styles.groupTitle}>{section.label}</Text>
                  <Badge label={arNum(total)} />
                </View>
                {shown.map((e, i) => (
                  <Pressable
                    key={`${section.key}-${i}-${e.title.slice(0, 24)}`}
                    onPress={() => section.go(navigate)}
                    accessibilityRole="button"
                    accessibilityLabel={`${e.title} — ${section.label}`}
                    style={({ pressed }) => [
                      styles.resultCard,
                      pressed && styles.resultPressed,
                    ]}
                  >
                    <View style={styles.resultText}>
                      <Text style={styles.resultTitle} numberOfLines={2}>
                        {e.title}
                      </Text>
                      {e.subtitle ? (
                        <Text style={styles.resultSub} numberOfLines={2}>
                          {e.subtitle}
                        </Text>
                      ) : null}
                    </View>
                    <Icon name="ion:chevron-back" size={18} color={C.faint} />
                  </Pressable>
                ))}
                {total > shown.length ? (
                  <Pressable
                    onPress={() => section.go(navigate)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.moreBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.moreText}>
                      و{arNum(total - shown.length)} نتيجة أخرى داخل القسم
                    </Text>
                    <Icon name="ion:chevron-back" size={16} color={C.goldLight} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.7 },
  content: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 44 },

  headerWrap: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 4 },

  hint: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 14,
    lineHeight: 23,
    textAlign: 'center',
    writingDirection: 'rtl',
    paddingHorizontal: 10,
    paddingTop: 14,
  },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },



  resultsSummary: {
    color: C.muted,
    fontFamily: F.cairoBold,
    fontSize: 13.5,
    textAlign: 'center',
    writingDirection: 'rtl',
    paddingVertical: 8,
  },
  group: { marginTop: 14 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 10,
  },
  groupTitle: {
    flex: 1,
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 22,
    lineHeight: 32,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingVertical: 13,
    paddingHorizontal: 15,
    marginBottom: 9,
    ...shadowSoft,
  },
  resultPressed: { backgroundColor: C.surface2, borderColor: C.borderSoft },
  resultText: { flex: 1 },
  resultTitle: {
    color: C.cream,
    fontFamily: F.cairoBold,
    fontSize: 15,
    lineHeight: 24,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  resultSub: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 12.5,
    lineHeight: 20,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: 2,
  },
  moreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  moreText: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 13.5,
    writingDirection: 'rtl',
  },
});
