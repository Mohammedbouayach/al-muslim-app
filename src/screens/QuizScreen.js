// الأسئلة والمسابقات: بيانات محلية من ../data/questions.json (نفس بيانات الموقع)
//   { mainCategories: [{ id, arabicName, topics: [{ name, slug,
//       levelsData: { level1: [{ id, q, link, answers: [{ answer, t }] }] } }] }] }
// ٦ تصنيفات / ٩٧ موضوعاً / ٥٨٢٠ سؤالاً، و t=1 هي الإجابة الصحيحة الوحيدة.
// الملف كبير (٢٫٤MB) لذلك يُطلب بـ require كسول عند فتح الشاشة فقط،
// لا عند إقلاع التطبيق.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  ScrollView,
  Linking,
  Share,
  StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum, shadowSoft } from '../theme';
import {
  Icon,
  IconMedallion,
  ScreenHeader,
  SearchBar,
  EmptyState,
  LoadingState,
  Badge,
  useHardwareBack,
} from '../components/ui';

const QUESTIONS_PER_QUIZ = 20;
const SECONDS_PER_QUESTION = 30;
const BEST_KEY = 'quiz-best-scores';

const LEVELS = [
  { key: 'level1', label: 'المستوى الأول', hint: 'أسئلة تأسيسية', icon: 'ion:school', gradient: G.emerald },
  { key: 'level2', label: 'المستوى الثاني', hint: 'أسئلة متوسطة', icon: 'ion:library', gradient: G.sky },
  { key: 'level3', label: 'المستوى الثالث', hint: 'أسئلة متقدمة', icon: 'ion:medal', gradient: G.violet },
];
const CARD_GRADIENTS = [G.teal, G.violet, G.rose, G.indigo, G.emerald, G.orange];

let cachedData = null;
function loadData() {
  if (!cachedData) {
    // eslint-disable-next-line global-require
    cachedData = require('../data/questions.json');
  }
  return cachedData;
}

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

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function topicTotal(topic) {
  return LEVELS.reduce(
    (sum, l) => sum + (Array.isArray(topic?.levelsData?.[l.key]) ? topic.levelsData[l.key].length : 0),
    0
  );
}

