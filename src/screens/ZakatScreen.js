// حاسبة الزكاة: المال، عروض التجارة، الذهب (غرامات + عيار)، الفضة.
// النصاب = 85 غراماً من الذهب الخالص (عيار 24)، والمقدار = 2.5٪ مما بلغ النصاب.
// سعر غرام الذهب (عيار 24) وسعر غرام الفضة يُدخلهما المستخدم حسب سوقه؛
// لا أسعار مدمجة حتى لا تصبح قديمة. المدخلات تُحفظ في AsyncStorage.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  Share,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, R, arNum, shadowSoft } from '../theme';
import { Icon, IconMedallion, ScreenHeader, SectionTitle } from '../components/ui';

const NISAB_GOLD_GRAMS = 85;
const ZAKAT_RATE = 0.025;
const KARATS = [24, 22, 21, 18, 14];
const STORAGE_KEY = 'zakat-inputs';
const SILVER_GRADIENT = ['#cbd5e1', '#64748b'];

const EMPTY = {
  money: '',
  trade: '',
  goldGrams: '',
  karat: 24,
  silverGrams: '',
  goldPrice: '',
  silverPrice: '',
  debts: '',
};

// قبول الأرقام العربية المشرقية والمغربية والفواصل.
function parseNumber(value) {
  if (value == null) return 0;
  const latin = String(value)
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٬,\s]/g, '')
    .replace(/٫/g, '.');
  const n = Number(latin);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// تنسيق مبلغ: فواصل آلاف + منزلتان عشريتان + أرقام عربية.
function formatMoney(value) {
  const n = Number(value) || 0;
  const fixed = n.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return arNum(`${grouped}٫${decPart}`);
}

function formatGrams(value) {
  const n = Number(value) || 0;
  const text = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
  return arNum(text.replace('.', '٫'));
}

