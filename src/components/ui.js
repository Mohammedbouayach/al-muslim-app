// مكوّنات واجهة مشتركة — أيقونات من مكتبة @expo/vector-icons فقط
// (Ionicons + MaterialCommunityIcons)، بلا إيموجي وبلا رسوم مخصصة.
import React, { useEffect, useRef } from 'react';
import { View, Text, Pressable, TextInput, StyleSheet, ActivityIndicator, BackHandler, Platform } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, shadowSoft } from '../theme';

// Icon: name بصيغة "ion:home" أو "mci:mosque" — الافتراضي Ionicons
export function Icon({ name, size = 22, color = C.goldLight, style }) {
  if (!name) return null;
  const [lib, glyph] = name.includes(':') ? name.split(/:(.+)/).filter(Boolean) : ['ion', name];
  const Comp = lib === 'mci' ? MaterialCommunityIcons : Ionicons;
  return <Comp name={glyph} size={size} color={color} style={style} />;
}

// ميدالية أيقونة بتدرّج جوهري
export function IconMedallion({ icon, gradient = G.gold, size = 52, iconSize = 26, radius }) {
  return (
    <LinearGradient
      colors={gradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.medallion,
        { width: size, height: size, borderRadius: radius ?? size * 0.32 },
      ]}
    >
      <Icon name={icon} size={iconSize} color="#fff" />
    </LinearGradient>
  );
}

// رأس شاشة موحّد: أيقونة + عنوان + وصف + زر رجوع/إجراءات اختيارية
export function ScreenHeader({ icon, gradient = G.gold, title, subtitle, onBack, right }) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="رجوع"
          hitSlop={8}
          style={({ pressed }) => [styles.headerBtn, pressed && styles.pressed]}
        >
          <Icon name="ion:arrow-forward" size={20} color={C.cream} />
        </Pressable>
      ) : icon ? (
        <IconMedallion icon={icon} gradient={gradient} size={48} iconSize={24} />
      ) : null}
      <View style={styles.headerText}>
        <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
        {!!subtitle && <Text style={styles.headerSub} numberOfLines={2}>{subtitle}</Text>}
      </View>
      {right || null}
    </View>
  );
}

// شريط بحث بأيقونة وزر مسح
export function SearchBar({ value, onChangeText, placeholder = 'ابحث…', style }) {
  return (
    <View style={[styles.search, style]}>
      <Icon name="ion:search" size={19} color={C.faint} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.faint}
        style={styles.searchInput}
        textAlign="right"
        returnKeyType="search"
      />
      {!!value && (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel="مسح البحث"
          hitSlop={8}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Icon name="ion:close-circle" size={20} color={C.faint} />
        </Pressable>
      )}
    </View>
  );
}

// شريحة تصفية
export function Chip({ label, icon, active, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
    >
      {!!icon && <Icon name={icon} size={15} color={active ? C.ink : C.goldLight} />}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

// زر أيقونة دائري
export function IconButton({ icon, onPress, label, size = 40, iconSize = 20, color = C.cream, active, style }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconBtn,
        { width: size, height: size, borderRadius: size / 2 },
        active && styles.iconBtnActive,
        pressed && styles.pressed,
        style,
      ]}
    >
      <Icon name={icon} size={iconSize} color={active ? C.ink : color} />
    </Pressable>
  );
}

// زر مفضلة قلب
export function FavoriteButton({ active, onPress, size = 38 }) {
  return (
    <IconButton
      icon={active ? 'ion:heart' : 'ion:heart-outline'}
      onPress={onPress}
      label={active ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
      size={size}
      iconSize={19}
      color={active ? C.rose : C.muted}
    />
  );
}

// زر رئيسي ذهبي متدرّج / ثانوي بإطار
export function PrimaryButton({ title, icon, onPress, style, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [pressed && styles.pressed, disabled && styles.disabled, style]}
    >
      <LinearGradient colors={G.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.primaryBtn}>
        {!!icon && <Icon name={icon} size={19} color="#fff" />}
        <Text style={styles.primaryBtnText}>{title}</Text>
      </LinearGradient>
    </Pressable>
  );
}

