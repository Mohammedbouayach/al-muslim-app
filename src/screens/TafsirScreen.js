// تفسير القرآن الكريم (التفسير الميسّر) — نفس مصدر الموقع
// (~/workspace/islamic-al-muslim/src/components/Tafsir/TafsirAyahs.jsx):
//   GET https://quranenc.com/api/v1/translation/sura/arabic_moyassar/{surah}
//   -> { result: [{ id, sura, aya, arabic_text, translation, footnotes }] }
// قائمة السور محلياً من ../data/surahs.json.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, FlatList, Share, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import surahs from '../data/surahs.json';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum, shadowSoft } from '../theme';
import {
  Icon,
  IconMedallion,
  ScreenHeader,
  SearchBar,
  EmptyState,
  ErrorState,
  LoadingState,
  useHardwareBack,
} from '../components/ui';

const FONT_KEY = 'tafsir-font-scale';
const CARD_GRADIENTS = [G.emerald, G.teal, G.indigo, G.violet, G.gold, G.sky];
const BISMILLAH = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';

function normalize(text) {
  return (text || '')
    .toString()
    .replace(/[ً-ٰٟٱ]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .trim();
}

function toLatinDigits(s) {
  return String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
}

function surahDisplayName(surah) {
  return (surah?.name || '').replace(/^سُورَةُ\s*/, '').replace(/^سورة\s*/, '');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// جلب بمهلة وإعادة محاولة: المصدر أحياناً بطيء أو يقطع الاتصال مؤقتاً.
async function fetchTafsir(surahNumber, attempts = 3) {
  let lastError = null;
  for (let i = 0; i < attempts; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(
        `https://quranenc.com/api/v1/translation/sura/arabic_moyassar/${surahNumber}`,
        { signal: controller.signal, headers: { Accept: 'application/json' } }
      );
      if (!res.ok) throw new Error(`QuranEnc ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data?.result) || data.result.length === 0) {
        throw new Error('shape');
      }
      return data.result;
    } catch (e) {
      lastError = e;
      if (i < attempts - 1) await sleep(600 * (i + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error('QuranEnc fetch failed');
}

export default function TafsirScreen() {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null); // عنصر سورة من surahs.json
  useHardwareBack(() => {
    if (!selected) return false;
    setSelected(null);
    return true;
  });
  const [ayahs, setAyahs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [ayahQuery, setAyahQuery] = useState('');
  const [fontScale, setFontScale] = useState(1);
  const [copiedAya, setCopiedAya] = useState(null);
  const cacheRef = useRef(new Map()); // رقم السورة -> آياتها مع التفسير
  const loadToken = useRef(0);

  useEffect(() => {
    AsyncStorage.getItem(FONT_KEY)
      .then((saved) => {
        const n = Number(saved);
        if (n >= 0.85 && n <= 1.5) setFontScale(n);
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

  const filteredSurahs = useMemo(() => {
    const q = normalize(query);
    if (!q) return surahs;
    return surahs.filter((s) => {
      const name = normalize(surahDisplayName(s));
      return (
        name.includes(q.replace(/^سوره\s*/, '')) ||
        String(s.englishName || '').toLowerCase().includes(q) ||
        String(s.number) === toLatinDigits(query.trim())
      );
    });
  }, [query]);

  const openSurah = useCallback(async (surah) => {
    const token = ++loadToken.current;
    setSelected(surah);
    setAyahQuery('');
    setCopiedAya(null);
    setError(null);
    const cached = cacheRef.current.get(surah.number);
    if (cached) {
      setAyahs(cached);
      setLoading(false);
      return;
    }
    setAyahs([]);
    setLoading(true);
    try {
      const result = await fetchTafsir(surah.number);
      cacheRef.current.set(surah.number, result);
      if (token !== loadToken.current) return;
      setAyahs(result);
    } catch (e) {
      if (token !== loadToken.current) return;
      setError('تعذّر تحميل التفسير. تحقّق من الاتصال بالإنترنت ثم أعد المحاولة.');
    } finally {
      if (token === loadToken.current) setLoading(false);
    }
  }, []);

  const visibleAyahs = useMemo(() => {
    const q = normalize(ayahQuery);
    if (!q) return ayahs;
    return ayahs.filter(
      (a) =>
        normalize(a.arabic_text).includes(q) ||
        normalize(a.translation).includes(q) ||
        String(a.aya) === toLatinDigits(ayahQuery.trim())
    );
  }, [ayahs, ayahQuery]);

  const copyAyah = useCallback(
    async (ayah) => {
      try {
        await Clipboard.setStringAsync(
          `${ayah.arabic_text}\n\nالتفسير الميسّر: ${ayah.translation}\n` +
            `(سورة ${surahDisplayName(selected)}، الآية ${arNum(ayah.aya)})`
        );
        setCopiedAya(String(ayah.aya));
        setTimeout(() => setCopiedAya(null), 2000);
      } catch (e) {
        // تعذّر النسخ: نتجاهل بهدوء.
      }
    },
    [selected]
  );

  const shareAyah = useCallback(
    async (ayah) => {
      try {
        await Share.share({
          title: `سورة ${surahDisplayName(selected)} — الآية ${arNum(ayah.aya)}`,
          message:
            `${ayah.arabic_text}\n\nالتفسير الميسّر: ${ayah.translation}\n` +
            `(سورة ${surahDisplayName(selected)}، الآية ${arNum(ayah.aya)})`,
        });
      } catch (e) {
        // إلغاء المشاركة: لا شيء يُفعل.
      }
    },
    [selected]
  );

  // ================= قراءة التفسير =================
  if (selected) {
    const ayahSize = 24 * fontScale;
    const tafsirSize = 16 * fontScale;
    const prevSurah = selected.number > 1 ? surahs[selected.number - 2] : null;
    const nextSurah = selected.number < 114 ? surahs[selected.number] : null;

    return (
      <View style={styles.root}>
        <View style={styles.toolbar}>
          <Pressable
            onPress={() => {
              loadToken.current += 1;
              setSelected(null);
              setError(null);
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
          >
            <Icon name="ion:arrow-forward" size={16} color={C.goldLight} />
            <Text style={styles.toolBtnText}>السور</Text>
          </Pressable>
          <View style={styles.fontControls}>
            <Pressable
              onPress={() => changeFont(-0.1)}
              accessibilityRole="button"
              accessibilityLabel="تصغير الخط"
              style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
            >
              <Text style={styles.toolBtnText}>أ</Text>
              <Icon name="ion:remove" size={14} color={C.goldLight} />
            </Pressable>
            <Pressable
              onPress={() => changeFont(0.1)}
              accessibilityRole="button"
              accessibilityLabel="تكبير الخط"
              style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
            >
              <Text style={styles.toolBtnText}>أ</Text>
              <Icon name="ion:add" size={14} color={C.goldLight} />
            </Pressable>
          </View>
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <LoadingState message={`جارٍ تحميل تفسير سورة ${surahDisplayName(selected)}…`} />
          </View>
        ) : error ? (
          <View style={styles.centerBox}>
            <ErrorState message={error} onRetry={() => openSurah(selected)} />
          </View>
        ) : (
          <FlatList
            data={visibleAyahs}
            keyExtractor={(item) => String(item.aya)}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            initialNumToRender={12}
            ListHeaderComponent={
              <View>
                <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.surahHeader}>
                  <IconMedallion icon="mci:book-open-page-variant" gradient={G.emerald} size={58} iconSize={29} />
                  <Text style={styles.surahHeaderName}>
                    سورة {surahDisplayName(selected)}
                  </Text>
                  <View style={styles.surahMetaRow}>
                    <Icon name="ion:location-outline" size={15} color={C.goldLight} />
                    <Text style={styles.surahHeaderMeta}>
                      {selected.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} •{' '}
                      {arNum(selected.numberOfAyahs)} آية • التفسير الميسّر
                    </Text>
                  </View>
                  {selected.number !== 1 && selected.number !== 9 ? (
                    <Text style={styles.bismillah}>{BISMILLAH}</Text>
                  ) : null}
                </LinearGradient>
                <SearchBox
                  value={ayahQuery}
                  onChange={setAyahQuery}
                  placeholder="ابحث في آيات السورة وتفسيرها أو برقم الآية…"
                />
                {ayahQuery ? (
                  <Text style={styles.searchHint}>
                    {arNum(visibleAyahs.length)} نتيجة في هذه السورة
                  </Text>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              <EmptyState icon="ion:search-outline" title="لا نتائج في هذه السورة" message="لا آية أو تفسير يطابق بحثك في هذه السورة." />
            }
            renderItem={({ item }) => (
              <View style={styles.ayahCard}>
                <View style={styles.ayahTopRow}>
                  <LinearGradient colors={G.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.ayahNumber}>
                    <Text style={styles.ayahNumberText}>{arNum(item.aya)}</Text>
                  </LinearGradient>
                  <View style={styles.ayahActions}>
                    <Pressable
                      onPress={() => copyAyah(item)}
                      accessibilityRole="button"
                      accessibilityLabel="نسخ الآية وتفسيرها"
                      hitSlop={6}
                      style={styles.ayahActionBtn}
                    >
                      <Icon
                        name={copiedAya === String(item.aya) ? 'ion:checkmark' : 'ion:copy'}
                        size={15}
                        color={copiedAya === String(item.aya) ? C.green : C.goldLight}
                      />
                      <Text style={styles.ayahActionText}>
                        {copiedAya === String(item.aya) ? 'تم النسخ' : 'نسخ'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => shareAyah(item)}
                      accessibilityRole="button"
                      accessibilityLabel="مشاركة الآية وتفسيرها"
                      hitSlop={6}
                      style={styles.ayahActionBtn}
                    >
                      <Icon name="ion:share-social" size={15} color={C.goldLight} />
                      <Text style={styles.ayahActionText}>مشاركة</Text>
                    </Pressable>
                  </View>
                </View>
                <Text
                  style={[
                    styles.ayahText,
                    { fontSize: ayahSize, lineHeight: ayahSize * 1.9 },
                  ]}
                >
                  {item.arabic_text}
                </Text>
                <View style={styles.tafsirDivider} />
                <View style={styles.tafsirLabelRow}>
                  <Icon name="mci:book-open-variant" size={16} color={C.goldLight} />
                  <Text style={styles.tafsirLabel}>التفسير الميسّر</Text>
                </View>
                <Text
                  style={[
                    styles.tafsirText,
                    { fontSize: tafsirSize, lineHeight: tafsirSize * 1.85 },
                  ]}
                >
                  {item.translation}
                </Text>
                {item.footnotes ? (
                  <Text style={styles.footnoteText}>{item.footnotes}</Text>
                ) : null}
              </View>
            )}
            ListFooterComponent={
              <View style={styles.prevNextRow}>
                {prevSurah ? (
                  <Pressable
                    onPress={() => openSurah(prevSurah)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.prevNextBtn, pressed && styles.pressed]}
                  >
                    <Icon name="ion:chevron-forward" size={17} color={C.goldLight} />
                    <Text style={styles.prevNextText}>
                      سورة {surahDisplayName(prevSurah)}
                    </Text>
                  </Pressable>
                ) : (
                  <View style={styles.prevNextSpacer} />
                )}
                {nextSurah ? (
                  <Pressable
                    onPress={() => openSurah(nextSurah)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.prevNextBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.prevNextText}>
                      سورة {surahDisplayName(nextSurah)}
                    </Text>
                    <Icon name="ion:chevron-back" size={17} color={C.goldLight} />
                  </Pressable>
                ) : (
                  <View style={styles.prevNextSpacer} />
                )}
              </View>
            }
          />
        )}
      </View>
    );
  }

  // ================= قائمة السور =================
  return (
    <View style={styles.root}>
      <View style={styles.headerWrap}>
        <ScreenHeader
          icon="mci:book-open-page-variant"
          gradient={G.emerald}
          title="تفسير القرآن"
          subtitle="التفسير الميسّر كاملاً، آيةً آية. اختر سورة لقراءة تفسيرها"
        />
        <SearchBox value={query} onChange={setQuery} placeholder="ابحث عن سورة بالاسم أو الرقم…" />
      </View>
      <FlatList
        data={filteredSurahs}
        keyExtractor={(item) => String(item.number)}
        contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyState icon="ion:book" title="لا سورة تطابق بحثك" message="جرّب اسم سورة أو رقمها." />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => openSurah(item)}
            accessibilityRole="button"
            accessibilityLabel={`سورة ${surahDisplayName(item)}`}
            style={({ pressed }) => [styles.itemCard, pressed && styles.cardPressed]}
          >
            <IconMedallion
              icon="ion:book"
              gradient={CARD_GRADIENTS[(item.number - 1) % CARD_GRADIENTS.length]}
              size={50}
              iconSize={24}
            />
            <View style={styles.numberBadge}>
              <Text style={styles.numberBadgeText}>{arNum(item.number)}</Text>
            </View>
            <View style={styles.itemText}>
              <Text style={styles.surahName}>{surahDisplayName(item)}</Text>
              <Text style={styles.itemMeta}>
                {item.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} •{' '}
                {arNum(item.numberOfAyahs)} آية
              </Text>
            </View>
            <Icon name="ion:chevron-back" size={18} color={C.faint} />
          </Pressable>
        )}
      />
    </View>
  );
}

function SearchBox({ value, onChange, placeholder }) {
  return (
    <SearchBar
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      style={styles.searchBar}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.7 },
  listContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 44, gap: 10 },

  headerWrap: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6 },
  searchBar: { marginHorizontal: 0, marginVertical: 4 },
  searchHint: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 12.5,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginBottom: 8,
  },


  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingVertical: 13,
    paddingHorizontal: 14,
    ...shadowSoft,
  },
  cardPressed: { backgroundColor: C.surface2, borderColor: C.borderSoft },
  numberBadge: {
    minWidth: 36,
    height: 36,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.gold,
    backgroundColor: 'rgba(245,158,11,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberBadgeText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 15 },
  itemText: { flex: 1 },
  surahName: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 22,
    lineHeight: 32,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  itemMeta: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 13,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 14,
    gap: 10,
  },
  fontControls: { flexDirection: 'row', gap: 8 },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: R.pill,
    borderWidth: 1,
    borderColor: C.borderSoft,
    backgroundColor: C.surface,
  },
  toolBtnText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5, writingDirection: 'rtl' },

  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
    gap: 14,
  },


  surahHeader: {
    borderRadius: R.xl,
    borderWidth: 1,
    borderColor: C.borderSoft,
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
    marginBottom: 10,
    ...shadowSoft,
  },
  surahMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4 },
  surahHeaderName: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 32,
    lineHeight: 46,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  surahHeaderMeta: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 13.5,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  bismillah: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 24,
    lineHeight: 40,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 14,
  },

  ayahCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.xl,
    ...shadowSoft,
    paddingVertical: 17,
    paddingHorizontal: 17,
  },
  ayahTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  ayahNumber: {
    minWidth: 38,
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  ayahNumberText: { color: '#fff', fontFamily: F.cairoBold, fontSize: 14.5 },
  ayahActions: { flexDirection: 'row', gap: 8 },
  ayahActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: C.borderSoft,
    backgroundColor: C.surface2,
    borderRadius: R.pill,
    paddingVertical: 6,
    paddingHorizontal: 13,
  },
  ayahActionText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 12.5, writingDirection: 'rtl' },
  ayahText: {
    color: C.cream,
    fontFamily: F.amiri,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  tafsirDivider: {
    height: 1,
    backgroundColor: C.borderSoft,
    marginVertical: 14,
  },
  tafsirLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 6 },
  tafsirLabel: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 13,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  tafsirText: {
    color: C.text,
    fontFamily: F.cairo,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  footnoteText: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 13,
    lineHeight: 22,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: 10,
  },

  prevNextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 10,
  },
  prevNextBtn: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  prevNextSpacer: { flex: 1 },
  prevNextText: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 14.5,
    writingDirection: 'rtl',
  },
});
