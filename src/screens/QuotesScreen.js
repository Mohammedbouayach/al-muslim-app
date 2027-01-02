// قسم الاقتباسات.
// البيانات محلياً من ../data/quotesAll.json:
//   { authors: [{author, authorId, isFamous}],
//     result:  [{id, text, author, authorId}] }   (284 اقتباساً)
// ملاحظة: authorId مكرّر عند مؤلّفين في البيانات، لذلك التصفية باسم المؤلّف.
// المفضلة تُحفظ في AsyncStorage، والمشاركة/النسخ عبر Share المدمجة.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  Share,
  StyleSheet,
  Modal,
  Image,
  Alert,
  ActivityIndicator,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { captureRef } from 'react-native-view-shot';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { C, F, G, R } from '../theme';
import { num } from '../utils/numbers';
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

// حجم خط عبارة صورة الاقتباس: يُحسب من طول العبارة ومن عرض البطاقة الفعلي
// على هاتف المستخدم، حتى تدخل أطول عبارة (325 حرفاً) كاملة بلا قصّ،
// وتبقى العبارات القصيرة كبيرة. تقدير متحفّظ لعرض الحرف العربي في خط أميري.
// نفس طريقة الموقع: قياس النص فعلياً وتصغير الخط حتى يدخل كاملاً
// في منطقة النص (في الموقع: measureText على Canvas 1080،
// منطقة النص من 330 إلى 780، وتصغير تدريجي حتى يناسب).
function FitQuoteText({ text, shotSize }) {
  const scale = shotSize / 1080;
  const areaH = 450 * scale;
  const start = (text.length > 220 ? 46 : text.length > 140 ? 54 : text.length > 80 ? 62 : 72) * scale;
  const [fontSize, setFontSize] = useState(start);
  useEffect(() => { setFontSize(start); }, [text, shotSize]);
  const onTextLayout = (e) => {
    const lines = e.nativeEvent.lines || [];
    const height = lines.reduce((sum, l) => sum + (l.height || 0), 0);
    if (height > areaH && fontSize > 34 * scale) {
      setFontSize((f) => Math.max(f - 4 * scale, 30 * scale));
    }
  };
  return (
    <View style={{ height: areaH, width: '100%', alignItems: 'center', justifyContent: 'center' }}>
      <Text
        onTextLayout={onTextLayout}
        style={[styles.shotQuote, { fontSize, lineHeight: fontSize * 1.85 }]}
      >
        {text}
      </Text>
    </View>
  );
}

