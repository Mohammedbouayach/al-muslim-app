// «مفضلاتي»: تجميع كل ما حفظه المستخدم من الأقسام في مكان واحد.
// المصادر (AsyncStorage):
//   quotes-favorites            [id]
//   names-favorites             [id]   (+ كاش names-of-allah-v1 للعناوين)
//   hadith-bookmarks            [id | {id,title}]
//   library-favorites:books     [id | {id,title,...}]
//   library-favorites:articles  [id | {id,title,...}]
//   media-favorites:audios|videos|khotab|fatwa  [{id,title,...}]
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, FlatList, Share, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum, shadowSoft, BOTTOM_CLEARANCE } from '../theme';
import {
  Icon, IconMedallion, ScreenHeader, Chip, IconButton,
  EmptyState, LoadingState, SectionTitle,
} from '../components/ui';
import quotesData from '../data/quotesAll.json';

const ALL_QUOTES = Array.isArray(quotesData?.result) ? quotesData.result : [];

const SECTIONS = [
  { key: 'quotes', route: 'quotes', label: 'الاقتباسات', icon: 'mci:format-quote-open', gradient: G.rose, storageKey: 'quotes-favorites' },
  { key: 'names', route: 'names', label: 'أسماء الله الحسنى', icon: 'mci:star-four-points', gradient: G.indigo, storageKey: 'names-favorites' },
  { key: 'hadith', route: 'hadith', label: 'الأحاديث المحفوظة', icon: 'mci:script-text', gradient: G.violet, storageKey: 'hadith-bookmarks' },
  { key: 'books', route: 'books', label: 'الكتب', icon: 'mci:bookshelf', gradient: G.emerald, storageKey: 'library-favorites:books' },
  { key: 'articles', route: 'articles', label: 'المقالات', icon: 'mci:newspaper-variant', gradient: G.sky, storageKey: 'library-favorites:articles' },
  { key: 'audios', route: 'audios', label: 'المحاضرات الصوتية', icon: 'mci:headphones', gradient: G.violet, storageKey: 'media-favorites:audios' },
  { key: 'videos', route: 'videos', label: 'المحاضرات المرئية', icon: 'mci:video', gradient: G.ruby, storageKey: 'media-favorites:videos' },
  { key: 'khotab', route: 'khotab', label: 'الخطب', icon: 'mci:microphone', gradient: G.emerald, storageKey: 'media-favorites:khotab' },
  { key: 'fatwa', route: 'fatwa', label: 'الفتاوى', icon: 'mci:gavel', gradient: G.sky, storageKey: 'media-favorites:fatwa' },
];

const idOf = (entry) => String(entry && typeof entry === 'object' ? entry.id : entry);

