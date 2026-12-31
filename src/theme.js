// نظام التصميم الموحّد لتطبيق «المسلم» — داكن فاخر بذهبي وألوان جوهرية.
export const C = {
  bg: '#0c0a09',
  bg2: '#12100e',
  panel: '#1c1917',
  panel2: '#292524',
  surface: '#211d1a',
  surface2: '#2b2622',
  gold: '#f59e0b',
  goldLight: '#fbbf24',
  goldDeep: '#b45309',
  cream: '#fef3c7',
  text: '#fafaf9',
  muted: '#a8a29e',
  faint: '#78716c',
  border: '#3f3833',
  borderSoft: 'rgba(245,158,11,0.22)',
  green: '#10b981',
  emerald: '#059669',
  teal: '#0d9488',
  ruby: '#e11d48',
  violet: '#7c3aed',
  indigo: '#4f46e5',
  sky: '#0284c7',
  rose: '#f43f5e',
  orange: '#ea580c',
  paper: '#fdf6e3',
  paper2: '#f7ead0',
  ink: '#1c1917',
  danger: '#ef4444',
  overlay: 'rgba(0,0,0,0.55)',
};

export const F = {
  amiri: 'Amiri_700Bold',
  amiriRegular: 'Amiri_400Regular',
  cairo: 'Cairo_400Regular',
  cairoBold: 'Cairo_700Bold',
};

// تدرّجات جوهرية لكل قسم (تُستعمل مع LinearGradient)
export const G = {
  gold: ['#f59e0b', '#b45309'],
  goldSoft: ['#fbbf24', '#d97706'],
  emerald: ['#10b981', '#065f46'],
  teal: ['#14b8a6', '#0f766e'],
  ruby: ['#f43f5e', '#9f1239'],
  violet: ['#8b5cf6', '#5b21b6'],
  indigo: ['#6366f1', '#3730a3'],
  sky: ['#38bdf8', '#0369a1'],
  rose: ['#fb7185', '#be123c'],
  orange: ['#fb923c', '#c2410c'],
  hero: ['#292524', '#1c1917', '#0c0a09'],
  heroGold: ['#3a2a12', '#241a0d', '#0c0a09'],
  night: ['#312e81', '#1e1b4b', '#0c0a09'],
  dawn: ['#7c2d12', '#431407', '#0c0a09'],
};

export const BOTTOM_CLEARANCE = 44;
export const R = { sm: 10, md: 14, lg: 18, xl: 24, pill: 999 };
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };

export const T = {
  display: { fontFamily: F.amiri, fontSize: 40, lineHeight: 56, color: C.cream },
  h1: { fontFamily: F.amiri, fontSize: 30, lineHeight: 42, color: C.cream },
  h2: { fontFamily: F.amiri, fontSize: 23, lineHeight: 34, color: C.cream },
  h3: { fontFamily: F.cairoBold, fontSize: 17, lineHeight: 26, color: C.text },
  body: { fontFamily: F.cairo, fontSize: 15, lineHeight: 26, color: C.text },
  bodySmall: { fontFamily: F.cairo, fontSize: 13.5, lineHeight: 22, color: C.muted },
  caption: { fontFamily: F.cairo, fontSize: 12, lineHeight: 18, color: C.faint },
  eyebrow: { fontFamily: F.cairoBold, fontSize: 12.5, lineHeight: 20, color: C.goldLight },
  quran: { fontFamily: F.amiriRegular, fontSize: 24, lineHeight: 46, color: C.ink },
};

export const shadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.35,
  shadowRadius: 12,
  elevation: 6,
};
export const shadowSoft = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 3 },
  shadowOpacity: 0.25,
  shadowRadius: 8,
  elevation: 3,
};

export const arNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
