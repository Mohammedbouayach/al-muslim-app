// المحاضرات والخطب والفتاوى من مصادر مغربية رسمية على التوجه
// المغربي (مالكي، أشعري، صوفي سني)، تفتح خارج التطبيق.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, Linking, ActivityIndicator } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R } from '../theme';
import { num } from '../utils/numbers';
import { Icon, ScreenHeader, SearchBar, EmptyState, ErrorState, LoadingState, useHardwareBack } from '../components/ui';

const SOURCES = {
  audios: {
    title: 'المحاضرات الصوتية',
    icon: 'mci:headphones',
    gradient: G.violet,
    items: [
      { name: 'إذاعة محمد السادس للقرآن الكريم', desc: 'تلاوات ودروس وبرامج دينية مغربية على مدار الساعة', url: 'https://www.habous.gov.ma' },
      { name: 'وزارة الأوقاف والشؤون الإسلامية', desc: 'الدروس الحسنية والمحاضرات الرسمية بالمغرب', url: 'https://www.habous.gov.ma' },
      { name: 'الرابطة المحمدية للعلماء', desc: 'محاضرات وندوات علماء المغرب', url: 'https://www.arrabita.ma' },
      { name: 'دار الحديث الحسنية', desc: 'دروس ومحاضرات مؤسسة التعليم العالي الديني بالرباط', url: 'https://www.edhh.org' },
    ],
  },
  videos: {
    title: 'المحاضرات المرئية',
    icon: 'mci:video',
    gradient: G.ruby,
    items: [
      { name: 'قناة السادسة', desc: 'القناة الدينية المغربية: دروس وبرامج مرئية', url: 'https://www.habous.gov.ma' },
      { name: 'وزارة الأوقاف والشؤون الإسلامية', desc: 'الدروس الحسنية المصورة بحضرة أمير المؤمنين', url: 'https://www.habous.gov.ma' },
      { name: 'الرابطة المحمدية للعلماء', desc: 'ندوات ومحاضرات مصورة', url: 'https://www.arrabita.ma' },
      { name: 'منصة محمد السادس للحديث الشريف', desc: 'منصة رسمية مغربية للحديث النبوي وعلومه', url: 'https://hadithm6.ma' },
    ],
  },
  khotab: {
    title: 'الخطب',
    icon: 'mci:microphone',
    gradient: G.emerald,
    items: [
      { name: 'وزارة الأوقاف والشؤون الإسلامية', desc: 'خطب الجمعة الرسمية الموحدة بالمغرب', url: 'https://www.habous.gov.ma' },
      { name: 'المجلس العلمي الأعلى', desc: 'خطب ودروس المجالس العلمية بالمملكة', url: 'https://www.habous.gov.ma' },
      { name: 'الرابطة المحمدية للعلماء', desc: 'خطب ومحاضرات علماء المغرب', url: 'https://www.arrabita.ma' },
    ],
  },
  fatwa: {
    title: 'الفتاوى',
    icon: 'mci:gavel',
    gradient: G.sky,
    items: [
      { name: 'المجلس العلمي الأعلى', desc: 'الجهة الرسمية للإفتاء بالمملكة المغربية على المذهب المالكي', url: 'https://www.habous.gov.ma' },
      { name: 'وزارة الأوقاف والشؤون الإسلامية', desc: 'فتاوى وأجوبة شرعية رسمية', url: 'https://www.habous.gov.ma' },
      { name: 'الرابطة المحمدية للعلماء', desc: 'أبحاث وفتاوى علماء المغرب', url: 'https://www.arrabita.ma' },
      { name: 'منصة محمد السادس للحديث الشريف', desc: 'سؤال وجواب حول الحديث النبوي مع لجنة علمية مغربية', url: 'https://hadithm6.ma' },
    ],
  },
};
const JEWELS = [G.emerald, G.violet, G.sky, G.rose];

const COLLECTIONS = [
  { id: 'Moawatae.Ch.Hazil02', title: 'شرح موطأ الإمام مالك', author: 'الشيخ عبد السلام هزيل', section: 'الفقه المالكي' },
  { id: 'resalahqerawane', title: 'الشرح المختصر على الرسالة القيروانية', author: 'ابن أبي زيد القيرواني', section: 'الفقه المالكي' },
  { id: '42_20241213', title: 'الدرس الإذاعي', author: 'العلامة محمد المختار السوسي', section: 'علماء المغرب' },
];