export function OutlineButton({ title, icon, onPress, style }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.outlineBtn, pressed && styles.pressed, style]}
    >
      {!!icon && <Icon name={icon} size={18} color={C.goldLight} />}
      <Text style={styles.outlineBtnText}>{title}</Text>
    </Pressable>
  );
}

// بطاقة قائمة موحّدة: ميدالية + عنوان + وصف + سهم
export function ListCard({ icon, gradient = G.gold, title, desc, meta, onPress, right, style }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [styles.listCard, pressed && styles.cardPressed, style]}
    >
      {!!icon && <IconMedallion icon={icon} gradient={gradient} size={50} iconSize={24} />}
      <View style={styles.listCardText}>
        <Text style={styles.listCardTitle} numberOfLines={2}>{title}</Text>
        {!!desc && <Text style={styles.listCardDesc} numberOfLines={2}>{desc}</Text>}
        {!!meta && <Text style={styles.listCardMeta}>{meta}</Text>}
      </View>
      {right || <Icon name="ion:chevron-back" size={18} color={C.faint} />}
    </Pressable>
  );
}

// حالة فارغة / خطأ / تحميل
export function EmptyState({ icon = 'ion:search-outline', title, message, actionTitle, onAction }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={34} color={C.goldLight} />
      </View>
      {!!title && <Text style={styles.emptyTitle}>{title}</Text>}
      {!!message && <Text style={styles.emptyMsg}>{message}</Text>}
      {!!actionTitle && <OutlineButton title={actionTitle} icon="ion:refresh" onPress={onAction} style={styles.emptyAction} />}
    </View>
  );
}

export function ErrorState({ message = 'تعذّر التحميل، تحقق من الاتصال بالإنترنت.', onRetry }) {
  return (
    <EmptyState
      icon="ion:cloud-offline-outline"
      title="حدث خلل"
      message={message}
      actionTitle={onRetry ? 'إعادة المحاولة' : undefined}
      onAction={onRetry}
    />
  );
}

export function LoadingState({ message = 'جارٍ التحميل…' }) {
  return (
    <View style={styles.empty}>
      <ActivityIndicator color={C.gold} size="large" />
      <Text style={styles.emptyMsg}>{message}</Text>
    </View>
  );
}

// عنوان قسم داخل الشاشة
export function SectionTitle({ icon, title, actionTitle, onAction }) {
  return (
    <View style={styles.sectionTitleRow}>
      {!!icon && <Icon name={icon} size={19} color={C.goldLight} />}
      <Text style={styles.sectionTitle}>{title}</Text>
      {!!actionTitle && (
        <Pressable onPress={onAction} accessibilityRole="button" hitSlop={8} style={({ pressed }) => pressed && styles.pressed}>
          <Text style={styles.sectionAction}>{actionTitle}</Text>
        </Pressable>
      )}
    </View>
  );
}

// شارة صغيرة
export function Badge({ icon, label, color = C.goldLight }) {
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      {!!icon && <Icon name={icon} size={13} color={color} />}
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}


// مسافة سفلية آمنة فوق شريط التبويبات (الشريط داخل التخطيط، لكن نترك
// هوامش تنفّس حتى لا يلتصق آخر عنصر به على الهواتف الصغيرة).
export const BOTTOM_CLEARANCE = 44;

// زر رجوع أندرويد: يرجع خطوة داخل الشاشة بدل الخروج من التطبيق.
// handler يرجع true إن عالج الرجوع. يُفعَّل فقط عندما enabled.
export function useHardwareBack(handler, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      try { return ref.current() === true; } catch (e) { return false; }
    });
    return () => sub.remove();
  }, [enabled]);
}