export default function QuotesScreen() {
  const [query, setQuery] = useState('');
  const [author, setAuthor] = useState(null); // null = الكل
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState(() => new Set());
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [randomQuote, setRandomQuote] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [imageQuote, setImageQuote] = useState(null);
  const [savingImage, setSavingImage] = useState(false);
  const shotRef = useRef(null);
  const { width: winW, height: winH } = useWindowDimensions();
  const shotSize = Math.min(winW - 36, winH - 330, 420);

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

  const captureQuoteImage = useCallback(async () => {
    // نلتقط البطاقة المصممة بحجم 1080×1080.
    return captureRef(shotRef, { format: 'png', quality: 1, width: 1080, height: 1080 });
  }, []);

  const saveQuoteImage = useCallback(async () => {
    if (savingImage) return;
    setSavingImage(true);
    try {
      const perm = await MediaLibrary.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('الإذن مطلوب', 'اسمح للتطبيق بحفظ الصور في المعرض حتى نحفظ صورة الاقتباس.');
        return;
      }
      const uri = await captureQuoteImage();
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert('تم الحفظ', 'حُفظت صورة الاقتباس في معرض الصور.');
      setImageQuote(null);
    } catch (e) {
      Alert.alert('تعذّر الحفظ', 'حدث خطأ أثناء حفظ الصورة، أعد المحاولة.');
    } finally {
      setSavingImage(false);
    }
  }, [savingImage, captureQuoteImage]);

  const shareQuoteImage = useCallback(async () => {
    if (savingImage) return;
    setSavingImage(true);
    try {
      const uri = await captureQuoteImage();
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'مشاركة صورة الاقتباس' });
      } else {
        Alert.alert('المشاركة غير متاحة', 'المشاركة غير متاحة على هذا الجهاز.');
      }
    } catch (e) {
      // إلغاء المشاركة: لا شيء يُفعل.
    } finally {
      setSavingImage(false);
    }
  }, [savingImage, captureQuoteImage]);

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
            <Text style={styles.author}>{quote.author}</Text>
          </View>
          <View style={styles.actions}>
            <FavoriteButton active={isFav} onPress={() => toggleFavorite(quote)} size={38} />
            <IconButton icon={copied ? 'ion:checkmark' : 'ion:copy'} onPress={() => copyQuote(quote)} label="نسخ الاقتباس" size={38} iconSize={18} color={copied ? C.green : C.cream} />
            <IconButton icon="ion:share-social" onPress={() => shareQuote(quote)} label="مشاركة الاقتباس" size={38} iconSize={18} />
            <IconButton icon="ion:download" onPress={() => setImageQuote(quote)} label="تحميل الاقتباس صورة" size={38} iconSize={18} color={C.goldLight} />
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
              subtitle={`${num(ALL_QUOTES.length)} حكمة وقولاً مأثوراً من ${num(authors.length)} مؤلّفين • تحميل صورة`}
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
              <Chip label={`الكل (${num(ALL_QUOTES.length)})`} icon="ion:grid" active={!author && !favoritesOnly} onPress={() => { setAuthor(null); setFavoritesOnly(false); }} />
              <Chip label={`المفضلة (${num(favorites.size)})`} icon="ion:heart" active={favoritesOnly} onPress={() => setFavoritesOnly((v) => !v)} />
              {authors.map((a) => (
                <Chip key={a.name} label={`${a.name} (${num(a.count)})`} icon="mci:pen" active={author === a.name} onPress={() => setAuthor(author === a.name ? null : a.name)} />
              ))}
            </ScrollView>
            <Text style={styles.resultsInfo}>
              {num(filtered.length)} اقتباساً{favoritesOnly ? ' في المفضلة' : ''}{author ? ` — ${author}` : ''}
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

      <Modal visible={!!imageQuote} transparent animationType="fade" onRequestClose={() => setImageQuote(null)}>
        <View style={styles.modalRoot}>
          <Text style={styles.modalTitle}>صورة الاقتباس — طريقة الموقع 3</Text>
          {imageQuote ? (
            <View ref={shotRef} collapsable={false} style={[styles.shotCard, { width: shotSize, height: shotSize }]}>
              <LinearGradient colors={['#63b96f', '#2e9e7b', '#0d5c4d', '#07332e']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.shotInner}>
                <View style={styles.shotOuterFrame}>
                  <View style={styles.shotFrame}>
                    <View style={[styles.shotLogoRing, { width: shotSize * 0.196, height: shotSize * 0.196, borderRadius: shotSize * 0.098 }]}>
                      <Image source={require('../../assets/icon.png')} style={[styles.shotLogo, { width: shotSize * 0.185, height: shotSize * 0.185, borderRadius: shotSize * 0.0925 }]} resizeMode="cover" />
                    </View>
                    <FitQuoteText text={imageQuote.text} shotSize={shotSize} />
                    <View style={styles.shotDivider}>
                      <View style={styles.shotDividerLine} />
                      <Icon name="ion:sunny-outline" size={16} color="#f5c542" />
                      <View style={styles.shotDividerLine} />
                    </View>
                    <Text style={[styles.shotAuthor, { fontSize: shotSize * 0.041, lineHeight: shotSize * 0.055 }]}>{imageQuote.author}</Text>
                    <Text style={[styles.shotUrl, { fontSize: shotSize * 0.03 }]}>موقع المسلم — الاقتباسات الإسلامية</Text>
                  </View>
                </View>
              </LinearGradient>
            </View>
          ) : null}
          <View style={styles.modalActions}>
            <Pressable onPress={saveQuoteImage} disabled={savingImage} accessibilityRole="button" accessibilityLabel="حفظ الصورة في المعرض"
              style={({ pressed }) => [styles.modalBtn, styles.modalBtnPrimary, pressed && styles.pressed]}>
              {savingImage ? <ActivityIndicator color="#1c1206" /> : <Icon name="ion:download" size={19} color="#1c1206" />}
              <Text style={styles.modalBtnPrimaryText}>حفظ في المعرض</Text>
            </Pressable>
            <Pressable onPress={shareQuoteImage} disabled={savingImage} accessibilityRole="button" accessibilityLabel="مشاركة الصورة"
              style={({ pressed }) => [styles.modalBtn, pressed && styles.pressed]}>
              <Icon name="ion:share-social" size={19} color={C.goldLight} />
              <Text style={styles.modalBtnText}>مشاركة الصورة</Text>
            </Pressable>
            <Pressable onPress={() => setImageQuote(null)} accessibilityRole="button" accessibilityLabel="إغلاق"
              style={({ pressed }) => [styles.modalBtn, pressed && styles.pressed]}>
              <Text style={styles.modalBtnText}>إغلاق</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
  cardFooter: { flexDirection: 'column', gap: 10, marginTop: 14 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  author: { flex: 1, flexWrap: 'wrap', color: C.goldLight, fontFamily: F.cairoBold, fontSize: 14, textAlign: 'right', writingDirection: 'rtl' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  randomBtn: { alignSelf: 'center', marginTop: 14 },
  search: { marginTop: 22 },
  chipsRow: { gap: 8, paddingVertical: 4, paddingHorizontal: 2 },
  resultsInfo: {
    color: C.muted, fontFamily: F.cairo, fontSize: 13.5, textAlign: 'right',
    writingDirection: 'rtl', marginTop: 10, marginBottom: 2,
  },
  pressed: { opacity: 0.75 },
  modalRoot: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', alignItems: 'center',
    justifyContent: 'center', paddingHorizontal: 18, gap: 16,
  },
  modalTitle: { color: C.cream, fontFamily: F.amiri, fontSize: 26, lineHeight: 36, writingDirection: 'rtl' },
  shotCard: { overflow: 'hidden' },
  shotInner: { flex: 1, padding: 12 },
  shotOuterFrame: { flex: 1, borderWidth: 1.5, borderColor: '#d9a521', padding: 7 },
  shotFrame: {
    flex: 1, borderWidth: 1, borderColor: 'rgba(217,165,33,0.65)',
    alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingVertical: 10, gap: 4,
  },
  shotLogoRing: {
    width: 92, height: 92, borderRadius: 46, backgroundColor: '#fdf6e3',
    borderWidth: 2, borderColor: '#f5c542', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#ffffff', shadowOpacity: 0.85, shadowRadius: 16, shadowOffset: { width: 0, height: 0 }, elevation: 10,
    overflow: 'hidden',
  },
  shotLogo: { width: 88, height: 88, borderRadius: 44 },
  shotQuoteWrap: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  shotQuote: {
    color: '#ffffff', fontFamily: F.cairoBold,
    textAlign: 'center', writingDirection: 'rtl', width: '100%',
    textShadowColor: 'rgba(0,0,0,0.35)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3,
  },
  shotDivider: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shotDividerLine: { width: 44, height: 1.5, backgroundColor: '#d9a521' },
  shotAuthor: { color: '#f5c542', fontFamily: F.cairoBold, fontSize: 21, lineHeight: 30, textAlign: 'center', writingDirection: 'rtl' },
  shotUrl: { color: 'rgba(255,255,255,0.85)', fontFamily: F.cairo, fontSize: 14.5, textAlign: 'center', writingDirection: 'rtl' },
  modalActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  modalBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 12, paddingHorizontal: 18,
    borderRadius: R.pill, borderWidth: 1, borderColor: C.borderSoft, backgroundColor: C.surface,
  },
  modalBtnPrimary: { backgroundColor: C.gold, borderColor: C.gold },
  modalBtnText: { color: C.cream, fontFamily: F.cairoBold, fontSize: 15, writingDirection: 'rtl' },
  modalBtnPrimaryText: { color: '#1c1206', fontFamily: F.cairoBold, fontSize: 15, writingDirection: 'rtl' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingVertical: 14 },
  footerText: { color: C.muted, fontFamily: F.cairo, fontSize: 13.5, textAlign: 'center', writingDirection: 'rtl', paddingVertical: 8 },
});
