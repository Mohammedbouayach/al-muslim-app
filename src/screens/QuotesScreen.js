// قسم الاقتباسات.
// البيانات محلياً من ../data/quotesAll.json:
//   { authors: [{author, authorId, isFamous}],
//     result:  [{id, text, author, authorId}] }   (284 اقتباساً)
// ملاحظة: authorId مكرّر عند مؤلّفين في البيانات، لذلك التصفية باسم المؤلّف.
// المفضلة تُحفظ في AsyncStorage، والمشاركة/النسخ عبر Share المدمجة.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  Share,
  StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { C, F, G, R, arNum } from '../theme';
import { Icon, IconMedallion, ScreenHeader, SearchBar, Chip, IconButton, FavoriteButton, OutlineButton, EmptyState, SectionTitle } from '../components/ui';
import quotesData from '../data/quotesAll.json';

const ALL_QUOTES = Array.isArray(quotesData?.result) ? quotesData.result : [];
const FAV_KEY = 'quotes-favorites';
const PAGE_SIZE = 30;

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

// اقتباس اليوم: ثابت طوال اليوم ويتغيّر كل يوم.
function quoteOfDay() {
  if (ALL_QUOTES.length === 0) return null;
  const now = new Date();
  const dayNumber = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
  );
  return ALL_QUOTES[dayNumber % ALL_QUOTES.length];
}

