// أسماء الله الحسنى: ٩٩ اسماً مع المعنى والشرح والأدلة.
// المصدر: ملف JSON خارجي (يُجلب مرة ويُخزَّن في AsyncStorage، ثم يُحدَّث في الخلفية).
//   [{ id, name, name_arabic, meaning, explanation,
//      quran_evidence: [{text, source}], hadith_evidence: [{text, source}],
//      related_names: [..] }]
// ملاحظة: الرابط الأصلي (Alsarmad/Names_Of_Allah_Json/.../Names_Of_Allah.json)
// أصبح 404 بعد نقل المستودع، لذلك نجربّه أولاً ثم الرابط الحالي الصحيح.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, Modal, Share, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, G, R, shadowSoft } from '../theme';
import { num } from '../utils/numbers';
import {
  Icon,
  ScreenHeader,
  SearchBar,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/ui';

const NAMES_URLS = [
  'https://raw.githubusercontent.com/Alsarmad/Names_Of_Allah_Json/main/Names_Of_Allah.json',
  'https://raw.githubusercontent.com/rn0x/Names_Of_Allah_Json/main/asma_allah_alhusna_saeed_alqahtani.json',
];
const CACHE_KEY = 'names-of-allah-v1'; // مفتاح مشترك مع KidsScreen وSearchScreen
const FAV_KEY = 'names-favorites';
const MEM_KEY = 'names-memorized';

const FILTERS = [
  { key: 'all', label: 'الكل', icon: 'ion:grid' },
  { key: 'fav', label: 'المفضلة', icon: 'ion:heart' },
  { key: 'mem', label: 'حفظتها', icon: 'ion:checkmark-circle' },
  { key: 'notmem', label: 'لم أحفظها', icon: 'ion:bookmark-outline' },
];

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

// توحيد شكل العنصر مهما اختلفت أسماء الحقول في المصدر.
function mapName(item, index) {
  if (!item || typeof item !== 'object') return null;
  const name = item.name_arabic || item.name || item.text || '';
  if (!name) return null;
  return {
    id: String(item.id ?? index + 1),
    name,
    plainName: item.plainName || item.name || name,
    meaning: item.meaning || item.description || '',
    explanation: item.explanation || '',
    // نقبل شكل المصدر وشكل الكاش الذي نكتبه نحن (quran/hadith/related).
    quran: Array.isArray(item.quran_evidence)
      ? item.quran_evidence
      : Array.isArray(item.quran)
        ? item.quran
        : [],
    hadith: Array.isArray(item.hadith_evidence)
      ? item.hadith_evidence
      : Array.isArray(item.hadith)
        ? item.hadith
        : [],
    related: Array.isArray(item.related_names)
      ? item.related_names
      : Array.isArray(item.related)
        ? item.related
        : [],
  };
}

function parseNames(data) {
  const arr = Array.isArray(data) ? data : data?.data || data?.names || [];
  return arr.map(mapName).filter(Boolean);
}

async function fetchNames() {
  let lastError = null;
  for (const url of NAMES_URLS) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const names = parseNames(await res.json());
      if (names.length > 0) return names;
      throw new Error('empty');
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error('fetch failed');
}

function dayIndex(length) {
  const now = new Date();
  const dayNumber = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
  );
  return length > 0 ? dayNumber % length : 0;
}

