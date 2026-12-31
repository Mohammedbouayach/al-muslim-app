// أقسام الوسائط والخطب والفتاوى من IslamHouse API v3 (نفس مصدر الموقع،
// انظر ~/workspace/islamic-al-muslim/src/lib/islamhouse.js وcomponents/Media/mediaConfig.js).
// الأنواع المؤكدة من الموقع: audios | videos | khotab | fatwa
//   قائمة:  GET {API_BASE}/{type}/ar/ar/{page}/50/json
//   عنصر:   GET {API_BASE}/get-item/{id}/ar/json
//           -> { title, description, full_description (HTML), image, add_date,
//                prepared_by: [{title}],
//                attachments: [{url, description, extension_type, size}] }
// المرفقات الصوتية (MP3/M4A/OGG/WAV) تُشغَّل داخل التطبيق بـ expo-audio،
// والمرئية وغيرها تُفتح خارجياً بـ Linking (لا توجد expo-video في المشروع).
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
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum } from '../theme';
import { Icon, IconMedallion, ScreenHeader, SearchBar, Chip, IconButton, FavoriteButton, PrimaryButton, OutlineButton, EmptyState, ErrorState, LoadingState, Badge, useHardwareBack } from '../components/ui';

const API_BASE = 'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main';
const PER_PAGE = 50;
const FONT_KEY = 'media-font-scale';

const CONFIG = {
  audios: {
    title: 'المحاضرات الصوتية',
    noun: 'محاضرة صوتية',
    authorLabel: 'المحاضر',
    icon: 'mci:headphones', gradient: G.violet,
    searchHint: 'ابحث داخل العناصر المحمّلة بعنوان المحاضرة أو المحاضر…',
  },
  videos: {
    title: 'المحاضرات المرئية',
    noun: 'محاضرة مرئية',
    authorLabel: 'المحاضر',
    icon: 'mci:video', gradient: G.ruby,
    searchHint: 'ابحث داخل العناصر المحمّلة بعنوان المحاضرة أو المحاضر…',
  },
  khotab: {
    title: 'الخطب الإسلامية',
    noun: 'خطبة',
    authorLabel: 'الخطيب',
    icon: 'mci:microphone', gradient: G.emerald,
    searchHint: 'ابحث داخل العناصر المحمّلة بعنوان الخطبة أو الخطيب…',
  },
  fatwa: {
    title: 'الفتاوى الشرعية',
    noun: 'فتوى',
    authorLabel: 'المفتي',
    icon: 'mci:gavel', gradient: G.sky,
    searchHint: 'ابحث داخل العناصر المحمّلة بعنوان الفتوى أو المفتي…',
  },
};

const AUDIO_EXTS = ['MP3', 'M4A', 'OGG', 'WAV'];
const VIDEO_EXTS = ['MP4', 'WEBM', 'MOV', 'M4V'];
const extOf = (att) => (att?.extension_type || '').toUpperCase();
const isAudio = (att) => AUDIO_EXTS.includes(extOf(att)) && !!att?.url;
const isVideo = (att) => VIDEO_EXTS.includes(extOf(att)) && !!att?.url;