export default function ZakatScreen() {
  const [inputs, setInputs] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') {
            setInputs({ ...EMPTY, ...parsed });
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const update = useCallback((key, value) => {
    setInputs((prev) => {
      const next = { ...prev, [key]: value };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setInputs(EMPTY);
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  }, []);

  const calc = useMemo(() => {
    const money = parseNumber(inputs.money);
    const trade = parseNumber(inputs.trade);
    const goldGrams = parseNumber(inputs.goldGrams);
    const karat = KARATS.includes(Number(inputs.karat)) ? Number(inputs.karat) : 24;
    const silverGrams = parseNumber(inputs.silverGrams);
    const goldPrice = parseNumber(inputs.goldPrice); // سعر غرام عيار 24
    const silverPrice = parseNumber(inputs.silverPrice);
    const debts = parseNumber(inputs.debts);

    const pureGoldGrams = (goldGrams * karat) / 24;
    const goldValue = pureGoldGrams * goldPrice;
    const silverValue = silverGrams * silverPrice;
    const assets = money + trade + goldValue + silverValue;
    const total = Math.max(0, assets - debts);
    const nisabValue = NISAB_GOLD_GRAMS * goldPrice;
    const hasPrice = goldPrice > 0;
    const reachedNisab = hasPrice && total >= nisabValue;
    const zakat = reachedNisab ? total * ZAKAT_RATE : 0;
    const progress =
      hasPrice && nisabValue > 0 ? Math.min(1, total / nisabValue) : 0;
    const hasAnyInput = assets > 0 || debts > 0;

    return {
      money,
      trade,
      goldGrams,
      karat,
      silverGrams,
      goldPrice,
      silverPrice,
      debts,
      pureGoldGrams,
      goldValue,
      silverValue,
      assets,
      total,
      nisabValue,
      hasPrice,
      reachedNisab,
      zakat,
      progress,
      hasAnyInput,
    };
  }, [inputs]);

  const shareResult = useCallback(async () => {
    const lines = ['حساب الزكاة', ''];
    if (calc.money) lines.push(`المال النقدي: ${formatMoney(calc.money)} درهم`);
    if (calc.trade) lines.push(`عروض التجارة: ${formatMoney(calc.trade)} درهم`);
    if (calc.goldGrams) {
      lines.push(
        `الذهب: ${formatGrams(calc.goldGrams)} غ عيار ${arNum(calc.karat)} = ${formatMoney(calc.goldValue)} درهم`
      );
    }
    if (calc.silverGrams) {
      lines.push(
        `الفضة: ${formatGrams(calc.silverGrams)} غ = ${formatMoney(calc.silverValue)} درهم`
      );
    }
    if (calc.debts) lines.push(`الديون المستحقة: -${formatMoney(calc.debts)} درهم`);
    lines.push(`المجموع الخاضع للزكاة: ${formatMoney(calc.total)} درهم`);
    if (calc.hasPrice) {
      lines.push(`النصاب (${arNum(NISAB_GOLD_GRAMS)} غ ذهب): ${formatMoney(calc.nisabValue)} درهم`);
    }
    lines.push(
      calc.reachedNisab
        ? `الزكاة المستحقة (٢٫٥٪): ${formatMoney(calc.zakat)} درهم`
        : 'لم يبلغ المال النصاب، فلا زكاة مستحقة.'
    );
    try {
      await Share.share({ title: 'حساب الزكاة', message: lines.join('\n') });
    } catch (e) {
      // إلغاء المشاركة: لا شيء يُفعل.
    }
  }, [calc]);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader
          icon="mci:scale-balance"
          gradient={G.emerald}
          title="حاسبة الزكاة"
          subtitle="المال وعروض التجارة والذهب والفضة"
        />
        <Text style={styles.intro}>
          أدخل أموالك وسعر الذهب اليوم، وستحسب الحاسبة النصاب
          ({arNum(NISAB_GOLD_GRAMS)} غراماً من الذهب الخالص) والزكاة المستحقة
          بنسبة {arNum('2.5')}٪.
        </Text>

        {/* الأسعار */}
        <SectionTitle icon="mci:cash" title="أسعار اليوم" />
        <Field
          icon="mci:gold"
          gradient={G.gold}
          label="سعر غرام الذهب عيار ٢٤ (درهم)"
          hint="ضروري لحساب النصاب وقيمة الذهب"
          value={inputs.goldPrice}
          onChangeText={(v) => update('goldPrice', v)}
          placeholder="مثال: ٧٥٠"
        />
        <Field
          icon="mci:podium-silver"
          gradient={SILVER_GRADIENT}
          label="سعر غرام الفضة (درهم) — اختياري"
          hint="يلزم فقط إذا أدخلت فضة"
          value={inputs.silverPrice}
          onChangeText={(v) => update('silverPrice', v)}
          placeholder="مثال: ٩"
        />

        {/* الأموال */}
        <SectionTitle icon="mci:wallet" title="الأموال الخاضعة للزكاة" />
        <Field
          icon="mci:wallet"
          gradient={G.emerald}
          label="المال النقدي والحسابات (درهم)"
          value={inputs.money}
          onChangeText={(v) => update('money', v)}
          placeholder="٠"
        />
        <Field
          icon="mci:store"
          gradient={G.violet}
          label="عروض التجارة بقيمتها الحالية (درهم)"
          value={inputs.trade}
          onChangeText={(v) => update('trade', v)}
          placeholder="٠"
        />
        <Field
          icon="mci:gold"
          gradient={G.gold}
          label="الذهب (غرام)"
          value={inputs.goldGrams}
          onChangeText={(v) => update('goldGrams', v)}
          placeholder="٠"
        />
        <View style={styles.karatLabelRow}>
          <Icon name="ion:diamond" size={16} color={C.goldLight} />
          <Text style={styles.karatLabel}>عيار الذهب</Text>
        </View>
        <View style={styles.karatRow}>
          {KARATS.map((k) => {
            const active = Number(inputs.karat) === k;
            return (
              <Pressable
                key={k}
                onPress={() => update('karat', k)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.karatChip,
                  active && styles.karatChipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.karatText, active && styles.karatTextActive]}>
                  {arNum(k)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {calc.goldGrams > 0 ? (
          <Text style={styles.hint}>
            يعادل {formatGrams(calc.pureGoldGrams)} غراماً من الذهب الخالص
            {calc.hasPrice ? ` بقيمة ${formatMoney(calc.goldValue)} درهم` : ''}
          </Text>
        ) : null}
        <Field
          icon="mci:podium-silver"
          gradient={SILVER_GRADIENT}
          label="الفضة (غرام)"
          value={inputs.silverGrams}
          onChangeText={(v) => update('silverGrams', v)}
          placeholder="٠"
        />
        {calc.silverGrams > 0 && calc.silverPrice === 0 ? (
          <View style={styles.warningRow}>
            <Icon name="ion:warning" size={16} color={C.goldLight} />
            <Text style={styles.warning}>أدخل سعر غرام الفضة أعلاه حتى تُحتسب قيمتها.</Text>
          </View>
        ) : null}
        <Field
          icon="mci:hand-coin"
          gradient={G.rose}
          label="الديون المستحقة عليك (درهم) — اختياري"
          hint="تُخصم من المجموع عند من يقول بخصمها"
          value={inputs.debts}
          onChangeText={(v) => update('debts', v)}
          placeholder="٠"
        />

        {/* النتيجة */}
        <LinearGradient colors={G.heroGold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.resultCard}>
          <View style={styles.resultHead}>
            <IconMedallion icon="ion:calculator" gradient={G.gold} size={46} iconSize={23} />
            <Text style={styles.resultEyebrow}>النتيجة</Text>
          </View>

          <BreakdownRow icon="mci:wallet" label="المال النقدي" value={calc.money} />
          <BreakdownRow icon="mci:store" label="عروض التجارة" value={calc.trade} />
          <BreakdownRow
            icon="mci:gold"
            label={`الذهب (${formatGrams(calc.goldGrams)} غ عيار ${arNum(calc.karat)})`}
            value={calc.goldValue}
          />
          <BreakdownRow
            icon="mci:podium-silver"
            label={`الفضة (${formatGrams(calc.silverGrams)} غ)`}
            value={calc.silverValue}
          />
          {calc.debts > 0 ? (
            <BreakdownRow icon="mci:hand-coin" label="الديون المستحقة" value={-calc.debts} />
          ) : null}
          <View style={styles.divider} />
          <BreakdownRow icon="mci:scale-balance" label="المجموع الخاضع للزكاة" value={calc.total} strong />
          {calc.hasPrice ? (
            <BreakdownRow
              icon="ion:checkmark-circle"
              label={`النصاب (${arNum(NISAB_GOLD_GRAMS)} غ ذهب خالص)`}
              value={calc.nisabValue}
            />
          ) : null}

          {calc.hasPrice && calc.hasAnyInput ? (
            <>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.round(calc.progress * 100)}%`,
                      backgroundColor: calc.reachedNisab ? C.green : C.gold,
                    },
                  ]}
                />
              </View>
              <Text style={styles.progressText}>
                {calc.reachedNisab
                  ? 'بلغ مالك النصاب، فالزكاة مستحقة إذا حال عليه الحول.'
                  : `لم يبلغ مالك النصاب بعد؛ ينقصه ${formatMoney(calc.nisabValue - calc.total)} درهم.`}
              </Text>
            </>
          ) : null}

          {!calc.hasPrice ? (
            <View style={styles.warningRow}>
              <Icon name="ion:warning" size={16} color={C.goldLight} />
              <Text style={styles.warning}>أدخل سعر غرام الذهب عيار ٢٤ لحساب النصاب والزكاة.</Text>
            </View>
          ) : null}

          <Text style={styles.zakatLabel}>الزكاة المستحقة ({arNum('2.5')}٪)</Text>
          <Text style={[styles.zakatValue, calc.reachedNisab && styles.zakatValueDue]}>
            {formatMoney(calc.zakat)} درهم
          </Text>

          <View style={styles.resultActions}>
            <Pressable
              onPress={shareResult}
              accessibilityRole="button"
              style={({ pressed }) => [styles.shareBtn, pressed && styles.pressed]}
            >
              <Icon name="ion:share-social" size={17} color={C.ink} />
              <Text style={styles.shareBtnText}>مشاركة النتيجة</Text>
            </Pressable>
            <Pressable
              onPress={reset}
              accessibilityRole="button"
              style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
            >
              <Icon name="ion:refresh" size={16} color={C.muted} />
              <Text style={styles.resetBtnText}>تصفير</Text>
            </Pressable>
          </View>
        </LinearGradient>

        <View style={styles.disclaimerBox}>
          <View style={styles.disclaimerHead}>
            <Icon name="ion:information-circle" size={19} color={C.goldLight} />
            <Text style={styles.disclaimerTitle}>تنبيه</Text>
          </View>
          <Text style={styles.disclaimerText}>
            هذه الحاسبة تقدير تقريبي لزكاة المال والذهب والفضة وعروض التجارة فقط،
            على أساس نصاب {arNum(NISAB_GOLD_GRAMS)} غراماً من الذهب الخالص ومقدار{' '}
            {arNum('2.5')}٪، وبشرط حولان الحول القمري على المال. لا تشمل زكاة
            الزروع والأنعام والركاز، وفي مسائل كحليّ المرأة والديون والمال
            المستفاد خلاف معروف بين العلماء؛ فاستشر أهل العلم في حالتك الخاصة
            قبل الإخراج، وتأكّد من سعر الذهب يوم وجوب الزكاة.
          </Text>
        </View>
        {!loaded ? <Text style={styles.hint}>جارٍ استرجاع مدخلاتك السابقة…</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ icon, gradient = G.gold, label, hint, value, onChangeText, placeholder }) {
  return (
    <View style={styles.field}>
      <View style={styles.fieldHead}>
        {!!icon && <IconMedallion icon={icon} gradient={gradient} size={40} iconSize={20} />}
        <Text style={styles.fieldLabel}>{label}</Text>
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.muted}
        keyboardType="decimal-pad"
        inputMode="decimal"
        style={styles.input}
        accessibilityLabel={label}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function BreakdownRow({ icon, label, value, strong }) {
  return (
    <View style={styles.row}>
      {!!icon && <Icon name={icon} size={17} color={strong ? C.goldLight : C.faint} />}
      <Text style={[styles.rowLabel, strong && styles.rowStrong]}>{label}</Text>
      <Text style={[styles.rowValue, strong && styles.rowStrong]}>
        {value < 0 ? `-${formatMoney(-value)}` : formatMoney(value)} درهم
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pressed: { opacity: 0.7 },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 44 },
  intro: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 14.5,
    lineHeight: 24,
    textAlign: 'center',
    writingDirection: 'rtl',
    paddingHorizontal: 6,
  },
  field: {
    marginTop: 12,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.lg,
    padding: 14,
    ...shadowSoft,
  },
  fieldHead: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 11 },
  fieldLabel: {
    flex: 1,
    color: C.text,
    fontFamily: F.cairoBold,
    fontSize: 14.5,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  karatLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 16, marginBottom: 9 },
  karatLabel: {
    color: C.text,
    fontFamily: F.cairoBold,
    fontSize: 14.5,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  input: {
    backgroundColor: C.surface2,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.md,
    color: C.cream,
    fontFamily: F.cairoBold,
    fontSize: 17,
    lineHeight: 26,
    includeFontPadding: false,
    textAlign: 'right',
    writingDirection: 'rtl',
    paddingVertical: 12,
    paddingHorizontal: 15,
  },
  hint: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 12.5,
    lineHeight: 20,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: 6,
  },
  warningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 12,
    paddingHorizontal: 8,
  },
  warning: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 13.5,
    lineHeight: 22,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  karatRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  karatChip: {
    minWidth: 56,
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  karatChipActive: { backgroundColor: C.gold, borderColor: C.gold },
  karatText: { color: C.text, fontFamily: F.cairoBold, fontSize: 15 },
  karatTextActive: { color: C.ink },

  resultCard: {
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.xl,
    paddingVertical: 20,
    paddingHorizontal: 18,
    marginTop: 26,
    ...shadowSoft,
  },
  resultHead: { alignItems: 'center', gap: 9, marginBottom: 14 },
  resultEyebrow: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 24,
    lineHeight: 34,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
  },
  rowLabel: {
    flex: 1,
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 14.5,
    lineHeight: 22,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  rowValue: {
    color: C.text,
    fontFamily: F.cairoBold,
    fontSize: 14.5,
    writingDirection: 'rtl',
  },
  rowStrong: { color: C.cream, fontSize: 16 },
  divider: { height: 1, backgroundColor: C.borderSoft, marginVertical: 8 },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: C.surface2,
    overflow: 'hidden',
    marginTop: 16,
  },
  progressFill: { height: '100%', borderRadius: 5 },
  progressText: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 13.5,
    lineHeight: 22,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 9,
  },
  zakatLabel: {
    color: C.muted,
    fontFamily: F.cairoBold,
    fontSize: 14.5,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: 20,
  },
  zakatValue: {
    color: C.cream,
    fontFamily: F.amiri,
    fontSize: 38,
    lineHeight: 54,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  zakatValueDue: { color: C.green },
  resultActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 11,
    marginTop: 14,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: C.gold,
    borderRadius: R.pill,
    paddingVertical: 11,
    paddingHorizontal: 24,
  },
  shareBtnText: {
    color: C.ink,
    fontFamily: F.cairoBold,
    fontSize: 14.5,
    writingDirection: 'rtl',
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: R.pill,
    borderWidth: 1,
    borderColor: C.border,
    paddingVertical: 11,
    paddingHorizontal: 24,
  },
  resetBtnText: {
    color: C.muted,
    fontFamily: F.cairoBold,
    fontSize: 14.5,
    writingDirection: 'rtl',
  },

  disclaimerBox: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSoft,
    borderRadius: R.lg,
    paddingVertical: 16,
    paddingHorizontal: 17,
    marginTop: 18,
  },
  disclaimerHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 7 },
  disclaimerTitle: {
    color: C.goldLight,
    fontFamily: F.cairoBold,
    fontSize: 15,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  disclaimerText: {
    color: C.muted,
    fontFamily: F.cairo,
    fontSize: 13.5,
    lineHeight: 23,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
});
