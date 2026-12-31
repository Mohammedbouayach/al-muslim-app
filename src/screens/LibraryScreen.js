// المكتبة: الكتب والمقالات من IslamHouse API v3 (نفس مصدر الموقع،
// انظر ~/workspace/islamic-al-muslim/src/lib/islamhouse.js).
//   قائمة:  GET {API_BASE}/{type}/ar/ar/{page}/50/json
//           -> { data: [{id, title, description, image, add_date, importance_level,
//                        hits, num_attachments, prepared_by: [{title}]}],
//                links: { pages_number, total_items } }
//   عنصر:   GET {API_BASE}/get-item/{id}/ar/json
//           -> { id, title, description, full_description (HTML), image, add_date,
//                importance_level, hits, prepared_by: [{title}],
//                attachments: [{url, description, extension_type, size}], case }
// لا يوجد بحث عام في المصدر: البحث هنا داخل العناصر المحمّلة فقط.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  ScrollView,
  Image,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Share,
  StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { C, F, G, R, arNum } from '../theme';
import { Icon, ScreenHeader, SearchBar, Chip, IconButton, FavoriteButton, PrimaryButton, OutlineButton, EmptyState, ErrorState, LoadingState, Badge, useHardwareBack } from '../components/ui';

const API_BASE = 'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main';
const PER_PAGE = 50;

