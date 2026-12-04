import { ForestSpeciesId } from './forestUtils';

export interface SpeciesPalette {
  bark: string;
  barkDark: string;
  canopy: string;
  canopyLight: string;
  canopyDark: string;
  accent: string;
}

export interface ForestThemePalette {
  isDoodle: boolean;
  isDark: boolean;
  isHighContrast: boolean;
  skyTopHex: string;
  skyBottomHex: string;
  groundTopHex: string;
  groundMidHex: string;
  groundRimHex: string;
  groundRimDarkHex: string;
  stoneHex: string;
  stoneDarkHex: string;
  ringAccentHex: string;
  inkOutlineHex: string;
  shadowRgba: string;
  ambientShadowRgba: string;
  moteColorRgba: string;
  wilted: SpeciesPalette;
  species: Record<ForestSpeciesId, SpeciesPalette>;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

let cachedCanvasCtx: CanvasRenderingContext2D | null | undefined;

function getColorResolverCtx(): CanvasRenderingContext2D | null {
  if (cachedCanvasCtx !== undefined) return cachedCanvasCtx;
  if (typeof document === 'undefined') {
    cachedCanvasCtx = null;
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    cachedCanvasCtx = canvas.getContext('2d', { willReadFrequently: true });
  } catch {
    cachedCanvasCtx = null;
  }
  return cachedCanvasCtx;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHexColor(hex: string): RgbColor | null {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = Number.parseInt(clean[0] + clean[0], 16);
    const g = Number.parseInt(clean[1] + clean[1], 16);
    const b = Number.parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return { r, g, b };
    }
  }
  if (clean.length === 6 || clean.length === 8) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return { r, g, b };
    }
  }
  return null;
}

function parseCssColor(rawCss: string, fallbackHex: string): RgbColor {
  const trimmed = rawCss.trim();
  const fallbackRgb = parseHexColor(fallbackHex) ?? { r: 128, g: 128, b: 128 };
  if (!trimmed) return fallbackRgb;

  if (trimmed.startsWith('#')) {
    return parseHexColor(trimmed) ?? fallbackRgb;
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (rgbMatch) {
    return {
      r: clampByte(Number(rgbMatch[1])),
      g: clampByte(Number(rgbMatch[2])),
      b: clampByte(Number(rgbMatch[3])),
    };
  }

  const ctx = getColorResolverCtx();
  if (ctx) {
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = trimmed;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return { r: data[0], g: data[1], b: data[2] };
    } catch {
      // Fallback below
    }
  }

  return fallbackRgb;
}

function rgbToHex(c: RgbColor): string {
  const hex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
}

function mixRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    r: clampByte(a.r + (b.r - a.r) * clamped),
    g: clampByte(a.g + (b.g - a.g) * clamped),
    b: clampByte(a.b + (b.b - a.b) * clamped),
  };
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  const a = parseHexColor(hexA) ?? { r: 128, g: 128, b: 128 };
  const b = parseHexColor(hexB) ?? { r: 128, g: 128, b: 128 };
  return rgbToHex(mixRgb(a, b, t));
}

export function shadeHex(hex: string, amount: number): string {
  if (amount >= 0) {
    return mixHex(hex, '#ffffff', Math.min(1, amount));
  }
  return mixHex(hex, '#0f172a', Math.min(1, -amount));
}

function readTokenRgb(
  styles: CSSStyleDeclaration | null,
  varName: string,
  fallbackHex: string
): RgbColor {
  if (!styles) return parseHexColor(fallbackHex) ?? { r: 128, g: 128, b: 128 };
  return parseCssColor(styles.getPropertyValue(varName), fallbackHex);
}

function makeRamp(
  bark: RgbColor,
  canopy: RgbColor,
  accent: RgbColor,
  isDark: boolean
): SpeciesPalette {
  const barkHex = rgbToHex(bark);
  const canopyHex = rgbToHex(canopy);
  return {
    bark: barkHex,
    barkDark: shadeHex(barkHex, isDark ? -0.32 : -0.24),
    canopy: canopyHex,
    canopyLight: mixHex(canopyHex, '#fffbe8', isDark ? 0.24 : 0.3),
    canopyDark: shadeHex(canopyHex, isDark ? -0.34 : -0.25),
    accent: rgbToHex(accent),
  };
}

/**
 * Reads live CSS design tokens from document.documentElement so the 2.5D Forest
 * and Focus live plant automatically match every theme, dark mode, and Doodle style.
 */