function formatClock(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${arNum(m)}:${arNum(String(s).padStart(2, '0'))}`;
}

function gradeLabel(percent) {
  if (percent >= 90) return 'ممتاز، بارك الله فيك';
  if (percent >= 75) return 'جيد جداً، واصل';
  if (percent >= 50) return 'جيد، وراجع ما أخطأت فيه';
  return 'بداية طيبة، راجع الإجابات وحاول مجدداً';
}

// تجهيز جولة: اختيار عشوائي وخلط ترتيب الإجابات حتى لا يُتوقّع موضع الصحيحة.
function buildQuiz(topic, levelKey) {
  const pool = Array.isArray(topic?.levelsData?.[levelKey]) ? topic.levelsData[levelKey] : [];
  return shuffle(pool)
    .slice(0, QUESTIONS_PER_QUIZ)
    .map((item) => {
      const answers = shuffle(item.answers || []);
      return {
        id: item.id,
        q: item.q,
        link: item.link || null,
        answers: answers.map((a) => a.answer),
        correctIndex: answers.findIndex((a) => a.t === 1),
      };
    })
    .filter((item) => item.correctIndex >= 0 && item.answers.length > 1);
}

export default function QuizScreen() {
  const categories = useMemo(() => {
    const data = loadData();
    return Array.isArray(data?.mainCategories) ? data.mainCategories : [];
  }, []);

  const [stage, setStage] = useState('categories'); // categories|topics|levels|quiz|result|review
  const [category, setCategory] = useState(null);
  const [topic, setTopic] = useState(null);
  const [level, setLevel] = useState(null);
  const [query, setQuery] = useState('');
  const [best, setBest] = useState({}); // { "slug:level1": percent }

  const [questions, setQuestions] = useState([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState(null); // مؤشر الإجابة المختارة أو -1 لانتهاء الوقت
  const [records, setRecords] = useState([]); // [{ selected, correct }]
  const [timeLeft, setTimeLeft] = useState(SECONDS_PER_QUESTION);
  const [elapsed, setElapsed] = useState(0);
  const [reviewMode, setReviewMode] = useState('wrong'); // wrong|all
  const timerRef = useRef(null);

  useEffect(() => {
    AsyncStorage.getItem(BEST_KEY)
      .then((raw) => {
        if (raw) setBest(JSON.parse(raw) || {});
      })
      .catch(() => {});
  }, []);

  const answered = selected !== null;
  const current = questions[index] || null;

  const startQuiz = useCallback((t, levelKey) => {
    const built = buildQuiz(t, levelKey);
    if (!built.length) return;
    setTopic(t);
    setLevel(levelKey);
    setQuestions(built);
    setIndex(0);
    setSelected(null);
    setRecords([]);
    setTimeLeft(SECONDS_PER_QUESTION);
    setElapsed(0);
    setStage('quiz');
  }, []);

  const finishQuiz = useCallback(
    (finalRecords) => {
      const correct = finalRecords.filter((r) => r.correct).length;
      const percent = questions.length ? Math.round((correct / questions.length) * 100) : 0;
      if (topic && level) {
        const key = `${topic.slug || topic.name}:${level}`;
        setBest((prev) => {
          if (prev[key] != null && prev[key] >= percent) return prev;
          const next = { ...prev, [key]: percent };
          AsyncStorage.setItem(BEST_KEY, JSON.stringify(next)).catch(() => {});
          return next;
        });
      }
      setStage('result');
    },
    [questions.length, topic, level]
  );

  // مؤقّت السؤال الحالي + الوقت الكلي: يتوقف بعد الإجابة أو انتهاء الوقت.
  useEffect(() => {
    if (stage !== 'quiz' || answered) return undefined;
    timerRef.current = setInterval(() => {
      setElapsed((e) => e + 1);
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timerRef.current);
          setSelected(-1); // انتهى الوقت دون إجابة
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [stage, answered, index]);

  const choose = useCallback(
    (answerIndex) => {
      if (answered || !current) return;
      setSelected(answerIndex);
    },
    [answered, current]
  );

  const next = useCallback(() => {
    if (!answered || !current) return;
    const record = { selected, correct: selected === current.correctIndex };
    const nextRecords = [...records, record];
    setRecords(nextRecords);
    if (index + 1 >= questions.length) {
      finishQuiz(nextRecords);
    } else {
      setIndex(index + 1);
      setSelected(null);
      setTimeLeft(SECONDS_PER_QUESTION);
    }
  }, [answered, current, selected, records, index, questions.length, finishQuiz]);

  const score = useMemo(() => {
    const correct = records.filter((r) => r.correct).length;
    const unanswered = records.filter((r) => r.selected === -1).length;
    return {
      correct,
      wrong: records.length - correct - unanswered,
      unanswered,
      percent: questions.length ? Math.round((correct / questions.length) * 100) : 0,
    };
  }, [records, questions.length]);

  const levelLabel = LEVELS.find((l) => l.key === level)?.label || '';

  const shareResult = useCallback(async () => {
    try {
      await Share.share({
        title: 'نتيجتي في المسابقة',
        message:
          `حصلت على ${arNum(score.correct)} من ${arNum(questions.length)} ` +
          `(${arNum(score.percent)}٪) في مسابقة «${topic?.name || ''}» — ${levelLabel} ` +
          `من تطبيق المسلم، في ${formatClock(elapsed)}. جرّبها أنت أيضاً!`,
      });
    } catch (e) {
      // إلغاء المشاركة: لا شيء يُفعل.
    }
  }, [score, questions.length, topic, levelLabel, elapsed]);

  const openSource = useCallback(async (url) => {
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch (e) {
      // رابط غير قابل للفتح: نتجاهل بهدوء.
    }
  }, []);

  useHardwareBack(() => {
    if (stage === 'topics') { setStage('categories'); return true; }
    if (stage === 'levels') { setStage('topics'); return true; }
    if (stage === 'quiz' || stage === 'result' || stage === 'review') { setStage('levels'); return true; }
    return false;
  });

  const filteredTopics = useMemo(() => {
    const topics = Array.isArray(category?.topics) ? category.topics : [];
    const q = normalize(query);
    if (!q) return topics;
    return topics.filter((t) => normalize(t.name).includes(q));
  }, [category, query]);

  // ================= التصنيفات =================
  if (stage === 'categories') {
    return (
      <View style={styles.root}>
        <View style={styles.headerWrap}>
          <ScreenHeader
            icon="ion:help-circle"
            gradient={G.teal}
            title="الأسئلة والمسابقات"
            subtitle="اختبر معلوماتك الشرعية واجمع النقاط"
          />
          <View style={styles.introChips}>
            <Badge icon="ion:help-circle" label={`${arNum(5820)} سؤالاً`} />
            <Badge icon="ion:grid" label={`${arNum(97)} موضوعاً`} />
            <Badge icon="ion:timer" label={`${arNum(SECONDS_PER_QUESTION)} ثانية للسؤال`} />
            <Badge icon="ion:ribbon" label={`${arNum(QUESTIONS_PER_QUIZ)} سؤالاً في الجولة`} />
          </View>
        </View>
        <FlatList
          data={categories}
          keyExtractor={(item, i) => String(item.id ?? i)}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <EmptyState icon="ion:help-circle" title="لا تصنيفات متاحة" />
          }
          renderItem={({ item, index: catIndex }) => {
            const topics = Array.isArray(item.topics) ? item.topics : [];
            const total = topics.reduce((s, t) => s + topicTotal(t), 0);
            return (
              <Pressable
                onPress={() => {
                  setCategory(item);
                  setQuery('');
                  setStage('topics');
                }}
                accessibilityRole="button"
                accessibilityLabel={item.arabicName}
                style={({ pressed }) => [styles.itemCard, pressed && styles.cardPressed]}
              >
                <IconMedallion
                  icon="ion:help-circle"
                  gradient={CARD_GRADIENTS[catIndex % CARD_GRADIENTS.length]}
                  size={52}
                  iconSize={26}
                />
                <View style={styles.itemText}>
                  <Text style={styles.itemTitle}>{item.arabicName}</Text>
                  <Text style={styles.itemMeta}>
                    {arNum(topics.length)} موضوعاً • {arNum(total)} سؤالاً
                  </Text>
                </View>
                <Icon name="ion:chevron-back" size={18} color={C.faint} />
              </Pressable>
            );
          }}
        />
      </View>
    );
  }

  // ================= المواضيع =================
  if (stage === 'topics' && category) {
    return (
      <View style={styles.root}>
        <Toolbar
          backLabel="التصنيفات"
          onBack={() => setStage('categories')}
          title={category.arabicName}
        />
        <SearchBox value={query} onChange={setQuery} placeholder="ابحث عن موضوع…" />
        <FlatList
          data={filteredTopics}
          keyExtractor={(item, i) => String(item.slug || item.name || i)}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <EmptyState icon="ion:search-outline" title="لا موضوع يطابق بحثك" message="جرّب كلمة أخرى في هذا التصنيف." />
          }
          renderItem={({ item, index: topicIndex }) => (
            <Pressable
              onPress={() => {
                setTopic(item);
                setStage('levels');
              }}
              accessibilityRole="button"
              accessibilityLabel={item.name}
              style={({ pressed }) => [styles.itemCard, pressed && styles.cardPressed]}
            >
              <IconMedallion
                icon="ion:reader"
                gradient={CARD_GRADIENTS[topicIndex % CARD_GRADIENTS.length]}
                size={50}
                iconSize={24}
              />
              <View style={styles.itemText}>
                <Text style={styles.itemTitle}>{item.name}</Text>
                <Text style={styles.itemMeta}>{arNum(topicTotal(item))} سؤالاً في ثلاثة مستويات</Text>
              </View>
              <Icon name="ion:chevron-back" size={18} color={C.faint} />
            </Pressable>
          )}
        />
      </View>
    );
  }

  // ================= المستويات =================
  if (stage === 'levels' && topic) {
    return (
      <View style={styles.root}>
        <Toolbar backLabel="المواضيع" onBack={() => setStage('topics')} title={topic.name} />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.introChips}>
            <Badge icon="ion:help-circle" label={`${arNum(QUESTIONS_PER_QUIZ)} سؤالاً عشوائياً`} />
            <Badge icon="ion:timer" label={`${arNum(SECONDS_PER_QUESTION)} ثانية لكل سؤال`} />
          </View>
          {LEVELS.map((l) => {
            const count = Array.isArray(topic.levelsData?.[l.key])
              ? topic.levelsData[l.key].length
              : 0;
            const bestPercent = best[`${topic.slug || topic.name}:${l.key}`];
            return (
              <Pressable
                key={l.key}
                disabled={count === 0}
                onPress={() => startQuiz(topic, l.key)}
                accessibilityRole="button"
                accessibilityLabel={l.label}
                style={({ pressed }) => [
                  styles.levelCard,
                  count === 0 && styles.disabled,
                  pressed && styles.cardPressed,
                ]}
              >
                <IconMedallion icon={l.icon} gradient={l.gradient} size={54} iconSize={27} />
                <View style={styles.itemText}>
                  <Text style={styles.itemTitle}>{l.label}</Text>
                  <Text style={styles.itemMeta}>
                    {l.hint} • {arNum(count)} سؤالاً في بنك الأسئلة
                  </Text>
                  {bestPercent != null ? (
                    <View style={styles.bestRow}>
                      <Icon name="ion:trophy" size={14} color={C.green} />
                      <Text style={styles.bestText}>أفضل نتيجة لك: {arNum(bestPercent)}٪</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.startRow}>
                  <Text style={styles.startText}>ابدأ</Text>
                  <Icon name="ion:play" size={16} color={C.goldLight} />
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  // ================= المسابقة =================
  if (stage === 'quiz' && current) {
    const progress = (index + (answered ? 1 : 0)) / questions.length;
    const timeRatio = timeLeft / SECONDS_PER_QUESTION;
    return (
      <View style={styles.root}>
        <Toolbar
          backLabel="إنهاء"
          onBack={() => setStage('levels')}
          title={`${topic?.name || ''} — ${levelLabel}`}
        />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.quizMetaRow}>
            <View style={styles.metaChip}>
              <Icon name="ion:help-circle" size={15} color={C.goldLight} />
              <Text style={styles.quizMeta}>
                السؤال {arNum(index + 1)} من {arNum(questions.length)}
              </Text>
            </View>
            <View style={[styles.metaChip, timeLeft <= 5 && !answered && styles.metaChipDanger]}>
              <Icon
                name="ion:timer"
                size={15}
                color={timeLeft <= 5 && !answered ? C.danger : C.goldLight}
              />
              <Text style={[styles.quizMeta, timeLeft <= 5 && !answered && styles.timeDanger]}>
                {arNum(timeLeft)} ث
              </Text>
            </View>
            <View style={styles.metaChip}>
              <Icon name="ion:time" size={15} color={C.goldLight} />
              <Text style={styles.quizMeta}>الوقت الكلي {formatClock(elapsed)}</Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>
          <View style={styles.timeTrack}>
            <View
              style={[
                styles.timeFill,
                {
                  width: `${Math.round(timeRatio * 100)}%`,
                  backgroundColor: timeLeft <= 5 ? '#ef4444' : C.green,
                },
              ]}
            />
          </View>

          <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.questionCard}>
            <Icon name="ion:help-circle" size={22} color={C.gold} />
            <Text style={styles.questionText}>{current.q}</Text>
          </LinearGradient>

          {current.answers.map((answer, i) => {
            const isCorrect = i === current.correctIndex;
            const isChosen = i === selected;
            const stateStyle = !answered
              ? null
              : isCorrect
                ? styles.answerCorrect
                : isChosen
                  ? styles.answerWrong
                  : styles.answerDim;
            return (
              <Pressable
                key={i}
                disabled={answered}
                onPress={() => choose(i)}
                accessibilityRole="button"
                accessibilityLabel={answer}
                style={({ pressed }) => [
                  styles.answerCard,
                  stateStyle,
                  pressed && !answered && styles.cardPressed,
                ]}
              >
                <Text style={styles.answerLetter}>{'أبجدهـ'[i] || arNum(i + 1)}</Text>
                <Text style={styles.answerText}>{answer}</Text>
                {answered && isCorrect ? (
                  <Icon name="ion:checkmark-circle" size={24} color={C.green} />
                ) : null}
                {answered && isChosen && !isCorrect ? (
                  <Icon name="ion:close-circle" size={24} color={C.danger} />
                ) : null}
              </Pressable>
            );
          })}

          {answered ? (
            <View style={styles.feedbackRow}>
              <Icon
                name={
                  selected === -1
                    ? 'ion:timer'
                    : selected === current.correctIndex
                      ? 'ion:checkmark-circle'
                      : 'ion:close-circle'
                }
                size={20}
                color={selected === current.correctIndex ? C.green : C.danger}
              />
              <Text style={selected === current.correctIndex ? styles.feedbackOk : styles.feedbackBad}>
                {selected === -1
                  ? 'انتهى الوقت! الإجابة الصحيحة مظللة بالأخضر.'
                  : selected === current.correctIndex
                    ? 'أحسنت، إجابة صحيحة'
                    : 'إجابة غير صحيحة، والصحيحة مظللة بالأخضر.'}
              </Text>
            </View>
          ) : null}

          <Pressable
            disabled={!answered}
            onPress={next}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.primaryBtn,
              !answered && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.primaryBtnText}>
              {index + 1 >= questions.length ? 'عرض النتيجة' : 'السؤال التالي'}
            </Text>
            <Icon
              name={index + 1 >= questions.length ? 'ion:trophy' : 'ion:chevron-back'}
              size={18}
              color={C.ink}
            />
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  // ================= النتيجة =================
  if (stage === 'result') {
    return (
      <View style={styles.root}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.resultCard}>
            <IconMedallion icon="ion:trophy" gradient={G.gold} size={72} iconSize={36} radius={36} />
            <Text style={styles.resultTitle}>{topic?.name} — {levelLabel}</Text>
            <Text style={styles.resultPercent}>{arNum(score.percent)}٪</Text>
            <Text style={styles.resultGrade}>{gradeLabel(score.percent)}</Text>
            <View style={styles.resultStats}>
              <StatBox icon="ion:checkmark-circle" label="صحيحة" value={score.correct} color={C.green} />
              <StatBox icon="ion:close-circle" label="خاطئة" value={score.wrong} color={C.danger} />
              <StatBox icon="ion:timer" label="دون إجابة" value={score.unanswered} color={C.goldLight} />
            </View>
            <View style={styles.resultTimeRow}>
              <Icon name="ion:time" size={16} color={C.faint} />
              <Text style={styles.resultTime}>الوقت الكلي: {formatClock(elapsed)}</Text>
            </View>
          </LinearGradient>

          {score.correct < questions.length ? (
            <ActionBtn
              icon="ion:eye"
              label="مراجعة الأخطاء"
              onPress={() => {
                setReviewMode('wrong');
                setStage('review');
              }}
            />
          ) : null}
          <ActionBtn
            icon="ion:library"
            label="مراجعة كل الأسئلة"
            onPress={() => {
              setReviewMode('all');
              setStage('review');
            }}
          />
          <ActionBtn icon="ion:share-social" label="مشاركة النتيجة" onPress={shareResult} />
          <ActionBtn icon="ion:refresh" label="جولة جديدة في نفس المستوى" onPress={() => startQuiz(topic, level)} />
          <ActionBtn icon="ion:medal" label="اختيار مستوى آخر" onPress={() => setStage('levels')} />
          <ActionBtn icon="ion:grid" label="العودة إلى المواضيع" onPress={() => setStage('topics')} />
        </ScrollView>
      </View>
    );
  }

  // ================= المراجعة =================
  if (stage === 'review') {
    const rows = questions
      .map((q, i) => ({ q, record: records[i], i }))
      .filter(({ record }) => reviewMode === 'all' || !record?.correct);
    return (
      <View style={styles.root}>
        <Toolbar
          backLabel="النتيجة"
          onBack={() => setStage('result')}
          title={reviewMode === 'wrong' ? 'مراجعة الأخطاء' : 'مراجعة كل الأسئلة'}
        />
        <FlatList
          data={rows}
          keyExtractor={({ i }) => String(i)}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <EmptyState icon="ion:trophy" title="لا أخطاء، ما شاء الله" />
          }
          renderItem={({ item: { q, record, i } }) => (
            <View style={styles.reviewCard}>
              <Text style={styles.reviewQ}>
                {arNum(i + 1)}. {q.q}
              </Text>
              <View style={styles.reviewRow}>
                <Icon
                  name={record?.correct ? 'ion:checkmark-circle' : 'ion:close-circle'}
                  size={19}
                  color={record?.correct ? C.green : C.danger}
                />
                <Text style={record?.correct ? styles.reviewOk : styles.reviewBad}>
                  إجابتك:{' '}
                  {record?.selected >= 0 ? q.answers[record.selected] : 'لم تُجب (انتهى الوقت)'}
                </Text>
              </View>
              {!record?.correct ? (
                <View style={styles.reviewRow}>
                  <Icon name="ion:checkmark-circle" size={19} color={C.green} />
                  <Text style={styles.reviewOk}>
                    الإجابة الصحيحة: {q.answers[q.correctIndex]}
                  </Text>
                </View>
              ) : null}
              {q.link ? (
                <Pressable
                  onPress={() => openSource(q.link)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.sourceBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.sourceBtnText}>المصدر والشرح</Text>
                  <Icon name="ion:open-outline" size={15} color={C.goldLight} />
                </Pressable>
              ) : null}
            </View>
          )}
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <LoadingState />
    </View>
  );
}

function Toolbar({ backLabel, onBack, title }) {
  return (
    <View style={styles.toolbar}>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        style={({ pressed }) => [styles.toolBtn, pressed && styles.pressed]}
      >
        <Icon name="ion:arrow-forward" size={16} color={C.goldLight} />
        <Text style={styles.toolBtnText}>{backLabel}</Text>
      </Pressable>
      {title ? (
        <Text style={styles.toolbarTitle} numberOfLines={1}>
          {title}
        </Text>
      ) : null}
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

function StatBox({ icon, label, value, color }) {
  return (
    <View style={styles.statBox}>
      {!!icon && <Icon name={icon} size={20} color={color} />}
      <Text style={[styles.statValue, { color }]}>{arNum(value)}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function ActionBtn({ icon, label, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
    >
      {!!icon && <Icon name={icon} size={18} color={C.goldLight} />}
      <Text style={styles.actionBtnText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 44, gap: 12 },
  listContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 44, gap: 10 },

  headerWrap: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 4 },
  introChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    paddingBottom: 6,
  },

  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 14,
    gap: 12,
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
  toolBtnText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 13.5, writingDirection: 'rtl' },
  toolbarTitle: {
    flex: 1,
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 20,
    lineHeight: 28,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  searchBar: { marginHorizontal: 18, marginTop: 14, marginBottom: 4 },

  itemCard: {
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
  itemText: { flex: 1 },
  itemTitle: {
    color: C.text,
    fontFamily: F.cairoBold,
    fontSize: 16,
    lineHeight: 25,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  itemMeta: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 13,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: 2,
  },

  levelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingVertical: 18,
    paddingHorizontal: 16,
    ...shadowSoft,
  },
  bestRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  bestText: {
    color: C.green,
    fontFamily: F.cairoBold,
    fontSize: 13,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  startRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  startText: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 15, writingDirection: 'rtl' },

  quizMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  metaChipDanger: { borderColor: C.danger },
  quizMeta: { color: C.muted, fontFamily: F.cairoBold, fontSize: 13.5, writingDirection: 'rtl' },
  timeDanger: { color: C.danger },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: C.surface2,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 999, backgroundColor: C.gold },
  timeTrack: {
    height: 5,
    borderRadius: 999,
    backgroundColor: C.surface2,
    overflow: 'hidden',
    marginTop: -6,
  },
  timeFill: { height: '100%', borderRadius: 999 },

  questionCard: {
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.xl,
    paddingVertical: 22,
    paddingHorizontal: 18,
    gap: 10,
    ...shadowSoft,
  },
  questionText: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 23,
    lineHeight: 38,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  answerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    paddingVertical: 15,
    paddingHorizontal: 14,
    ...shadowSoft,
  },
  answerCorrect: { backgroundColor: 'rgba(16,185,129,0.16)', borderColor: C.green },
  answerWrong: { backgroundColor: 'rgba(239,68,68,0.14)', borderColor: C.danger },
  answerDim: { opacity: 0.55 },
  answerLetter: {
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.gold,
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 15,
    lineHeight: 32,
    textAlign: 'center',
    overflow: 'hidden',
  },
  answerText: {
    flex: 1,
    color: C.text,
    fontFamily: F.cairo,
    fontSize: 16,
    lineHeight: 26,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
  },
  feedbackOk: {
    color: C.green,
    fontFamily: F.cairoBold,
    fontSize: 15,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  feedbackBad: {
    color: '#f87171',
    fontFamily: F.cairoBold,
    fontSize: 15,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  primaryBtn: {
    flexDirection: 'row',
    backgroundColor: C.gold,
    borderRadius: R.pill,
    paddingVertical: 15,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,    marginTop: 4,
  },
  primaryBtnText: {
    color: C.ink,
    fontFamily: F.cairoBold,
    fontSize: 16,
    writingDirection: 'rtl',
  },

  resultCard: {
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.xl,
    paddingVertical: 26,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 6,
    ...shadowSoft,
  },
  resultTitle: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 23,
    lineHeight: 34,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  resultPercent: { color: C.goldLight, fontFamily: F.cairoBold, fontSize: 58, lineHeight: 70 },
  resultGrade: {
    color: C.text,
    fontFamily: F.cairoBold,
    fontSize: 16,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  resultStats: { flexDirection: 'row', gap: 10, marginTop: 14 },
  statBox: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.lg,
    gap: 3,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    minWidth: 86,
  },
  statValue: { fontFamily: F.cairoBold, fontSize: 24, lineHeight: 30 },
  statLabel: { color: C.muted, fontFamily: F.cairo, fontSize: 12.5, writingDirection: 'rtl' },
  resultTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10 },
  resultTime: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 14,
    writingDirection: 'rtl',
  },
  actionBtn: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    ...shadowSoft,
  },
  actionBtnText: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 15.5,
    writingDirection: 'rtl',
  },

  reviewCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    ...shadowSoft,
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 8,
  },
  reviewQ: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 19,
    lineHeight: 31,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  reviewRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  reviewOk: {
    flex: 1,
    color: C.green,
    fontFamily: F.cairo,
    fontSize: 14.5,
    lineHeight: 24,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  reviewBad: {
    flex: 1,
    color: '#f87171',
    fontFamily: F.cairo,
    fontSize: 14.5,
    lineHeight: 24,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  sourceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.pill,
    paddingVertical: 7,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(245,158,11,0.10)',
  },
  sourceBtnText: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 13.5,
    writingDirection: 'rtl',
  },
});