function AudioLessons() {
  const [collection, setCollection] = useState(null);
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [current, setCurrent] = useState(null);
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);

  useEffect(() => { setAudioModeAsync({ playsInSilentMode: true }).catch(() => {}); }, []);
  useHardwareBack(() => {
    if (collection) { setCollection(null); setTracks([]); return true; }
    return false;
  });

  const openCollection = useCallback(async (col) => {
    setCollection(col); setTracks([]); setLoading(true); setError(null);
    try {
      const res = await fetch(`https://archive.org/metadata/${col.id}`);
      if (!res.ok) throw new Error('http');
      const json = await res.json();
      const files = (json.files || [])
        .filter((f) => f.name.toLowerCase().endsWith('.mp3'))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (!files.length) throw new Error('empty');
      setTracks(files);
    } catch (e) {
      setError('تعذّر تحميل الدروس. تحقّق من الاتصال ثم أعد المحاولة.');
    } finally { setLoading(false); }
  }, []);

  const playTrack = useCallback((file) => {
    const url = `https://archive.org/download/${collection.id}/${encodeURIComponent(file.name)}`;
    if (current === file.name) {
      if (status?.playing) player.pause(); else player.play();
      return;
    }
    setCurrent(file.name);
    player.replace({ uri: url });
    player.play();
  }, [collection, current, player, status]);

  if (!collection) {
    return (
      <View style={styles.root}>
        <View style={styles.headerWrap}>
          <ScreenHeader icon="mci:headphones" gradient={G.violet} title="المحاضرات الصوتية"
            subtitle="دروس مالكية وعلماء المغرب • تشتغل داخل التطبيق" />
        </View>
        <FlatList
          data={COLLECTIONS}
          keyExtractor={(c) => c.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          renderItem={({ item, index }) => (
            <Pressable onPress={() => openCollection(item)} accessibilityRole="button" accessibilityLabel={item.title}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
              <LinearGradient colors={JEWELS[index % JEWELS.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.medallion}>
                <Icon name="mci:headphones" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.cardMain}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardDesc}>{item.author} • {item.section}</Text>
              </View>
              <Icon name="ion:chevron-back" size={18} color={C.faint} />
            </Pressable>
          )}
          ListFooterComponent={<Text style={styles.note}>المصدر: أرشيف الإنترنت، دروس مختارة على التوجه المغربي.</Text>}
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.headerWrap}>
        <ScreenHeader icon="mci:headphones" gradient={G.violet} title={collection.title}
          subtitle={`${collection.author} • ${num(tracks.length)} درساً`} onBack={() => { setCollection(null); setTracks([]); }} />
      </View>
      {loading ? <LoadingState message="جارٍ تحميل الدروس…" />
        : error ? <ErrorState message={error} onRetry={() => openCollection(collection)} />
        : (
          <FlatList
            data={tracks}
            keyExtractor={(f) => f.name}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={<EmptyState icon="ion:headset-outline" title="لا دروس" message="لا دروس صوتية في هذه السلسلة." />}
            renderItem={({ item, index }) => {
              const active = current === item.name;
              return (
                <Pressable onPress={() => playTrack(item)} accessibilityRole="button" accessibilityLabel={`الدرس ${index + 1}`}
                  style={({ pressed }) => [styles.card, active && styles.cardActive, pressed && styles.pressed]}>
                  <View style={[styles.playBtn, active && styles.playBtnActive]}>
                    <Icon name={active && status?.playing ? 'ion:pause' : 'ion:play'} size={20} color={active ? '#1c1206' : C.goldLight} />
                  </View>
                  <View style={styles.cardMain}>
                    <Text style={styles.cardTitle}>الدرس {num(index + 1)}</Text>
                    <Text style={styles.cardDesc} numberOfLines={1}>{item.name.replace(/\.mp3$/i, '')}</Text>
                  </View>
                  {active && status?.isBuffering ? <ActivityIndicator color={C.gold} /> : null}
                </Pressable>
              );
            }}
          />
        )}
    </View>
  );
}

export default function MediaScreen({ type }) {
  if (type === 'audios') return <AudioLessons />;
  const cfg = SOURCES[type] || SOURCES.audios;
  return (
    <View style={styles.root}>
      <View style={styles.headerWrap}>
        <ScreenHeader icon={cfg.icon} gradient={cfg.gradient} title={cfg.title}
          subtitle={`${num(cfg.items.length)} مصادر مغربية رسمية على التوجه المغربي • تفتح خارج التطبيق`} />
      </View>
      <FlatList
        data={cfg.items}
        keyExtractor={(item) => item.name + item.url}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) => (
          <Pressable onPress={() => Linking.openURL(item.url).catch(() => {})}
            accessibilityRole="button" accessibilityLabel={item.name}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
            <LinearGradient colors={JEWELS[index % JEWELS.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.medallion}>
              <Icon name={cfg.icon} size={24} color="#fff" />
            </LinearGradient>
            <View style={styles.cardMain}>
              <Text style={styles.cardTitle}>{item.name}</Text>
              <Text style={styles.cardDesc}>{item.desc}</Text>
            </View>
            <Icon name="ion:open-outline" size={19} color={C.goldLight} />
          </Pressable>
        )}
        ListFooterComponent={
          <Text style={styles.note}>
            هذه المصادر مغربية رسمية على ثوابت المملكة: المذهب المالكي والعقيدة الأشعرية والتصوف السني.
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.75 },
  headerWrap: { paddingHorizontal: 18, paddingTop: 16 },
  listContent: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 44, gap: 10 },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, paddingVertical: 15, paddingHorizontal: 15,
  },
  medallion: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  cardMain: { flex: 1 },
  cardTitle: { color: C.cream, fontFamily: F.cairoBold, fontSize: 16, lineHeight: 25, textAlign: 'right', writingDirection: 'rtl' },
  cardDesc: { color: C.muted, fontFamily: F.cairo, fontSize: 13.5, lineHeight: 22, textAlign: 'right', writingDirection: 'rtl', marginTop: 2 },
  cardActive: { borderColor: C.borderSoft, backgroundColor: C.surface2 },
  playBtn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.borderSoft, backgroundColor: C.surface },
  playBtnActive: { backgroundColor: C.gold, borderColor: C.gold },
  note: { color: C.muted, fontFamily: F.cairo, fontSize: 13.5, lineHeight: 23, textAlign: 'center', writingDirection: 'rtl', paddingTop: 16, paddingHorizontal: 10 },
});
