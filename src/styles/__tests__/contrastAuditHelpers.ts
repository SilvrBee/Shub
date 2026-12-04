import fs from 'node:fs';
import path from 'node:path';
import {
  RgbaColor,
  compositeOver,
  contrastRatio,
  interpolateOklabMoodColor,
  parseCssColor,
  pickAccessibleInkColor,
  rgbaToHex,
} from '../../utils/contrastUtils';

export const STYLES = [
  'classic',
  'editorial-style',
  'doodle',
  'celestial',
  'brutalism',
  'motion-3d',
] as const;

export const THEMES = ['cobalt', 'emerald', 'indigo', 'amber', 'rose', 'nord'] as const;
export const MODES = ['light', 'dark'] as const;

export type StyleId = (typeof STYLES)[number];
export type ThemeId = (typeof THEMES)[number];
export type ModeId = (typeof MODES)[number];

export interface MatrixConfig {
  style: StyleId;
  mode: ModeId;
  theme: ThemeId;
  highContrast: boolean;
}

interface CssBlock {
  selector: string;
  props: Record<string, string>;
  order: number;
}

const CSS_FILES = [
  'src/styles/tokens.css',
  'src/styles/themes.css',
  'src/styles/classic.css',
  'src/styles/celestial.css',
  'src/styles/doodle.css',
  'src/styles/editorial-style.css',
  'src/styles/brutalism.css',
  'src/styles/motion-3d.css',
  'src/styles/high-contrast.css',
] as const;

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseTailwindDefaultColors(): Record<string, string> {
  const twPath = path.resolve(process.cwd(), 'node_modules/tailwindcss/theme.css');
  const raw = stripComments(fs.readFileSync(twPath, 'utf8'));
  const tokens: Record<string, string> = {};
  const re = /(--color-[a-z0-9-]+)\s*:\s*([^;]+);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    tokens[m[1].trim()] = m[2].trim();
  }
  return tokens;
}

function parseCssBlocks(css: string, startOrder: number): CssBlock[] {
  const clean = stripComments(css);
  const blocks: CssBlock[] = [];
  let i = 0;
  let order = startOrder;

  while (i < clean.length) {
    const openBrace = clean.indexOf('{', i);
    if (openBrace === -1) break;
    const selector = clean.slice(i, openBrace).trim();
    // Skip at-rules by walking matching braces
    let depth = 1;
    let j = openBrace + 1;
    while (j < clean.length && depth > 0) {
      if (clean[j] === '{') depth++;
      else if (clean[j] === '}') depth--;
      j++;
    }
    const body = clean.slice(openBrace + 1, j - 1);
    if (selector.startsWith('@')) {
      i = j;
      continue;
    }

    const props: Record<string, string> = {};
    // Match custom properties and selected regular properties carefully across multi-line declarations
    const declRe = /(?:^|[;\n])\s*(--[a-z0-9-]+|background-color|background-image|background|color|border-color)\s*:\s*([^;]+);/gi;
    let dm: RegExpExecArray | null;
    while ((dm = declRe.exec(body)) !== null) {
      props[dm[1].trim()] = dm[2].replace(/\s+/g, ' ').trim();
    }
    if (Object.keys(props).length > 0) {
      for (const sel of selector.split(',').map((s) => s.trim())) {
        blocks.push({ selector: sel, props, order: order++ });
      }
    }
    i = j;
  }

  return blocks;
}