export default function NamesScreen() {
  const insets = useSafeAreaInsets();
  const [names, setNames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [favorites, setFavorites] = useState(() => new Set());
  const [memorized, setMemorized] = useState(() => new Set());
  const [selectedId, setSelectedId] = useState(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);

  const load = useCallback(async () => {
    setError(false);
    // ١) الكاش أولاً لعرض فوري دون انتظار الشبكة.
    let cached = [];
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (raw) cached = parseNames(JSON.parse(raw));
    } catch (e) {
      cached = [];
    }
    if (cached.length > 0) {
      setNames(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    // ٢) تحديث من الشبكة في الخلفية (أو تحميل أول مرة).
    try {
      const fresh = await fetchNames();
      setNames(fresh);
      setLoading(false);
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(fresh)).catch(() => {});
    } catch (e) {
      setLoading(false);
      if (cached.length === 0) setError(true);
    }
  }, []);

  useEffect(() => {
    load();
    const readSet = (key, setter) =>
      AsyncStorage.getItem(key)
        .then((saved) => {
          const arr = saved ? JSON.parse(saved) : [];
          if (Array.isArray(arr)) setter(new Set(arr.map(String)));
        })
        .catch(() => {});
    readSet(FAV_KEY, setFavorites);
    readSet(MEM_KEY, setMemorized);
    return () => clearTimeout(copyTimer.current);
  }, [load]);

  const toggleInSet = useCallback((setter, key, id) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      AsyncStorage.setItem(key, JSON.stringify([...next])).catch(() => {});
      return next;
    });
  }, []);

  const toggleFavorite = useCallback(
    (id) => toggleInSet(setFavorites, FAV_KEY, id),
    [toggleInSet]
  );
  const toggleMemorized = useCallback(
    (id) => toggleInSet(setMemorized, MEM_KEY, id),
    [toggleInSet]
  );

  const counts = useMemo(
    () => ({
      all: names.length,
      fav: names.filter((n) => favorites.has(n.id)).length,
      mem: names.filter((n) => memorized.has(n.id)).length,
      notmem: names.filter((n) => !memorized.has(n.id)).length,
    }),
    [names, favorites, memorized]
  );

  const filtered = useMemo(() => {
    const q = normalize(query);
    return names.filter((n) => {
      if (filter === 'fav' && !favorites.has(n.id)) return false;
      if (filter === 'mem' && !memorized.has(n.id)) return false;
      if (filter === 'notmem' && memorized.has(n.id)) return false;
      if (!q) return true;
      return (
        normalize(n.name).includes(q) ||
        normalize(n.plainName).includes(q) ||
        normalize(n.meaning).includes(q)
      );
    });
  }, [names, query, filter, favorites, memorized]);

  const nameOfDay = names.length > 0 ? names[dayIndex(names.length)] : null;
  const selectedIndex = names.findIndex((n) => n.id === selectedId);
  const selected = selectedIndex >= 0 ? names[selectedIndex] : null;
  const progress = names.length > 0 ? counts.mem / names.length : 0;

  const shareName = useCallback(async (n) => {
    try {
      await Share.share({
        title: n.name,
        message: `${n.name}${n.meaning ? `\n${n.meaning}` : ''}\n\nمن أسماء الله الحسنى`,
      });
    } catch (e) {
      // إلغاء المشاركة: لا شيء يُفعل.
    }
  }, []);

  const copyName = useCallback(async (n) => {
    try {
      await Clipboard.setStringAsync(
        `${n.name}${n.meaning ? `\n${n.meaning}` : ''}`
      );
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1600);
    } catch (e) {
      // تعذّر النسخ: لا شيء يُفعل.
    }
  }, []);

  const openRelated = useCallback(
    (plain) => {
      const target = names.find(
        (n) => normalize(n.plainName) === normalize(plain)
      );
      if (target) setSelectedId(target.id);
    },
    [names]
  );

  // ================= حالات التحميل والخطأ =================
  if (loading && names.length === 0) {
    return (
      <View style={[styles.root, styles.center]}>
        <LoadingState message="جارٍ تحميل أسماء الله الحسنى…" />
      </View>
    );
  }

  if (error && names.length === 0) {
    return (
      <View style={[styles.root, styles.center]}>
        <ErrorState
          message="تعذّر تحميل الأسماء. تحقّق من اتصالك بالإنترنت ثم حاول مرة أخرى."
          onRetry={load}
        />
      </View>
    );
  }

  // ================= القائمة =================
  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader
          icon="mci:star-four-points"
          gradient={G.gold}
          title="أسماء الله الحسنى"
          subtitle={`${num(names.length)} اسماً مع معانيها وشرحها وأدلتها`}
        />
        <Text style={styles.intro}>
          ﴿وَلِلَّهِ الْأَسْمَاءُ الْحُسْنَىٰ فَادْعُوهُ بِهَا﴾
        </Text>

        {nameOfDay ? (
          <Pressable
            onPress={() => setSelectedId(nameOfDay.id)}
            accessibilityRole="button"
            accessibilityLabel={`اسم اليوم: ${nameOfDay.name}`}
            style={({ pressed }) => [styles.dayPress, pressed && styles.pressed]}
          >
            <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.dayPanel}>
              <View style={styles.eyebrowRow}>
                <Icon name="ion:sparkles" size={16} color={C.goldLight} />
                <Text style={styles.dayEyebrow}>اسم اليوم</Text>
                <Icon name="ion:sparkles" size={16} color={C.goldLight} />
              </View>
              <Text style={styles.dayName}>{nameOfDay.name}</Text>
              {nameOfDay.meaning ? (
                <Text style={styles.dayMeaning}>{nameOfDay.meaning}</Text>
              ) : null}
              <View style={styles.eyebrowRow}>
                <Text style={styles.dayHint}>اضغط لقراءة الشرح والأدلة</Text>
                <Icon name="ion:chevron-back" size={14} color={C.goldLight} />
              </View>
            </LinearGradient>
          </Pressable>
        ) : null}

        <View style={styles.progressCard}>
          <View style={styles.progressRow}>
            <View style={styles.progressLabelRow}>
              <Icon name="ion:checkmark-circle" size={18} color={C.green} />
              <Text style={styles.progressLabel}>تقدّم الحفظ</Text>
            </View>
            <Text style={styles.progressValue}>
              {num(counts.mem)} من {num(names.length)}
              {names.length > 0
                ? ` • ${num(Math.round(progress * 100))}%`
                : ''}
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(progress * 100)}%` },
              ]}
            />
          </View>
          {names.length > 0 && counts.mem === names.length ? (
            <View style={styles.progressDoneRow}>
              <Icon name="ion:trophy" size={17} color={C.green} />
              <Text style={styles.progressDone}>ما شاء الله! حفظتَ الأسماء كلّها</Text>
            </View>
          ) : null}
        </View>

        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="ابحث باسم أو معنى…"
          style={styles.searchBar}
        />

        <View style={styles.chipsRow}>
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <Chip
                key={f.key}
                icon={f.icon}
                label={`${f.label} (${num(counts[f.key])})`}
                active={active}
                onPress={() => setFilter(f.key)}
              />
            );
          })}
        </View>

        {filtered.length === 0 ? (
          <EmptyState
            icon={
              filter === 'fav' && !query
                ? 'ion:heart-outline'
                : filter === 'mem' && !query
                  ? 'ion:checkmark-circle'
                  : 'ion:search-outline'
            }
            title="لا أسماء هنا بعد"
            message={
              filter === 'fav' && !query
                ? 'لا أسماء في المفضلة بعد. اضغط القلب على أي اسم لإضافته.'
                : filter === 'mem' && !query
                  ? 'لم تُعلّم أي اسم كمحفوظ بعد. افتح اسماً واضغط «حفظتها».'
                  : 'لا أسماء مطابقة لبحثك.'
            }
          />
        ) : (
          <View style={styles.grid}>
            {filtered.map((n) => {
              const isFav = favorites.has(n.id);
              const isMem = memorized.has(n.id);
              return (
                <Pressable
                  key={n.id}
                  onPress={() => setSelectedId(n.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${n.name}${isMem ? '، محفوظ' : ''}`}
                  style={({ pressed }) => [
                    styles.cell,
                    isMem && styles.cellMem,
                    pressed && styles.cellPressed,
                  ]}
                >
                  <View style={styles.cellTop}>
                    <LinearGradient colors={G.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cellNumBadge}>
                      <Text style={styles.cellNum}>{num(n.id)}</Text>
                    </LinearGradient>
                    <Pressable
                      onPress={() => toggleFavorite(n.id)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isFav ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'
                      }
                      hitSlop={8}
                      style={styles.heartBtn}
                    >
                      <Icon
                        name={isFav ? 'ion:heart' : 'ion:heart-outline'}
                        size={19}
                        color={isFav ? C.rose : C.faint}
                      />
                    </Pressable>
                  </View>
                  <Text style={styles.cellName} numberOfLines={2}>
                    {n.name}
                  </Text>
                  {isMem ? (
                    <View style={styles.cellMemRow}>
                      <Icon name="ion:checkmark-circle" size={13} color={C.green} />
                      <Text style={styles.cellMemMark}>حفظتها</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={styles.footerRow}>
          <Icon name="mci:star-four-points" size={14} color={C.gold} />
          <Text style={styles.footer}>تقبّل الله منّا ومنكم</Text>
          <Icon name="mci:star-four-points" size={14} color={C.gold} />
        </View>
      </ScrollView>

      {/* ================= التفاصيل ================= */}
      <Modal
        visible={!!selected}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setSelectedId(null)}
      >
        {selected ? (
          <View style={[styles.modalRoot, { paddingTop: insets.top }]}>
            <View style={styles.modalToolbar}>
              <Pressable
                onPress={() => setSelectedId(null)}
                accessibilityRole="button"
                accessibilityLabel="إغلاق"
                style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
              >
                <Icon name="ion:arrow-forward" size={16} color={C.goldLight} />
                <Text style={styles.toolBtnText}>إغلاق</Text>
              </Pressable>
              <View style={styles.modalTools}>
                <Pressable
                  onPress={() => copyName(selected)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
                >
                  <Icon
                    name={copied ? 'ion:checkmark' : 'ion:copy'}
                    size={16}
                    color={copied ? C.green : C.goldLight}
                  />
                  <Text style={styles.toolBtnText}>{copied ? 'نُسخ' : 'نسخ'}</Text>
                </Pressable>
                <Pressable
                  onPress={() => shareName(selected)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
                >
                  <Icon name="ion:share-social" size={16} color={C.goldLight} />
                  <Text style={styles.toolBtnText}>مشاركة</Text>
                </Pressable>
              </View>
            </View>

            <ScrollView
              contentContainerStyle={[styles.modalContent, { paddingBottom: 44 + insets.bottom }]}
              showsVerticalScrollIndicator={false}
            >
              <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.detailHero}>
                <View style={styles.eyebrowRow}>
                  <Icon name="mci:star-four-points" size={14} color={C.gold} />
                  <Text style={styles.eyebrow}>
                    الاسم {num(selectedIndex + 1)} من {num(names.length)}
                  </Text>
                  <Icon name="mci:star-four-points" size={14} color={C.gold} />
                </View>
                <Text style={styles.detailName}>{selected.name}</Text>
                {selected.meaning ? (
                  <Text style={styles.detailMeaning}>{selected.meaning}</Text>
                ) : null}
              </LinearGradient>

              <View style={styles.actionsRow}>
                <Pressable
                  onPress={() => toggleFavorite(selected.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: favorites.has(selected.id) }}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    favorites.has(selected.id) && styles.actionBtnActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon
                    name={favorites.has(selected.id) ? 'ion:heart' : 'ion:heart-outline'}
                    size={18}
                    color={favorites.has(selected.id) ? C.rose : C.muted}
                  />
                  <Text
                    style={[
                      styles.actionText,
                      favorites.has(selected.id) && styles.actionTextActive,
                    ]}
                  >
                    {favorites.has(selected.id) ? 'في المفضلة' : 'المفضلة'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => toggleMemorized(selected.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: memorized.has(selected.id) }}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    memorized.has(selected.id) && styles.actionBtnMem,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon
                    name={memorized.has(selected.id) ? 'ion:checkmark-circle' : 'ion:bookmark-outline'}
                    size={18}
                    color={memorized.has(selected.id) ? C.green : C.muted}
                  />
                  <Text
                    style={[
                      styles.actionText,
                      memorized.has(selected.id) && styles.actionTextMem,
                    ]}
                  >
                    {memorized.has(selected.id) ? 'حفظتها' : 'علّمها كمحفوظة'}
                  </Text>
                </Pressable>
              </View>

              {selected.explanation ? (
                <View style={styles.detailCard}>
                  <View style={styles.detailTitleRow}>
                    <Icon name="mci:book-open-variant" size={19} color={C.goldLight} />
                    <Text style={styles.detailCardTitle}>الشرح</Text>
                  </View>
                  {selected.explanation
                    .split(/\n+/)
                    .map((p) => p.trim())
                    .filter(Boolean)
                    .map((paragraph, i) => (
                      <Text
                        key={i}
                        style={[styles.bodyText, i > 0 && styles.paragraphGap]}
                      >
                        {paragraph}
                      </Text>
                    ))}
                </View>
              ) : null}

              {selected.quran.length > 0 ? (
                <View style={styles.detailCard}>
                  <View style={styles.detailTitleRow}>
                    <Icon name="ion:book" size={18} color={C.goldLight} />
                    <Text style={styles.detailCardTitle}>من القرآن الكريم</Text>
                  </View>
                  {selected.quran.map((ev, i) => (
                    <View key={i} style={i > 0 ? styles.evidenceGap : null}>
                      <Text style={styles.evidenceText}>﴿{ev.text}﴾</Text>
                      {ev.source ? (
                        <Text style={styles.evidenceSource}>{ev.source}</Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}

              {selected.hadith.length > 0 ? (
                <View style={styles.detailCard}>
                  <View style={styles.detailTitleRow}>
                    <Icon name="mci:script-text" size={19} color={C.goldLight} />
                    <Text style={styles.detailCardTitle}>من السنة النبوية</Text>
                  </View>
                  {selected.hadith.map((ev, i) => (
                    <View key={i} style={i > 0 ? styles.evidenceGap : null}>
                      <Text style={styles.evidenceText}>«{ev.text}»</Text>
                      {ev.source ? (
                        <Text style={styles.evidenceSource}>{ev.source}</Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}

              {selected.related.length > 0 ? (
                <View style={styles.detailCard}>
                  <View style={styles.detailTitleRow}>
                    <Icon name="ion:sparkles" size={18} color={C.goldLight} />
                    <Text style={styles.detailCardTitle}>أسماء مرتبطة</Text>
                  </View>
                  <View style={styles.relatedRow}>
                    {selected.related.map((plain) => (
                      <Pressable
                        key={plain}
                        onPress={() => openRelated(plain)}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.relatedChip,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Icon name="mci:star-four-points" size={13} color={C.goldLight} />
                        <Text style={styles.relatedText}>{plain}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              <View style={styles.prevNextRow}>
                <Pressable
                  disabled={selectedIndex <= 0}
                  onPress={() =>
                    selectedIndex > 0 && setSelectedId(names[selectedIndex - 1].id)
                  }
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.prevNextBtn,
                    selectedIndex <= 0 && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon name="ion:chevron-forward" size={17} color={C.goldLight} />
                  <Text style={styles.prevNextText} numberOfLines={1}>
                    {selectedIndex > 0 ? names[selectedIndex - 1].name : 'السابق'}
                  </Text>
                </Pressable>
                <Pressable
                  disabled={selectedIndex >= names.length - 1}
                  onPress={() =>
                    selectedIndex < names.length - 1 &&
                    setSelectedId(names[selectedIndex + 1].id)
                  }
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.prevNextBtn,
                    selectedIndex >= names.length - 1 && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.prevNextText} numberOfLines={1}>
                    {selectedIndex < names.length - 1
                      ? names[selectedIndex + 1].name
                      : 'التالي'}
                  </Text>
                  <Icon name="ion:chevron-back" size={17} color={C.goldLight} />
                </Pressable>
              </View>
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.35 },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 44 },



  intro: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 21,
    lineHeight: 34,
    textAlign: 'center',
    writingDirection: 'rtl',
  },


  dayPress: { marginTop: 16 },
  dayPanel: {
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.xl,
    paddingVertical: 18,
    paddingHorizontal: 20,
    alignItems: 'center',
    ...shadowSoft,
  },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  dayEyebrow: {
    color: C.gold,
    fontFamily: F.cairoBold,
    fontSize: 13,
    writingDirection: 'rtl',
  },
  dayName: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 42,
    lineHeight: 80,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 2,
  },
  dayMeaning: {
    color: C.text,
    fontFamily: F.cairo,
    fontSize: 15,
    lineHeight: 25,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  dayHint: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 12.5,
    writingDirection: 'rtl',
    marginTop: 2,
  },

  progressCard: {
    marginTop: 14,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    ...shadowSoft,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  progressLabel: {
    color: C.text,
    fontFamily: F.cairoBold,
    fontSize: 14.5,
    writingDirection: 'rtl',
  },
  progressValue: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5 },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: C.surface2,
    marginTop: 10,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 5, backgroundColor: C.green },
  progressDoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 10,
  },
  progressDone: {
    color: C.green,
    fontFamily: F.cairoBold,
    fontSize: 13.5,
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  searchBar: { marginTop: 14 },

  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },


  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginTop: 14,
  },
  cell: {
    width: '48.6%',
    minHeight: 118,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: 'center',
    ...shadowSoft,
  },
  cellMem: { borderColor: C.green, backgroundColor: 'rgba(16,185,129,0.08)' },
  cellPressed: { backgroundColor: C.surface2, borderColor: C.borderSoft },
  cellTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  cellNumBadge: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  cellNum: { color: '#fff', fontFamily: F.cairoBold, fontSize: 11.5 },
  heartBtn: { padding: 2 },
  cellName: {
    flex: 1,
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 23,
    lineHeight: 38,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 2,
  },
  cellMemRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cellMemMark: {
    color: C.green,
    fontFamily: F.cairoBold,
    fontSize: 11.5,
    writingDirection: 'rtl',
  },

  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 28,
  },
  footer: { color: C.muted, fontFamily: F.amiriRegular, fontSize: 16, textAlign: 'center' },

  // التفاصيل
  modalRoot: { flex: 1, backgroundColor: C.bg },
  modalToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 16,
    gap: 10,
  },
  modalTools: { flexDirection: 'row', gap: 8 },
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
  toolBtnText: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 13.5,
    writingDirection: 'rtl',
  },
  modalContent: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 44 },
  detailHero: {
    alignItems: 'center',
    borderRadius: R.xl,
    borderWidth: 1,
    borderColor: C.borderSoft,
    paddingVertical: 24,
    paddingHorizontal: 18,
    ...shadowSoft,
  },
  eyebrow: {
    color: C.gold,
    fontFamily: F.cairoBold,
    fontSize: 13,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  detailName: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 52,
    lineHeight: 76,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 2,
  },
  detailMeaning: {
    color: C.goldLight,
    fontFamily: F.cairo,
    fontSize: 16.5,
    lineHeight: 28,
    textAlign: 'center',
    writingDirection: 'rtl',
    paddingHorizontal: 8,
  },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  actionBtnActive: {
    borderColor: '#f43f5e',
    backgroundColor: 'rgba(244,63,94,0.12)',
  },
  actionBtnMem: {
    borderColor: C.green,
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  actionText: {
    color: C.text,
    fontFamily: F.cairoBold,
    fontSize: 14,
    writingDirection: 'rtl',
  },
  actionTextActive: { color: '#fb7185' },
  actionTextMem: { color: C.green },

  detailCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.xl,
    ...shadowSoft,
    paddingVertical: 18,
    paddingHorizontal: 18,
    marginTop: 14,
  },
  detailTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 },
  detailCardTitle: {
    color: C.goldLight,
    fontFamily: F.amiri,
    fontSize: 22,
    lineHeight: 32,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  bodyText: {
    color: C.text,
    fontFamily: F.cairo,
    fontSize: 15.5,
    lineHeight: 29,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  paragraphGap: { marginTop: 12 },
  evidenceGap: { marginTop: 14 },
  evidenceText: {
    color: C.cream,
    fontFamily: F.amiriRegular,
    fontSize: 19,
    lineHeight: 32,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  evidenceSource: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 12.5,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: 4,
  },
  relatedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  relatedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.gold,
    backgroundColor: 'rgba(245,158,11,0.10)',
  },
  relatedText: {
    color: C.goldLight,
    fontFamily: F.amiri,
    fontSize: 17,
    lineHeight: 26,
    writingDirection: 'rtl',
  },
  prevNextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 22,
  },
  prevNextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.gold,
    backgroundColor: 'rgba(245,158,11,0.10)',
  },
  prevNextText: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 14,
    writingDirection: 'rtl',
  },
});