function normalize(text) {
  return (text || '')
    .toString()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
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

function formatTime(sec) {
  if (!sec || !Number.isFinite(sec) || sec < 0) return '٠:٠٠';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${arNum(m)}:${arNum(String(s).padStart(2, '0'))}`;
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

// نسخة مقلّصة من العنصر تُحفظ في المفضلة حتى تعمل القائمة دون اتصال.
function slimItem(item) {
  return {
    id: item.id,
    title: item.title,
    description: (item.description || '').slice(0, 400),
    image: item.image || null,
    add_date: item.add_date,
    importance_level: item.importance_level,
    num_attachments: item.num_attachments,
    prepared_by: (item.prepared_by || []).map((a) => ({ title: a.title })),
  };
}

export default function MediaScreen({ type }) {
  const cfg = CONFIG[type] || CONFIG.audios;
  const listType = CONFIG[type] ? type : 'audios';
  const favKey = `media-favorites:${listType}`;

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [showFavs, setShowFavs] = useState(false);
  const [favorites, setFavorites] = useState([]); // عناصر مقلّصة

  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [fontScale, setFontScale] = useState(1);
  const [copied, setCopied] = useState(false);

  const [currentTrack, setCurrentTrack] = useState(null); // { url, label }
  const [audioError, setAudioError] = useState(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const [repeat, setRepeat] = useState(false);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);

  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const isPlaying = !!status?.playing;

  const listToken = useRef(0);
  const detailToken = useRef(0);

  const stopAudio = useCallback(() => {
    try {
      player.pause();
    } catch (e) {}
    setCurrentTrack(null);
  }, [player]);

  // إيقاف الصوت عند مغادرة الشاشة.
  useEffect(() => {
    return () => {
      try {
        player.pause();
      } catch (e) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  // المفضلة الخاصة بهذا القسم.
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(favKey)
      .then((raw) => {
        if (!alive) return;
        const parsed = raw ? JSON.parse(raw) : [];
        setFavorites(Array.isArray(parsed) ? parsed : []);
      })
      .catch(() => alive && setFavorites([]));
    return () => {
      alive = false;
    };
  }, [favKey]);

  const favIds = useMemo(() => new Set(favorites.map((f) => String(f.id))), [favorites]);

  useHardwareBack(() => {
    if (!detail) return false;
    setDetail(null);
    return true;
  });

  const toggleFavorite = useCallback(
    (item) => {
      setFavorites((prev) => {
        const exists = prev.some((f) => String(f.id) === String(item.id));
        const next = exists
          ? prev.filter((f) => String(f.id) !== String(item.id))
          : [slimItem(item), ...prev];
        AsyncStorage.setItem(favKey, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [favKey]
  );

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
        setError('تعذّر التحميل. تحقّق من الاتصال بالإنترنت ثم أعد المحاولة.');
      } finally {
        if (token === listToken.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [listType]
  );

  // تحميل أولي + إعادة عند تغيّر القسم.
  useEffect(() => {
    setItems([]);
    setPage(0);
    setTotalPages(1);
    setTotalItems(null);
    setQuery('');
    setShowFavs(false);
    setDetail(null);
    setDetailError(null);
    stopAudio();
    loadPage(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadPage]);

  const sourceItems = showFavs ? favorites : items;
  const filtered = useMemo(() => {
    const q = normalize(query);
    if (!q) return sourceItems;
    return sourceItems.filter(
      (item) =>
        normalize(item.title).includes(q) ||
        normalize(item.description).includes(q) ||
        normalize(authorOf(item)).includes(q)
    );
  }, [sourceItems, query]);

  const openDetail = useCallback(async (item) => {
    const token = ++detailToken.current;
    setDetail(item);
    setDetailError(null);
    setDetailLoading(true);
    setCopied(false);
    try {
      const data = await fetchJsonRetry(`${API_BASE}/get-item/${item.id}/ar/json`);
      if (token !== detailToken.current) return;
      if (!data || !data.title || data.case === 'deleted') throw new Error('not found');
      setDetail(data);
    } catch (e) {
      if (token !== detailToken.current) return;
      setDetailError('تعذّر تحميل التفاصيل الكاملة، تُعرض الآن بيانات القائمة.');
    } finally {
      if (token === detailToken.current) setDetailLoading(false);
    }
  }, []);

  const closeDetail = useCallback(() => {
    detailToken.current += 1;
    stopAudio();
    setDetail(null);
    setDetailError(null);
  }, [stopAudio]);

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
      const att = (item?.attachments || []).find((a) => a.url);
      const lines = [item.title, `${cfg.authorLabel}: ${authorOf(item)}`];
      if (item.description) lines.push(item.description);
      if (att?.url) lines.push(att.url);
      await Share.share({ title: item.title, message: lines.join('\n') });
    } catch (e) {
      // إلغاء المشاركة: لا شيء يُفعل.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listType]);

  const copyItem = useCallback(async (item, paragraphs) => {
    try {
      const text = [item.title, `${cfg.authorLabel}: ${authorOf(item)}`, ...paragraphs]
        .filter(Boolean)
        .join('\n\n');
      await Clipboard.setStringAsync(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      // تعذّر النسخ: نتجاهل بهدوء.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listType]);

  // ---- المشغّل الصوتي ----
  const playTrack = useCallback(
    async (att, label) => {
      try {
        setAudioError(null);
        try {
          await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true });
        } catch (e) {}
        if (currentTrack?.url === att.url) {
          if (isPlaying) {
            player.pause();
          } else {
            if (status?.didJustFinish) await player.seekTo(0).catch(() => {});
            player.play();
          }
          return;
        }
        setCurrentTrack({ url: att.url, label });
        player.replace({ uri: att.url });
        player.play();
      } catch (e) {
        setAudioError('تعذّر تشغيل الصوت. تحقّق من الاتصال بالإنترنت.');
      }
    },
    [currentTrack, isPlaying, player, status?.didJustFinish]
  );

  const seekBy = useCallback(
    (delta) => {
      const duration = status?.duration || 0;
      const position = status?.currentTime || 0;
      const target = Math.min(duration || position + delta, Math.max(0, position + delta));
      player.seekTo(target).catch(() => {});
    },
    [player, status?.currentTime, status?.duration]
  );

  const seekToRatio = useCallback(
    (locationX) => {
      const duration = status?.duration || 0;
      if (!duration || !trackWidth) return;
      // الشريط يعمل باتجاه RTL بصرياً: البداية من اليمين.
      const ratio = Math.min(1, Math.max(0, 1 - locationX / trackWidth));
      player.seekTo(ratio * duration).catch(() => {});
    },
    [player, status?.duration, trackWidth]
  );

  const toggleRepeat = useCallback(() => {
    setRepeat((v) => { try { player.loop = !v; } catch (e) {} return !v; });
  }, [player]);
  const toggleMuted = useCallback(() => {
    setMuted((v) => { try { player.muted = !v; } catch (e) {} return !v; });
  }, [player]);
  const cycleRate = useCallback(() => {
    const rates = [1, 1.25, 1.5, 2, 0.75];
    setRate((v) => {
      const next = rates[(rates.indexOf(v) + 1) % rates.length];
      try { player.setPlaybackRate(next); } catch (e) { try { player.playbackRate = next; } catch (e2) {} }
      return next;
    });
  }, [player]);

  // ================= التفاصيل =================
  if (detail) {
    const paragraphs = htmlToParagraphs(detail.full_description);
    const body = paragraphs.length ? paragraphs : detail.description ? [detail.description] : [];
    const attachments = Array.isArray(detail.attachments) ? detail.attachments : [];
    const audioAtts = attachments.filter(isAudio);
    const videoAtts = attachments.filter(isVideo);
    const otherAtts = attachments.filter((att) => !isAudio(att) && !isVideo(att) && att.url);
    const date = formatDate(detail.add_date);
    const isFav = favIds.has(String(detail.id));
    const bodySize = 16.5 * fontScale;
    const duration = status?.duration || 0;
    const position = status?.currentTime || 0;
    const ratio = duration > 0 ? Math.min(1, position / duration) : 0;

    return (
      <View style={styles.root}>
        <View style={styles.toolbar}>
          <Pressable onPress={closeDetail} accessibilityRole="button" accessibilityLabel={`رجوع إلى ${cfg.title}`}
            style={({ pressed }) => [styles.backPill, pressed && styles.pressed]}>
            <Icon name="ion:arrow-forward" size={17} color={C.goldLight} />
            <Text style={styles.backPillText}>{cfg.title}</Text>
          </Pressable>
          <View style={styles.toolbarActions}>
            <FavoriteButton active={isFav} onPress={() => toggleFavorite(detail)} size={38} />
            <IconButton icon="ion:share-social" onPress={() => shareItem(detail)} label="مشاركة" size={38} iconSize={18} />
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {detail.image ? (
            <Image source={{ uri: detail.image }} style={styles.coverImage} resizeMode="cover" accessibilityLabel={detail.title} />
          ) : (
            <LinearGradient colors={cfg.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.coverGenerated}>
              <Icon name={cfg.icon} size={54} color="#fff" />
              <Text style={styles.coverTitle}>{detail.title}</Text>
              <Text style={styles.coverAuthor}>{authorOf(detail)}</Text>
            </LinearGradient>
          )}

          <Text style={styles.detailTitle}>{detail.title}</Text>
          <View style={styles.authorRow}>
            <Icon name="mci:feather" size={16} color={C.goldLight} />
            <Text style={styles.detailAuthor}>{cfg.authorLabel}: {authorOf(detail)}</Text>
          </View>
          <View style={styles.metaRow}>
            {date ? <Badge icon="ion:calendar" label={date} color={C.muted} /> : null}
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

          {audioAtts.length > 0 ? (
            <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.playerCard}>
              <View style={styles.playerHead}>
                <IconMedallion icon="mci:headphones" gradient={cfg.gradient} size={42} iconSize={21} />
                <Text style={styles.playerLabel} numberOfLines={2}>
                  {currentTrack ? currentTrack.label : 'اختر مقطعاً للاستماع'}
                </Text>
              </View>
              {currentTrack ? (
                <>
                  <Pressable onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
                    onPress={(e) => seekToRatio(e.nativeEvent.locationX)}
                    accessibilityRole="adjustable" accessibilityLabel="شريط تقدّم الصوت" style={styles.seekTrack}>
                    <View style={[styles.seekFill, { width: `${Math.round(ratio * 100)}%` }]} />
                  </Pressable>
                  <View style={styles.timeRow}>
                    <Text style={styles.timeText}>{formatTime(position)}</Text>
                    <Text style={styles.timeText}>{formatTime(duration)}</Text>
                  </View>
                  <View style={styles.playerControls}>
                    <IconButton icon="mci:fast-forward-15" onPress={() => seekBy(15)} label="تقديم ١٥ ثانية" size={48} iconSize={26} />
                    <Pressable
                      onPress={() => { const att = audioAtts.find((x) => x.url === currentTrack.url); if (att) playTrack(att, currentTrack.label); }}
                      accessibilityRole="button" accessibilityLabel={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                      style={({ pressed }) => pressed && styles.pressed}>
                      <LinearGradient colors={G.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.playBtn}>
                        <Icon name={isPlaying ? 'ion:pause' : 'ion:play'} size={30} color="#fff" />
                      </LinearGradient>
                    </Pressable>
                    <IconButton icon="mci:rewind-15" onPress={() => seekBy(-15)} label="إرجاع ١٥ ثانية" size={48} iconSize={26} />
                  </View>
                  <View style={styles.playerExtras}>
                    <IconButton icon="mci:repeat" onPress={toggleRepeat} label="تكرار" size={40} iconSize={20} active={repeat} />
                    <IconButton icon={muted ? 'ion:volume-mute' : 'ion:volume-high'} onPress={toggleMuted} label={muted ? 'إلغاء الكتم' : 'كتم الصوت'} size={40} iconSize={20} active={muted} />
                    <Pressable onPress={cycleRate} accessibilityRole="button" accessibilityLabel="سرعة التشغيل"
                      style={({ pressed }) => [styles.ratePill, pressed && styles.pressed]}>
                      <Icon name="ion:timer" size={16} color={C.goldLight} />
                      <Text style={styles.rateText}>{arNum(rate)}×</Text>
                    </Pressable>
                    <IconButton icon="ion:stop" onPress={stopAudio} label="إيقاف" size={40} iconSize={19} />
                  </View>
                </>
              ) : null}
              {audioError ? (
                <View style={styles.footerErrorRow}>
                  <Icon name="ion:alert-circle" size={16} color={C.danger} />
                  <Text style={styles.audioError}>{audioError}</Text>
                </View>
              ) : null}
              <View style={styles.trackList}>
                {audioAtts.map((att, i) => {
                  const label = att.description || (audioAtts.length > 1 ? `المقطع ${arNum(i + 1)}` : `استمع إلى ${cfg.noun === 'خطبة' ? 'الخطبة' : 'المحاضرة'}`);
                  const active = currentTrack?.url === att.url;
                  return (
                    <Pressable key={`${att.url}-${i}`} onPress={() => playTrack(att, label)}
                      accessibilityRole="button" accessibilityLabel={label}
                      style={({ pressed }) => [styles.trackRow, active && styles.trackRowActive, pressed && styles.pressed]}>
                      <IconMedallion icon={active && isPlaying ? 'ion:pause' : 'ion:play'} gradient={active ? G.gold : cfg.gradient} size={40} iconSize={19} />
                      <Text style={styles.trackLabel} numberOfLines={2}>{label}{att.size ? ` — ${att.size}` : ''}</Text>
                      {active ? <Icon name="mci:music" size={18} color={C.goldLight} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </LinearGradient>
          ) : null}

          {videoAtts.map((att, i) => (
            <PrimaryButton key={`${att.url}-${i}`} icon="ion:play"
              title={`شاهد الآن${videoAtts.length > 1 && att.description ? `: ${att.description}` : ''}${att.size ? ` — ${att.size}` : ''}`}
              onPress={() => openUrl(att.url)} />
          ))}

          {body.length > 0 ? (
            <>
              <View style={styles.readingBar}>
                <View style={styles.fontControls}>
                  <IconButton icon="ion:remove" onPress={() => changeFont(-0.1)} label="تصغير الخط" size={38} iconSize={18} />
                  <View style={styles.fontBadge}><Icon name="ion:text" size={17} color={C.goldLight} /></View>
                  <IconButton icon="ion:add" onPress={() => changeFont(0.1)} label="تكبير الخط" size={38} iconSize={18} />
                </View>
                <Pressable onPress={() => copyItem(detail, body)} accessibilityRole="button" accessibilityLabel="نسخ النص"
                  style={({ pressed }) => [styles.backPill, pressed && styles.pressed]}>
                  <Icon name={copied ? 'ion:checkmark' : 'ion:copy'} size={16} color={copied ? C.green : C.goldLight} />
                  <Text style={styles.backPillText}>{copied ? 'تم النسخ' : 'نسخ النص'}</Text>
                </Pressable>
              </View>
              <View style={styles.bodyCard}>
                {body.map((para, i) => (
                  <Text key={i} style={[styles.bodyText, { fontSize: bodySize, lineHeight: bodySize * 1.85 }]}>{para}</Text>
                ))}
              </View>
            </>
          ) : !detailLoading && audioAtts.length === 0 && videoAtts.length === 0 ? (
            <EmptyState icon={cfg.icon} title="لا وصف متاح" message="لا يوجد وصف متاح لهذا العنصر." />
          ) : null}

          {otherAtts.length > 0 ? (
            <View style={styles.attachmentsBox}>
              {otherAtts.map((att, i) => (
                <OutlineButton key={`${att.url}-${i}`} icon="ion:document-text"
                  title={`${att.description || 'فتح المرفق'}${att.extension_type ? ` (${att.extension_type})` : ''}${att.size ? ` — ${att.size}` : ''}`}
                  onPress={() => openUrl(att.url)} />
              ))}
            </View>
          ) : null}

          {!detailLoading && !detailError && attachments.length === 0 && body.length === 0 ? (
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
          subtitle={showFavs ? `مفضلتك: ${arNum(favorites.length)}` : totalItems != null ? `${arNum(totalItems)} ${cfg.noun} — حمّل المزيد للتصفح` : cfg.title} />
        <View style={styles.chipsRow}>
          <Chip label="الكل" icon="ion:grid" active={!showFavs} onPress={() => setShowFavs(false)} />
          <Chip label={`المفضلة (${arNum(favorites.length)})`} icon="ion:heart" active={showFavs} onPress={() => setShowFavs(true)} />
        </View>
        <SearchBar value={query} onChangeText={setQuery} placeholder={cfg.searchHint} style={styles.search} />
        {query && !showFavs ? (
          <Text style={styles.searchHint}>البحث داخل {arNum(items.length)} عنصراً محمّلاً فقط — حمّل المزيد لتوسيع النتائج.</Text>
        ) : null}
      </View>

      {!showFavs && loading && items.length === 0 ? (
        <LoadingState message={`جارٍ تحميل ${cfg.title}…`} />
      ) : !showFavs && error && items.length === 0 ? (
        <ErrorState message={error} onRetry={() => loadPage(1, false)} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          refreshControl={showFavs ? undefined : (
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadPage(1, false); }} tintColor={C.gold} colors={[C.gold]} />
          )}
          ListEmptyComponent={
            <EmptyState icon={showFavs ? 'ion:heart-outline' : 'ion:search-outline'}
              title={showFavs ? 'مفضلتك فارغة' : 'لا نتائج'}
              message={showFavs ? (query ? 'لا نتائج في مفضلتك تطابق بحثك.' : 'اضغط القلب على أي عنصر لحفظه هنا.') : query ? 'لا نتائج في العناصر المحمّلة. حمّل المزيد أو غيّر كلمة البحث.' : 'لا عناصر متاحة حالياً.'} />
          }
          renderItem={({ item }) => {
            const isFav = favIds.has(String(item.id));
            return (
              <Pressable onPress={() => openDetail(item)} accessibilityRole="button" accessibilityLabel={item.title}
                style={({ pressed }) => [styles.itemCard, pressed && styles.cardPressed]}>
                {item.image ? (
                  <View>
                    <Image source={{ uri: item.image }} style={styles.thumb} resizeMode="cover" />
                    <View style={styles.thumbPlay}><Icon name="ion:play" size={13} color="#fff" /></View>
                  </View>
                ) : (
                  <IconMedallion icon={listType === 'audios' || listType === 'videos' ? 'ion:play' : cfg.icon} gradient={cfg.gradient} size={54} iconSize={25} />
                )}
                <View style={styles.itemText}>
                  <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
                  <View style={styles.authorRow}>
                    <Icon name="mci:feather" size={13} color={C.goldLight} />
                    <Text style={styles.itemAuthor} numberOfLines={1}>{authorOf(item)}</Text>
                  </View>
                  {item.description ? <Text style={styles.itemDesc} numberOfLines={2}>{item.description}</Text> : null}
                  <Text style={styles.itemMeta}>
                    {[formatDate(item.add_date), item.num_attachments > 1 ? `${arNum(item.num_attachments)} مرفقات` : null].filter(Boolean).join(' • ')}
                  </Text>
                </View>
                <FavoriteButton active={isFav} onPress={() => toggleFavorite(item)} size={36} />
                <Icon name="ion:chevron-back" size={18} color={C.faint} />
              </Pressable>
            );
          }}
          ListFooterComponent={showFavs ? null : (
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
                  <Text style={styles.footerText}>نهاية القائمة</Text>
                  <Icon name="mci:star-four-points" size={13} color={C.gold} />
                </View>
              ) : null}
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.7 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 44, gap: 12 },
  listContent: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 44, gap: 10 },
  headerWrap: { paddingHorizontal: 18, paddingTop: 16 },
  chipsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  search: { marginBottom: 6 },
  searchHint: { color: C.muted, fontFamily: F.cairo, fontSize: 12.5, textAlign: 'right', writingDirection: 'rtl', marginBottom: 4 },
  itemCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, paddingVertical: 13, paddingHorizontal: 14,
  },
  cardPressed: { backgroundColor: C.surface2, borderColor: C.borderSoft },
  thumb: { width: 56, height: 56, borderRadius: 14, backgroundColor: C.surface2 },
  thumbPlay: {
    position: 'absolute', bottom: -4, start: -4, width: 24, height: 24, borderRadius: 12,
    backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: C.bg,
  },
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
  coverImage: { width: '100%', height: 220, borderRadius: R.xl, backgroundColor: C.surface2 },
  coverGenerated: {
    borderRadius: R.xl, alignItems: 'center', paddingVertical: 28, paddingHorizontal: 24,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  coverTitle: { color: '#fff', fontFamily: F.amiri, fontSize: 24, lineHeight: 37, textAlign: 'center', writingDirection: 'rtl', marginTop: 10 },
  coverAuthor: { color: 'rgba(255,255,255,0.85)', fontFamily: F.cairoBold, fontSize: 14.5, textAlign: 'center', writingDirection: 'rtl', marginTop: 8 },
  detailTitle: { color: C.cream, fontFamily: F.amiri, fontSize: 26, lineHeight: 40, textAlign: 'right', writingDirection: 'rtl', marginTop: 6 },
  detailAuthor: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 15, textAlign: 'right', writingDirection: 'rtl' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  inlineLoading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inlineLoadingText: { color: C.muted, fontFamily: F.cairo, fontSize: 14, writingDirection: 'rtl' },
  noticeBox: {
    backgroundColor: 'rgba(245,158,11,0.10)', borderWidth: 1, borderColor: C.borderSoft,
    borderRadius: R.lg, padding: 15, gap: 10, alignItems: 'center',
  },
  noticeText: { color: C.cream, fontFamily: F.cairo, fontSize: 14, lineHeight: 22, textAlign: 'center', writingDirection: 'rtl' },
  playerCard: { borderWidth: 1, borderColor: C.borderSoft, borderRadius: R.xl, paddingVertical: 18, paddingHorizontal: 16, gap: 12 },
  playerHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  playerLabel: { flex: 1, color: C.cream, fontFamily: F.cairoBold, fontSize: 15.5, lineHeight: 24, textAlign: 'right', writingDirection: 'rtl' },
  seekTrack: { height: 22, borderRadius: R.pill, backgroundColor: C.surface2, overflow: 'hidden', justifyContent: 'center' },
  seekFill: { height: '100%', borderRadius: R.pill, backgroundColor: C.gold, alignSelf: 'flex-start' },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  timeText: { color: C.muted, fontFamily: F.cairoBold, fontSize: 13 },
  playerControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20 },
  playBtn: {
    width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)',
  },
  playerExtras: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  ratePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14,
    borderRadius: R.pill, borderWidth: 1, borderColor: C.borderSoft, backgroundColor: C.surface,
  },
  rateText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5 },
  audioError: { flex: 1, color: C.danger, fontFamily: F.cairo, fontSize: 13.5, textAlign: 'right', writingDirection: 'rtl' },
  trackList: { gap: 8 },
  trackRow: {
    flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: C.border,
    backgroundColor: C.surface, borderRadius: R.md, paddingVertical: 11, paddingHorizontal: 12,
  },
  trackRowActive: { borderColor: C.borderSoft, backgroundColor: 'rgba(245,158,11,0.10)' },
  trackLabel: { flex: 1, color: C.text, fontFamily: F.cairo, fontSize: 14.5, lineHeight: 22, textAlign: 'right', writingDirection: 'rtl' },
  readingBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fontControls: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  fontBadge: {
    width: 34, height: 38, alignItems: 'center', justifyContent: 'center',
    borderRadius: R.pill, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
  },
  bodyCard: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.xl, paddingVertical: 18, paddingHorizontal: 18, gap: 13,
  },
  bodyText: { color: C.text, fontFamily: F.cairo, textAlign: 'right', writingDirection: 'rtl' },
  attachmentsBox: { gap: 11 },
  footerBox: { alignItems: 'center', paddingTop: 14, gap: 10 },
  footerErrorRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10 },
  footerError: { flex: 1, color: C.goldLight, fontFamily: F.cairo, fontSize: 13.5, textAlign: 'right', writingDirection: 'rtl' },
  footerOrnament: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 8 },
  footerText: { color: C.muted, fontFamily: F.cairo, fontSize: 13.5, writingDirection: 'rtl' },
});
