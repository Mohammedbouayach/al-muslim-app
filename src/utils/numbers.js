// قاعدة ثابتة في التطبيق كاملاً: الأرقام العادية (0123) دائماً،
// لا الأرقام العربية المشرقية (٠١٢٣) — في الرئيسية وكل قسم يُعدَّل لاحقاً.
// Standing rule: always Western digits (0123), never Arabic-Indic (٠١٢٣).

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC = '۰۱۲۳۴۵۶۷۸۹';

// Convert any Arabic-Indic / Eastern digits inside a value to 0123.
export function normalizeDigits(value) {
  return String(value ?? '')
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EASTERN_ARABIC.indexOf(d)))
    .replace(/٪/g, '%')
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

// Format a number/string for display with normal digits.
export function num(value) {
  return normalizeDigits(value);
}
