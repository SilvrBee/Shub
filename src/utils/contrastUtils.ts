export interface RgbaColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
  a: number; // 0..1
}

export interface OklabColor {
  L: number;
  a: number;
  b: number;
  alpha: number;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function clamp255(n: number): number {
  return Math.min(255, Math.max(0, Math.round(n)));
}

export function srgbChannelToLinear(c255: number): number {
  const s = clamp01(c255 / 255);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function linearToSrgbChannel(lin: number): number {
  const c = clamp01(lin);
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return clamp255(s * 255);
}

export function rgbaToOklab(c: RgbaColor): OklabColor {
  const r = srgbChannelToLinear(c.r);
  const g = srgbChannelToLinear(c.g);
  const b = srgbChannelToLinear(c.b);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return {
    L: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
    alpha: clamp01(c.a),
  };
}

export function oklabToRgba(lab: OklabColor): RgbaColor {
  const l_ = lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
  const m_ = lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
  const s_ = lab.L - 0.0894841775 * lab.a - 1.2914855480 * lab.b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  return {
    r: linearToSrgbChannel(rLin),
    g: linearToSrgbChannel(gLin),
    b: linearToSrgbChannel(bLin),
    a: clamp01(lab.alpha),
  };
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseColorMixStop(
  raw: string,
  tokens?: Record<string, string>,
  seen?: Set<string>
): { color: RgbaColor; pct: number | null } | null {
  // Find trailing percentage outside parentheses
  let depth = 0;
  let lastSpaceOutside = -1;
  const trimmed = raw.trim();
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (/\s/.test(ch) && depth === 0) {
      lastSpaceOutside = i;
    }
  }
  if (lastSpaceOutside > 0) {
    const maybePct = trimmed.slice(lastSpaceOutside + 1).trim();
    if (maybePct.endsWith('%')) {
      const pctNum = parseFloat(maybePct.slice(0, -1));
      if (Number.isFinite(pctNum)) {
        const colorPart = trimmed.slice(0, lastSpaceOutside).trim();
        const color = parseCssColor(colorPart, tokens, seen);
        if (!color) return null;
        return { color, pct: pctNum };
      }
    }
  }
  const color = parseCssColor(trimmed, tokens, seen);
  if (!color) return null;
  return { color, pct: null };
}

export function resolveCssValue(
  raw: string,
  tokens: Record<string, string> = {},
  seen: Set<string> = new Set()
): string {
  let expr = raw.trim();
  // Resolve var(--foo[, fallback])
  let guard = 0;
  while (expr.includes('var(') && guard < 20) {
    guard++;
    const idx = expr.indexOf('var(');
    let depth = 0;
    let end = -1;
    for (let i = idx + 3; i < expr.length; i++) {
      if (expr[i] === '(') depth++;
      else if (expr[i] === ')') {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end === -1) break;
    const inner = expr.slice(idx + 4, end);
    const args = splitTopLevelCommas(inner);
    const varName = args[0]?.trim() ?? '';
    const fallback = args[1]?.trim();
    let replacement = tokens[varName];
    if (replacement === undefined && fallback !== undefined) {
      replacement = fallback;
    }
    if (replacement === undefined || seen.has(varName)) {
      break;
    }
    const nextSeen = new Set(seen);
    nextSeen.add(varName);
    const resolvedInner = resolveCssValue(replacement, tokens, nextSeen);
    expr = expr.slice(0, idx) + resolvedInner + expr.slice(end + 1);
  }
  return expr;
}

export function parseCssColor(
  raw: string,
  tokens: Record<string, string> = {},
  seen: Set<string> = new Set()
): RgbaColor | null {
  const resolved = resolveCssValue(raw, tokens, seen).trim();
  if (!resolved) return null;
  const lower = resolved.toLowerCase();

  if (lower === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (lower === 'white' || lower === '#fff') return { r: 255, g: 255, b: 255, a: 1 };
  if (lower === 'black' || lower === '#000') return { r: 0, g: 0, b: 0, a: 1 };

  // Hex
  if (lower.startsWith('#')) {
    const hex = lower.slice(1);
    if (/^[0-9a-f]{3}$/.test(hex)) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (/^[0-9a-f]{4}$/.test(hex)) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: parseInt(hex[3] + hex[3], 16) / 255,
      };
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
    if (/^[0-9a-f]{8}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: parseInt(hex.slice(6, 8), 16) / 255,
      };
    }
  }

  // rgb(...) / rgba(...)
  const rgbMatch = /^rgba?\((.+)\)$/i.exec(resolved);
  if (rgbMatch) {
    const body = rgbMatch[1].trim();
    const slashSplit = body.split('/');
    const rgbPart = slashSplit[0].trim();
    const alphaPart = slashSplit[1]?.trim();
    const parts = rgbPart.includes(',')
      ? rgbPart.split(',').map((s) => s.trim())
      : rgbPart.split(/\s+/).map((s) => s.trim());
    if (parts.length >= 3) {
      const r = parseFloat(parts[0]);
      const g = parseFloat(parts[1]);
      const b = parseFloat(parts[2]);
      let a = 1;
      if (parts[3] !== undefined) a = parseFloat(parts[3]);
      else if (alphaPart !== undefined) {
        a = alphaPart.endsWith('%') ? parseFloat(alphaPart) / 100 : parseFloat(alphaPart);
      }
      if ([r, g, b, a].every(Number.isFinite)) {
        return { r: clamp255(r), g: clamp255(g), b: clamp255(b), a: clamp01(a) };
      }
    }
  }

  // oklch(L C H [/ alpha])
  const oklchMatch = /^oklch\((.+)\)$/i.exec(resolved);
  if (oklchMatch) {
    const body = oklchMatch[1].trim();
    const [coordPart, alphaPart] = body.split('/').map((s) => s.trim());
    const coords = coordPart.split(/\s+/);
    if (coords.length >= 3) {
      const rawL = coords[0];
      const L = rawL.endsWith('%') ? parseFloat(rawL) / 100 : parseFloat(rawL);
      const C = parseFloat(coords[1]);
      const rawH = coords[2];
      const H = rawH === 'none' ? 0 : parseFloat(rawH);
      let alpha = 1;
      if (alphaPart !== undefined) {
        alpha = alphaPart.endsWith('%') ? parseFloat(alphaPart) / 100 : parseFloat(alphaPart);
      }
      if ([L, C, H, alpha].every(Number.isFinite)) {
        const rad = (H * Math.PI) / 180;
        return oklabToRgba({
          L,
          a: C * Math.cos(rad),
          b: C * Math.sin(rad),
          alpha,
        });
      }
    }
  }

  // oklab(L a b [/ alpha])
  const oklabMatch = /^oklab\((.+)\)$/i.exec(resolved);
  if (oklabMatch) {
    const body = oklabMatch[1].trim();
    const [coordPart, alphaPart] = body.split('/').map((s) => s.trim());
    const coords = coordPart.split(/\s+/);
    if (coords.length >= 3) {
      const rawL = coords[0];
      const L = rawL.endsWith('%') ? parseFloat(rawL) / 100 : parseFloat(rawL);
      const a = parseFloat(coords[1]);
      const b = parseFloat(coords[2]);
      let alpha = 1;
      if (alphaPart !== undefined) {
        alpha = alphaPart.endsWith('%') ? parseFloat(alphaPart) / 100 : parseFloat(alphaPart);
      }
      if ([L, a, b, alpha].every(Number.isFinite)) {
        return oklabToRgba({ L, a, b, alpha });
      }
    }
  }

  // color-mix(in srgb | in oklab, c1 [p1], c2 [p2])
  const mixMatch = /^color-mix\((.+)\)$/i.exec(resolved);
  if (mixMatch) {
    const args = splitTopLevelCommas(mixMatch[1]);
    if (args.length === 3) {
      const space = args[0].toLowerCase().trim();
      const s1 = parseColorMixStop(args[1], tokens, seen);
      const s2 = parseColorMixStop(args[2], tokens, seen);
      if (s1 && s2) {
        let p1 = s1.pct;
        let p2 = s2.pct;
        if (p1 === null && p2 === null) {
          p1 = 50;
          p2 = 50;
        } else if (p1 !== null && p2 === null) {
          p2 = 100 - p1;
        } else if (p1 === null && p2 !== null) {
          p1 = 100 - p2;
        }
        const sum = (p1 ?? 0) + (p2 ?? 0);
        if (sum <= 0) return { r: 0, g: 0, b: 0, a: 0 };
        const w1 = (p1 ?? 0) / sum;
        const w2 = (p2 ?? 0) / sum;
        const alphaMultiplier = sum < 100 ? sum / 100 : 1;

        if (space.includes('oklab')) {
          const l1 = rgbaToOklab(s1.color);
          const l2 = rgbaToOklab(s2.color);
          const mixedAlpha = clamp01((l1.alpha * w1 + l2.alpha * w2) * alphaMultiplier);
          if (mixedAlpha === 0) return { r: 0, g: 0, b: 0, a: 0 };
          const denom = l1.alpha * w1 + l2.alpha * w2 || 1;
          return oklabToRgba({
            L: (l1.L * l1.alpha * w1 + l2.L * l2.alpha * w2) / denom,
            a: (l1.a * l1.alpha * w1 + l2.a * l2.alpha * w2) / denom,
            b: (l1.b * l1.alpha * w1 + l2.b * l2.alpha * w2) / denom,
            alpha: mixedAlpha,
          });
        }

        // Default: in srgb
        const a1 = s1.color.a * w1;
        const a2 = s2.color.a * w2;
        const mixedAlpha = clamp01((a1 + a2) * alphaMultiplier);
        if (mixedAlpha === 0) return { r: 0, g: 0, b: 0, a: 0 };
        const denom = a1 + a2 || 1;
        return {
          r: clamp255((s1.color.r * a1 + s2.color.r * a2) / denom),
          g: clamp255((s1.color.g * a1 + s2.color.g * a2) / denom),
          b: clamp255((s1.color.b * a1 + s2.color.b * a2) / denom),
          a: mixedAlpha,
        };
      }
    }
  }

  return null;
}

export function compositeOver(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const fa = clamp01(fg.a);
  const ba = clamp01(bg.a);
  const outA = fa + ba * (1 - fa);
  if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: (fg.r * fa + bg.r * ba * (1 - fa)) / outA,
    g: (fg.g * fa + bg.g * ba * (1 - fa)) / outA,
    b: (fg.b * fa + bg.b * ba * (1 - fa)) / outA,
    a: outA,
  };
}

export function relativeLuminance(c: RgbaColor): number {
  const r = srgbChannelToLinear(c.r);
  const g = srgbChannelToLinear(c.g);
  const b = srgbChannelToLinear(c.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: RgbaColor, bg: RgbaColor): number {
  const opaqueBg = bg.a < 1 ? compositeOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
  const effectiveFg = fg.a < 1 ? compositeOver(fg, opaqueBg) : fg;
  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(opaqueBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function rgbaToHex(c: RgbaColor): string {
  const r = clamp255(c.r).toString(16).padStart(2, '0');
  const g = clamp255(c.g).toString(16).padStart(2, '0');
  const b = clamp255(c.b).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

export function pickAccessibleInkColor(
  bgColor: RgbaColor,
  darkInk = '#020617',
  lightInk = '#ffffff'
): string {
  const dark = parseCssColor(darkInk) ?? { r: 2, g: 6, b: 23, a: 1 };
  const light = parseCssColor(lightInk) ?? { r: 255, g: 255, b: 255, a: 1 };
  const darkRatio = contrastRatio(dark, bgColor);
  const lightRatio = contrastRatio(light, bgColor);
  if (Math.max(darkRatio, lightRatio) < 4.5 && darkInk.toLowerCase() !== '#000000') {
    const blackRatio = contrastRatio({ r: 0, g: 0, b: 0, a: 1 }, bgColor);
    if (blackRatio >= lightRatio && blackRatio >= 4.5) {
      return '#000000';
    }
  }
  return darkRatio >= lightRatio ? darkInk : lightInk;
}

export function interpolateOklabMoodColor(
  rating: number,
  startColor: RgbaColor,
  midColor: RgbaColor,
  endColor: RgbaColor
): RgbaColor {
  const clamped = Math.min(10, Math.max(1, Math.round(rating * 2) / 2));
  const t = (clamped - 1) / 9;
  const from = rgbaToOklab(t <= 0.5 ? startColor : midColor);
  const to = rgbaToOklab(t <= 0.5 ? midColor : endColor);
  const localT = t <= 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
  return oklabToRgba({
    L: from.L + (to.L - from.L) * localT,
    a: from.a + (to.a - from.a) * localT,
    b: from.b + (to.b - from.b) * localT,
    alpha: 1,
  });
}

export function getMoodCellInkColor(
  rating: number,
  isHighContrast = false,
  rootElement?: HTMLElement | null
): string {
  const root =
    rootElement ?? (typeof document !== 'undefined' ? document.documentElement : null);

  let start: RgbaColor | null = null;
  let mid: RgbaColor | null = null;
  let end: RgbaColor | null = null;

  if (root && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const probe = document.createElement('span');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    const safe = Math.min(10, Math.max(1, Math.round(rating * 2) / 2));
    const t = (safe - 1) / 9;
    if (t <= 0.5) {
      const pct = Math.round((t / 0.5) * 100);
      probe.style.backgroundColor = `color-mix(in oklab, var(--cadence-mood-scale-start) ${100 - pct}%, var(--cadence-mood-scale-mid) ${pct}%)`;
    } else {
      const pct = Math.round(((t - 0.5) / 0.5) * 100);
      probe.style.backgroundColor = `color-mix(in oklab, var(--cadence-mood-scale-mid) ${100 - pct}%, var(--cadence-mood-scale-end) ${pct}%)`;
    }
    root.appendChild(probe);
    const resolvedBg = window.getComputedStyle(probe).backgroundColor;
    probe.remove();
    const parsedResolved = parseCssColor(resolvedBg);
    if (parsedResolved && parsedResolved.a > 0) {
      const cardBg =
        parseCssColor(window.getComputedStyle(root).getPropertyValue('--cadence-bg-card')) ??
        parseCssColor(window.getComputedStyle(root).getPropertyValue('--cadence-bg-canvas')) ??
        { r: 255, g: 255, b: 255, a: 1 };
      const effectiveBg =
        parsedResolved.a < 1 ? compositeOver(parsedResolved, cardBg) : parsedResolved;
      return pickAccessibleInkColor(
        effectiveBg,
        isHighContrast ? '#000000' : '#020617',
        '#ffffff'
      );
    }

    const styles = window.getComputedStyle(root);
    start = parseCssColor(styles.getPropertyValue('--cadence-mood-scale-start'));
    mid = parseCssColor(styles.getPropertyValue('--cadence-mood-scale-mid'));
    end = parseCssColor(styles.getPropertyValue('--cadence-mood-scale-end'));
  }

  // Fallback for test environments without full CSS color-mix resolution
  const darkMode = Boolean(root?.classList.contains('dark'));
  const resolvedStart = start ?? (darkMode ? { r: 30, g: 58, b: 138, a: 1 } : { r: 191, g: 219, b: 254, a: 1 });
  const resolvedMid = mid ?? { r: 59, g: 130, b: 246, a: 1 };
  const resolvedEnd = end ?? (darkMode ? { r: 147, g: 197, b: 253, a: 1 } : { r: 30, g: 64, b: 175, a: 1 });
  const bg = interpolateOklabMoodColor(rating, resolvedStart, resolvedMid, resolvedEnd);
  return pickAccessibleInkColor(bg, isHighContrast ? '#000000' : '#020617', '#ffffff');
}