// Evaluate whether a root/html selector matches the given MatrixConfig and compute (specificityTuple)
function matchHtmlSelector(
  selector: string,
  cfg: MatrixConfig
): [number, number, number] | null {
  // We only evaluate root-level selectors (`:root`, `html...`) for CSS variable & base surface cascade
  const trimmed = selector.trim();
  if (!trimmed.startsWith(':root') && !trimmed.startsWith('html')) return null;

  // Reject compound descendant selectors like `html[data-style="editorial-style"] .cadence-card`
  if (/\s/.test(trimmed.replace(/\(.*?\)/g, ''))) return null;

  let s = trimmed;
  // Evaluate :not(...) guards
  const notMatches = [...s.matchAll(/:not\(([^)]+)\)/g)];
  for (const nm of notMatches) {
    const inner = nm[1].trim();
    if (inner === '.high-contrast' && cfg.highContrast) return null;
    if (inner === '.dark' && cfg.mode === 'dark') return null;
  }
  s = s.replace(/:not\(([^)]+)\)/g, '');

  // Evaluate :is(...) (e.g. :is(:root, [data-theme])) — matches html/root; adds pseudo specificity
  let extraIdSpec = 0;
  let extraClassSpec = 0;
  const isMatches = [...s.matchAll(/:is\(([^)]+)\)/g)];
  for (const im of isMatches) {
    const alts = im[1].split(',').map((a) => a.trim());
    let matchedAlt = false;
    let bestClass = 0;
    for (const alt of alts) {
      if (alt === ':root' || alt === '[data-theme]') {
        matchedAlt = true;
        bestClass = Math.max(bestClass, 1);
      } else if (alt.startsWith('[data-theme="')) {
        const val = alt.slice('[data-theme="'.length, -2);
        if (val === cfg.theme) {
          matchedAlt = true;
          bestClass = Math.max(bestClass, 1);
        }
      }
    }
    if (!matchedAlt) return null;
    extraClassSpec += bestClass;
  }
  s = s.replace(/:is\(([^)]+)\)/g, '');

  // Check classes on html
  const classes = [...s.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
  for (const cls of classes) {
    if (cls === 'dark' && cfg.mode !== 'dark') return null;
    if (cls === 'high-contrast' && !cfg.highContrast) return null;
    if (cls !== 'dark' && cls !== 'high-contrast') return null;
  }

  // Check attributes on html
  const attrs = [...s.matchAll(/\[([a-zA-Z0-9_-]+)="([^"]+)"\]/g)];
  for (const attr of attrs) {
    const [, name, val] = attr;
    if (name === 'data-style' && val !== cfg.style) return null;
    if (name === 'data-theme' && val !== cfg.theme) return null;
    if (name === 'data-density') return null;
  }
  if (/\[data-theme\]/.test(s) && !cfg.theme) return null;

  // Specificity: [id=0, class/attr/pseudoClassCount, typeSelectorCount]
  const attrCount = attrs.length + (s.match(/\[[a-zA-Z0-9_-]+\]/g)?.length ?? 0);
  const classCount = classes.length + attrCount + (s.includes(':root') ? 1 : 0) + extraClassSpec;
  const typeCount = s.startsWith('html') ? 1 : 0;
  return [extraIdSpec, classCount, typeCount];
}

export function loadProjectTokens(cfg: MatrixConfig): Record<string, string> {
  const twDefaults = parseTailwindDefaultColors();
  const allBlocks: CssBlock[] = [];
  let order = 0;
  for (const rel of CSS_FILES) {
    const abs = path.resolve(process.cwd(), rel);
    const content = fs.readFileSync(abs, 'utf8');
    const blocks = parseCssBlocks(content, order);
    allBlocks.push(...blocks);
    order += blocks.length + 10;
  }

  // Collect matching rules and sort by CSS specificity then source order
  const matched: Array<{ spec: [number, number, number]; order: number; props: Record<string, string> }> = [];
  for (const b of allBlocks) {
    const spec = matchHtmlSelector(b.selector, cfg);
    if (spec) {
      matched.push({ spec, order: b.order, props: b.props });
    }
  }
  matched.sort((a, b) => {
    if (a.spec[0] !== b.spec[0]) return a.spec[0] - b.spec[0];
    if (a.spec[1] !== b.spec[1]) return a.spec[1] - b.spec[1];
    if (a.spec[2] !== b.spec[2]) return a.spec[2] - b.spec[2];
    return a.order - b.order;
  });

  const tokens: Record<string, string> = { ...twDefaults };
  for (const m of matched) {
    for (const [k, v] of Object.entries(m.props)) {
      if (k.startsWith('--')) {
        tokens[k] = v;
      }
    }
  }
  return tokens;
}

export function resolveColorToken(
  exprOrToken: string,
  tokens: Record<string, string>
): RgbaColor | null {
  const val = exprOrToken.startsWith('--') ? tokens[exprOrToken] ?? '' : exprOrToken;
  return parseCssColor(val, tokens);
}

export function getEffectiveCardBackground(
  cfg: MatrixConfig,
  tokens: Record<string, string>,
  celestialWithChildScrim = false
): RgbaColor {
  if (cfg.style === 'celestial' && !cfg.highContrast) {
    return getCelestialWorstCaseSurface(tokens, celestialWithChildScrim ? 'card-child' : 'card');
  }
  const canvas = resolveColorToken('--cadence-bg-canvas', tokens) ?? { r: 255, g: 255, b: 255, a: 1 };
  const card = resolveColorToken('--cadence-bg-card', tokens) ?? canvas;
  if (card.a === 0) return canvas;
  if (card.a < 1) return compositeOver(card, canvas);
  return card;
}

export function getCelestialSpaceCanvasBackground(tokens: Record<string, string>): RgbaColor {
  // Top radial space gradient stop (#0a122a) + primary nebula (opacity 0.22)
  const spaceTop: RgbaColor = { r: 10, g: 18, b: 42, a: 1 };
  const nebulaBase =
    parseCssColor('color-mix(in srgb, var(--color-blue-500) 76%, #6366f1)', tokens) ??
    { r: 59, g: 130, b: 246, a: 1 };
  const nebulaLayer: RgbaColor = { ...nebulaBase, a: 0.22 };
  return compositeOver(nebulaLayer, spaceTop);
}

export function getEffectiveCanvasBackground(
  cfg: MatrixConfig,
  tokens: Record<string, string>
): RgbaColor {
  if (cfg.style === 'celestial' && !cfg.highContrast) {
    return getCelestialSpaceCanvasBackground(tokens);
  }
  return resolveColorToken('--cadence-bg-canvas', tokens) ?? { r: 255, g: 255, b: 255, a: 1 };
}

export function getCelestialWorstCaseBackdrop(tokens: Record<string, string>): RgbaColor {
  // Top radial space gradient stop (#0a122a) + primary nebula (opacity 0.22) + foreground star at peak twinkle (244,248,255 at 0.97)
  const skyWithNebula = getCelestialSpaceCanvasBackground(tokens);
  const brightStar: RgbaColor = { r: 244, g: 248, b: 255, a: 0.97 };
  return compositeOver(brightStar, skyWithNebula);
}

export function readCelestialSurfaceRules(): {
  cardGradientMidAlpha: number;
  cardChildScrimAlpha: number;
  skyPanelBaseAlpha: number;
  skyPanelOverlayAlpha: number;
  subtleBoxAlpha: number;
} {
  const abs = path.resolve(process.cwd(), 'src/styles/celestial.css');
  const css = stripComments(fs.readFileSync(abs, 'utf8'));

  const gradMatch = /rgba\(\s*4\s*,\s*9\s*,\s*24\s*,\s*([0-9.]+)\s*\)\s*50%/i.exec(css);
  const childMatch = /\.cadence-card\s*>\s*div[\s\S]*?background-color:\s*rgba\(\s*3\s*,\s*7\s*,\s*19\s*,\s*([0-9.]+)\s*\)/i.exec(css);
  const skyPanelMatch = /\.celestial-sky-panel[\s\S]*?rgba\(\s*3\s*,\s*6\s*,\s*18\s*,\s*([0-9.]+)\s*\)/i.exec(css);
  const skyNebulaMatch = /\.celestial-sky-panel[\s\S]*?color-mix\(in srgb,\s*var\(--color-blue-500\)\s*([0-9.]+)%/i.exec(css);
  const subtleMatch = /\.editorial-subtle-box[\s\S]*?background-color:\s*rgba\(\s*5\s*,\s*10\s*,\s*24\s*,\s*([0-9.]+)\s*\)/i.exec(css);

  return {
    cardGradientMidAlpha: gradMatch ? parseFloat(gradMatch[1]) : 0.32,
    cardChildScrimAlpha: childMatch ? parseFloat(childMatch[1]) : 0.22,
    skyPanelBaseAlpha: skyPanelMatch ? parseFloat(skyPanelMatch[1]) : 0.56,
    skyPanelOverlayAlpha: skyNebulaMatch ? parseFloat(skyNebulaMatch[1]) / 100 : 0.14,
    subtleBoxAlpha: subtleMatch ? parseFloat(subtleMatch[1]) : 0.44,
  };
}

export function getCelestialWorstCaseSurface(
  tokens: Record<string, string>,
  surface: 'card' | 'card-child' | 'sky-panel' | 'input' | 'header' | 'sidebar'
): RgbaColor {
  const backdrop = getCelestialWorstCaseBackdrop(tokens);
  const rules = readCelestialSurfaceRules();

  if (surface === 'card' || surface === 'card-child') {
    const cardBg = resolveColorToken('--cadence-bg-card', tokens) ?? { r: 5, g: 9, b: 24, a: 0.28 };
    let color = compositeOver(cardBg, backdrop);
    color = compositeOver({ r: 4, g: 9, b: 24, a: rules.cardGradientMidAlpha }, color);
    if (surface === 'card-child') {
      color = compositeOver({ r: 3, g: 7, b: 19, a: rules.cardChildScrimAlpha }, color);
    }
    return color;
  }

  if (surface === 'sky-panel') {
    const base = { r: 3, g: 6, b: 18, a: rules.skyPanelBaseAlpha };
    let color = compositeOver(base, backdrop);
    const blue500 = resolveColorToken('--color-blue-500', tokens) ?? { r: 59, g: 130, b: 246, a: 1 };
    color = compositeOver({ ...blue500, a: rules.skyPanelOverlayAlpha }, color);
    return color;
  }

  if (surface === 'input') {
    const inp = resolveColorToken('--cadence-bg-input', tokens) ?? { r: 5, g: 10, b: 24, a: 0.62 };
    return compositeOver(inp, backdrop);
  }
  if (surface === 'header') {
    const hdr = resolveColorToken('--cadence-bg-header', tokens) ?? { r: 4, g: 8, b: 20, a: 0.48 };
    return compositeOver(hdr, backdrop);
  }
  const sb = resolveColorToken('--cadence-bg-sidebar', tokens) ?? { r: 4, g: 8, b: 20, a: 0.56 };
  return compositeOver(sb, backdrop);
}

export interface ContrastCheckRow {
  pair: string;
  style: StyleId;
  mode: ModeId;
  theme: ThemeId;
  hc: boolean;
  fg: string;
  bg: string;
  ratio: number;
  required: number;
  pass: boolean;
}

export function runFullContrastAudit(): ContrastCheckRow[] {
  const rows: ContrastCheckRow[] = [];

  for (const style of STYLES) {
    const modesForStyle: readonly ModeId[] = style === 'celestial' ? ['dark'] : MODES;
    for (const mode of modesForStyle) {
      for (const theme of THEMES) {
        for (const hc of [false, true]) {
          const cfg: MatrixConfig = { style, mode, theme, highContrast: hc };
          const tokens = loadProjectTokens(cfg);
          const cardBg = getEffectiveCardBackground(cfg, tokens, false);
          const canvasBg = getEffectiveCanvasBackground(cfg, tokens);
          const inputRaw = resolveColorToken('--cadence-bg-input', tokens) ?? canvasBg;
          const inputBg =
            style === 'celestial' && !hc
              ? getCelestialWorstCaseSurface(tokens, 'input')
              : inputRaw.a < 1
                ? compositeOver(inputRaw, canvasBg)
                : inputRaw;

          const push = (
            pair: string,
            fgColor: RgbaColor | null,
            bgColor: RgbaColor | null,
            required: number
          ) => {
            if (!fgColor || !bgColor) return;
            const ratio = contrastRatio(fgColor, bgColor);
            rows.push({
              pair,
              style,
              mode,
              theme,
              hc,
              fg: rgbaToHex(fgColor.a < 1 ? compositeOver(fgColor, bgColor) : fgColor),
              bg: rgbaToHex(bgColor),
              ratio: Math.round(ratio * 100) / 100,
              required,
              pass: ratio >= required,
            });
          };

          // 1. Primary button (new tokens if present, fallback to legacy white on blue-600/500)
          const btnBg =
            resolveColorToken('--cadence-accent-solid', tokens) ??
            resolveColorToken(mode === 'light' ? '--color-blue-600' : '--color-blue-500', tokens);
          const btnFg = resolveColorToken('--cadence-on-accent', tokens) ?? {
            r: 255,
            g: 255,
            b: 255,
            a: 1,
          };
          push('Primary button text', btnFg, btnBg, hc ? 7.0 : 4.5);

          // 2. Blue accent link/text on card & canvas
          const accentTextToken = mode === 'light' ? '--color-blue-600' : '--color-blue-400';
          const accentText = resolveColorToken(accentTextToken, tokens);
          push(`Accent text (${accentTextToken}) on card`, accentText, cardBg, 4.5);
          push(`Accent text (${accentTextToken}) on canvas`, accentText, canvasBg, 4.5);

          // 3. Muted text (new --cadence-text-muted if present, else slate-400 / slate-500)
          const mutedToken = tokens['--cadence-text-muted']
            ? '--cadence-text-muted'
            : mode === 'light'
              ? '--color-slate-400'
              : '--color-slate-500';
          const mutedColor = resolveColorToken(mutedToken, tokens);
          push(`Muted text (${mutedToken}) on card`, mutedColor, cardBg, 4.5);
          push(`Muted text (${mutedToken}) on canvas`, mutedColor, canvasBg, 4.5);

          // 4. Secondary text token used per mode (text-slate-500 light / dark:text-slate-400 dark)
          const secondarySlateTok = mode === 'light' ? '--color-slate-500' : '--color-slate-400';
          const secondarySlate = resolveColorToken(secondarySlateTok, tokens);
          push(`${secondarySlateTok} on card`, secondarySlate, cardBg, 4.5);
          push(`${secondarySlateTok} on canvas`, secondarySlate, canvasBg, 4.5);

          // 5. Popover muted text
          const popBgRaw = resolveColorToken('--cadence-bg-popover', tokens) ?? cardBg;
          const popBg = popBgRaw.a < 1 ? compositeOver(popBgRaw, canvasBg) : popBgRaw;
          const popMuted = resolveColorToken('--cadence-popover-muted', tokens);
          push('Popover muted on popover bg', popMuted, popBg, 4.5);

          // 6. Editorial borders
          if (style === 'editorial-style' && !hc) {
            const borderCol =
              resolveColorToken('--cadence-control-border', tokens) ??
              resolveColorToken('--cadence-border-color', tokens);
            push('Editorial border on input', borderCol, inputBg, 3.0);
            push('Editorial border on canvas', borderCol, canvasBg, 3.0);
          }

          // 7. Doodle light slate-300 / dark slate-600
          if (style === 'doodle' && !hc) {
            if (mode === 'light') {
              push('Doodle light slate-300 on card', resolveColorToken('--color-slate-300', tokens), cardBg, 4.5);
            } else {
              push('Doodle dark slate-600 on card', resolveColorToken('--color-slate-600', tokens), cardBg, 4.5);
            }
          }

          // 8. Dark HC slate-800 surface vs slate-200/white
          if (hc && mode === 'dark') {
            const s800 = resolveColorToken('--color-slate-800', tokens);
            const s200 = resolveColorToken('--color-slate-200', tokens);
            const s400 = resolveColorToken('--color-slate-400', tokens);
            push('HC dark slate-200 on slate-800', s200, s800, 4.5);
            push('HC dark slate-400 on slate-800', s400, s800, 4.5);
          }

          // 9. Celestial additional translucent surfaces over bright star
          if (style === 'celestial' && !hc) {
            const celText = { r: 238, g: 242, b: 255, a: 1 };
            const celSky = getCelestialWorstCaseSurface(tokens, 'sky-panel');
            const celHeader = getCelestialWorstCaseSurface(tokens, 'header');
            const celSidebar = getCelestialWorstCaseSurface(tokens, 'sidebar');
            push('Celestial #eef2ff on card (no child scrim)', celText, cardBg, 4.5);
            push('Celestial #eef2ff on input', celText, inputBg, 4.5);
            push('Celestial muted on input', mutedColor, inputBg, 4.5);
            push('Celestial #eef2ff on sky-panel', celText, celSky, 4.5);
            push('Celestial muted on sky-panel', mutedColor, celSky, 4.5);
            push('Celestial #eef2ff on header', celText, celHeader, 4.5);
            push('Celestial #eef2ff on sidebar', celText, celSidebar, 4.5);
            push('Celestial muted on sidebar', mutedColor, celSidebar, 4.5);
          }

          // 10. Status tokens (check new semantic text/btn tokens if defined, else legacy Tailwind)
          const warnColor =
            resolveColorToken('--cadence-status-warning', tokens) ??
            resolveColorToken(mode === 'light' ? '--color-amber-600' : '--color-amber-400', tokens);
          const succColor =
            resolveColorToken('--cadence-status-success', tokens) ??
            resolveColorToken(mode === 'light' ? '--color-emerald-600' : '--color-emerald-400', tokens);
          const errColor =
            resolveColorToken('--cadence-status-danger', tokens) ??
            resolveColorToken(mode === 'light' ? '--color-rose-500' : '--color-rose-400', tokens);
          push('Status warning text on card', warnColor, cardBg, 4.5);
          push('Status success text on card', succColor, cardBg, 4.5);
          push('Status danger text on card', errColor, cardBg, 4.5);

          const succBtnBg =
            resolveColorToken('--cadence-success-solid', tokens) ??
            resolveColorToken('--color-emerald-600', tokens);
          const succBtnFg =
            resolveColorToken('--cadence-on-success', tokens) ?? {
              r: 255,
              g: 255,
              b: 255,
              a: 1,
            };
          push('Success button text', succBtnFg, succBtnBg, hc ? 7.0 : 4.5);

          // 11. Area text colors (check --cadence-area-*-text if defined, else --cadence-area-*)
          for (const area of ['study', 'body', 'mind', 'people', 'skills', 'projects'] as const) {
            const areaTextTok = tokens[`--cadence-area-${area}-text`]
              ? `--cadence-area-${area}-text`
              : `--cadence-area-${area}`;
            const areaCol = resolveColorToken(areaTextTok, tokens);
            push(`Area ${area} text on card`, areaCol, cardBg, 4.5);
          }

          // 12. Mood strip ratings (1, 5.5, 10)
          const mStart = resolveColorToken('--cadence-mood-scale-start', tokens);
          const mMid = resolveColorToken('--cadence-mood-scale-mid', tokens);
          const mEnd = resolveColorToken('--cadence-mood-scale-end', tokens);
          if (mStart && mMid && mEnd) {
            const mStartSolid = mStart.a < 1 ? compositeOver(mStart, cardBg) : mStart;
            const mMidSolid = mMid.a < 1 ? compositeOver(mMid, cardBg) : mMid;
            const mEndSolid = mEnd.a < 1 ? compositeOver(mEnd, cardBg) : mEnd;
            const hasDynamicInk = theme !== undefined && fs.readFileSync(path.resolve(process.cwd(), 'src/components/ReportsView.tsx'), 'utf8').includes('getMoodCellInkColor');
            for (const r of [1, 5.5, 10]) {
              const cellBg = interpolateOklabMoodColor(r, mStartSolid, mMidSolid, mEndSolid);
              const ink = hasDynamicInk
                ? parseCssColor(pickAccessibleInkColor(cellBg, hc ? '#000000' : '#020617', '#ffffff'))!
                : (resolveColorToken('--cadence-bg-card', tokens) ?? { r: 255, g: 255, b: 255, a: 1 });
              push(`Mood strip rating ${r} ink`, ink, cellBg, 4.5);
            }
          }
        }
      }
    }
  }

  return rows;
}