// شريط تقدّم ذهبي (إنجازات/حفظ/ختمة)
export function ProgressBar({ ratio = 0, height = 9, gradient = G.gold, style }) {
  const pct = Math.max(0, Math.min(1, Number(ratio) || 0)) * 100;
  return (
    <View style={[styles.progressTrack, { height, borderRadius: height / 2 }, style]}>
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ width: `${pct}%`, height: '100%', borderRadius: height / 2 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.45 },
  medallion: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    ...shadowSoft,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  headerText: { flex: 1 },
  headerTitle: { fontFamily: F.amiri, fontSize: 27, lineHeight: 38, color: C.cream, textAlign: 'right' },
  headerSub: { fontFamily: F.cairo, fontSize: 13, lineHeight: 20, color: C.muted, textAlign: 'right' },
  headerBtn: {
    width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderSoft,
  },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.pill, paddingHorizontal: 16, paddingVertical: 4, minHeight: 50,
  },
  searchInput: { flex: 1, fontFamily: F.cairo, fontSize: 15, lineHeight: 24, color: C.text, paddingVertical: 8, includeFontPadding: false },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.pill, paddingHorizontal: 14, paddingVertical: 8,
  },
  chipActive: { backgroundColor: C.gold, borderColor: C.gold },
  chipText: { fontFamily: F.cairoBold, fontSize: 13, lineHeight: 20, color: C.muted },
  chipTextActive: { color: C.ink },
  iconBtn: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderSoft,
  },
  iconBtnActive: { backgroundColor: C.gold, borderColor: C.gold },
  primaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderRadius: R.pill, paddingHorizontal: 22, paddingVertical: 13, ...shadowSoft,
  },
  primaryBtnText: { fontFamily: F.cairoBold, fontSize: 15.5, lineHeight: 24, color: '#fff' },
  outlineBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1, borderColor: C.borderSoft, backgroundColor: C.surface,
    borderRadius: R.pill, paddingHorizontal: 20, paddingVertical: 11,
  },
  outlineBtnText: { fontFamily: F.cairoBold, fontSize: 14.5, lineHeight: 22, color: C.goldLight },
  listCard: {
    flexDirection: 'row', alignItems: 'center', gap: 13,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
    borderRadius: R.lg, padding: 14, ...shadowSoft,
  },
  cardPressed: { opacity: 0.8, borderColor: C.borderSoft },
  listCardText: { flex: 1 },
  listCardTitle: { fontFamily: F.cairoBold, fontSize: 16, lineHeight: 24, color: C.text, textAlign: 'right' },
  listCardDesc: { fontFamily: F.cairo, fontSize: 13, lineHeight: 20, color: C.muted, textAlign: 'right', marginTop: 2 },
  listCardMeta: { fontFamily: F.cairo, fontSize: 12, lineHeight: 18, color: C.faint, textAlign: 'right', marginTop: 4 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 44, paddingHorizontal: 28, gap: 8 },
  emptyIcon: {
    width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderSoft, marginBottom: 6,
  },
  emptyTitle: { fontFamily: F.cairoBold, fontSize: 17, lineHeight: 26, color: C.text, textAlign: 'center' },
  emptyMsg: { fontFamily: F.cairo, fontSize: 14, lineHeight: 23, color: C.muted, textAlign: 'center' },
  emptyAction: { marginTop: 10 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22, marginBottom: 12 },
  sectionTitle: { flex: 1, fontFamily: F.amiri, fontSize: 22, lineHeight: 32, color: C.cream, textAlign: 'right' },
  sectionAction: { fontFamily: F.cairoBold, fontSize: 13, color: C.goldLight },
  progressTrack: { backgroundColor: C.panel2, overflow: 'hidden', width: '100%' },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start',
    borderWidth: 1, borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 3,
    backgroundColor: 'rgba(245,158,11,0.08)',
  },
  badgeText: { fontFamily: F.cairoBold, fontSize: 12, lineHeight: 18 },
});