function parseArray(raw) {
  try {
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

export default function FavoritesScreen({ onNavigate }) {
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState([]); // [{section, items:[{id,title,subtitle,shareText}]}]
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const keys = [...SECTIONS.map((s) => s.storageKey), 'names-of-allah-v1'];
      const pairs = await AsyncStorage.multiGet(keys);
      const byKey = {};
      for (const [k, v] of pairs) byKey[k] = v;

      const quoteById = new Map(ALL_QUOTES.map((q) => [String(q.id), q]));
      const namesCache = parseArray(byKey['names-of-allah-v1']);
      const nameById = new Map(
        namesCache.map((n, i) => [String(n?.id ?? i + 1), n])
      );

      const built = SECTIONS.map((section) => {
        const entries = parseArray(byKey[section.storageKey]);
        const items = entries.map((entry) => {
          const id = idOf(entry);
          const obj = entry && typeof entry === 'object' ? entry : null;
          if (section.key === 'quotes') {
            const q = quoteById.get(id);
            return q
              ? { id, title: q.text, subtitle: q.author, shareText: `«${q.text}»\n— ${q.author}` }
              : { id, title: 'اقتباس محفوظ', subtitle: '', shareText: '' };
          }
          if (section.key === 'names') {
            const n = nameById.get(id);
            const title = n?.name_arabic || n?.name || 'اسم من أسماء الله الحسنى';
            const subtitle = n?.meaning || 'افتح قسم الأسماء لقراءة الشرح';
            return { id, title, subtitle, shareText: `${title}${n?.meaning ? `\n${n.meaning}` : ''}` };
          }
          if (section.key === 'hadith') {
            return {
              id,
              title: obj?.title || `حديث محفوظ رقم ${arNum(id)}`,
              subtitle: 'اضغط للانتقال إلى قسم الحديث',
              shareText: obj?.title || '',
            };
          }
          const author = obj?.prepared_by?.[0]?.title || '';
          return {
            id,
            title: obj?.title || `${section.label.replace(/ات$/, '')} محفوظ رقم ${arNum(id)}`,
            subtitle: author || (obj?.description || '').slice(0, 90),
            shareText: obj?.title ? `${obj.title}${author ? `\n— ${author}` : ''}` : '',
          };
        });
        return { section, items };
      }).filter((g) => g.items.length > 0);
      setGroups(built);
    } catch (e) {
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  const visibleGroups = filter === 'all' ? groups : groups.filter((g) => g.section.key === filter);

  const removeItem = useCallback(async (section, id) => {
    try {
      const raw = await AsyncStorage.getItem(section.storageKey);
      const next = parseArray(raw).filter((entry) => idOf(entry) !== String(id));
      await AsyncStorage.setItem(section.storageKey, JSON.stringify(next));
    } catch (e) {}
    setGroups((prev) =>
      prev
        .map((g) =>
          g.section.key === section.key
            ? { ...g, items: g.items.filter((i) => i.id !== String(id)) }
            : g
        )
        .filter((g) => g.items.length > 0)
    );
  }, []);

  const shareItem = useCallback(async (item) => {
    if (!item.shareText) return;
    try {
      await Share.share({ title: 'من مفضلاتي', message: item.shareText });
    } catch (e) {}
  }, []);

  const rows = useMemo(() => {
    const out = [];
    for (const g of visibleGroups) {
      out.push({ type: 'header', key: `h-${g.section.key}`, group: g });
      for (const item of g.items) {
        out.push({ type: 'item', key: `${g.section.key}-${item.id}`, group: g, item });
      }
    }
    return out;
  }, [visibleGroups]);

  if (loading) {
    return (
      <View style={[styles.root, styles.center]}>
        <LoadingState message="جارٍ جمع مفضلاتك…" />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            <ScreenHeader
              icon="ion:heart"
              gradient={G.rose}
              title="مفضلاتي"
              subtitle="كل ما حفظته من الأقسام في مكان واحد"
            />
            <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
              <IconMedallion icon="ion:heart" gradient={G.rose} size={58} iconSize={29} radius={29} />
              <Text style={styles.heroCount}>{arNum(total)}</Text>
              <Text style={styles.heroLabel}>
                {total === 1 ? 'عنصر محفوظ' : 'عناصر محفوظة'} في {arNum(groups.length)}{' '}
                {groups.length === 1 ? 'قسم' : 'أقسام'}
              </Text>
            </LinearGradient>
            {groups.length > 1 && (
              <View style={styles.chipsRow}>
                <Chip label="الكل" icon="ion:grid" active={filter === 'all'} onPress={() => setFilter('all')} />
                {groups.map((g) => (
                  <Chip
                    key={g.section.key}
                    label={`${g.section.label} (${arNum(g.items.length)})`}
                    icon={g.section.icon}
                    active={filter === g.section.key}
                    onPress={() => setFilter(g.section.key)}
                  />
                ))}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="ion:heart-outline"
            title="لا مفضلات بعد"
            message="اضغط القلب على أي اقتباس أو كتاب أو محاضرة أو اسم من أسماء الله، وستجده هنا."
            actionTitle="تصفّح الاقتباسات"
            onAction={() => onNavigate && onNavigate('quotes')}
          />
        }
        renderItem={({ item: row }) => {
          if (row.type === 'header') {
            return (
              <SectionTitle
                icon={row.group.section.icon}
                title={row.group.section.label}
                actionTitle="فتح القسم"
                onAction={() => onNavigate && onNavigate(row.group.section.route)}
              />
            );
          }
          const { section } = row.group;
          const item = row.item;
          return (
            <Pressable
              onPress={() => onNavigate && onNavigate(section.route)}
              accessibilityRole="button"
              accessibilityLabel={item.title}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <IconMedallion icon={section.icon} gradient={section.gradient} size={46} iconSize={22} />
              <View style={styles.cardText}>
                <Text style={styles.cardTitle} numberOfLines={3}>{item.title}</Text>
                {!!item.subtitle && (
                  <Text style={styles.cardSub} numberOfLines={2}>{item.subtitle}</Text>
                )}
              </View>
              {!!item.shareText && (
                <IconButton
                  icon="ion:share-social-outline"
                  label="مشاركة"
                  size={38}
                  iconSize={18}
                  onPress={() => shareItem(item)}
                />
              )}
              <IconButton
                icon="ion:heart"
                label="إزالة من المفضلة"
                size={38}
                iconSize={18}
                color={C.rose}
                onPress={() => removeItem(section, item.id)}
              />
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.78 },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: BOTTOM_CLEARANCE, gap: 10 },
  hero: {
    alignItems: 'center', borderRadius: R.xl, borderWidth: 1, borderColor: C.borderSoft,
    paddingVertical: 20, paddingHorizontal: 18, marginBottom: 6,
  },
  heroCount: { fontFamily: F.amiri, fontSize: 44, lineHeight: 56, color: C.cream, marginTop: 6 },
  heroLabel: { fontFamily: F.cairo, fontSize: 13.5, lineHeight: 21, color: C.muted, textAlign: 'center' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, padding: 13, ...shadowSoft,
  },
  cardText: { flex: 1 },
  cardTitle: { fontFamily: F.cairoBold, fontSize: 15, lineHeight: 24, color: C.text, textAlign: 'right' },
  cardSub: { fontFamily: F.cairo, fontSize: 12.5, lineHeight: 19, color: C.muted, textAlign: 'right', marginTop: 2 },
});
