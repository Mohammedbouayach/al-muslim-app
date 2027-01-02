import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, StyleSheet, I18nManager, ActivityIndicator, Image } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Amiri_400Regular, Amiri_700Bold } from '@expo-google-fonts/amiri';
import { Cairo_400Regular, Cairo_700Bold } from '@expo-google-fonts/cairo';
import { BlurView } from 'expo-blur';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G } from './src/theme';
import { Icon } from './src/components/ui';
import HomeScreen from './src/screens/HomeScreen';
import SalahScreen from './src/screens/SalahScreen';
import QuranScreen from './src/screens/QuranScreen';
import AzekarScreen from './src/screens/AzekarScreen';
import TasbihScreen from './src/screens/TasbihScreen';
import MoreScreen from './src/screens/MoreScreen';
import { ensureScheduled } from './src/notifications';
import UpdateNotice from './src/components/UpdateNotice';

I18nManager.allowRTL(true);
I18nManager.forceRTL(true);

// أيقونات من مكتبة @expo/vector-icons (Ionicons + MaterialCommunityIcons)
const TABS = [
  { key: 'home', label: 'الرئيسية', icon: 'ion:home', iconOff: 'ion:home-outline' },
  { key: 'salah', label: 'الصلاة', icon: 'mci:mosque', iconOff: 'mci:mosque-outline' },
  { key: 'quran', label: 'القرآن', icon: 'mci:book-open-page-variant', iconOff: 'mci:book-open-variant' },
  { key: 'azekar', label: 'الأذكار', icon: 'mci:hands-pray', iconOff: 'mci:hand-heart-outline' },
  { key: 'tasbih', label: 'المسبحة', icon: 'mci:counter', iconOff: 'mci:counter' },
  { key: 'more', label: 'المزيد', icon: 'ion:grid', iconOff: 'ion:grid-outline' },
];

export default function App() {
  return (
    <SafeAreaProvider>
      <AppInner />
    </SafeAreaProvider>
  );
}

function AppInner() {
  const insets = useSafeAreaInsets();
  const [fontsLoaded] = useFonts({ Amiri_400Regular, Amiri_700Bold, Cairo_400Regular, Cairo_700Bold });
  const [tab, setTab] = useState('home');
  const [prevTab, setPrevTab] = useState('home');
  const [moreRoute, setMoreRoute] = useState(null);
  useEffect(() => { ensureScheduled(); }, []);

  const go = (t, route) => {
    // الضغط على «المزيد» مرة أخرى يخفيه ويرجع للقسم السابق.
    if (t === 'more' && tab === 'more' && !route) {
      setTab(prevTab === 'more' ? 'home' : prevTab);
      setMoreRoute(null);
      return;
    }
    if (t !== 'more') setPrevTab(t);
    setTab(t);
    if (t === 'more') setMoreRoute(route || null);
  };

  if (!fontsLoaded) {
    return (
      <View style={[styles.root, styles.center]}>
        <StatusBar style="light" />
        <Image source={require('./assets/icon.png')} style={styles.splashLogo} resizeMode="contain" />
        <Text style={styles.loading}>المسلم</Text>
        <ActivityIndicator color={C.gold} size="small" style={styles.splashSpinner} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={[styles.body, { paddingTop: insets.top }]}>
        {tab === 'home' && <HomeScreen go={go} />}
        {tab === 'salah' && <SalahScreen />}
        {tab === 'quran' && <QuranScreen />}
        {tab === 'azekar' && <AzekarScreen />}
        {tab === 'tasbih' && <TasbihScreen />}
        {tab === 'more' && <MoreScreen route={moreRoute} setRoute={setMoreRoute} go={go} />}
      </View>
      <UpdateNotice />
      <BlurView intensity={55} tint="dark" style={styles.tabBarBlur}>
        <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
                onPress={() => go(t.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t.label}
              >
                {active ? (
                  <LinearGradient colors={G.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.pill}>
                    <Icon name={t.icon} size={21} color="#fff" />
                  </LinearGradient>
                ) : (
                  <View style={styles.pill}>
                    <Icon name={t.iconOff} size={21} color={C.muted} />
                  </View>
                )}
                <Text style={[styles.label, active && styles.labelActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  splashLogo: { width: 110, height: 110, borderRadius: 28 },
  loading: { color: C.cream, fontFamily: F.amiri, fontSize: 34, lineHeight: 48, marginTop: 14 },
  splashSpinner: { marginTop: 10 },
  body: { flex: 1 },
  pressed: { opacity: 0.7 },
  tabBarBlur: {
    borderTopWidth: 1,
    borderTopColor: C.borderSoft,
    backgroundColor: 'rgba(28,25,23,0.82)',
  },
  tabBar: {
    flexDirection: 'row',
    paddingTop: 8,
    paddingHorizontal: 6,
  },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  pill: {
    minWidth: 52,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontFamily: F.cairo, fontSize: 11, color: C.muted },
  labelActive: { color: C.goldLight, fontFamily: F.cairoBold },
});
