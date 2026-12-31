// شاشة «المزيد»: قائمة الأقسام الإضافية، وتوجيه داخلي بسيط دون مكتبة تنقّل.
// route === null  -> القائمة
// route === 'hadith' | 'quotes' | 'books' | 'articles' | 'stories' | 'zakat'
//                 -> الشاشة الفرعية مع زر رجوع يستدعي setRoute(null)
import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum } from '../theme';
import { Icon, IconMedallion, IconButton, ListCard, useHardwareBack } from '../components/ui';
import { recordActivity } from '../activity';
import HadithScreen from './HadithScreen';
import QuotesScreen from './QuotesScreen';
import LibraryScreen from './LibraryScreen';
import StoriesScreen from './StoriesScreen';
import ZakatScreen from './ZakatScreen';
import NamesScreen from './NamesScreen';
import QuizScreen from './QuizScreen';
import KidsScreen from './KidsScreen';
import SearchScreen from './SearchScreen';
import MediaScreen from './MediaScreen';
import TafsirScreen from './TafsirScreen';
import OccasionsScreen from './OccasionsScreen';
import NotificationSettings from './NotificationSettings';
import FavoritesScreen from './FavoritesScreen';
import AchievementsScreen from './AchievementsScreen';

const ITEMS = [
  {
    route: 'favorites',
    title: 'مفضلاتي',
    desc: 'كل ما حفظته من الأقسام في مكان واحد',
    icon: 'ion:heart', gradient: G.rose,
  },
  {
    route: 'achievements',
    title: 'إنجازاتي',
    desc: 'سلسلة الأيام والشارات وتقدّمك',
    icon: 'ion:trophy', gradient: G.gold,
  },
  {
    route: 'hadith',
    title: 'الحديث النبوي',
    desc: 'أحاديث مصنّفة في أبواب، مع الشرح والدرجة',
    icon: 'mci:script-text', gradient: G.violet,
  },
  {
    route: 'quotes',
    title: 'الاقتباسات',
    desc: 'حكم وأقوال مأثورة مع المفضلة والمشاركة',
    icon: 'mci:format-quote-open', gradient: G.rose,
  },
  {
    route: 'books',
    title: 'الكتب',
    desc: 'مكتبة إسلامية للقراءة والتحميل',
    icon: 'mci:bookshelf', gradient: G.emerald,
  },
  {
    route: 'articles',
    title: 'المقالات',
    desc: 'مقالات في العقيدة والفقه والأخلاق',
    icon: 'mci:newspaper-variant', gradient: G.sky,
  },
  {
    route: 'stories',
    title: 'قصص الأنبياء',
    desc: 'سير الأنبياء عليهم السلام بالتفصيل',
    icon: 'mci:feather', gradient: G.teal,
  },
  {
    route: 'zakat',
    title: 'حاسبة الزكاة',
    desc: 'حساب زكاة المال والذهب والفضة وعروض التجارة',
    icon: 'mci:scale-balance', gradient: G.gold,
  },
  { route: 'names', title: 'أسماء الله الحسنى', desc: '٩٩ اسماً بالمعنى والشرح والحفظ', icon: 'mci:star-four-points', gradient: G.indigo },
  { route: 'quiz', title: 'الأسئلة والاختبارات', desc: '٥٨٢٠ سؤالاً في ٩٧ موضوعاً', icon: 'ion:help-circle', gradient: G.orange },
  { route: 'audios', title: 'المحاضرات الصوتية', desc: 'استمع لمحاضرات ودروس صوتية', icon: 'mci:headphones', gradient: G.violet },
  { route: 'videos', title: 'المحاضرات المرئية', desc: 'دروس ومحاضرات بالفيديو', icon: 'mci:video', gradient: G.ruby },
  { route: 'khotab', title: 'الخطب', desc: 'خطب جمعة ومحاضرات مكتوبة ومسموعة', icon: 'mci:microphone', gradient: G.emerald },
  { route: 'fatwa', title: 'الفتاوى', desc: 'فتاوى شرعية موثقة', icon: 'mci:gavel', gradient: G.sky },
  { route: 'tafsir', title: 'التفسير الميسّر', desc: 'تفسير آيات القرآن الكريم', icon: 'mci:book-open-variant', gradient: G.gold },
  { route: 'occasions', title: 'المناسبات الإسلامية', desc: 'عدّ تنازلي لأقرب مناسبة', icon: 'mci:calendar-star', gradient: G.teal },
  { route: 'kids', title: 'ركن الأطفال', desc: 'أذكار وقصص واختبارات للأطفال', icon: 'mci:teddy-bear', gradient: G.rose },
  { route: 'search', title: 'البحث الموحد', desc: 'ابحث في كل أقسام التطبيق', icon: 'ion:search', gradient: G.ruby },
  { route: 'notifications', title: 'إشعارات الصلاة', desc: 'تنبيه عند دخول وقت الصلاة', icon: 'ion:notifications', gradient: G.orange },
];