export function resolveForestThemePalette(): ForestThemePalette {
  const hasDoc = typeof document !== 'undefined' && Boolean(document.documentElement);
  const root = hasDoc ? document.documentElement : null;
  const isDark = root ? root.classList.contains('dark') : false;
  const isDoodle = root ? root.getAttribute('data-style') === 'doodle' : false;
  const isHighContrast = root ? root.classList.contains('high-contrast') : false;
  const styles =
    hasDoc && typeof getComputedStyle === 'function' && root
      ? getComputedStyle(root)
      : null;

  const canvasRgb = readTokenRgb(
    styles,
    '--cadence-bg-canvas',
    isDark ? '#0b0f17' : '#f8fafc'
  );
  const cardRgb = readTokenRgb(
    styles,
    '--cadence-bg-card',
    isDark ? '#121927' : '#ffffff'
  );
  const bodyToken = readTokenRgb(
    styles,
    '--cadence-area-body',
    isDark ? '#34d399' : '#059669'
  );
  const studyToken = readTokenRgb(
    styles,
    '--cadence-area-study',
    isDark ? '#60a5fa' : '#2563eb'
  );
  const mindToken = readTokenRgb(
    styles,
    '--cadence-area-mind',
    isDark ? '#a78bfa' : '#7c3aed'
  );
  const peopleToken = readTokenRgb(
    styles,
    '--cadence-area-people',
    isDark ? '#fbbf24' : '#d97706'
  );
  const skillsToken = readTokenRgb(
    styles,
    '--cadence-area-skills',
    isDark ? '#22d3ee' : '#0891b2'
  );
  const projectsToken = readTokenRgb(
    styles,
    '--cadence-area-projects',
    isDark ? '#fb7185' : '#e11d48'
  );
  const inkToken = readTokenRgb(
    styles,
    '--cadence-doodle-ink',
    isDark ? '#e2e8f0' : '#1e2433'
  );
  const doodleMint = readTokenRgb(styles, '--cadence-doodle-mint', '#34d399');
  const doodleSun = readTokenRgb(styles, '--cadence-doodle-sun', '#fbbf24');
  const doodleCoral = readTokenRgb(styles, '--cadence-doodle-coral', '#fb7185');

  const skyTintTop = parseCssColor(
    isDark ? '#0f1c2e' : isDoodle ? '#fdf4da' : '#dcebf7',
    '#dcebf7'
  );
  const skyTintBottom = parseCssColor(
    isDark ? '#162436' : isDoodle ? '#f8ecd0' : '#edf4f9',
    '#edf4f9'
  );

  const skyTopHex = rgbToHex(mixRgb(mixRgb(canvasRgb, cardRgb, 0.3), skyTintTop, 0.42));
  const skyBottomHex = rgbToHex(mixRgb(mixRgb(canvasRgb, cardRgb, 0.45), skyTintBottom, 0.36));

  const lushBase = parseCssColor(isDark ? '#234535' : '#7bbd7e', '#7bbd7e');
  const meadowMix = mixRgb(lushBase, bodyToken, 0.2);
  const groundTopRgb = mixRgb(
    mixRgb(meadowMix, parseCssColor('#f4f9d8', '#f4f9d8'), isDark ? 0.06 : 0.14),
    canvasRgb,
    isDark ? 0.24 : 0.1
  );
  const groundMidRgb = mixRgb(meadowMix, canvasRgb, isDark ? 0.3 : 0.12);
  const soilBase = parseCssColor(isDark ? '#322922' : '#94785d', '#94785d');
  const groundRimRgb = mixRgb(soilBase, canvasRgb, isDark ? 0.22 : 0.08);
  const groundRimDarkRgb = mixRgb(
    groundRimRgb,
    parseCssColor('#14100d', '#14100d'),
    isDark ? 0.45 : 0.32
  );

  const stoneRgb = mixRgb(
    parseCssColor(isDark ? '#546173' : '#aeb8c2', '#aeb8c2'),
    canvasRgb,
    0.15
  );

  const woodWarm = parseCssColor(isDark ? '#7d593f' : '#855c3e', '#855c3e');
  const woodDeep = parseCssColor(isDark ? '#5e422e' : '#654530', '#654530');
  const birchBark = parseCssColor(isDark ? '#dfdacf' : '#f1ece0', '#f1ece0');
  const palmBark = parseCssColor(isDark ? '#96724c' : '#a67f58', '#a67f58');

  const oakGreen = mixRgb(parseCssColor(isDark ? '#3da362' : '#359654', '#359654'), bodyToken, 0.18);
  const pineGreen = mixRgb(parseCssColor(isDark ? '#287556' : '#20684b', '#20684b'), skillsToken, 0.12);
  const sakuraPink = mixRgb(parseCssColor(isDark ? '#f59fc0' : '#f38db3', '#f38db3'), projectsToken, 0.22);
  const birchGreen = mixRgb(parseCssColor(isDark ? '#8cd15c' : '#79c44b', '#79c44b'), peopleToken, 0.16);
  const palmGreen = mixRgb(parseCssColor(isDark ? '#46b062' : '#39a358', '#39a358'), bodyToken, 0.16);
  const bambooGreen = mixRgb(
    parseCssColor(isDark ? '#58bd6b' : '#46ad5a', '#46ad5a'),
    doodleMint,
    isDoodle ? 0.26 : 0.1
  );
  const cactusGreen = mixRgb(parseCssColor(isDark ? '#4ea16f' : '#409461', '#409461'), skillsToken, 0.12);
  const bushGreen = mixRgb(parseCssColor(isDark ? '#378f56' : '#2f854f', '#2f854f'), bodyToken, 0.16);
  const stemGreen = parseCssColor(isDark ? '#4ca360' : '#3e9652', '#3e9652');

  const wiltedBark = parseCssColor(isDark ? '#544b44' : '#685e55', '#685e55');
  const wiltedCanopy = parseCssColor(isDark ? '#70665b' : '#8d8072', '#8d8072');
  const wiltedAccent = parseCssColor(isDark ? '#877b6e' : '#a49686', '#a49686');

  const species: Record<ForestSpeciesId, SpeciesPalette> = {
    oak: makeRamp(woodWarm, oakGreen, mixRgb(oakGreen, peopleToken, 0.34), isDark),
    pine: makeRamp(woodDeep, pineGreen, mixRgb(pineGreen, studyToken, 0.18), isDark),
    'cherry-blossom': makeRamp(
      mixRgb(woodDeep, mindToken, 0.12),
      sakuraPink,
      mixRgb(sakuraPink, parseCssColor('#fff4f8', '#fff4f8'), 0.55),
      isDark
    ),
    birch: makeRamp(
      birchBark,
      birchGreen,
      parseCssColor(isDark ? '#30343d' : '#292e36', '#292e36'),
      isDark
    ),
    palm: makeRamp(palmBark, palmGreen, mixRgb(woodDeep, peopleToken, 0.24), isDark),
    bamboo: makeRamp(
      mixRgb(bambooGreen, parseCssColor('#dceba8', '#dceba8'), 0.24),
      bambooGreen,
      mixRgb(bambooGreen, doodleMint, 0.38),
      isDark
    ),
    cactus: makeRamp(
      mixRgb(soilBase, peopleToken, 0.14),
      cactusGreen,
      mixRgb(doodleCoral, projectsToken, 0.52),
      isDark
    ),
    'flowering-bush': makeRamp(
      woodDeep,
      bushGreen,
      mixRgb(projectsToken, mindToken, 0.35),
      isDark
    ),
    'tall-flower': makeRamp(
      stemGreen,
      mixRgb(doodleSun, peopleToken, 0.52),
      mixRgb(doodleCoral, projectsToken, 0.38),
      isDark
    ),
  };

  const wilted: SpeciesPalette = {
    bark: rgbToHex(wiltedBark),
    barkDark: shadeHex(rgbToHex(wiltedBark), -0.26),
    canopy: rgbToHex(wiltedCanopy),
    canopyLight: mixHex(rgbToHex(wiltedCanopy), '#d8d0c6', 0.22),
    canopyDark: shadeHex(rgbToHex(wiltedCanopy), -0.25),
    accent: rgbToHex(wiltedAccent),
  };

  const basePalette: ForestThemePalette = {
    isDoodle,
    isDark,
    isHighContrast,
    skyTopHex,
    skyBottomHex,
    groundTopHex: rgbToHex(groundTopRgb),
    groundMidHex: rgbToHex(groundMidRgb),
    groundRimHex: rgbToHex(groundRimRgb),
    groundRimDarkHex: rgbToHex(groundRimDarkRgb),
    stoneHex: rgbToHex(stoneRgb),
    stoneDarkHex: shadeHex(rgbToHex(stoneRgb), -0.25),
    ringAccentHex: rgbToHex(studyToken),
    inkOutlineHex: isDoodle
      ? rgbToHex(inkToken)
      : isDark
        ? '#0f172a'
        : '#1e293b',
    shadowRgba: isDark ? 'rgba(5, 8, 15, 0.38)' : 'rgba(20, 35, 24, 0.18)',
    ambientShadowRgba: isDark ? 'rgba(4, 7, 12, 0.52)' : 'rgba(15, 23, 42, 0.12)',
    moteColorRgba: isDark
      ? 'rgba(253, 230, 138, 0.45)'
      : 'rgba(255, 248, 220, 0.65)',
    wilted,
    species,
  };

  if (!isHighContrast) {
    return basePalette;
  }

  return {
    ...basePalette,
    skyTopHex: isDark ? '#02040a' : '#f8fafc',
    skyBottomHex: isDark ? '#0b1222' : '#eef2f7',
    groundTopHex: isDark ? '#1e4d38' : '#73bf7a',
    groundMidHex: isDark ? '#143829' : '#58a660',
    groundRimHex: isDark ? '#4a3525' : '#856548',
    groundRimDarkHex: isDark ? '#2a1d14' : '#57402c',
    stoneHex: isDark ? '#7d8ea6' : '#cbd5e1',
    stoneDarkHex: isDark ? '#475569' : '#64748b',
    inkOutlineHex: isDark ? '#ffffff' : '#020617',
    wilted: {
      bark: isDark ? '#8b7e72' : '#52473e',
      barkDark: isDark ? '#665c52' : '#362f28',
      canopy: isDark ? '#a89b8c' : '#6e6154',
      canopyLight: isDark ? '#cfc4b6' : '#8e8071',
      canopyDark: isDark ? '#786d60' : '#4a4138',
      accent: isDark ? '#e2d9cd' : '#3f362e',
    },
  };
}
