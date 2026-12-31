// قصص الأنبياء عليهم السلام.
// البيانات محلياً من ../data/stories.json (28 قصة):
//   [{ id, name, data: [{ title, data }] }]
// ملاحظة: بعض id مكرّرة في البيانات، لذلك الاختيار والمفاتيح بالمؤشر والاسم.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, FlatList, ScrollView, Share, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum, shadowSoft } from '../theme';
import {
  Icon,
  IconMedallion,
  ScreenHeader,
  SearchBar,
  EmptyState,
  useHardwareBack,
} from '../components/ui';
import storiesData from '../data/stories.json';

const STORIES = Array.isArray(storiesData) ? storiesData : [];
const FONT_KEY = 'stories-font-scale';
const CARD_GRADIENTS = [G.violet, G.teal, G.rose, G.indigo, G.emerald, G.orange];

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

export default function StoriesScreen() {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(null); // مؤشر في STORIES
  useHardwareBack(() => {
    if (selectedIndex == null) return false;
    setSelectedIndex(null);
    return true;
  });
  const [fontScale, setFontScale] = useState(1);
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef(null);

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

  const filtered = useMemo(() => {
    const q = normalize(query);
    return STORIES.map((story, index) => ({ story, index })).filter(({ story }) => {
      if (!q) return true;
      if (normalize(story.name).includes(q)) return true;
      return (story.data || []).some((section) => normalize(section.title).includes(q));
    });
  }, [query]);

  const openStory = useCallback((index) => {
    setSelectedIndex(index);
    // العودة لأعلى الصفحة عند فتح قصة أو التنقّل بين القصص.
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    });
  }, []);

  const copyStory = useCallback(async (story) => {
    try {
      const first = story?.data?.[0];
      const excerpt = first?.data ? `\n\n${String(first.data).slice(0, 400)}…` : '';
      await Clipboard.setStringAsync(`قصة ${story.name}${excerpt}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (e) {
      // تعذّر النسخ: لا شيء يُفعل.
    }
  }, []);

  const shareStory = useCallback(async (story) => {
    try {
      const first = story?.data?.[0];
      const excerpt = first?.data ? `\n\n${String(first.data).slice(0, 400)}…` : '';
      await Share.share({
        title: story.name,
        message: `قصة ${story.name}${excerpt}`,
      });
    } catch (e) {
      // إلغاء المشاركة: لا شيء يُفعل.
    }
  }, []);

  // ================= القراءة =================
  if (selectedIndex != null && STORIES[selectedIndex]) {
    const story = STORIES[selectedIndex];
    const sections = Array.isArray(story.data) ? story.data : [];
    const bodySize = 17.5 * fontScale;
    const prevIndex = selectedIndex > 0 ? selectedIndex - 1 : null;
    const nextIndex = selectedIndex < STORIES.length - 1 ? selectedIndex + 1 : null;

    return (
      <View style={styles.root}>
        <View style={styles.toolbar}>
          <Pressable
            onPress={() => setSelectedIndex(null)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
          >
            <Icon name="ion:arrow-forward" size={16} color={C.goldLight} />
            <Text style={styles.toolBtnText}>القصص</Text>
          </Pressable>
          <View style={styles.fontControls}>
            <Pressable
              onPress={() => changeFont(-0.1)}
              accessibilityRole="button"
              accessibilityLabel="تصغير الخط"
              style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
            >
              <Text style={styles.fontBtnText}>أ</Text>
              <Icon name="ion:remove" size={14} color={C.goldLight} />
            </Pressable>
            <Pressable
              onPress={() => changeFont(0.1)}
              accessibilityRole="button"
              accessibilityLabel="تكبير الخط"
              style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
            >
              <Text style={styles.fontBtnText}>أ</Text>
              <Icon name="ion:add" size={14} color={C.goldLight} />
            </Pressable>
            <Pressable
              onPress={() => copyStory(story)}
              accessibilityRole="button"
              accessibilityLabel="نسخ القصة"
              style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
            >
              <Icon
                name={copied ? 'ion:checkmark' : 'ion:copy'}
                size={16}
                color={copied ? C.green : C.goldLight}
              />
              <Text style={styles.fontBtnText}>{copied ? 'نُسخ' : 'نسخ'}</Text>
            </Pressable>
            <Pressable
              onPress={() => shareStory(story)}
              accessibilityRole="button"
              accessibilityLabel="مشاركة القصة"
              style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
            >
              <Icon name="ion:share-social" size={16} color={C.goldLight} />
              <Text style={styles.fontBtnText}>مشاركة</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.storyHero}>
            <IconMedallion icon="mci:feather" gradient={CARD_GRADIENTS[selectedIndex % CARD_GRADIENTS.length]} size={58} iconSize={29} />
            <View style={styles.eyebrowRow}>
              <Icon name="mci:star-four-points" size={14} color={C.gold} />
              <Text style={styles.eyebrow}>
                القصة {arNum(selectedIndex + 1)} من {arNum(STORIES.length)}
              </Text>
              <Icon name="mci:star-four-points" size={14} color={C.gold} />
            </View>
            <Text style={styles.storyTitle}>{story.name}</Text>
            <Text style={styles.storyMeta}>{arNum(sections.length)} أقسام</Text>
          </LinearGradient>

          {sections.map((section, i) => (
            <View key={`${section.title}-${i}`} style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionNum}>
                  <Text style={styles.sectionNumText}>{arNum(i + 1)}</Text>
                </View>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                <Icon name="mci:feather" size={17} color={C.faint} />
              </View>
              {String(section.data || '')
                .split(/\n+/)
                .map((p) => p.trim())
                .filter(Boolean)
                .map((paragraph, j) => (
                  <Text
                    key={j}
                    style={[
                      styles.bodyText,
                      { fontSize: bodySize, lineHeight: bodySize * 1.95 },
                      j > 0 && styles.paragraphGap,
                    ]}
                  >
                    {paragraph}
                  </Text>
                ))}
            </View>
          ))}

          <View style={styles.prevNextRow}>
            <Pressable
              disabled={prevIndex == null}
              onPress={() => prevIndex != null && openStory(prevIndex)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.prevNextBtn,
                prevIndex == null && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <Icon name="ion:chevron-forward" size={17} color={C.goldLight} />
              <Text style={styles.prevNextText} numberOfLines={1}>
                {prevIndex != null ? STORIES[prevIndex].name : 'السابق'}
              </Text>
            </Pressable>
            <Pressable
              disabled={nextIndex == null}
              onPress={() => nextIndex != null && openStory(nextIndex)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.prevNextBtn,
                nextIndex == null && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.prevNextText} numberOfLines={1}>
                {nextIndex != null ? STORIES[nextIndex].name : 'التالي'}
              </Text>
              <Icon name="ion:chevron-back" size={17} color={C.goldLight} />
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ================= القائمة =================
  return (
    <View style={styles.root}>
      <View style={styles.headerWrap}>
        <ScreenHeader
          icon="mci:feather"
          gradient={G.violet}
          title="قصص الأنبياء"
          subtitle={`${arNum(STORIES.length)} قصة من قصص الأنبياء عليهم السلام`}
        />
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="ابحث باسم النبي أو عنوان قسم…"
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={({ story, index }) => `${story.name}-${index}`}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyState icon="mci:feather" title="لا قصص مطابقة لبحثك" message="جرّب اسم نبي أو عنوان قسم آخر." />
        }
        renderItem={({ item: { story, index } }) => (
          <Pressable
            onPress={() => openStory(index)}
            accessibilityRole="button"
            accessibilityLabel={`قصة ${story.name}`}
            style={({ pressed }) => [styles.storyCard, pressed && styles.cardPressed]}
          >
            <IconMedallion icon="mci:feather" gradient={CARD_GRADIENTS[index % CARD_GRADIENTS.length]} size={50} iconSize={24} />
            <View style={styles.numBadge}>
              <Text style={styles.numBadgeText}>{arNum(index + 1)}</Text>
            </View>
            <View style={styles.storyCardText}>
              <Text style={styles.storyCardTitle}>{story.name}</Text>
              <Text style={styles.storyCardMeta}>
                {arNum((story.data || []).length)} أقسام
                {story.data?.[0]?.title ? ` • يبدأ بـ: ${story.data[0].title}` : ''}
              </Text>
            </View>
            <Icon name="ion:chevron-back" size={18} color={C.faint} />
          </Pressable>
        )}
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

  headerWrap: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6 },

  storyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingVertical: 14,
    paddingHorizontal: 14,
    ...shadowSoft,
  },
  cardPressed: { backgroundColor: C.surface2, borderColor: C.borderSoft },
  numBadge: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 6,
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderWidth: 1,
    borderColor: C.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numBadgeText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 14 },
  storyCardText: { flex: 1 },
  storyCardTitle: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 21,
    lineHeight: 31,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  storyCardMeta: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 12.5,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: 2,
  },

  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 14,
    gap: 10,
  },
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
  fontControls: { flexDirection: 'row', gap: 8 },
  fontBtnText: { color: C.text, fontFamily: F.cairoBold, fontSize: 13.5 },

  storyHero: {
    alignItems: 'center',
    borderRadius: R.xl,
    borderWidth: 1,
    borderColor: C.borderSoft,
    paddingVertical: 22,
    paddingHorizontal: 18,
    marginBottom: 4,
    ...shadowSoft,
  },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  eyebrow: {
    color: C.gold,
    fontFamily: F.cairoBold,
    fontSize: 13,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  storyTitle: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 34,
    lineHeight: 50,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 4,
  },
  storyMeta: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 13.5,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  sectionCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.xl,
    paddingVertical: 18,
    paddingHorizontal: 18,
    marginTop: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 11,
  },
  sectionNum: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderWidth: 1,
    borderColor: C.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionNumText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5 },
  sectionTitle: {
    flex: 1,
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
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  paragraphGap: { marginTop: 12 },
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