const CONFIG = {
  books: {
    title: 'الكتب الإسلامية',
    noun: 'كتاباً',
    openLabel: 'قراءة الكتاب',
    icon: 'mci:bookshelf', gradient: G.emerald, coverIcon: 'ion:book',
  },
  articles: {
    title: 'المقالات الإسلامية',
    noun: 'مقالاً',
    openLabel: 'فتح المقال كاملاً',
    icon: 'mci:newspaper-variant', gradient: G.sky, coverIcon: 'ion:newspaper',
  },
};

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// جلب بمهلة وإعادة محاولة: المصدر أحياناً بطيء أو يقطع الاتصال مؤقتاً.
async function fetchJsonRetry(url, attempts = 3) {
  let lastError = null;
  for (let i = 0; i < attempts; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`IslamHouse ${res.status}`);
      return await res.json();
    } catch (e) {
      lastError = e;
      if (i < attempts - 1) await sleep(600 * (i + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error('IslamHouse fetch failed');
}

function authorOf(item) {
  return item?.prepared_by?.[0]?.title || 'غير محدد';
}

function importanceLabel(level) {
  switch ((level || '').toLowerCase()) {
    case 'critical':
      return 'مهم جداً';
    case 'high':
      return 'مهم';
    case 'normal':
      return 'عادي';
    case 'low':
      return 'منخفض الأهمية';
    default:
      return null;
  }
}

function formatDate(timestamp) {
  if (!timestamp) return null;
  const date = new Date(Number(timestamp) * 1000);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch (e) {
    return `${arNum(date.getDate())}/${arNum(date.getMonth() + 1)}/${arNum(date.getFullYear())}`;
  }
}

// تحويل وصف HTML إلى فقرات نصية آمنة.
function htmlToParagraphs(html) {
  if (!html) return [];
  const text = String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  return text
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export default function LibraryScreen({ type }) {
  const cfg = CONFIG[type] || CONFIG.books;
  const listType = type === 'articles' ? 'articles' : 'books';

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sort, setSort] = useState('newest'); // newest | hits | importance
  const [favorites, setFavorites] = useState(() => new Set());
  const [favoriteItems, setFavoriteItems] = useState({}); // id -> عنصر مختصر (لشاشة مفضلاتي)
  const [fontScale, setFontScale] = useState(1);
  const [copied, setCopied] = useState(false);
  const favKey = `library-favorites:${listType}`;

  const [detail, setDetail] = useState(null); // عنصر التفاصيل (أو عنصر القائمة احتياطاً)
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  useEffect(() => {
    AsyncStorage.getItem(favKey)
      .then((saved) => {
        const arr = saved ? JSON.parse(saved) : [];
        if (!Array.isArray(arr)) { setFavorites(new Set()); return; }
        // الشكل القديم [id] والجديد [{id,title,...}] كلاهما مقبول.
        setFavorites(new Set(arr.map((e) => String(e && typeof e === 'object' ? e.id : e))));
        const map = {};
        for (const e of arr) if (e && typeof e === 'object') map[String(e.id)] = e;
        setFavoriteItems(map);
      })
      .catch(() => setFavorites(new Set()));
  }, [favKey]);

  const toggleFavorite = useCallback((item) => {
    const key = String(item.id);
    const slim = {
      id: item.id,
      title: item.title,
      description: (item.description || '').slice(0, 400),
      image: item.image || null,
      prepared_by: (item.prepared_by || []).map((a) => ({ title: a.title })),
    };
    const map = { ...favoriteItems, [key]: slim };
    setFavoriteItems(map);
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      AsyncStorage.setItem(
        favKey,
        JSON.stringify([...next].map((id) => map[id] || { id }))
      ).catch(() => {});
      return next;
    });
  }, [favKey, favoriteItems]);

  useHardwareBack(() => {
    if (!detail) return false;
    setDetail(null);
    return true;
  });

  const listToken = useRef(0);
  const detailToken = useRef(0);

  const loadPage = useCallback(
    async (pageToLoad, append) => {
      const token = ++listToken.current;
      setLoading(true);
      setError(null);
      try {
        let data;
        try {
          data = await fetchJsonRetry(
            `${API_BASE}/${listType}/ar/ar/${pageToLoad}/${PER_PAGE}/json`
          );
        } catch (e) {
          // احتياط أخير: صفحة أصغر أخف على الاتصالات البطيئة.
          data = await fetchJsonRetry(
            `${API_BASE}/${listType}/ar/ar/${pageToLoad}/25/json`,
            2
          );
        }
        if (token !== listToken.current) return;
        if (!Array.isArray(data?.data)) throw new Error('shape');
        setItems((prev) => {
          if (!append) return data.data;
          const seen = new Set(prev.map((i) => String(i.id)));
          return [...prev, ...data.data.filter((i) => !seen.has(String(i.id)))];
        });
        setPage(pageToLoad);
        setTotalPages(Number(data?.links?.pages_number) || pageToLoad);
        setTotalItems(
          data?.links?.total_items != null ? Number(data.links.total_items) : null
        );
      } catch (e) {
        if (token !== listToken.current) return;
        setError('تعذّر تحميل المكتبة. تحقّق من الاتصال بالإنترنت ثم أعد المحاولة.');
      } finally {
        if (token === listToken.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [listType]
  );

  // تحميل أولي + إعادة عند تغيّر النوع (كتب/مقالات).
  useEffect(() => {
    setItems([]);
    setPage(0);
    setTotalPages(1);
    setTotalItems(null);
    setQuery('');
    setDetail(null);
    setDetailError(null);
    loadPage(1, false);
  }, [loadPage]);

  const filtered = useMemo(() => {
    const q = normalize(query);
    let list = items.filter((item) => {
      if (favoritesOnly && !favorites.has(String(item.id))) return false;
      if (!q) return true;
      return normalize(item.title).includes(q) || normalize(item.description).includes(q) || normalize(authorOf(item)).includes(q);
    });
    const rank = { critical: 3, high: 2, normal: 1, low: 0 };
    list = [...list].sort((x, y) => {
      if (sort === 'hits') return (Number(y.hits) || 0) - (Number(x.hits) || 0);
      if (sort === 'importance') return (rank[(y.importance_level || '').toLowerCase()] || 0) - (rank[(x.importance_level || '').toLowerCase()] || 0);
      return (Number(y.add_date) || 0) - (Number(x.add_date) || 0);
    });
    return list;
  }, [items, query, favoritesOnly, favorites, sort]);

  const openDetail = useCallback(async (item) => {
    const token = ++detailToken.current;
    setDetail(item);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const data = await fetchJsonRetry(`${API_BASE}/get-item/${item.id}/ar/json`);
      if (token !== detailToken.current) return;
      if (!data || !data.title || data.case === 'deleted') {
        throw new Error('not found');
      }
      setDetail(data);
    } catch (e) {
      if (token !== detailToken.current) return;
      // نبقي بيانات القائمة معروضة ونعرض تنبيهاً مع إعادة محاولة.
      setDetailError('تعذّر تحميل التفاصيل الكاملة، تُعرض الآن بيانات القائمة.');
    } finally {
      if (token === detailToken.current) setDetailLoading(false);
    }
  }, []);

  const openUrl = useCallback(async (url) => {
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch (e) {
      // رابط غير قابل للفتح: نتجاهل بهدوء بدل تعطيل الشاشة.
    }
  }, []);

  const shareItem = useCallback(async (item) => {
    try {
      const att = item?.attachments?.[0];
      const lines = [item.title];
      if (item.description) lines.push(item.description);
      if (att?.url) lines.push(att.url);
      await Share.share({ title: item.title, message: lines.join('\n') });
    } catch (e) {
      // إلغاء المشاركة: لا شيء يُفعل.
    }
  }, []);

  const copyItem = useCallback(async (item) => {
    try {
      const paras = htmlToParagraphs(item.full_description);
      await Clipboard.setStringAsync([item.title, `المؤلف: ${authorOf(item)}`, ...(paras.length ? paras : [item.description || ''])].filter(Boolean).join('\n\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {}
  }, []);

  // ================= التفاصيل =================
  if (detail) {
    const paragraphs = htmlToParagraphs(detail.full_description);
    const body = paragraphs.length ? paragraphs : detail.description ? [detail.description] : [];
    const attachments = Array.isArray(detail.attachments) ? detail.attachments : [];
    const date = formatDate(detail.add_date);
    const importance = importanceLabel(detail.importance_level);
    const isFav = favorites.has(String(detail.id));
    const bodySize = 16 * fontScale;
    return (
      <View style={styles.root}>
        <View style={styles.toolbar}>
          <Pressable onPress={() => { detailToken.current += 1; setDetail(null); setDetailError(null); }}
            accessibilityRole="button" accessibilityLabel={`رجوع إلى ${cfg.title}`}
            style={({ pressed }) => [styles.backPill, pressed && styles.pressed]}>
            <Icon name="ion:arrow-forward" size={17} color={C.goldLight} />
            <Text style={styles.backPillText}>{cfg.title}</Text>
          </Pressable>
          <View style={styles.toolbarActions}>
            <IconButton icon="ion:remove" onPress={() => setFontScale((v) => Math.max(0.85, Math.round((v - 0.1) * 100) / 100))} label="تصغير الخط" size={38} iconSize={18} />
            <IconButton icon="ion:add" onPress={() => setFontScale((v) => Math.min(1.5, Math.round((v + 0.1) * 100) / 100))} label="تكبير الخط" size={38} iconSize={18} />
            <FavoriteButton active={isFav} onPress={() => toggleFavorite(detail)} size={38} />
            <IconButton icon={copied ? 'ion:checkmark' : 'ion:copy'} onPress={() => copyItem(detail)} label="نسخ النص" size={38} iconSize={18} color={copied ? C.green : C.cream} />
            <IconButton icon="ion:share-social" onPress={() => shareItem(detail)} label="مشاركة" size={38} iconSize={18} />
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {detail.image ? (
            <Image source={{ uri: detail.image }} style={styles.coverImage} resizeMode="cover" accessibilityLabel={detail.title} />
          ) : (
            <LinearGradient colors={cfg.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.coverGenerated}>
              <Icon name={cfg.coverIcon} size={52} color="#fff" />
              <Text style={styles.coverTitle}>{detail.title}</Text>
              <Text style={styles.coverAuthor}>{authorOf(detail)}</Text>
            </LinearGradient>
          )}

          <Text style={styles.detailTitle}>{detail.title}</Text>
          <View style={styles.authorRow}>
            <Icon name="mci:feather" size={16} color={C.goldLight} />
            <Text style={styles.detailAuthor}>المؤلف: {authorOf(detail)}</Text>
          </View>

          <View style={styles.metaRow}>
            {date ? <Badge icon="ion:calendar" label={date} color={C.muted} /> : null}
            {importance ? <Badge icon="ion:star" label={`الأهمية: ${importance}`} color={C.goldLight} /> : null}
            {detail.hits ? <Badge icon="ion:eye" label={`المشاهدات: ${arNum(detail.hits)}`} color={C.muted} /> : null}
            {attachments.length > 1 ? <Badge icon="ion:download" label={`${arNum(attachments.length)} مرفقات`} color={C.muted} /> : null}
          </View>

          {detailLoading ? (
            <View style={styles.inlineLoading}>
              <ActivityIndicator color={C.gold} />
              <Text style={styles.inlineLoadingText}>جارٍ تحميل التفاصيل الكاملة…</Text>
            </View>
          ) : null}

          {detailError ? (
            <View style={styles.noticeBox}>
              <Icon name="ion:alert-circle" size={22} color={C.goldLight} />
              <Text style={styles.noticeText}>{detailError}</Text>
              <OutlineButton title="إعادة المحاولة" icon="ion:refresh" onPress={() => openDetail(detail)} />
            </View>
          ) : null}

          {body.length > 0 ? (
            <View style={styles.bodyCard}>
              {body.map((para, i) => (
                <Text key={i} style={[styles.bodyText, { fontSize: bodySize, lineHeight: bodySize * 1.85 }]}>{para}</Text>
              ))}
            </View>
          ) : !detailLoading ? (
            <EmptyState icon={cfg.coverIcon} title="لا وصف متاح" message="لا يوجد وصف متاح لهذا العنصر." />
          ) : null}

          {attachments.length > 0 ? (
            <View style={styles.attachmentsBox}>
              {attachments.map((att, i) => (
                <PrimaryButton key={i} icon="ion:download"
                  title={`${attachments.length > 1 && att.description ? att.description : cfg.openLabel}${att.extension_type ? ` (${att.extension_type})` : ''}${att.size ? ` — ${att.size}` : ''}`}
                  onPress={() => openUrl(att.url)} />
              ))}
            </View>
          ) : !detailLoading && !detailError ? (
            <EmptyState icon="ion:download" title="لا مرفقات" message="لا توجد مرفقات متاحة لهذا العنصر حالياً." />
          ) : null}
        </ScrollView>
      </View>
    );
  }

  // ================= القائمة =================
  return (
    <View style={styles.root}>
      <View style={styles.headerWrap}>
        <ScreenHeader icon={cfg.icon} gradient={cfg.gradient} title={cfg.title}
          subtitle={totalItems != null ? `${arNum(totalItems)} ${cfg.noun} في المكتبة — حمّل المزيد لتصفّحها` : cfg.title} />
        <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث داخل العناصر المحمّلة…" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          <Chip label="الكل" icon="ion:grid" active={!favoritesOnly} onPress={() => setFavoritesOnly(false)} />
          <Chip label={`المفضلة (${arNum(favorites.size)})`} icon="ion:heart" active={favoritesOnly} onPress={() => setFavoritesOnly(true)} />
          <Chip label="الأحدث" icon="ion:time" active={sort === 'newest'} onPress={() => setSort('newest')} />
          <Chip label="الأكثر مشاهدة" icon="ion:eye" active={sort === 'hits'} onPress={() => setSort('hits')} />
          <Chip label="الأهم" icon="ion:star" active={sort === 'importance'} onPress={() => setSort('importance')} />
        </ScrollView>
        {query ? (
          <Text style={styles.searchHint}>البحث داخل {arNum(items.length)} عنصراً محمّلاً فقط — حمّل المزيد لتوسيع النتائج.</Text>
        ) : null}
      </View>

      {loading && items.length === 0 ? (
        <LoadingState message={`جارٍ تحميل ${cfg.title}…`} />
      ) : error && items.length === 0 ? (
        <ErrorState message={error} onRetry={() => loadPage(1, false)} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadPage(1, false); }} tintColor={C.gold} colors={[C.gold]} />
          }
          ListEmptyComponent={
            <EmptyState icon={favoritesOnly ? 'ion:heart-outline' : 'ion:search-outline'}
              title={favoritesOnly ? 'لا مفضلة في المحمّل' : 'لا نتائج'}
              message={favoritesOnly ? 'اضغط القلب على أي عنصر لحفظه، وحمّل المزيد لإظهاره هنا.' : query ? 'لا نتائج في العناصر المحمّلة. حمّل المزيد أو غيّر كلمة البحث.' : 'لا عناصر متاحة حالياً.'} />
          }
          renderItem={({ item }) => {
            const isFav = favorites.has(String(item.id));
            return (
              <Pressable onPress={() => openDetail(item)} accessibilityRole="button" accessibilityLabel={item.title}
                style={({ pressed }) => [styles.itemCard, pressed && styles.cardPressed]}>
                {item.image ? (
                  <Image source={{ uri: item.image }} style={styles.thumb} resizeMode="cover" />
                ) : (
                  <LinearGradient colors={cfg.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.thumbGenerated}>
                    <Icon name={cfg.coverIcon} size={24} color="#fff" />
                    <Text style={styles.thumbTitle} numberOfLines={3}>{item.title}</Text>
                  </LinearGradient>
                )}
                <View style={styles.itemText}>
                  <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
                  <View style={styles.authorRow}>
                    <Icon name="mci:feather" size={13} color={C.goldLight} />
                    <Text style={styles.itemAuthor} numberOfLines={1}>{authorOf(item)}</Text>
                  </View>
                  {item.description ? <Text style={styles.itemDesc} numberOfLines={2}>{item.description}</Text> : null}
                  <Text style={styles.itemMeta}>
                    {[formatDate(item.add_date), importanceLabel(item.importance_level),
                      item.num_attachments > 1 ? `${arNum(item.num_attachments)} مرفقات` : null].filter(Boolean).join(' • ')}
                  </Text>
                </View>
                <FavoriteButton active={isFav} onPress={() => toggleFavorite(item)} size={36} />
                <Icon name="ion:chevron-back" size={18} color={C.faint} />
              </Pressable>
            );
          }}
          ListFooterComponent={
            <View style={styles.footerBox}>
              {error && items.length > 0 ? (
                <>
                  <View style={styles.footerErrorRow}>
                    <Icon name="ion:alert-circle" size={16} color={C.goldLight} />
                    <Text style={styles.footerError}>{error}</Text>
                  </View>
                  <OutlineButton title="إعادة المحاولة" icon="ion:refresh" onPress={() => loadPage(page + 1, true)} />
                </>
              ) : page < totalPages ? (
                loading ? <ActivityIndicator color={C.gold} /> : (
                  <PrimaryButton title={`تحميل المزيد (الصفحة ${arNum(page + 1)} من ${arNum(totalPages)})`} icon="ion:chevron-down" onPress={() => loadPage(page + 1, true)} />
                )
              ) : items.length > 0 ? (
                <View style={styles.footerOrnament}>
                  <Icon name="mci:star-four-points" size={13} color={C.gold} />
                  <Text style={styles.footerText}>نهاية المكتبة</Text>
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.7 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 44 },
  listContent: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 44, gap: 10 },
  headerWrap: { paddingHorizontal: 18, paddingTop: 16 },
  chipsRow: { gap: 8, paddingVertical: 12, paddingHorizontal: 2 },
  searchHint: { color: C.muted, fontFamily: F.cairo, fontSize: 12.5, textAlign: 'right', writingDirection: 'rtl', marginBottom: 6 },
  itemCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, paddingVertical: 13, paddingHorizontal: 14,
  },
  cardPressed: { backgroundColor: C.surface2, borderColor: C.borderSoft },
  thumb: { width: 58, height: 78, borderRadius: 10, backgroundColor: C.surface2 },
  thumbGenerated: {
    width: 58, height: 78, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 5, gap: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  thumbTitle: { color: '#fff', fontFamily: F.cairoBold, fontSize: 8.5, lineHeight: 12, textAlign: 'center', writingDirection: 'rtl' },
  itemText: { flex: 1 },
  itemTitle: { color: C.text, fontFamily: F.cairoBold, fontSize: 15.5, lineHeight: 24, textAlign: 'right', writingDirection: 'rtl' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  itemAuthor: { flex: 1, color: C.goldLight, fontFamily: F.cairo, fontSize: 13, textAlign: 'right', writingDirection: 'rtl' },
  itemDesc: { color: C.muted, fontFamily: F.cairo, fontSize: 13, lineHeight: 20, textAlign: 'right', writingDirection: 'rtl', marginTop: 3 },
  itemMeta: { color: C.faint, fontFamily: F.cairo, fontSize: 12, textAlign: 'right', writingDirection: 'rtl', marginTop: 4 },
  toolbar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingTop: 14, gap: 10,
  },
  backPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 13,
    borderRadius: R.pill, borderWidth: 1, borderColor: C.borderSoft, backgroundColor: C.surface,
  },
  backPillText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5, writingDirection: 'rtl' },
  toolbarActions: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  coverImage: { width: '100%', height: 260, borderRadius: R.xl, backgroundColor: C.surface2 },
  coverGenerated: {
    borderRadius: R.xl, alignItems: 'center', paddingVertical: 30, paddingHorizontal: 24,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  coverTitle: { color: '#fff', fontFamily: F.amiri, fontSize: 25, lineHeight: 38, textAlign: 'center', writingDirection: 'rtl', marginTop: 10 },
  coverAuthor: { color: 'rgba(255,255,255,0.85)', fontFamily: F.cairoBold, fontSize: 14.5, textAlign: 'center', writingDirection: 'rtl', marginTop: 8 },
  detailTitle: { color: C.cream, fontFamily: F.amiri, fontSize: 27, lineHeight: 41, textAlign: 'right', writingDirection: 'rtl', marginTop: 18 },
  detailAuthor: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 15, textAlign: 'right', writingDirection: 'rtl' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 13 },
  inlineLoading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18 },
  inlineLoadingText: { color: C.muted, fontFamily: F.cairo, fontSize: 14, writingDirection: 'rtl' },
  noticeBox: {
    backgroundColor: 'rgba(245,158,11,0.10)', borderWidth: 1, borderColor: C.borderSoft,
    borderRadius: R.lg, padding: 15, marginTop: 18, gap: 10, alignItems: 'center',
  },
  noticeText: { color: C.cream, fontFamily: F.cairo, fontSize: 14, lineHeight: 22, textAlign: 'center', writingDirection: 'rtl' },
  bodyCard: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.xl, paddingVertical: 18, paddingHorizontal: 18, marginTop: 18, gap: 13,
  },
  bodyText: { color: C.text, fontFamily: F.cairo, textAlign: 'right', writingDirection: 'rtl' },
  attachmentsBox: { gap: 11, marginTop: 20 },
  footerBox: { alignItems: 'center', paddingTop: 14, gap: 10 },
  footerErrorRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10 },
  footerError: { flex: 1, color: C.goldLight, fontFamily: F.cairo, fontSize: 13.5, textAlign: 'right', writingDirection: 'rtl' },
  footerOrnament: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 8 },
  footerText: { color: C.muted, fontFamily: F.cairo, fontSize: 13.5, writingDirection: 'rtl' },
});
