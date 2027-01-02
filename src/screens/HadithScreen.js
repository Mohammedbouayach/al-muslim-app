// قسم الحديث النبوي.
// التصنيفات محلياً من ../data/adith.json (481 تصنيفاً: {id, title, hadeeths_count, parent_id}
// والأصول parent_id === null، والشجرة حتى 5 مستويات).
// الأحاديث من موسوعة الحديث (hadeethenc) كما في الموقع:
//   قائمة:  GET https://hadeethenc.com/api/v1/hadeeths/list/?language=ar&category_id={id}&page={p}&per_page=20
//           -> { data: [{id, title}], meta: { last_page, ... } }
//   حديث:   GET https://hadeethenc.com/api/v1/hadeeths/one/?language=ar&id={id}
//           -> { id, title, hadeeth, attribution, grade, reference, explanation, hints: [string] }
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  ScrollView,
  ActivityIndicator,
  Share,
  StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { C, F, G, R } from '../theme';
import { num } from '../utils/numbers';
import { Icon, IconMedallion, ScreenHeader, SearchBar, Chip, IconButton, OutlineButton, PrimaryButton, EmptyState, ErrorState, LoadingState, Badge, useHardwareBack } from '../components/ui';
import categoriesData from '../data/adith.json';

const API = 'https://hadeethenc.com/api/v1/hadeeths';
const PER_PAGE = 20;
const FONT_KEY = 'hadith-font-scale';
const BOOKMARK_KEY = 'hadith-bookmarks';
const JEWELS = [G.violet, G.emerald, G.sky, G.rose, G.teal, G.indigo, G.orange, G.ruby];