function renderSubScreen(route, go, setRoute) {
  switch (route) {
    case 'hadith':
      return <HadithScreen />;
    case 'quotes':
      return <QuotesScreen />;
    case 'books':
      return <LibraryScreen type="books" />;
    case 'articles':
      return <LibraryScreen type="articles" />;
    case 'stories':
      return <StoriesScreen />;
    case 'zakat':
      return <ZakatScreen />;
    case 'names': return <NamesScreen />;
    case 'quiz': return <QuizScreen />;
    case 'audios': return <MediaScreen type="audios" />;
    case 'videos': return <MediaScreen type="videos" />;
    case 'khotab': return <MediaScreen type="khotab" />;
    case 'fatwa': return <MediaScreen type="fatwa" />;
    case 'tafsir': return <TafsirScreen />;
    case 'occasions': return <OccasionsScreen />;
    case 'kids': return <KidsScreen go={go} />;
    case 'search': return <SearchScreen go={go} />;
    case 'notifications': return <NotificationSettings />;
    case 'favorites': return <FavoritesScreen onNavigate={setRoute} />;
    case 'achievements': return <AchievementsScreen />;
    default:
      return null;
  }
}

export default function MoreScreen({ route, setRoute, go: appGo }) {
  const go = typeof setRoute === 'function' ? setRoute : () => {};
  const active = ITEMS.find((i) => i.route === route) || null;

  // نشاط اليوم لسلسلة الأيام (مرة عند فتح القسم).
  useEffect(() => { recordActivity(); }, []);
  // زر رجوع أندرويد: من الشاشة الفرعية إلى القائمة (الشاشات الداخلية
  // ذات المراحل تعالج رجوعها أولاً عبر useHardwareBack الخاص بها).
  // تسجيل واحد عند التركيب: مستمعات الشاشات الفرعية تُسجَّل بعده
  // فتُستدعى أولاً (LIFO) وترجع خطوة داخلها قبل الخروج للقائمة.
  const routeRef = useRef(route);
  routeRef.current = route;
  useHardwareBack(() => {
    if (!routeRef.current) return false;
    go(null);
    return true;
  });

  // ---------- الشاشة الفرعية ----------
  if (active) {
    return (
      <View style={styles.root}>
        <View style={styles.subHeader}>
          <IconButton
            icon="ion:arrow-forward"
            onPress={() => go(null)}
            label="رجوع إلى قائمة المزيد"
            size={40}
            iconSize={19}
          />
          <Text style={styles.subTitle} numberOfLines={1}>المزيد</Text>
        </View>
        <View style={styles.subBody}>{renderSubScreen(active.route, appGo, go)}</View>
      </View>
    );
  }

  // ---------- القائمة ----------
  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.menuContent}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <IconMedallion icon="ion:grid" gradient={G.gold} size={60} iconSize={30} />
          <Text style={styles.title}>المزيد</Text>
          <Text style={styles.subtitle}>
            {arNum(ITEMS.length)} أقسام للقراءة والفائدة اليومية
          </Text>
          <View style={styles.heroOrnament}>
            <View style={styles.ornamentLine} />
            <Icon name="mci:star-four-points" size={15} color={C.goldLight} />
            <View style={styles.ornamentLine} />
          </View>
        </LinearGradient>

        <View style={styles.list}>
          {ITEMS.map((item) => (
            <ListCard
              key={item.route}
              icon={item.icon}
              gradient={item.gradient}
              title={item.title}
              desc={item.desc}
              onPress={() => go(item.route)}
            />
          ))}
        </View>

        <View style={styles.footer}>
          <Icon name="mci:star-four-points" size={14} color={C.gold} />
          <Text style={styles.footerText}>تقبّل الله منّا ومنكم</Text>
          <Icon name="mci:star-four-points" size={14} color={C.gold} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  menuContent: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 44 },
  hero: {
    alignItems: 'center', borderRadius: R.xl, borderWidth: 1, borderColor: C.borderSoft,
    paddingVertical: 24, paddingHorizontal: 20, marginBottom: 18,
  },
  title: {
    color: C.cream, fontFamily: F.amiri, fontSize: 40, lineHeight: 56,
    textAlign: 'center', writingDirection: 'rtl', marginTop: 8,
  },
  subtitle: {
    color: C.muted, fontFamily: F.cairo, fontSize: 14,
    textAlign: 'center', writingDirection: 'rtl',
  },
  heroOrnament: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  ornamentLine: { width: 52, height: 1, backgroundColor: C.borderSoft },
  list: { gap: 12 },
  footer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 28,
  },
  footerText: { color: C.muted, fontFamily: F.amiriRegular, fontSize: 16, writingDirection: 'rtl' },
  subHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingTop: 8, paddingBottom: 2,
  },
  subTitle: {
    color: C.muted, fontFamily: F.cairoBold, fontSize: 13.5, lineHeight: 20,
    textAlign: 'right', writingDirection: 'rtl',
  },
  subBody: { flex: 1 },
});
