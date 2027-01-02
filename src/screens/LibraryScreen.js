// مكتبة التراث بصيغة مغربية: الفقه المالكي والتفسير والحديث
// والتصوف السني، من مكتبة التراث turath.io (قراءة صفحة بصفحة).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, FlatList, ScrollView, Pressable, StyleSheet,
  ActivityIndicator, Share, Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R } from '../theme';
import { num } from '../utils/numbers';
import { Icon, IconMedallion, ScreenHeader, SearchBar, Chip, IconButton, EmptyState, ErrorState, LoadingState, useHardwareBack } from '../components/ui';
import catalog from '../data/turathCatalog.json';

const API = 'https://api.turath.io';
const SECTIONS = ['الكل', 'الفقه المالكي', 'التفسير', 'الحديث وشروحه', 'السيرة والشمائل', 'التصوف والرقائق'];
const JEWELS = [G.emerald, G.violet, G.sky, G.rose, G.teal, G.orange];
const PROGRESS_KEY = 'turath-progress';
const FAV_KEY = 'turath-favorites';

function normalize(text) {
  return (text || '').toString()
    .replace(/[ً-ٰٟ]/g, '').replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().trim();
}
function stripTags(html) {
  return (html || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').trim();
}

export default function LibraryScreen({ type }) {
  const isArticles = type === 'articles';
  const [section, setSection] = useState(isArticles ? 'التصوف والرقائق' : 'الكل');
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState(() => new Set());
  const [progress, setProgress] = useState({});
  const [book, setBook] = useState(null);
  const [page, setPage] = useState(1);
  const [pageText, setPageText] = useState('');
  const [pageMeta, setPageMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fontScale, setFontScale] = useState(1);

  useEffect(() => {
    AsyncStorage.multiGet([FAV_KEY, PROGRESS_KEY]).then((pairs) => {
      try {
        const fav = JSON.parse(pairs[0][1] || '[]');
        if (Array.isArray(fav)) setFavorites(new Set(fav.map(String)));
        const prog = JSON.parse(pairs[1][1] || '{}');
        if (prog && typeof prog === 'object') setProgress(prog);
      } catch (e) {}
    }).catch(() => {});
  }, []);

  const toggleFavorite = useCallback((b) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      const key = String(b.id);
      if (next.has(key)) next.delete(key); else next.add(key);
      AsyncStorage.setItem(FAV_KEY, JSON.stringify([...next])).catch(() => {});
      return next;
    });
  }, []);

  const loadPage = useCallback(async (b, pg) => {
    setLoading(true); setError(null);
    try {
      let json = null;
      let lastErr = null;
      for (const tryPage of pg > 1 ? [pg, 1] : [pg]) {
        try {
          const res = await fetch(`${API}/page?book_id=${b.id}&pg=${tryPage}`, {
            headers: { Accept: 'application/json' },
          });
          if (!res.ok) throw new Error(`http ${res.status}`);
          const data = await res.json();
          if (stripTags(data?.text)) { json = data; pg = tryPage; break; }
          lastErr = new Error('empty');
        } catch (e) { lastErr = e; }
      }
      if (!json) throw lastErr || new Error('empty');
      const text = stripTags(json?.text);
      let meta = null;
      try { meta = JSON.parse(json.meta); } catch (e) {}
      setPageText(text); setPageMeta(meta); setPage(pg);
      setProgress((prev) => {
        const next = { ...prev, [String(b.id)]: pg };
        AsyncStorage.setItem(PROGRESS_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    } catch (e) {
      setError('تعذّر تحميل الصفحة. تحقّق من الاتصال ثم أعد المحاولة.');
    } finally { setLoading(false); }
  }, []);

  const openBook = useCallback((b) => {
    // الكتاب يتفتح خارج التطبيق في مكتبة التراث.
    Linking.openURL(`https://app.turath.io/book/${b.id}`).catch(() => {});
  }, []);

  useHardwareBack(() => {
    if (book) { setBook(null); return true; }
    return false;
  });

  const filtered = useMemo(() => {
    const q = normalize(query);
    return catalog.filter((b) => {
      if (section !== 'الكل' && b.section !== section) return false;
      if (favoritesOnly && !favorites.has(String(b.id))) return false;
      if (q && !normalize(b.title).includes(q) && !normalize(b.author).includes(q)) return false;
      return true;
    });
  }, [section, query, favoritesOnly, favorites]);

  if (book) {
    const bodySize = 19 * fontScale;
    return (
      <View style={styles.root}>
        <View style={styles.readerHead}>
          <Pressable onPress={() => setBook(null)} accessibilityRole="button" accessibilityLabel="رجوع إلى المكتبة"
            style={({ pressed }) => [styles.backPill, pressed && styles.pressed]}>
            <Icon name="ion:arrow-forward" size={17} color={C.goldLight} />
            <Text style={styles.backPillText}>المكتبة</Text>
          </Pressable>
          <View style={styles.readerTools}>
            <IconButton icon="ion:remove" onPress={() => setFontScale((s) => Math.max(0.85, s - 0.1))} label="تصغير الخط" size={36} iconSize={17} />
            <Text style={styles.fontBadgeText}>Aa</Text>
            <IconButton icon="ion:add" onPress={() => setFontScale((s) => Math.min(1.5, s + 0.1))} label="تكبير الخط" size={36} iconSize={17} />
            <IconButton icon={favorites.has(String(book.id)) ? 'ion:heart' : 'ion:heart-outline'}
              onPress={() => toggleFavorite(book)} label="المفضلة" size={36} iconSize={17}
              color={favorites.has(String(book.id)) ? C.rose : C.cream} />
            <IconButton icon="ion:share-social" label="مشاركة الصفحة" size={36} iconSize={17}
              onPress={() => Share.share({ message: `${book.title} — ${book.author}\n\n${pageText.slice(0, 900)}` }).catch(() => {})} />
          </View>
        </View>
        <Text style={styles.readerTitle} numberOfLines={2}>{book.title}</Text>
        <Text style={styles.readerAuthor}>{book.author} • {book.section}</Text>
        {loading && !pageText ? (
          <LoadingState message="جارٍ تحميل الصفحة…" />
        ) : error && !pageText ? (
          <ErrorState message={error} onRetry={() => loadPage(book, page)} />
        ) : (
          <ScrollView contentContainerStyle={styles.readerContent} showsVerticalScrollIndicator={false}>
            <Text style={[styles.pageText, { fontSize: bodySize, lineHeight: bodySize * 1.95 }]}>{pageText}</Text>
            <Text style={styles.sourceNote}>المصدر: مكتبة التراث turath.io</Text>
          </ScrollView>
        )}
        <View style={styles.pageNav}>
          <Pressable disabled={page <= 1 || loading} onPress={() => loadPage(book, page - 1)}
            accessibilityRole="button" accessibilityLabel="الصفحة السابقة"
            style={({ pressed }) => [styles.navBtn, (page <= 1 || loading) && styles.disabled, pressed && styles.pressed]}>
            <Icon name="ion:chevron-forward" size={18} color={C.goldLight} />
            <Text style={styles.navText}>السابقة</Text>
          </Pressable>
          <View style={styles.pageBadge}>
            {loading ? <ActivityIndicator color={C.gold} size="small" /> : (
              <Text style={styles.pageBadgeText}>
                صفحة {num(page)}{pageMeta?.page ? ` • المطبوع ${num(pageMeta.page)}` : ''}
              </Text>
            )}
          </View>
          <Pressable disabled={loading} onPress={() => loadPage(book, page + 1)}
            accessibilityRole="button" accessibilityLabel="الصفحة التالية"
            style={({ pressed }) => [styles.navBtn, loading && styles.disabled, pressed && styles.pressed]}>
            <Text style={styles.navText}>التالية</Text>
            <Icon name="ion:chevron-back" size={18} color={C.goldLight} />
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.headerWrap}>
        <ScreenHeader icon="mci:bookshelf" gradient={G.emerald}
          title={isArticles ? 'مقالات ورقائق' : 'مكتبة التراث المغربية'}
          subtitle={`${num(catalog.length)} كتاباً على التوجه المغربي: مالكي وأشعري وصوفي سني • تفتح خارج التطبيق`} />
        <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث باسم الكتاب أو المؤلف…" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {SECTIONS.map((s) => (
            <Chip key={s} label={s} icon="ion:library" active={section === s && !favoritesOnly}
              onPress={() => { setSection(s); setFavoritesOnly(false); }} />
          ))}
          <Chip label={`المفضلة (${num(favorites.size)})`} icon="ion:heart" active={favoritesOnly}
            onPress={() => setFavoritesOnly((v) => !v)} />
        </ScrollView>
        <Text style={styles.resultsInfo}>{num(filtered.length)} كتاباً</Text>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(b) => String(b.id)}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<EmptyState icon="ion:search-outline" title="لا نتائج" message="جرّب كلمة أخرى أو غيّر القسم." />}
        renderItem={({ item: b, index }) => (
          <Pressable onPress={() => openBook(b)} accessibilityRole="button" accessibilityLabel={b.title}
            style={({ pressed }) => [styles.bookCard, pressed && styles.pressed]}>
            <LinearGradient colors={JEWELS[index % JEWELS.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cover}>
              <Icon name="mci:book-open-page-variant" size={24} color="#fff" />
            </LinearGradient>
            <View style={styles.bookMain}>
              <Text style={styles.bookTitle}>{b.title}</Text>
              <Text style={styles.bookAuthor}>{b.author} • {b.section}</Text>
              {progress[String(b.id)] ? (
                <Text style={styles.continueText}>متابعة من صفحة {num(progress[String(b.id)])}</Text>
              ) : null}
            </View>
            {favorites.has(String(b.id)) ? <Icon name="ion:heart" size={17} color={C.rose} /> : null}
            <Icon name="ion:chevron-back" size={18} color={C.faint} />
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.35 },
  headerWrap: { paddingHorizontal: 18, paddingTop: 16 },
  chipsRow: { gap: 8, paddingVertical: 10, paddingHorizontal: 2 },
  resultsInfo: { color: C.muted, fontFamily: F.cairo, fontSize: 13.5, textAlign: 'right', writingDirection: 'rtl', marginBottom: 4 },
  listContent: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 44, gap: 10 },
  bookCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, paddingVertical: 13, paddingHorizontal: 14,
  },
  cover: { width: 52, height: 64, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  bookMain: { flex: 1 },
  bookTitle: { color: C.cream, fontFamily: F.cairoBold, fontSize: 15.5, lineHeight: 24, textAlign: 'right', writingDirection: 'rtl' },
  bookAuthor: { color: C.muted, fontFamily: F.cairo, fontSize: 13, textAlign: 'right', writingDirection: 'rtl', marginTop: 2 },
  continueText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 12.5, textAlign: 'right', writingDirection: 'rtl', marginTop: 3 },
  readerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 12, gap: 8, flexWrap: 'wrap' },
  backPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 13, borderRadius: R.pill, borderWidth: 1, borderColor: C.borderSoft, backgroundColor: C.surface },
  backPillText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5, writingDirection: 'rtl' },
  readerTools: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fontBadgeText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 14, paddingHorizontal: 2 },
  readerTitle: { color: C.cream, fontFamily: F.amiri, fontSize: 24, lineHeight: 34, textAlign: 'center', writingDirection: 'rtl', paddingHorizontal: 18, marginTop: 10 },
  readerAuthor: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5, textAlign: 'center', writingDirection: 'rtl', marginTop: 2 },
  readerContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 30 },
  pageText: { color: C.text, fontFamily: F.amiriRegular, textAlign: 'right', writingDirection: 'rtl' },
  sourceNote: { color: C.faint, fontFamily: F.cairo, fontSize: 12, textAlign: 'center', marginTop: 22 },
  pageNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  navBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 11, paddingHorizontal: 16, borderRadius: R.pill, borderWidth: 1, borderColor: C.borderSoft, backgroundColor: C.surface },
  navText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 14.5, writingDirection: 'rtl' },
  pageBadge: { minWidth: 110, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 12, borderRadius: R.pill, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  pageBadgeText: { color: C.cream, fontFamily: F.cairoBold, fontSize: 13.5, writingDirection: 'rtl' },
});