// تطبيع عربي بسيط للبحث: حذف التشكيل وتوحيد الهمزات والتاء المربوطة.
function normalize(text) {
  return (text || '')
    .toString()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .trim();
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// خريطة الأبناء + الأصول، تُبنى مرة واحدة.
const CHILDREN = new Map();
const ROOTS = [];
for (const cat of categoriesData) {
  if (cat.parent_id == null) {
    ROOTS.push(cat);
  } else {
    const key = String(cat.parent_id);
    if (!CHILDREN.has(key)) CHILDREN.set(key, []);
    CHILDREN.get(key).push(cat);
  }
}
const childrenOf = (id) => CHILDREN.get(String(id)) || [];

export default function HadithScreen() {
  // view: 'categories' | 'list' | 'detail'
  const [view, setView] = useState('categories');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());
  const [rootsOnly, setRootsOnly] = useState(false);
  const [bookmarks, setBookmarks] = useState(() => new Set());
  const [bookmarkTitles, setBookmarkTitles] = useState({}); // id -> title (لشاشة مفضلاتي)
  const [copied, setCopied] = useState(false);

  const [category, setCategory] = useState(null);
  const [hadiths, setHadiths] = useState([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [listQuery, setListQuery] = useState('');

  const [detail, setDetail] = useState(null);
  const [detailIndex, setDetailIndex] = useState(-1);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  const [fontScale, setFontScale] = useState(1);
  const listToken = useRef(0);
  const detailToken = useRef(0);

  useEffect(() => {
    AsyncStorage.getItem(FONT_KEY)
      .then((saved) => {
        const n = Number(saved);
        if (n >= 0.85 && n <= 1.5) setFontScale(n);
      })
      .catch(() => {});
    AsyncStorage.getItem(BOOKMARK_KEY)
      .then((saved) => {
        const arr = saved ? JSON.parse(saved) : [];
        if (!Array.isArray(arr)) return;
        // الشكل القديم [id] والجديد [{id,title}] كلاهما مقبول.
        setBookmarks(new Set(arr.map((e) => String(e && typeof e === 'object' ? e.id : e))));
        const titles = {};
        for (const e of arr) if (e && typeof e === 'object' && e.title) titles[String(e.id)] = e.title;
        setBookmarkTitles(titles);
      })
      .catch(() => {});
  }, []);

  const changeFont = useCallback((delta) => {
    setFontScale((prev) => {
      const next = Math.min(1.5, Math.max(0.85, Math.round((prev + delta) * 100) / 100));
      AsyncStorage.setItem(FONT_KEY, String(next)).catch(() => {});
      return next;
    });
  }, []);

  // ---------- التصنيفات ----------
  const visibleRows = useMemo(() => {
    const q = normalize(query);
    if (rootsOnly && !q) return ROOTS.map((cat) => ({ cat, depth: 0 }));
    if (q) {
      return categoriesData
        .filter((c) => normalize(c.title).includes(q))
        .map((c) => ({ cat: c, depth: 0 }));
    }
    const rows = [];
    const walk = (cat, depth) => {
      rows.push({ cat, depth });
      if (expanded.has(String(cat.id))) {
        for (const child of childrenOf(cat.id)) walk(child, depth + 1);
      }
    };
    for (const root of ROOTS) walk(root, 0);
    return rows;
  }, [query, expanded, rootsOnly]);

  const toggleExpand = useCallback((id) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      const key = String(id);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  // ---------- قائمة أحاديث تصنيف ----------
  const loadPage = useCallback(async (cat, pageToLoad, append) => {
    const token = ++listToken.current;
    setListLoading(true);
    setListError(null);
    try {
      const json = await fetchJson(
        `${API}/list/?language=ar&category_id=${encodeURIComponent(cat.id)}&page=${pageToLoad}&per_page=${PER_PAGE}`
      );
      if (token !== listToken.current) return;
      const items = Array.isArray(json?.data) ? json.data : [];
      setHadiths((prev) => {
        if (!append) return items;
        const seen = new Set(prev.map((h) => String(h.id)));
        return [...prev, ...items.filter((h) => !seen.has(String(h.id)))];
      });
      setPage(pageToLoad);
      setLastPage(Number(json?.meta?.last_page) || pageToLoad);
    } catch (e) {
      if (token !== listToken.current) return;
      setListError('تعذّر تحميل الأحاديث. تحقّق من الاتصال بالإنترنت ثم أعد المحاولة.');
    } finally {
      if (token === listToken.current) setListLoading(false);
    }
  }, []);

  const openCategory = useCallback(
    (cat) => {
      setCategory(cat);
      setHadiths([]);
      setPage(1);
      setLastPage(1);
      setListQuery('');
      setView('list');
      loadPage(cat, 1, false);
    },
    [loadPage]
  );

  const filteredHadiths = useMemo(() => {
    const q = normalize(listQuery);
    if (!q) return hadiths;
    return hadiths.filter((h) => normalize(h.title).includes(q));
  }, [hadiths, listQuery]);

  // ---------- حديث واحد ----------
  const openHadith = useCallback(
    async (item, index) => {
      const token = ++detailToken.current;
      setDetailIndex(index);
      setDetail(null);
      setDetailError(null);
      setDetailLoading(true);
      setView('detail');
      try {
        const json = await fetchJson(
          `${API}/one/?language=ar&id=${encodeURIComponent(item.id)}`
        );
        if (token !== detailToken.current) return;
        const data = json?.hadeeth ? json : json?.data;
        if (!data || !data.hadeeth) throw new Error('shape');
        setDetail({ ...data, id: data.id ?? item.id, title: data.title || item.title });
      } catch (e) {
        if (token !== detailToken.current) return;
        setDetailError('تعذّر تحميل الحديث. تحقّق من الاتصال بالإنترنت ثم أعد المحاولة.');
      } finally {
        if (token === detailToken.current) setDetailLoading(false);
      }
    },
    []
  );

  const shareDetail = useCallback(async () => {
    if (!detail) return;
    const lines = [detail.hadeeth];
    if (detail.attribution) lines.push(`الإسناد: ${detail.attribution}`);
    if (detail.grade) lines.push(`الدرجة: ${detail.grade}`);
    if (detail.reference) lines.push(`المرجع: ${detail.reference}`);
    try {
      await Share.share({ title: detail.title || 'حديث شريف', message: lines.join('\n') });
    } catch (e) {
      // إلغاء المشاركة من المستخدم: لا شيء يُفعل.
    }
  }, [detail]);

  const copyDetail = useCallback(async () => {
    if (!detail) return;
    try {
      await Clipboard.setStringAsync(detail.hadeeth);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {}
  }, [detail]);

  const toggleBookmark = useCallback(() => {
    if (!detail) return;
    const key = String(detail.id);
    const titles = { ...bookmarkTitles };
    if (detail.title) titles[key] = detail.title;
    setBookmarkTitles(titles);
    setBookmarks((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      AsyncStorage.setItem(
        BOOKMARK_KEY,
        JSON.stringify([...next].map((id) => ({ id, title: titles[id] || '' })))
      ).catch(() => {});
      return next;
    });
  }, [detail, bookmarkTitles]);

  useHardwareBack(() => {
    if (view === 'detail') { setView('list'); return true; }
    if (view === 'list') { setView('categories'); return true; }
    return false;
  });

  // ================= العرض =================
  if (view === 'detail') {
    const prevItem = detailIndex > 0 ? filteredHadiths[detailIndex - 1] : null;
    const nextItem =
      detailIndex >= 0 && detailIndex < filteredHadiths.length - 1
        ? filteredHadiths[detailIndex + 1]
        : null;
    const bodySize = 19 * fontScale;
    const isBookmarked = detail ? bookmarks.has(String(detail.id)) : false;
    return (
      <View style={styles.root}>
        <View style={styles.toolbar}>
          <Pressable onPress={() => setView('list')} accessibilityRole="button" accessibilityLabel="رجوع إلى الأحاديث"
            style={({ pressed }) => [styles.backPill, pressed && styles.pressed]}>
            <Icon name="ion:arrow-forward" size={17} color={C.goldLight} />
            <Text style={styles.backPillText}>الأحاديث</Text>
          </Pressable>
          <View style={styles.fontControls}>
            <IconButton icon="ion:remove" onPress={() => changeFont(-0.1)} label="تصغير الخط" size={36} iconSize={17} />
            <Text style={styles.fontBadgeText}>Aa</Text>
            <IconButton icon="ion:add" onPress={() => changeFont(0.1)} label="تكبير الخط" size={36} iconSize={17} />
            {detail ? (
              <>
                <IconButton icon={isBookmarked ? 'ion:bookmark' : 'ion:bookmark-outline'} onPress={toggleBookmark}
                  label={isBookmarked ? 'إزالة العلامة' : 'حفظ علامة'} size={36} iconSize={17} color={isBookmarked ? C.goldLight : C.cream} />
                <IconButton icon={copied ? 'ion:checkmark' : 'ion:copy'} onPress={copyDetail} label="نسخ الحديث" size={36} iconSize={17} color={copied ? C.green : C.cream} />
                <IconButton icon="ion:share-social" onPress={shareDetail} label="مشاركة الحديث" size={36} iconSize={17} />
              </>
            ) : null}
          </View>
        </View>

        {detailLoading ? (
          <LoadingState message="جارٍ تحميل الحديث…" />
        ) : detailError ? (
          <ErrorState message={detailError} onRetry={() => { const item = filteredHadiths[detailIndex]; if (item) openHadith(item, detailIndex); }} />
        ) : detail ? (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {category ? (
              <View style={styles.eyebrowRow}>
                <Icon name="mci:script-text" size={15} color={C.goldLight} />
                <Text style={styles.eyebrow}>{category.title}</Text>
              </View>
            ) : null}
            {detail.title ? <Text style={styles.detailTitle}>{detail.title}</Text> : null}

            <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.matnCard}>
              <IconMedallion icon="mci:script-text" gradient={G.violet} size={44} iconSize={22} />
              <Text style={[styles.matn, { fontSize: bodySize + 3, lineHeight: (bodySize + 3) * 1.95 }]}>
                {detail.hadeeth}
              </Text>
            </LinearGradient>

            {(detail.grade || detail.attribution || detail.reference) ? (
              <View style={styles.infoCard}>
                {detail.grade ? (
                  <View style={styles.infoRow}>
                    <Icon name="ion:checkmark-circle" size={18} color={C.green} />
                    <Text style={styles.infoLabel}>الدرجة</Text>
                    <Text style={[styles.infoValue, { color: C.green }]}>{detail.grade}</Text>
                  </View>
                ) : null}
                {detail.attribution ? (
                  <View style={styles.infoRow}>
                    <Icon name="mci:book-account" size={18} color={C.goldLight} />
                    <Text style={styles.infoLabel}>الإسناد</Text>
                    <Text style={styles.infoValue}>{detail.attribution}</Text>
                  </View>
                ) : null}
                {detail.reference ? (
                  <View style={styles.infoRow}>
                    <Icon name="ion:bookmark-outline" size={18} color={C.muted} />
                    <Text style={styles.infoLabel}>المرجع</Text>
                    <Text style={styles.infoValue}>{detail.reference}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {detail.explanation ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHead}>
                  <IconMedallion icon="mci:book-open-variant" gradient={G.emerald} size={38} iconSize={19} />
                  <Text style={styles.sectionTitle}>شرح الحديث</Text>
                </View>
                <Text style={[styles.bodyText, { fontSize: bodySize, lineHeight: bodySize * 1.9 }]}>{detail.explanation}</Text>
              </View>
            ) : null}

            {Array.isArray(detail.hints) && detail.hints.length > 0 ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHead}>
                  <IconMedallion icon="ion:sparkles" gradient={G.teal} size={38} iconSize={19} />
                  <Text style={styles.sectionTitle}>ما يرشد إليه الحديث</Text>
                </View>
                {detail.hints.map((hint, i) => (
                  <View key={i} style={styles.hintRow}>
                    <View style={styles.hintNum}><Text style={styles.hintNumText}>{num(i + 1)}</Text></View>
                    <Text style={[styles.hintText, { fontSize: bodySize - 1, lineHeight: (bodySize - 1) * 1.85 }]}>{hint}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.prevNextRow}>
              <Pressable disabled={!prevItem} onPress={() => prevItem && openHadith(prevItem, detailIndex - 1)}
                accessibilityRole="button" accessibilityLabel="الحديث السابق"
                style={({ pressed }) => [styles.prevNextBtn, !prevItem && styles.disabled, pressed && styles.pressed]}>
                <Icon name="ion:chevron-forward" size={18} color={C.goldLight} />
                <Text style={styles.prevNextText}>السابق</Text>
              </Pressable>
              <Pressable disabled={!nextItem} onPress={() => nextItem && openHadith(nextItem, detailIndex + 1)}
                accessibilityRole="button" accessibilityLabel="الحديث التالي"
                style={({ pressed }) => [styles.prevNextBtn, !nextItem && styles.disabled, pressed && styles.pressed]}>
                <Text style={styles.prevNextText}>التالي</Text>
                <Icon name="ion:chevron-back" size={18} color={C.goldLight} />
              </Pressable>
            </View>
          </ScrollView>
        ) : null}
      </View>
    );
  }

  if (view === 'list') {
    return (
      <View style={styles.root}>
        <View style={styles.headerWrap}>
          <ScreenHeader icon="mci:script-text" gradient={G.violet}
            title={category?.title || 'الأحاديث'}
            subtitle={hadiths.length > 0 ? `${num(hadiths.length)} حديثاً محمّلاً` : 'جارٍ التحميل…'}
            onBack={() => setView('categories')} />
          <SearchBar value={listQuery} onChangeText={setListQuery} placeholder="ابحث في عناوين الأحاديث المحمّلة…" />
        </View>

        {listLoading && hadiths.length === 0 ? (
          <LoadingState message="جارٍ تحميل الأحاديث…" />
        ) : listError && hadiths.length === 0 ? (
          <ErrorState message={listError} onRetry={() => category && loadPage(category, 1, false)} />
        ) : (
          <FlatList
            data={filteredHadiths}
            keyExtractor={(h) => String(h.id)}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={
              <EmptyState icon="ion:search-outline" title="لا أحاديث"
                message={listQuery ? 'لا نتائج مطابقة في الأحاديث المحمّلة. حمّل المزيد أو غيّر البحث.' : 'لا توجد أحاديث في هذا التصنيف.'} />
            }
            renderItem={({ item, index }) => (
              <Pressable onPress={() => openHadith(item, index)} accessibilityRole="button" accessibilityLabel={item.title}
                style={({ pressed }) => [styles.hadithCard, pressed && styles.cardPressed]}>
                <LinearGradient colors={JEWELS[index % JEWELS.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.numBadge}>
                  <Text style={styles.numBadgeText}>{num(index + 1)}</Text>
                </LinearGradient>
                <Text style={styles.hadithTitle}>{item.title}</Text>
                {bookmarks.has(String(item.id)) ? <Icon name="ion:bookmark" size={17} color={C.goldLight} /> : null}
                <Icon name="ion:chevron-back" size={18} color={C.faint} />
              </Pressable>
            )}
            ListFooterComponent={
              <View style={styles.footerBox}>
                {listError && hadiths.length > 0 ? (
                  <>
                    <View style={styles.footerErrorRow}>
                      <Icon name="ion:alert-circle" size={16} color={C.goldLight} />
                      <Text style={styles.footerError}>{listError}</Text>
                    </View>
                    <OutlineButton title="إعادة المحاولة" icon="ion:refresh" onPress={() => category && loadPage(category, page + 1, true)} />
                  </>
                ) : page < lastPage ? (
                  listLoading ? <ActivityIndicator color={C.gold} /> : (
                    <PrimaryButton title={`تحميل المزيد (الصفحة ${num(page + 1)} من ${num(lastPage)})`} icon="ion:chevron-down"
                      onPress={() => category && loadPage(category, page + 1, true)} />
                  )
                ) : hadiths.length > 0 ? (
                  <View style={styles.footerOrnament}>
                    <Icon name="mci:star-four-points" size={13} color={C.gold} />
                    <Text style={styles.footerText}>نهاية أحاديث هذا الباب</Text>
                    <Icon name="mci:star-four-points" size={13} color={C.gold} />
                  </View>
                ) : null}
              </View>
            }
          />
        )}
      </View>
    );
  }

  // ---------- التصنيفات ----------
  return (
    <View style={styles.root}>
      <View style={styles.headerWrap}>
        <ScreenHeader icon="mci:script-text" gradient={G.violet} title="الحديث النبوي"
          subtitle={`${num(categoriesData.length)} باباً من أبواب الحديث الشريف — اختر باباً لعرض أحاديثه • إصلاح 2`} />
        <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث في أبواب الحديث…" />
        <View style={styles.chipsRow}>
          <Chip label="كل الأبواب" icon="ion:grid" active={!rootsOnly} onPress={() => setRootsOnly(false)} />
          <Chip label={`الأبواب الرئيسة (${num(ROOTS.length)})`} icon="ion:library" active={rootsOnly} onPress={() => setRootsOnly(true)} />
        </View>
      </View>
      <FlatList
        data={visibleRows}
        keyExtractor={(row) => String(row.cat.id)}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={<EmptyState icon="ion:search-outline" title="لا نتائج" message="لا أبواب مطابقة لبحثك." />}
        renderItem={({ item: row, index }) => {
          const { cat, depth } = row;
          const kids = childrenOf(cat.id);
          const isOpen = expanded.has(String(cat.id));
          const isRoot = depth === 0 && !query;
          return (
            <View style={[styles.catCard, isRoot && styles.catCardRoot, { marginStart: depth * 18 }]}>
              {isRoot ? (
                <IconMedallion icon="mci:book-open-page-variant" gradient={JEWELS[index % JEWELS.length]} size={46} iconSize={22} />
              ) : (
                <Icon name="mci:book-open-variant" size={20} color={C.goldLight} />
              )}
              <Pressable onPress={() => openCategory(cat)} accessibilityRole="button"
                accessibilityLabel={`عرض أحاديث ${cat.title}`}
                style={({ pressed }) => [styles.catMain, pressed && styles.pressed]}>
                <Text style={[styles.catTitle, isRoot && styles.catTitleRoot]}>{cat.title}</Text>
                <Text style={styles.catCount}>
                  {num(cat.hadeeths_count)} حديثاً{kids.length > 0 ? ` • ${num(kids.length)} أبواب فرعية` : ''}
                </Text>
              </Pressable>
              {kids.length > 0 && !query ? (
                <IconButton icon={isOpen ? 'ion:chevron-up' : 'ion:chevron-down'} onPress={() => toggleExpand(cat.id)}
                  label={isOpen ? 'طيّ الأبواب الفرعية' : 'إظهار الأبواب الفرعية'} size={40} iconSize={19} active={isOpen} />
              ) : (
                <Icon name="ion:chevron-back" size={18} color={C.faint} />
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.35 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 44 },
  listContent: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 44, gap: 10 },
  headerWrap: { paddingHorizontal: 18, paddingTop: 16 },
  chipsRow: { flexDirection: 'row', gap: 8, marginTop: 12, marginBottom: 8 },
  catCard: {
    flexDirection: 'row', alignItems: 'center', gap: 11,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, paddingVertical: 13, paddingHorizontal: 14,
  },
  catCardRoot: { borderColor: C.borderSoft },
  catMain: { flex: 1 },
  catTitle: { color: C.text, fontFamily: F.cairoBold, fontSize: 16, lineHeight: 25, textAlign: 'right', writingDirection: 'rtl' },
  catTitleRoot: { color: C.cream, fontFamily: F.amiri, fontSize: 20, lineHeight: 30 },
  catCount: { color: C.muted, fontFamily: F.cairo, fontSize: 12.5, textAlign: 'right', writingDirection: 'rtl', marginTop: 2 },
  toolbar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingTop: 12, gap: 8, flexWrap: 'wrap',
  },
  backPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 13,
    borderRadius: R.pill, borderWidth: 1, borderColor: C.borderSoft, backgroundColor: C.surface,
  },
  backPillText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5, writingDirection: 'rtl' },
  fontControls: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  fontBadgeText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 14, paddingHorizontal: 2 },
  hadithCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, paddingVertical: 14, paddingHorizontal: 15,
  },
  cardPressed: { backgroundColor: C.surface2, borderColor: C.borderSoft },
  numBadge: {
    minWidth: 38, height: 38, borderRadius: 13, paddingHorizontal: 6,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  numBadgeText: { color: '#fff', fontFamily: F.cairoBold, fontSize: 13.5 },
  hadithTitle: { flex: 1, color: C.text, fontFamily: F.cairo, fontSize: 15.5, lineHeight: 25, textAlign: 'right', writingDirection: 'rtl' },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  eyebrow: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13, textAlign: 'center', writingDirection: 'rtl' },
  detailTitle: {
    color: C.cream, fontFamily: F.amiri, fontSize: 26, lineHeight: 40,
    textAlign: 'center', writingDirection: 'rtl', marginTop: 6, marginBottom: 16,
  },
  matnCard: {
    borderRadius: R.xl, borderWidth: 1, borderColor: C.borderSoft,
    paddingVertical: 20, paddingHorizontal: 20, gap: 12,
  },
  matn: { color: C.cream, fontFamily: F.amiriRegular, textAlign: 'right', writingDirection: 'rtl' },
  infoCard: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.xl, paddingVertical: 8, paddingHorizontal: 16, marginTop: 14,
  },
  infoRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 9,
    paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.border,
  },
  infoLabel: { color: C.muted, fontFamily: F.cairoBold, fontSize: 13.5, minWidth: 52, textAlign: 'right', writingDirection: 'rtl' },
  infoValue: { flex: 1, color: C.text, fontFamily: F.cairo, fontSize: 14.5, lineHeight: 24, textAlign: 'right', writingDirection: 'rtl' },
  sectionCard: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.xl, paddingVertical: 18, paddingHorizontal: 18, marginTop: 16,
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 12 },
  sectionTitle: { flex: 1, color: C.cream, fontFamily: F.amiri, fontSize: 22, lineHeight: 32, textAlign: 'right', writingDirection: 'rtl' },
  bodyText: { color: C.text, fontFamily: F.cairo, textAlign: 'right', writingDirection: 'rtl' },
  hintRow: { flexDirection: 'row', gap: 12, marginTop: 12, alignItems: 'flex-start' },
  hintNum: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(16,185,129,0.16)',
    borderWidth: 1, borderColor: C.green, alignItems: 'center', justifyContent: 'center', marginTop: 2,
  },
  hintNumText: { color: C.green, fontFamily: F.cairoBold, fontSize: 13.5 },
  hintText: { flex: 1, color: C.text, fontFamily: F.cairo, textAlign: 'right', writingDirection: 'rtl' },
  prevNextRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 22 },
  prevNextBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    paddingVertical: 12, borderRadius: R.pill, borderWidth: 1, borderColor: C.borderSoft,
    backgroundColor: C.surface,
  },
  prevNextText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 15, writingDirection: 'rtl' },
  footerBox: { alignItems: 'center', paddingTop: 14, gap: 10 },
  footerErrorRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10 },
  footerError: { flex: 1, color: C.goldLight, fontFamily: F.cairo, fontSize: 13.5, textAlign: 'right', writingDirection: 'rtl' },
  footerOrnament: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 8 },
  footerText: { color: C.muted, fontFamily: F.cairo, fontSize: 13.5, writingDirection: 'rtl' },
});
