import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  useWindowDimensions,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import surahs from '../data/surahs.json';
import recitersData from '../data/reciters.json';
import { C, F, G, R, shadow, shadowSoft } from '../theme';
import { num } from '../utils/numbers';
import {
  Icon,
  IconButton,
  IconMedallion,
  ScreenHeader,
  SearchBar,
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/ui';

// ---------------------------------------------------------------------------
// قسم القرآن: قراءة (مصحف بملء الشاشة، تقليب باليد فقط) + استماع (كل القراء)
// الأرقام عادية دائماً (0123) عبر num().
// ---------------------------------------------------------------------------

const TOTAL_PAGES = 604;
const PAGE_KEY = 'quran:lastPage';
const FONT_KEY = 'quran:fontSize';
const BOOKMARKS_KEY = 'quran:bookmarks';
const LAST_LISTEN_KEY = 'quran:lastListen';

const RECITERS = recitersData.reciters || [];

const SURAH_START_PAGES = [
  1, 2, 50, 77, 106, 128, 151, 177, 187, 208, 221, 235, 249, 255, 262, 267,
  282, 293, 305, 312, 322, 331, 342, 350, 359, 367, 377, 385, 396, 404, 411,
  415, 418, 428, 434, 440, 446, 453, 458, 467, 477, 483, 489, 496, 499, 502,
  507, 511, 515, 518, 520, 523, 526, 528, 531, 534, 537, 542, 545, 549, 551,
  553, 554, 556, 558, 560, 562, 564, 566, 568, 570, 572, 574, 575, 577, 578,
  580, 582, 583, 585, 586, 587, 587, 589, 590, 591, 591, 592, 593, 594, 595,
  595, 596, 597, 597, 598, 598, 599, 599, 600, 600, 601, 601, 602, 602, 603,
  603, 603, 604, 604, 604, 604, 604, 604,
];

const BISMILLAH = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
const SPEEDS = [1, 1.25, 1.5, 0.75];

function normalizeAr(s) {
  return String(s || '')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim()
    .toLowerCase();
}

function formatTime(sec) {
  if (!sec || !isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${num(m)}:${num(String(s).padStart(2, '0'))}`;
}

function stripBismillah(text) {
  const words = String(text || '').trim().split(/\s+/);
  if (words.length > 4 && normalizeAr(words[0]) === 'بسم') return words.slice(4).join(' ');
  return text;
}

const clampPage = (n) => Math.min(TOTAL_PAGES, Math.max(1, Math.round(n) || 1));
const surahByNumber = (n) => surahs.find((s) => s.number === n);
const reciterSuras = (r) => String(r?.suras || '').split(',').map(Number).filter(Boolean);
const audioUrl = (reciter, surahNumber) =>
  `${String(reciter.Server || '').replace(/^http:/, 'https:')}/${String(surahNumber).padStart(3, '0')}.mp3`;

export default function QuranScreen() {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const [tab, setTab] = useState('read'); // 'read' | 'listen'
  const [query, setQuery] = useState('');
  const [reciterQuery, setReciterQuery] = useState('');
  const [selectedReciter, setSelectedReciter] = useState(null);
  const [surahQuery, setSurahQuery] = useState('');

  // Reader
  const [readerOpen, setReaderOpen] = useState(false);
  const [overlay, setOverlay] = useState(true);
  const [page, setPage] = useState(1);
  const [continuePage, setContinuePage] = useState(null);
  const [bookmarks, setBookmarks] = useState([]);
  const [ayahs, setAyahs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fontSize, setFontSize] = useState(26);
  const [jumpText, setJumpText] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedAyah, setSelectedAyah] = useState(null);
  const [tafsir, setTafsir] = useState({ loading: false, text: '', error: '' });
  const dragX = useRef(new Animated.Value(0)).current;
  const animatingRef = useRef(false);
  const ayahPressRef = useRef(0);
  const tapRef = useRef(null);

  // Audio
  const [currentAudio, setCurrentAudio] = useState(null); // { reciter, surah }
  const [lastListen, setLastListen] = useState(null);
  const [audioError, setAudioError] = useState(null);
  const [repeat, setRepeat] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [trackWidth, setTrackWidth] = useState(0);

  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const isPlaying = !!status?.playing;

  const cacheRef = useRef(new Map());
  const restoredRef = useRef(false);
  const touchRef = useRef(null);
  const finishedRef = useRef(false);

  // ---- restore -------------------------------------------------------------
  useEffect(() => {
    (async () => {
      try {
        const [savedPage, savedFont, savedMarks, savedListen] = await Promise.all([
          AsyncStorage.getItem(PAGE_KEY),
          AsyncStorage.getItem(FONT_KEY),
          AsyncStorage.getItem(BOOKMARKS_KEY),
          AsyncStorage.getItem(LAST_LISTEN_KEY),
        ]);
        const p = parseInt(savedPage, 10);
        if (p >= 1 && p <= TOTAL_PAGES) {
          setPage(p);
          if (p > 1) setContinuePage(p);
        }
        const f = parseInt(savedFont, 10);
        if (f >= 18 && f <= 42) setFontSize(f);
        const marks = JSON.parse(savedMarks || '[]');
        if (Array.isArray(marks)) setBookmarks(marks.filter((m) => m >= 1 && m <= TOTAL_PAGES));
        const ll = JSON.parse(savedListen || 'null');
        if (ll?.reciterId && ll?.surah) setLastListen(ll);
      } catch (e) {} finally {
        restoredRef.current = true;
      }
    })();
  }, []);

  useEffect(() => {
    if (!restoredRef.current) return;
    AsyncStorage.setItem(PAGE_KEY, String(page)).catch(() => {});
    if (page > 1) setContinuePage(page);
  }, [page]);

  useEffect(() => {
    if (!restoredRef.current) return;
    AsyncStorage.setItem(FONT_KEY, String(fontSize)).catch(() => {});
  }, [fontSize]);

  useEffect(() => {
    if (!restoredRef.current) return;
    AsyncStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks)).catch(() => {});
  }, [bookmarks]);

  useEffect(() => () => { try { player.pause(); } catch (e) {} }, []); // eslint-disable-line

  // ---- page fetching ---------------------------------------------------------
  const fetchPage = useCallback(async (n) => {
    const cached = cacheRef.current.get(n);
    if (cached) return cached;
    const res = await fetch(`https://api.alquran.cloud/v1/page/${n}/quran-uthmani`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const list = json?.data?.ayahs;
    if (!Array.isArray(list) || list.length === 0) throw new Error('empty page');
    cacheRef.current.set(n, list);
    return list;
  }, []);

  useEffect(() => {
    if (!readerOpen) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchPage(page)
      .then((list) => {
        if (cancelled) return;
        setAyahs(list);
        setLoading(false);
        if (page < TOTAL_PAGES) fetchPage(page + 1).catch(() => {});
        if (page > 1) fetchPage(page - 1).catch(() => {});
      })
      .catch(() => {
        if (cancelled) return;
        setAyahs([]);
        setLoading(false);
        setError('تعذّر تحميل الصفحة. تحقّق من الاتصال بالإنترنت ثم حاول مجدداً.');
      });
    return () => { cancelled = true; };
  }, [readerOpen, page, fetchPage, reloadKey]);

  const openReader = useCallback((n) => {
    setPage(clampPage(n));
    setOverlay(true);
    setReaderOpen(true);
  }, []);

  const toggleBookmark = useCallback((p) => {
    setBookmarks((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p].sort((a, b) => a - b)
    );
  }, []);

  // ---- audio -----------------------------------------------------------------
  const playSurah = useCallback(async (reciter, surah) => {
    try {
      setAudioError(null);
      try { await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }); } catch (e) {}
      finishedRef.current = false;
      setCurrentAudio({ reciter, surah });
      const ll = { reciterId: reciter.id, reciterName: reciter.name, surah: surah.number, surahName: surah.name };
      setLastListen(ll);
      AsyncStorage.setItem(LAST_LISTEN_KEY, JSON.stringify(ll)).catch(() => {});
      player.replace({ uri: audioUrl(reciter, surah.number) });
      try { player.setPlaybackRate(SPEEDS[speedIdx]); } catch (e) {}
      player.play();
    } catch (e) {
      setAudioError('تعذّر تشغيل التلاوة. تحقّق من الاتصال بالإنترنت.');
    }
  }, [player, speedIdx]);

  const togglePlay = useCallback(async () => {
    if (!currentAudio) return;
    if (isPlaying) player.pause();
    else {
      if (status?.didJustFinish) await player.seekTo(0).catch(() => {});
      finishedRef.current = false;
      player.play();
    }
  }, [currentAudio, isPlaying, player, status?.didJustFinish]);

  const stepSurah = useCallback((dir) => {
    if (!currentAudio) return;
    const list = reciterSuras(currentAudio.reciter);
    const idx = list.indexOf(currentAudio.surah.number);
    const next = list[idx + dir];
    if (next) playSurah(currentAudio.reciter, surahByNumber(next));
  }, [currentAudio, playSurah]);

  // Auto-advance / repeat when a surah finishes.
  useEffect(() => {
    if (!status?.didJustFinish || finishedRef.current || !currentAudio) return;
    finishedRef.current = true;
    if (repeat) {
      player.seekTo(0).then(() => { finishedRef.current = false; player.play(); }).catch(() => {});
    } else {
      stepSurah(1);
    }
  }, [status?.didJustFinish, repeat, currentAudio, player, stepSurah]);

  const cycleSpeed = useCallback(() => {
    const next = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(next);
    try { player.setPlaybackRate(SPEEDS[next]); } catch (e) { try { player.playbackRate = SPEEDS[next]; } catch (e2) {} }
  }, [speedIdx, player]);

  const stopAudio = useCallback(() => {
    try { player.pause(); player.seekTo(0).catch(() => {}); } catch (e) {}
    setCurrentAudio(null);
  }, [player]);

  // ---- filters -----------------------------------------------------------------
  const filteredSurahs = useMemo(() => {
    const q = normalizeAr(query);
    if (!q) return surahs;
    return surahs.filter((s) => {
      const name = normalizeAr(s.name).replace(/^سوره\s*/, '');
      return name.includes(q.replace(/^سوره\s*/, '')) ||
        String(s.englishName || '').toLowerCase().includes(q) ||
        String(s.number) === query.trim();
    });
  }, [query]);

  const filteredReciters = useMemo(() => {
    const q = normalizeAr(reciterQuery);
    if (!q) return RECITERS;
    return RECITERS.filter((r) =>
      normalizeAr(r.name).includes(q) || normalizeAr(r.rewaya).includes(q));
  }, [reciterQuery]);

  const reciterSurahList = useMemo(() => {
    if (!selectedReciter) return [];
    const available = reciterSuras(selectedReciter);
    const q = normalizeAr(surahQuery);
    return available
      .map(surahByNumber)
      .filter(Boolean)
      .filter((s) => !q || normalizeAr(s.name).replace(/^سوره\s*/, '').includes(q.replace(/^سوره\s*/, '')) || String(s.number) === surahQuery.trim());
  }, [selectedReciter, surahQuery]);

  const blocks = useMemo(() => {
    const out = [];
    let current = null;
    for (const a of ayahs) {
      if (a.numberInSurah === 1 || !current) {
        current = { surah: a.surah, header: a.numberInSurah === 1, ayahs: [] };
        out.push(current);
      }
      current.ayahs.push(a);
    }
    return out;
  }, [ayahs]);

  const pageMeta = ayahs[0] ? { surahName: ayahs[0].surah?.name, juz: ayahs[0].juz } : null;
  const isBookmarked = bookmarks.includes(page);

  // خط يتكيّف تلقائياً حتى تبان الصفحة كاملة بلا تمرير
  const fitFont = useMemo(() => {
    const chars = ayahs.reduce((n, a) => n + String(a.text || '').length + 6, 0);
    const headers = blocks.filter((b) => b.header).length;
    const availH = winH - insets.top - insets.bottom - 96 - headers * 92;
    const availW = winW - 56;
    const maxF = Math.max(fontSize, 34);
    for (let f = maxF; f >= 15; f -= 0.5) {
      const perLine = Math.max(18, availW / (f * 0.4));
      const lines = Math.ceil(chars / perLine);
      if (lines * f * 1.85 <= availH) return f;
    }
    return 15;
  }, [ayahs, blocks, fontSize, winW, winH, insets.top, insets.bottom]);

  const openTafsir = useCallback(async (a) => {
    setSelectedAyah(a);
    setTafsir({ loading: true, text: '', error: '' });
    try {
      const res = await fetch(
        `https://quranenc.com/api/v1/translation/aya/arabic_moyassar/${a.surah.number}/${a.numberInSurah}`
      );
      if (!res.ok) throw new Error('tafsir');
      const json = await res.json();
      const text = json?.result?.translation || json?.result?.text || '';
      if (!text) throw new Error('empty');
      setTafsir({ loading: false, text, error: '' });
    } catch (e) {
      setTafsir({ loading: false, text: '', error: 'تعذّر جلب التفسير الآن، تحقق من الاتصال وحاول مجدداً.' });
    }
  }, []);

  // تقليب سلس يتبع الإصبع: يميناً التالية ويساراً السابقة
  const turnPage = useCallback(
    (dir) => {
      if (animatingRef.current) return;
      animatingRef.current = true;
      Animated.timing(dragX, {
        toValue: dir > 0 ? winW : -winW,
        duration: 190,
        useNativeDriver: true,
      }).start(() => {
        setPage((p) => clampPage(p + dir));
        setSelectedAyah(null);
        dragX.setValue(dir > 0 ? -winW * 0.35 : winW * 0.35);
        Animated.timing(dragX, { toValue: 0, duration: 210, useNativeDriver: true }).start(() => {
          animatingRef.current = false;
        });
      });
    },
    [dragX, winW]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3,
        onPanResponderMove: (_, g) => {
          if (!animatingRef.current) dragX.setValue(g.dx * 0.92);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx > 64 || g.vx > 0.55) turnPage(1);
          else if (g.dx < -64 || g.vx < -0.55) turnPage(-1);
          else
            Animated.spring(dragX, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
        },
        onPanResponderTerminate: () =>
          Animated.spring(dragX, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [dragX, turnPage]
  );

  const submitJump = () => {
    const n = parseInt(num(jumpText), 10);
    if (n >= 1 && n <= TOTAL_PAGES) {
      setJumpText('');
      setPage(n);
    }
  };

  // -------------------------------------------------------------------------
  // Player bar
  // -------------------------------------------------------------------------
  function renderPlayer() {
    if (!currentAudio) return null;
    const duration = status?.duration || 0;
    const position = status?.currentTime || 0;
    const ratio = duration > 0 ? Math.min(1, position / duration) : 0;
    return (
      <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.player}>
        <View style={styles.playerInfo}>
          <Text style={styles.playerName} numberOfLines={1}>
            {currentAudio.surah.name}
          </Text>
          <Text style={styles.playerReciter} numberOfLines={1}>
            بصوت {currentAudio.reciter.name} • {currentAudio.reciter.rewaya}
          </Text>
        </View>
        <Pressable
          style={styles.track}
          onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
          onPress={(e) => {
            if (!trackWidth || !duration) return;
            const r = Math.min(1, Math.max(0, e.nativeEvent.locationX / trackWidth));
            player.seekTo((1 - r) * duration).catch(() => {}); // RTL track
          }}
          accessibilityRole="adjustable"
          accessibilityLabel="شريط تقدم التلاوة"
        >
          <LinearGradient
            colors={G.gold}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 0 }}
            style={[styles.trackFill, { width: `${ratio * 100}%` }]}
          />
        </Pressable>
        <View style={styles.playerTimes}>
          <Text style={styles.playerTime}>{status?.isLoaded ? formatTime(position) : 'جارٍ التحميل…'}</Text>
          <Text style={styles.playerTime}>{formatTime(duration)}</Text>
        </View>
        <View style={styles.playerControls}>
          <IconButton icon="ion:repeat" onPress={() => setRepeat((r) => !r)} label="تكرار السورة" size={40} iconSize={19} color={repeat ? C.goldLight : C.muted} active={repeat} />
          <IconButton icon="ion:play-skip-forward" onPress={() => stepSurah(-1)} label="السورة السابقة" size={42} iconSize={20} color={C.cream} />
          <Pressable
            style={({ pressed }) => [pressed && styles.pressed]}
            onPress={togglePlay}
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
          >
            <LinearGradient colors={G.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.playBtn}>
              <Icon name={isPlaying ? 'ion:pause' : 'ion:play'} size={26} color="#fff" />
            </LinearGradient>
          </Pressable>
          <IconButton icon="ion:play-skip-back" onPress={() => stepSurah(1)} label="السورة التالية" size={42} iconSize={20} color={C.cream} />
          <Pressable
            style={({ pressed }) => [styles.speedBtn, pressed && styles.pressed]}
            onPress={cycleSpeed}
            accessibilityRole="button"
            accessibilityLabel="سرعة التشغيل"
          >
            <Text style={styles.speedText}>{num(SPEEDS[speedIdx])}×</Text>
          </Pressable>
          <IconButton icon="ion:stop" onPress={stopAudio} label="إيقاف التلاوة" size={40} iconSize={18} color={C.muted} />
        </View>
      </LinearGradient>
    );
  }

  // -------------------------------------------------------------------------
  // Rows — meta line has its own space; ONE round action button, no overlap.
  // -------------------------------------------------------------------------
  const renderSurahRow = ({ item }) => (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={() => openReader(SURAH_START_PAGES[item.number - 1] || 1)}
      accessibilityRole="button"
      accessibilityLabel={`قراءة ${item.name} في المصحف`}
    >
      <LinearGradient colors={G.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.numBadge}>
        <Text style={styles.numBadgeText}>{num(item.number)}</Text>
      </LinearGradient>
      <View style={styles.rowInfo}>
        <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
        <View style={styles.metaRow}>
          <Badge
            icon={item.revelationType === 'Meccan' ? 'mci:mosque-outline' : 'ion:location-outline'}
            label={item.revelationType === 'Meccan' ? 'مكية' : 'مدنية'}
            color={item.revelationType === 'Meccan' ? C.goldLight : '#38bdf8'}
          />
          <Text style={styles.metaText}>{num(item.numberOfAyahs)} آية</Text>
          <Text style={styles.metaDot}>•</Text>
          <Text style={styles.metaText}>صفحة {num(SURAH_START_PAGES[item.number - 1] || 1)}</Text>
        </View>
      </View>
      <View style={styles.roundAction}>
        <Icon name="mci:book-open-page-variant" size={20} color={C.goldLight} />
      </View>
    </Pressable>
  );

  const renderReciterRow = ({ item }) => (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={() => { setSelectedReciter(item); setSurahQuery(''); }}
      accessibilityRole="button"
      accessibilityLabel={`سور بصوت ${item.name}`}
    >
      <IconMedallion icon="ion:mic" gradient={G.emerald} size={48} iconSize={22} />
      <View style={styles.rowInfo}>
        <Text style={styles.reciterName} numberOfLines={1}>{item.name}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.metaText} numberOfLines={1}>{item.rewaya}</Text>
          <Text style={styles.metaDot}>•</Text>
          <Text style={styles.metaText}>{num(reciterSuras(item).length)} سورة</Text>
        </View>
      </View>
      <Icon name="ion:chevron-back" size={19} color={C.faint} />
    </Pressable>
  );

  const renderListenSurahRow = ({ item }) => {
    const isCurrent =
      currentAudio?.surah.number === item.number && currentAudio?.reciter.id === selectedReciter?.id;
    return (
      <Pressable
        style={({ pressed }) => [styles.row, isCurrent && styles.rowActive, pressed && styles.pressed]}
        onPress={() => (isCurrent ? togglePlay() : playSurah(selectedReciter, item))}
        accessibilityRole="button"
        accessibilityLabel={`${isCurrent && isPlaying ? 'إيقاف' : 'استماع إلى'} ${item.name}`}
      >
        <LinearGradient
          colors={isCurrent ? G.emerald : G.gold}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.numBadge}
        >
          <Text style={styles.numBadgeText}>{num(item.number)}</Text>
        </LinearGradient>
        <View style={styles.rowInfo}>
          <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
          <View style={styles.metaRow}>
            <Badge
              icon={item.revelationType === 'Meccan' ? 'mci:mosque-outline' : 'ion:location-outline'}
              label={item.revelationType === 'Meccan' ? 'مكية' : 'مدنية'}
              color={item.revelationType === 'Meccan' ? C.goldLight : '#38bdf8'}
            />
            <Text style={styles.metaText}>{num(item.numberOfAyahs)} آية</Text>
          </View>
        </View>
        <View style={[styles.roundAction, isCurrent && styles.roundActionActive]}>
          <Icon name={isCurrent && isPlaying ? 'ion:pause' : 'ion:play'} size={20} color={isCurrent ? '#fff' : C.goldLight} />
        </View>
      </Pressable>
    );
  };

  // -------------------------------------------------------------------------
  // Full-screen mushaf reader (Modal covers the tab bar; swipe only)
  // -------------------------------------------------------------------------
  function renderReader() {
    return (
      <Modal visible={readerOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setReaderOpen(false)}>
        <StatusBar hidden={!overlay} style="dark" />
        <View
          style={styles.readerRoot}
          {...panResponder.panHandlers}
          onTouchStart={(e) => {
            tapRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, time: Date.now() };
          }}
          onTouchEnd={(e) => {
            const t = tapRef.current;
            tapRef.current = null;
            if (!t) return;
            const dx = Math.abs(e.nativeEvent.pageX - t.x);
            const dy = Math.abs(e.nativeEvent.pageY - t.y);
            if (
              dx < 12 &&
              dy < 12 &&
              Date.now() - t.time < 350 &&
              Date.now() - ayahPressRef.current > 450 &&
              !selectedAyah
            ) {
              setOverlay((o) => !o);
            }
          }}
        >
          {loading && ayahs.length === 0 ? (
            <View style={styles.readerState}>
              <LoadingState message="جارٍ تحميل الصفحة…" />
            </View>
          ) : error ? (
            <View style={styles.readerState}>
              <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
              <Pressable style={styles.closeBtn} onPress={() => setReaderOpen(false)} accessibilityRole="button" accessibilityLabel="إغلاق المصحف">
                <Text style={styles.closeBtnText}>إغلاق</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.paperOuter}>
              <View style={styles.paperInner}>
                <Animated.View
                  style={[
                    styles.paper,
                    styles.paperContent,
                    {
                      paddingTop: insets.top + 14,
                      paddingBottom: insets.bottom + 18,
                      transform: [{ translateX: dragX }],
                    },
                  ]}
                >
                  {blocks.map((block, bi) => {
                    const info = surahByNumber(block.surah?.number);
                    return (
                      <View key={`${block.surah?.number}-${bi}`}>
                        {block.header && (
                          <LinearGradient colors={['#f7ead0', '#ecd9a8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.surahHeader}>
                            <View style={styles.surahHeaderRow}>
                              <Icon name="mci:book-open-variant" size={22} color={C.goldDeep} />
                              <Text style={styles.surahHeaderName}>{block.surah?.name}</Text>
                              <Icon name="mci:star-four-points" size={18} color={C.goldDeep} />
                            </View>
                            {info && (
                              <Text style={styles.surahHeaderMeta}>
                                {info.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} • آياتها {num(info.numberOfAyahs)}
                              </Text>
                            )}
                          </LinearGradient>
                        )}
                        {block.header && block.surah?.number !== 1 && block.surah?.number !== 9 && (
                          <Text style={[styles.bismillah, { fontSize: fitFont + 2 }]}>{BISMILLAH}</Text>
                        )}
                        <Text style={[styles.ayahText, { fontSize: fitFont, lineHeight: Math.round(fitFont * 1.85) }]}>
                          {block.ayahs.map((a) => {
                            const text =
                              a.numberInSurah === 1 && a.surah?.number !== 1 && a.surah?.number !== 9
                                ? stripBismillah(a.text)
                                : a.text;
                            const selected =
                              selectedAyah?.number === a.number;
                            return (
                              <Text
                                key={a.number}
                                onPress={() => { ayahPressRef.current = Date.now(); openTafsir(a); }}
                                style={selected ? styles.ayahSelected : undefined}
                                suppressHighlighting
                              >
                                {text} <Text style={styles.ayahMark}>۝{num(a.numberInSurah)}</Text>{' '}
                              </Text>
                            );
                          })}
                        </Text>
                      </View>
                    );
                  })}
                  <View style={styles.pageFooter}>
                    <Icon name="mci:star-four-points" size={14} color={C.goldDeep} />
                    <Text style={styles.pageFooterText}>{num(page)}</Text>
                    <Icon name="mci:star-four-points" size={14} color={C.goldDeep} />
                  </View>
                </Animated.View>
                {loading && ayahs.length > 0 && (
                  <ActivityIndicator style={[styles.loadingOverlay, { top: insets.top + 10 }]} color={C.goldDeep} />
                )}
                {isBookmarked && (
                  <View style={[styles.bookmarkRibbon, { top: insets.top }]}>
                    <Icon name="ion:bookmark" size={26} color={C.gold} />
                  </View>
                )}
              </View>
            </View>
          )}

          {overlay && !error && (
            <>
              <View style={[styles.overlayTop, { paddingTop: insets.top + 8 }]}>
                <IconButton icon="ion:close" onPress={() => setReaderOpen(false)} label="إغلاق المصحف" size={42} iconSize={21} color={C.cream} />
                <View style={styles.overlayTitleWrap}>
                  <Text style={styles.overlayTitle} numberOfLines={1}>{pageMeta?.surahName || 'المصحف'}</Text>
                  <Text style={styles.overlaySub}>
                    الصفحة {num(page)} من {num(TOTAL_PAGES)}{pageMeta?.juz ? ` • الجزء ${num(pageMeta.juz)}` : ''}
                  </Text>
                </View>
                <IconButton icon="ion:eye-off-outline" onPress={() => setOverlay(false)} label="إخفاء الأدوات" size={42} iconSize={20} color={C.cream} />
                <IconButton
                  icon={isBookmarked ? 'ion:bookmark' : 'ion:bookmark-outline'}
                  onPress={() => toggleBookmark(page)}
                  label={isBookmarked ? 'إزالة علامة هذه الصفحة' : 'وضع علامة في هذه الصفحة'}
                  size={42}
                  iconSize={20}
                  color={C.goldLight}
                  active={isBookmarked}
                />
              </View>

              <View style={[styles.overlayBottom, { paddingBottom: insets.bottom + 10 }]}>
                <View style={styles.overlayRow}>
                  <View style={styles.fontBtns}>
                    <Pressable style={({ pressed }) => [styles.fontBtn, pressed && styles.pressed]} onPress={() => setFontSize((f) => Math.min(42, f + 2))} accessibilityRole="button" accessibilityLabel="تكبير الخط">
                      <Text style={styles.fontBtnText}>أ+</Text>
                    </Pressable>
                    <Pressable style={({ pressed }) => [styles.fontBtn, pressed && styles.pressed]} onPress={() => setFontSize((f) => Math.max(18, f - 2))} accessibilityRole="button" accessibilityLabel="تصغير الخط">
                      <Text style={styles.fontBtnText}>أ−</Text>
                    </Pressable>
                  </View>
                  <View style={styles.jumpWrap}>
                    <Icon name="ion:bookmark-outline" size={16} color={C.faint} />
                    <TextInput
                      style={styles.jumpInput}
                      value={jumpText}
                      onChangeText={setJumpText}
                      onSubmitEditing={submitJump}
                      keyboardType="number-pad"
                      placeholder={num(page)}
                      placeholderTextColor={C.muted}
                      returnKeyType="go"
                      accessibilityLabel="رقم الصفحة"
                    />
                    <Pressable style={({ pressed }) => [styles.jumpBtn, pressed && styles.pressed]} onPress={submitJump} accessibilityRole="button" accessibilityLabel="الذهاب إلى الصفحة">
                      <Text style={styles.jumpBtnText}>اذهب</Text>
                    </Pressable>
                  </View>
                </View>
                {bookmarks.length > 0 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.marksRow}>
                    <Text style={styles.marksLabel}>علاماتي:</Text>
                    {bookmarks.map((p) => (
                      <Pressable
                        key={p}
                        style={({ pressed }) => [styles.markChip, p === page && styles.markChipActive, pressed && styles.pressed]}
                        onPress={() => setPage(p)}
                        onLongPress={() => toggleBookmark(p)}
                        accessibilityRole="button"
                        accessibilityLabel={`الذهاب إلى علامة الصفحة ${num(p)}، ضغطة طويلة للحذف`}
                      >
                        <Icon name="ion:bookmark" size={13} color={p === page ? C.ink : C.goldLight} />
                        <Text style={[styles.markChipText, p === page && styles.markChipTextActive]}>{num(p)}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
                <View style={styles.swipeHintRow}>
                  <Icon name="ion:hand-left" size={14} color={C.faint} />
                  <Text style={styles.swipeHint}>اسحب للتقليب • اضغط الشاشة لإخفاء الإطار وإظهاره • اضغط آية لتفسيرها</Text>
                </View>
              </View>
            </>
          )}

          {!overlay && !error && (
            <Pressable
              style={[styles.showToolsBtn, { top: insets.top + 10 }]}
              onPress={() => setOverlay(true)}
              accessibilityRole="button"
              accessibilityLabel="إظهار أدوات المصحف"
            >
              <Icon name="ion:options-outline" size={20} color={C.goldLight} />
            </Pressable>
          )}

          {selectedAyah && (
            <View style={[styles.tafsirSheet, { paddingBottom: insets.bottom + 16 }]}>
              <View style={styles.tafsirHead}>
                <Icon name="mci:book-open-variant" size={20} color={C.goldLight} />
                <Text style={styles.tafsirTitle} numberOfLines={1}>
                  تفسير {selectedAyah.surah?.name} - الآية {num(selectedAyah.numberInSurah)}
                </Text>
                <IconButton
                  icon="ion:close"
                  onPress={() => setSelectedAyah(null)}
                  label="إغلاق التفسير"
                  size={38}
                  iconSize={19}
                  color={C.cream}
                />
              </View>
              <Text style={styles.tafsirAyah} numberOfLines={3}>
                {selectedAyah.numberInSurah === 1 && selectedAyah.surah?.number !== 1 && selectedAyah.surah?.number !== 9
                  ? stripBismillah(selectedAyah.text)
                  : selectedAyah.text}
              </Text>
              <ScrollView style={styles.tafsirScroll} showsVerticalScrollIndicator={false}>
                {tafsir.loading ? (
                  <ActivityIndicator color={C.goldLight} style={{ marginVertical: 18 }} />
                ) : tafsir.error ? (
                  <Text style={styles.tafsirError}>{tafsir.error}</Text>
                ) : (
                  <Text style={styles.tafsirText}>{tafsir.text}</Text>
                )}
              </ScrollView>
              <Text style={styles.tafsirSource}>التفسير الميسّر - QuranEnc</Text>
            </View>
          )}
        </View>
      </Modal>
    );
  }

  // -------------------------------------------------------------------------
  // Main
  // -------------------------------------------------------------------------
  return (
    <View style={styles.root}>
      <ScreenHeader
        icon="mci:book-open-page-variant"
        gradient={G.gold}
        title="القرآن الكريم"
        subtitle={`${num(114)} سورة • مصحف ${num(TOTAL_PAGES)} صفحة • ${num(RECITERS.length)} قارئاً`}
        onBack={tab === 'listen' && selectedReciter ? () => setSelectedReciter(null) : undefined}
        right={
          continuePage ? (
            <IconButton icon="ion:bookmark" onPress={() => openReader(continuePage)} label="متابعة القراءة" color={C.goldLight} />
          ) : null
        }
      />

      <View style={styles.segmented}>
        {[
          { key: 'read', label: 'المصحف', icon: 'mci:book-open-page-variant' },
          { key: 'listen', label: 'الاستماع', icon: 'ion:headset' },
        ].map((t) => {
          const active = tab === t.key;
          return (
            <Pressable
              key={t.key}
              style={({ pressed }) => [styles.segment, active && styles.segmentActive, pressed && styles.pressed]}
              onPress={() => setTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t.label}
            >
              <Icon name={t.icon} size={19} color={active ? C.ink : C.goldLight} />
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {!!audioError && (
        <View style={styles.hintRow}>
          <Icon name="ion:alert-circle" size={17} color={C.danger} />
          <Text style={styles.audioError}>{audioError}</Text>
        </View>
      )}

      {tab === 'read' ? (
        <>
          {continuePage && (
            <Pressable style={({ pressed }) => [pressed && styles.pressed]} onPress={() => openReader(continuePage)} accessibilityRole="button" accessibilityLabel="متابعة القراءة">
              <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.continueCard}>
                <IconMedallion icon="ion:bookmark" gradient={G.gold} size={48} iconSize={22} />
                <View style={styles.continueText}>
                  <Text style={styles.continueTitle}>متابعة القراءة</Text>
                  <Text style={styles.continueSub}>توقّفت عند الصفحة {num(continuePage)} من {num(TOTAL_PAGES)} — اضغط للمتابعة</Text>
                </View>
                <Icon name="ion:chevron-back" size={20} color={C.goldLight} />
              </LinearGradient>
            </Pressable>
          )}
          {bookmarks.length > 0 && (
            <View style={styles.marksCard}>
              <View style={styles.marksHead}>
                <Icon name="ion:bookmark" size={17} color={C.goldLight} />
                <Text style={styles.marksTitle}>علاماتي في المصحف</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.marksRow}>
                {bookmarks.map((p) => (
                  <Pressable
                    key={p}
                    style={({ pressed }) => [styles.markChip, pressed && styles.pressed]}
                    onPress={() => openReader(p)}
                    onLongPress={() => toggleBookmark(p)}
                    accessibilityRole="button"
                    accessibilityLabel={`فتح علامة الصفحة ${num(p)}، ضغطة طويلة للحذف`}
                  >
                    <Icon name="ion:bookmark" size={13} color={C.goldLight} />
                    <Text style={styles.markChipText}>صفحة {num(p)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Text style={styles.marksHint}>ضغطة طويلة على أي علامة لحذفها</Text>
            </View>
          )}
          <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث عن سورة بالاسم أو الرقم…" style={styles.searchBar} />
          <FlatList
            data={filteredSurahs}
            keyExtractor={(s) => String(s.number)}
            renderItem={renderSurahRow}
            style={styles.list}
            contentContainerStyle={[styles.listContent, { paddingBottom: 24 + insets.bottom }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={<EmptyState icon="ion:search-outline" title="لا توجد نتائج" message="لا توجد سورة مطابقة لبحثك، جرّب اسماً أو رقماً آخر." />}
          />
        </>
      ) : !selectedReciter ? (
        <>
          {lastListen && (
            <Pressable
              style={({ pressed }) => [pressed && styles.pressed]}
              onPress={() => {
                const r = RECITERS.find((x) => x.id === lastListen.reciterId);
                const s = surahByNumber(lastListen.surah);
                if (r && s) { setSelectedReciter(r); playSurah(r, s); }
              }}
              accessibilityRole="button"
              accessibilityLabel="متابعة الاستماع"
            >
              <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.continueCard}>
                <IconMedallion icon="ion:headset" gradient={G.emerald} size={48} iconSize={22} />
                <View style={styles.continueText}>
                  <Text style={styles.continueTitle}>متابعة الاستماع</Text>
                  <Text style={styles.continueSub} numberOfLines={1}>{lastListen.surahName} بصوت {lastListen.reciterName}</Text>
                </View>
                <Icon name="ion:play" size={20} color={C.goldLight} />
              </LinearGradient>
            </Pressable>
          )}
          <SearchBar value={reciterQuery} onChangeText={setReciterQuery} placeholder={`ابحث في ${num(RECITERS.length)} قارئاً بالاسم أو الرواية…`} style={styles.searchBar} />
          <FlatList
            data={filteredReciters}
            keyExtractor={(r) => String(r.id)}
            renderItem={renderReciterRow}
            style={styles.list}
            contentContainerStyle={[styles.listContent, { paddingBottom: 24 + insets.bottom }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={<EmptyState icon="ion:search-outline" title="لا توجد نتائج" message="لا يوجد قارئ مطابق لبحثك." />}
          />
        </>
      ) : (
        <>
          <View style={styles.reciterHead}>
            <IconMedallion icon="ion:mic" gradient={G.emerald} size={50} iconSize={23} />
            <View style={styles.continueText}>
              <Text style={styles.reciterHeadName} numberOfLines={1}>{selectedReciter.name}</Text>
              <Text style={styles.continueSub}>{selectedReciter.rewaya} • {num(reciterSuras(selectedReciter).length)} سورة</Text>
            </View>
            <IconButton icon="ion:people" onPress={() => setSelectedReciter(null)} label="كل القراء" color={C.goldLight} />
          </View>
          <SearchBar value={surahQuery} onChangeText={setSurahQuery} placeholder="ابحث عن سورة…" style={styles.searchBar} />
          <FlatList
            data={reciterSurahList}
            keyExtractor={(s) => String(s.number)}
            renderItem={renderListenSurahRow}
            style={styles.list}
            contentContainerStyle={[styles.listContent, { paddingBottom: 24 + insets.bottom }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={<EmptyState icon="ion:search-outline" title="لا توجد نتائج" message="لا توجد سورة مطابقة لبحثك عند هذا القارئ." />}
          />
        </>
      )}

      {renderPlayer()}
      {renderReader()}
    </View>
  );
}

const rtl = { textAlign: 'right', writingDirection: 'rtl' };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingHorizontal: 16, paddingTop: 16 },
  pressed: { opacity: 0.8 },
  segmented: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.pill,
    padding: 4,
    marginBottom: 12,
    gap: 4,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: R.pill,
    paddingVertical: 11,
  },
  segmentActive: { backgroundColor: C.gold },
  segmentText: { fontFamily: F.cairoBold, fontSize: 15, color: C.goldLight },
  segmentTextActive: { color: C.ink },
  continueCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderWidth: 1, borderColor: C.borderSoft, borderRadius: R.lg,
    padding: 14, marginBottom: 12, ...shadowSoft,
  },
  continueText: { flex: 1, minWidth: 0 },
  continueTitle: { fontFamily: F.cairoBold, fontSize: 16, color: C.goldLight, ...rtl },
  continueSub: { fontFamily: F.cairo, fontSize: 13, color: C.muted, marginTop: 2, ...rtl },
  marksCard: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, padding: 12, marginBottom: 12,
  },
  marksHead: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 8 },
  marksTitle: { fontFamily: F.cairoBold, fontSize: 14, color: C.cream },
  marksHint: { fontFamily: F.cairo, fontSize: 11, color: C.faint, marginTop: 7, ...rtl },
  marksRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 2 },
  marksLabel: { fontFamily: F.cairoBold, fontSize: 12, color: C.muted },
  markChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: C.surface2, borderWidth: 1, borderColor: C.borderSoft,
    borderRadius: R.pill, paddingHorizontal: 11, paddingVertical: 7,
  },
  markChipActive: { backgroundColor: C.gold, borderColor: C.gold },
  markChipText: { fontFamily: F.cairoBold, fontSize: 13, color: C.goldLight },
  markChipTextActive: { color: C.ink },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10 },
  audioError: { flex: 1, fontFamily: F.cairo, fontSize: 13, color: '#f87171', ...rtl },
  searchBar: { marginBottom: 12 },
  list: { flex: 1 },
  listContent: { paddingBottom: 16 },
  reciterHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  reciterHeadName: { fontFamily: F.amiri, fontSize: 21, lineHeight: 30, color: C.cream, ...rtl },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, paddingVertical: 12, paddingHorizontal: 14,
    marginBottom: 8, ...shadowSoft,
  },
  rowActive: { borderColor: C.gold, backgroundColor: C.surface2 },
  numBadge: {
    width: 46, height: 54,
    borderTopLeftRadius: 23, borderTopRightRadius: 23,
    borderBottomLeftRadius: 10, borderBottomRightRadius: 10,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  numBadgeText: { fontFamily: F.cairoBold, fontSize: 15, color: '#fff' },
  rowInfo: { flex: 1, minWidth: 0 },
  rowName: { fontFamily: F.amiri, fontSize: 21, lineHeight: 32, color: C.cream, ...rtl },
  reciterName: { fontFamily: F.cairoBold, fontSize: 16, color: C.cream, ...rtl },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7, marginTop: 4 },
  metaText: { fontFamily: F.cairo, fontSize: 12.5, color: C.muted },
  metaDot: { fontFamily: F.cairo, fontSize: 12.5, color: C.faint },
  roundAction: {
    width: 44, height: 44, borderRadius: 22, flexShrink: 0,
    backgroundColor: C.surface2, borderWidth: 1, borderColor: C.borderSoft,
    alignItems: 'center', justifyContent: 'center',
  },
  roundActionActive: { backgroundColor: C.emerald, borderColor: C.emerald },

  // Player
  player: {
    borderWidth: 1, borderColor: C.borderSoft, borderRadius: R.lg,
    padding: 14, marginVertical: 10, ...shadow,
  },
  playerInfo: { alignItems: 'center' },
  playerName: { fontFamily: F.amiri, fontSize: 20, lineHeight: 30, color: C.cream, textAlign: 'center' },
  playerReciter: { fontFamily: F.cairo, fontSize: 12.5, color: C.muted, textAlign: 'center' },
  track: {
    height: 22, justifyContent: 'center', marginTop: 6, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 3,
  },
  trackFill: { height: 5, borderRadius: 3, alignSelf: 'flex-end', backgroundColor: C.gold },
  playerTimes: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  playerTime: { fontFamily: F.cairo, fontSize: 11.5, color: C.muted },
  playerControls: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 6,
  },
  playBtn: {
    width: 56, height: 56, borderRadius: 28,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  speedBtn: {
    minWidth: 44, height: 40, borderRadius: R.pill, paddingHorizontal: 8,
    backgroundColor: C.surface2, borderWidth: 1, borderColor: C.borderSoft,
    alignItems: 'center', justifyContent: 'center',
  },
  speedText: { fontFamily: F.cairoBold, fontSize: 13, color: C.goldLight },

  // Reader (full screen)
  readerRoot: { flex: 1, backgroundColor: C.paper2 },
  readerState: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: C.bg },
  closeBtn: {
    alignSelf: 'center', marginTop: 16, backgroundColor: C.gold,
    borderRadius: R.pill, paddingHorizontal: 26, paddingVertical: 12,
  },
  closeBtnText: { fontFamily: F.cairoBold, fontSize: 15, color: C.ink },
  paperOuter: { flex: 1, backgroundColor: C.paper2, padding: 6 },
  paperInner: {
    flex: 1, borderRadius: 10, borderWidth: 2, borderColor: C.gold,
    overflow: 'hidden', backgroundColor: C.paper,
  },
  paper: { flex: 1, backgroundColor: C.paper },
  paperContent: { paddingHorizontal: 20, flex: 1, justifyContent: 'space-between' },
  loadingOverlay: { position: 'absolute', left: 14 },
  bookmarkRibbon: { position: 'absolute', right: 16 },
  surahHeader: {
    borderWidth: 1.5, borderColor: C.gold, borderRadius: R.md,
    paddingVertical: 10, paddingHorizontal: 14, marginVertical: 12, alignItems: 'center',
  },
  surahHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  surahHeaderName: { fontFamily: F.amiri, fontSize: 27, lineHeight: 36, color: C.ink, textAlign: 'center' },
  surahHeaderMeta: { fontFamily: F.cairo, fontSize: 12, color: C.faint, marginTop: 2 },
  bismillah: { fontFamily: F.amiri, color: C.ink, textAlign: 'center', marginBottom: 10, writingDirection: 'rtl' },
  ayahText: { fontFamily: F.amiriRegular, color: C.ink, textAlign: 'justify', writingDirection: 'rtl' },
  ayahMark: { fontFamily: F.amiri, color: C.goldDeep },
  ayahSelected: { backgroundColor: 'rgba(245,158,11,0.32)' },
  showToolsBtn: {
    position: 'absolute', left: 14, width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(12,10,9,0.82)', borderWidth: 1, borderColor: C.borderSoft,
    alignItems: 'center', justifyContent: 'center',
  },
  tafsirSheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '62%',
    backgroundColor: 'rgba(18,15,13,0.97)', borderTopWidth: 1.5, borderTopColor: C.gold,
    borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 12,
  },
  tafsirHead: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  tafsirTitle: { flex: 1, fontFamily: F.cairoBold, fontSize: 16, color: C.cream, ...rtl },
  tafsirAyah: {
    fontFamily: F.amiri, fontSize: 19, lineHeight: 32, color: C.goldLight,
    textAlign: 'right', writingDirection: 'rtl', marginVertical: 8,
  },
  tafsirScroll: { flexShrink: 1 },
  tafsirText: {
    fontFamily: F.cairo, fontSize: 16, lineHeight: 29, color: C.cream,
    textAlign: 'right', writingDirection: 'rtl',
  },
  tafsirError: { fontFamily: F.cairo, fontSize: 14, color: '#fca5a5', textAlign: 'center', marginVertical: 14 },
  tafsirSource: { fontFamily: F.cairo, fontSize: 11, color: C.faint, textAlign: 'center', marginTop: 8 },
  pageFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 18 },
  pageFooterText: { fontFamily: F.amiri, fontSize: 17, color: C.goldDeep },

  overlayTop: {
    position: 'absolute', top: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingBottom: 12,
    backgroundColor: 'rgba(12,10,9,0.88)',
    borderBottomWidth: 1, borderBottomColor: C.borderSoft,
  },
  overlayTitleWrap: { flex: 1, minWidth: 0, alignItems: 'center' },
  overlayTitle: { fontFamily: F.amiri, fontSize: 20, lineHeight: 28, color: C.cream, textAlign: 'center' },
  overlaySub: { fontFamily: F.cairo, fontSize: 12, color: C.muted, textAlign: 'center' },
  overlayBottom: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    paddingHorizontal: 14, paddingTop: 12,
    backgroundColor: 'rgba(12,10,9,0.88)',
    borderTopWidth: 1, borderTopColor: C.borderSoft,
  },
  overlayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  fontBtns: { flexDirection: 'row', gap: 6 },
  fontBtn: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderSoft,
    borderRadius: R.md, paddingHorizontal: 13, paddingVertical: 9,
  },
  fontBtnText: { fontFamily: F.cairoBold, fontSize: 14, color: C.goldLight },
  jumpWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.md, paddingHorizontal: 10, paddingVertical: 4,
  },
  jumpInput: { width: 54, paddingVertical: 7, textAlign: 'center', fontFamily: F.cairoBold, fontSize: 15, color: C.text },
  jumpBtn: { backgroundColor: C.gold, borderRadius: 9, paddingHorizontal: 13, paddingVertical: 8 },
  jumpBtnText: { fontFamily: F.cairoBold, fontSize: 14, color: C.ink },
  swipeHintRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 9 },
  swipeHint: { fontFamily: F.cairo, fontSize: 11, color: C.faint, textAlign: 'center', flexShrink: 1 },
});