export default function QuotesScreen() {
  const [query, setQuery] = useState('');
  const [author, setAuthor] = useState(null); // null = الكل
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState(() => new Set());
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [randomQuote, setRandomQuote] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const daily = useMemo(quoteOfDay, []);

  // المؤلّفون الذين لديهم اقتباسات فعلاً، مع العدد.
  const authors = useMemo(() => {
    const counts = new Map();
    for (const q of ALL_QUOTES) {
      counts.set(q.author, (counts.get(q.author) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(FAV_KEY)
      .then((saved) => {
        if (!saved) return;
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) setFavorites(new Set(arr.map(String)));
      })
      .catch(() => {});
  }, []);

  const toggleFavorite = useCallback((quote) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      const key = String(quote.id);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      AsyncStorage.setItem(FAV_KEY, JSON.stringify([...next])).catch(() => {});
      return next;
    });
  }, []);

  const shareQuote = useCallback(async (quote) => {
    try {
      await Share.share({
        title: 'اقتباس',
        message: `«${quote.text}»\n— ${quote.author}`,
      });
    } catch (e) {
      // إلغاء المشاركة: لا شيء يُفعل.
    }
  }, []);

  const copyQuote = useCallback(async (quote) => {
    try {
      await Clipboard.setStringAsync(`«${quote.text}»\n— ${quote.author}`);
      setCopiedId(String(quote.id));
      setTimeout(() => setCopiedId(null), 2000);
    } catch (e) {}
  }, []);

  const filtered = useMemo(() => {
    const q = normalize(query);
    return ALL_QUOTES.filter((quote) => {
      if (favoritesOnly && !favorites.has(String(quote.id))) return false;
      if (author && quote.author !== author) return false;
      if (q && !normalize(quote.text).includes(q) && !normalize(quote.author).includes(q)) {
        return false;
      }
      return true;
    });
  }, [query, author, favoritesOnly, favorites]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, author, favoritesOnly]);

  const pickRandom = useCallback(() => {
    if (ALL_QUOTES.length === 0) return;
    let next = ALL_QUOTES[Math.floor(Math.random() * ALL_QUOTES.length)];
    // تجنّب تكرار نفس الاقتباس مرتين متتاليتين إن أمكن.
    if (randomQuote && ALL_QUOTES.length > 1 && next.id === randomQuote.id) {
      next = ALL_QUOTES[(ALL_QUOTES.indexOf(next) + 1) % ALL_QUOTES.length];
    }
    setRandomQuote(next);
  }, [randomQuote]);

  const spotlight = randomQuote || daily;

  const renderQuoteCard = (quote, big) => {
    const isFav = favorites.has(String(quote.id));
    const copied = copiedId === String(quote.id);
    const inner = (
      <>
        <View style={styles.cardTop}>
          <IconMedallion icon="mci:format-quote-open" gradient={big ? G.rose : G.violet} size={big ? 46 : 38} iconSize={big ? 23 : 19} />
          {big ? (
            <View style={styles.spotlightLabel}>
              <Icon name={randomQuote ? 'ion:refresh' : 'ion:sunny'} size={15} color={C.goldLight} />
              <Text style={styles.spotlightLabelText}>{randomQuote ? 'اقتباس عشوائي' : 'اقتباس اليوم'}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.quoteText, big && styles.quoteTextBig]}>{quote.text}</Text>
        <View style={styles.cardFooter}>
          <View style={styles.authorRow}>
            <Icon name="mci:feather" size={15} color={C.goldLight} />
            <Text style={styles.author} numberOfLines={1}>{quote.author}</Text>
          </View>
          <View style={styles.actions}>
            <FavoriteButton active={isFav} onPress={() => toggleFavorite(quote)} size={38} />
            <IconButton icon={copied ? 'ion:checkmark' : 'ion:copy'} onPress={() => copyQuote(quote)} label="نسخ الاقتباس" size={38} iconSize={18} color={copied ? C.green : C.cream} />
            <IconButton icon="ion:share-social" onPress={() => shareQuote(quote)} label="مشاركة الاقتباس" size={38} iconSize={18} />
          </View>
        </View>
      </>
    );
    return big ? (
      <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, styles.cardBig]}>{inner}</LinearGradient>
    ) : (
      <View style={styles.card}>{inner}</View>
    );
  };

  return (
    <View style={styles.root}>
      <FlatList
        data={filtered.slice(0, visibleCount)}
        keyExtractor={(q) => String(q.id)}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.4}
        onEndReached={() =>
          setVisibleCount((n) => Math.min(n + PAGE_SIZE, filtered.length))
        }
        ListHeaderComponent={
          <View>
            <ScreenHeader
              icon="mci:format-quote-open"
              gradient={G.rose}
              title="الاقتباسات"
              subtitle={`${arNum(ALL_QUOTES.length)} حكمة وقولاً مأثوراً من ${arNum(authors.length)} مؤلّفين`}
            />
            {spotlight ? (
              <>
                {renderQuoteCard(spotlight, true)}
                <OutlineButton title="اقتباس آخر" icon="ion:refresh" onPress={pickRandom} style={styles.randomBtn} />
              </>
            ) : null}

            <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث في الاقتباسات أو أسماء المؤلّفين…" style={styles.search} />
            <SectionTitle icon="mci:feather" title="تصفّح حسب المؤلّف" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              <Chip label={`الكل (${arNum(ALL_QUOTES.length)})`} icon="ion:grid" active={!author && !favoritesOnly} onPress={() => { setAuthor(null); setFavoritesOnly(false); }} />
              <Chip label={`المفضلة (${arNum(favorites.size)})`} icon="ion:heart" active={favoritesOnly} onPress={() => setFavoritesOnly((v) => !v)} />
              {authors.map((a) => (
                <Chip key={a.name} label={`${a.name} (${arNum(a.count)})`} icon="mci:pen" active={author === a.name} onPress={() => setAuthor(author === a.name ? null : a.name)} />
              ))}
            </ScrollView>
            <Text style={styles.resultsInfo}>
              {arNum(filtered.length)} اقتباساً{favoritesOnly ? ' في المفضلة' : ''}{author ? ` — ${author}` : ''}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon={favoritesOnly && favorites.size === 0 ? 'ion:heart-outline' : 'ion:search-outline'}
            title={favoritesOnly && favorites.size === 0 ? 'لا مفضلة بعد' : 'لا نتائج مطابقة'}
            message={favoritesOnly && favorites.size === 0 ? 'اضغط القلب على أي اقتباس لحفظه هنا.' : 'جرّب كلمة أخرى أو ألغِ التصفية.'}
          />
        }
        renderItem={({ item }) => renderQuoteCard(item, false)}
        ListFooterComponent={
          visibleCount < filtered.length ? (
            <Text style={styles.footerText}>جارٍ عرض المزيد عند التمرير…</Text>
          ) : filtered.length > 0 ? (
            <View style={styles.footer}>
              <Icon name="mci:star-four-points" size={13} color={C.gold} />
              <Text style={styles.footerText}>نهاية الاقتباسات</Text>
              <Icon name="mci:star-four-points" size={13} color={C.gold} />
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  listContent: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 44, gap: 12 },
  card: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, paddingVertical: 16, paddingHorizontal: 18,
  },
  cardBig: { borderColor: C.borderSoft, paddingVertical: 20 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  spotlightLabel: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.borderSoft,
    borderRadius: R.pill, paddingHorizontal: 11, paddingVertical: 4, backgroundColor: 'rgba(245,158,11,0.10)',
  },
  spotlightLabelText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 12.5, writingDirection: 'rtl' },
  quoteText: {
    color: C.text, fontFamily: F.amiriRegular, fontSize: 20, lineHeight: 36,
    textAlign: 'right', writingDirection: 'rtl',
  },
  quoteTextBig: { color: C.cream, fontSize: 24, lineHeight: 44 },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 14 },
  authorRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  author: { flex: 1, color: C.goldLight, fontFamily: F.cairoBold, fontSize: 14, textAlign: 'right', writingDirection: 'rtl' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  randomBtn: { alignSelf: 'center', marginTop: 14 },
  search: { marginTop: 22 },
  chipsRow: { gap: 8, paddingVertical: 4, paddingHorizontal: 2 },
  resultsInfo: {
    color: C.muted, fontFamily: F.cairo, fontSize: 13.5, textAlign: 'right',
    writingDirection: 'rtl', marginTop: 10, marginBottom: 2,
  },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingVertical: 14 },
  footerText: { color: C.muted, fontFamily: F.cairo, fontSize: 13.5, textAlign: 'center', writingDirection: 'rtl', paddingVertical: 8 },
});
