import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
let Updates = null;
try {
  // eslint-disable-next-line global-require
  Updates = require('expo-updates');
} catch (e) {
  Updates = null;
}
import { C, F, G, R, shadow } from '../theme';
import { num } from '../utils/numbers';
import { Icon } from './ui';
import appJson from '../../app.json';

// ---------------------------------------------------------------------------
// إعلان التحديث داخل التطبيق
//
// نوعان:
// 1) تحديث كبير (نسخة أصلية جديدة): يقرأ التطبيق ملف update.json من مستودع
//    GitHub، فإذا كانت النسخة المعلنة أحدث من المثبّتة ظهر إعلان فيه زر
//    «تحميل التحديث» يفتح رابط التحميل مباشرة.
// 2) تحديث هوائي صغير: إذا وصل تحديث OTA جاهز، يظهر إعلان فيه زر
//    «تطبيق التحديث الآن» يعيد تشغيل التطبيق بالتحديث دون تحميل APK.
//
// لإعلان نسخة كبيرة جديدة: ارفع رقم version في app.json وابنِ APK، ثم حدّث
// update.json في المستودع بنفس الرقم ورابط تحميل البناء وادفعه إلى GitHub.
// ---------------------------------------------------------------------------

const CURRENT_VERSION = appJson?.expo?.version || '1.3.0';
const UPDATE_INFO_URL =
  'https://raw.githubusercontent.com/Mohammedbouayach/al-muslim-app/main/update.json';
const DEFAULT_DOWNLOAD_URL =
  'https://expo.dev/accounts/medkoxco/projects/al-muslim/builds';
const DISMISS_KEY = 'update-notice-dismissed-version';

function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

export default function UpdateNotice() {
  const [notice, setNotice] = useState(null); // {kind:'native'|'ota', ...}
  const checking = useRef(false);
  const lastCheck = useRef(0);

  const check = useCallback(async () => {
    if (checking.current) return;
    if (Date.now() - lastCheck.current < 5 * 60 * 1000) return;
    checking.current = true;
    lastCheck.current = Date.now();
    try {
      // 1) نسخة أصلية أحدث معلنة في update.json
      try {
        const res = await fetch(`${UPDATE_INFO_URL}?t=${Date.now()}`);
        if (res.ok) {
          const info = await res.json();
          const latest = info?.latestVersion;
          if (latest && compareVersions(latest, CURRENT_VERSION) > 0) {
            const force =
              info.forceUpdate === true ||
              (info.minVersion &&
                compareVersions(info.minVersion, CURRENT_VERSION) > 0);
            if (!force) {
              const dismissed = await AsyncStorage.getItem(DISMISS_KEY);
              if (dismissed === latest) return;
            }
            setNotice({
              kind: 'native',
              version: latest,
              force: !!force,
              message:
                info.message ||
                'صدر تحديث كبير جديد للتطبيق، حمّله الآن للاستفادة من الميزات الجديدة.',
              downloadUrl: info.downloadUrl || DEFAULT_DOWNLOAD_URL,
            });
            return;
          }
        }
      } catch (e) {
        // لا اتصال أو الملف غير موجود بعد: نتابع بصمت
      }

      // 2) تحديث هوائي جاهز للتطبيق
      if (!__DEV__ && Updates) {
        try {
          const result = await Updates.checkForUpdateAsync();
          if (result.isAvailable) {
            await Updates.fetchUpdateAsync();
            setNotice({ kind: 'ota' });
          }
        } catch (e) {
          // التحديث الهوائي غير متاح في هذه النسخة
        }
      }
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, [check]);

  if (!notice) return null;

  const dismiss = async () => {
    if (notice.kind === 'native' && notice.version) {
      AsyncStorage.setItem(DISMISS_KEY, notice.version).catch(() => {});
    }
    setNotice(null);
  };

  const act = async () => {
    if (notice.kind === 'ota') {
      try {
        await Updates?.reloadAsync();
      } catch (e) {
        setNotice(null);
      }
      return;
    }
    Linking.openURL(notice.downloadUrl).catch(() => {});
  };

  return (
    <View style={styles.wrap}>
      <LinearGradient
        colors={G.emerald}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        <View style={styles.headRow}>
          <Icon name="ion:cloud-download" size={24} color="#fff" />
          <Text style={styles.title}>
            {notice.kind === 'ota'
              ? 'تحديث جديد جاهز'
              : `تحديث كبير متاح: النسخة ${num(notice.version)}`}
          </Text>
          {!notice.force && (
            <Pressable
              onPress={dismiss}
              accessibilityRole="button"
              accessibilityLabel="إخفاء إعلان التحديث"
              hitSlop={8}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Icon name="ion:close-circle" size={22} color="rgba(255,255,255,0.85)" />
            </Pressable>
          )}
        </View>
        <Text style={styles.message}>
          {notice.kind === 'ota'
            ? 'وصل تحديث جديد للتطبيق، طبّقه الآن دون تحميل التطبيق من جديد.'
            : notice.message}
        </Text>
        <View style={styles.actions}>
          <Pressable
            onPress={act}
            accessibilityRole="button"
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Icon
              name={notice.kind === 'ota' ? 'ion:refresh' : 'ion:download'}
              size={18}
              color="#052e1b"
            />
            <Text style={styles.primaryText}>
              {notice.kind === 'ota' ? 'تطبيق التحديث الآن' : 'تحميل التحديث'}
            </Text>
          </Pressable>
          {!notice.force && (
            <Pressable
              onPress={dismiss}
              accessibilityRole="button"
              style={({ pressed }) => [styles.laterBtn, pressed && styles.pressed]}
            >
              <Text style={styles.laterText}>لاحقاً</Text>
            </Pressable>
          )}
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingBottom: 8 },
  card: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    borderRadius: R.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...shadow,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  title: {
    flex: 1,
    fontFamily: F.cairoBold,
    fontSize: 16,
    color: '#fff',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  message: {
    fontFamily: F.cairo,
    fontSize: 13,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.92)',
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: 5,
  },
  actions: { flexDirection: 'row', gap: 10, marginTop: 11 },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: R.pill,
    paddingVertical: 10,
    minHeight: 44,
  },
  primaryText: { fontFamily: F.cairoBold, fontSize: 14, color: '#052e1b' },
  laterBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    borderRadius: R.pill,
    paddingHorizontal: 18,
    minHeight: 44,
  },
  laterText: { fontFamily: F.cairoBold, fontSize: 14, color: '#fff' },
  pressed: { opacity: 0.78 },
});
