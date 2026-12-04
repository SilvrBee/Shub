import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  compositeOver,
  contrastRatio,
  getMoodCellInkColor,
  interpolateOklabMoodColor,
  parseCssColor,
  pickAccessibleInkColor,
} from '../../utils/contrastUtils';
import { resolveForestThemePalette } from '../../utils/forestTheme';
import {
  MODES,
  STYLES,
  THEMES,
  getEffectiveCanvasBackground,
  getEffectiveCardBackground,
  loadProjectTokens,
  readCelestialSurfaceRules,
  resolveColorToken,
  runFullContrastAudit,
} from './contrastAuditHelpers';

const ORIGINAL_DOCUMENT = globalThis.document;
const ORIGINAL_GET_COMPUTED_STYLE = globalThis.getComputedStyle;
const ORIGINAL_WINDOW = globalThis.window;

afterEach(() => {
  globalThis.document = ORIGINAL_DOCUMENT;
  globalThis.getComputedStyle = ORIGINAL_GET_COMPUTED_STYLE;
  globalThis.window = ORIGINAL_WINDOW;
});

function readCssFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('WCAG 2.2 AA full style/theme/mode contrast matrix', () => {
  it('passes every audited pair across all 6 styles x light/dark x 6 themes x normal/high-contrast with 0 failures', () => {
    const rows = runFullContrastAudit();
    expect(rows.length).toBeGreaterThan(2000);

    const failures = rows.filter((r) => !r.pass);
    expect(failures).toEqual([]);
  });

  it('enforces >= 4.5:1 normally and >= 7.0:1 in High Contrast for primary and success buttons', () => {
    for (const style of STYLES) {
      const modes = style === 'celestial' ? (['dark'] as const) : MODES;
      for (const mode of modes) {
        for (const theme of THEMES) {
          for (const hc of [false, true]) {
            const tokens = loadProjectTokens({ style, mode, theme, highContrast: hc });
            const required = hc ? 7.0 : 4.5;

            const btnBg = resolveColorToken('--cadence-accent-solid', tokens);
            const btnFg = resolveColorToken('--cadence-on-accent', tokens);
            expect(btnBg).not.toBeNull();
            expect(btnFg).not.toBeNull();
            expect(contrastRatio(btnFg!, btnBg!)).toBeGreaterThanOrEqual(required);

            const succBg = resolveColorToken('--cadence-success-solid', tokens);
            const succFg = resolveColorToken('--cadence-on-success', tokens);
            expect(succBg).not.toBeNull();
            expect(succFg).not.toBeNull();
            expect(contrastRatio(succFg!, succBg!)).toBeGreaterThanOrEqual(required);
          }
        }
      }
    }
  });

  it('ensures all 4 priority flags (.cadence-flag-*) meet >= 4.5:1 against card surfaces', () => {
    const tokensCss = readCssFile('src/styles/tokens.css');
    const hcCss = readCssFile('src/styles/high-contrast.css');

    const extractFlagColor = (css: string, selectorPrefix: string, flag: string): string => {
      const escapedPrefix = selectorPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(
        `${escapedPrefix}\\.cadence-flag-${flag}\\s*\\{[^}]*color:\\s*([^;]+);`,
        'i'
      );
      const match = re.exec(css);
      if (!match) {
        throw new Error(`Missing CSS rule for ${selectorPrefix}.cadence-flag-${flag}`);
      }
      return match[1].trim();
    };

    for (const style of STYLES) {
      const modes = style === 'celestial' ? (['dark'] as const) : MODES;
      for (const mode of modes) {
        for (const hc of [false, true]) {
          const cfg = { style, mode, theme: 'cobalt' as const, highContrast: hc };
          const tokens = loadProjectTokens(cfg);
          const cardBg = getEffectiveCardBackground(cfg, tokens, false);

          for (const flag of ['high', 'medium', 'low', 'none'] as const) {
            const rawVal = hc
              ? extractFlagColor(
                  hcCss,
                  mode === 'dark' ? 'html.high-contrast.dark ' : 'html.high-contrast ',
                  flag
                )
              : extractFlagColor(
                  tokensCss,
                  mode === 'dark' ? 'html.dark ' : '',
                  flag
                );
            const resolved = parseCssColor(rawVal, tokens);
            expect(resolved, `Unparsed flag ${flag} for ${style}/${mode}/hc=${hc}`).not.toBeNull();
            expect(
              contrastRatio(resolved!, cardBg),
              `Priority flag ${flag} failed on ${style}/${mode}/hc=${hc}`
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });

  it('guarantees >= 4.5:1 ink contrast across all 19 Mood Strip steps (1.0..10.0) and defines High Contrast mood tokens', () => {
    const hcCss = readCssFile('src/styles/high-contrast.css');
    expect(hcCss).toContain('--cadence-mood-scale-start:');
    expect(hcCss).toContain('--cadence-mood-scale-mid:');
    expect(hcCss).toContain('--cadence-mood-scale-end:');

    for (const style of STYLES) {
      const modes = style === 'celestial' ? (['dark'] as const) : MODES;
      for (const mode of modes) {
        for (const theme of THEMES) {
          for (const hc of [false, true]) {
            const cfg = { style, mode, theme, highContrast: hc };
            const tokens = loadProjectTokens(cfg);
            const cardBg = getEffectiveCardBackground(cfg, tokens, false);

            const mStart = resolveColorToken('--cadence-mood-scale-start', tokens)!;
            const mMid = resolveColorToken('--cadence-mood-scale-mid', tokens)!;
            const mEnd = resolveColorToken('--cadence-mood-scale-end', tokens)!;

            const mStartSolid = mStart.a < 1 ? compositeOver(mStart, cardBg) : mStart;
            const mMidSolid = mMid.a < 1 ? compositeOver(mMid, cardBg) : mMid;
            const mEndSolid = mEnd.a < 1 ? compositeOver(mEnd, cardBg) : mEnd;

            for (let step = 0; step <= 18; step++) {
              const rating = 1 + step * 0.5;
              const cellBg = interpolateOklabMoodColor(rating, mStartSolid, mMidSolid, mEndSolid);
              const inkHex = pickAccessibleInkColor(
                cellBg,
                hc ? '#000000' : '#020617',
                '#ffffff'
              );
              const inkColor = parseCssColor(inkHex)!;
              expect(
                contrastRatio(inkColor, cellBg),
                `Mood step ${rating} failed on ${style}/${mode}/${theme}/hc=${hc}`
              ).toBeGreaterThanOrEqual(4.5);
            }
          }
        }
      }
    }

    // Verify getMoodCellInkColor helper produces high-contrast ink across all 19 ratings
    for (let step = 0; step <= 18; step++) {
      const rating = 1 + step * 0.5;
      const ink = getMoodCellInkColor(rating, true);
      expect(['#000000', '#ffffff']).toContain(ink);
    }
  });

  it('raises Celestial translucent surface opacities cleanly over worst-case bright-star backdrop', () => {
    const rules = readCelestialSurfaceRules();
    const tokens = loadProjectTokens({
      style: 'celestial',
      mode: 'dark',
      theme: 'cobalt',
      highContrast: false,
    });

    const cardAlpha = parseCssColor(tokens['--cadence-bg-card'], tokens)!.a;
    const inputAlpha = parseCssColor(tokens['--cadence-bg-input'], tokens)!.a;
    const headerAlpha = parseCssColor(tokens['--cadence-bg-header'], tokens)!.a;
    const sidebarAlpha = parseCssColor(tokens['--cadence-bg-sidebar'], tokens)!.a;

    expect(cardAlpha).toBeGreaterThanOrEqual(0.65);
    expect(rules.cardGradientMidAlpha).toBeGreaterThanOrEqual(0.45);
    expect(inputAlpha).toBeGreaterThanOrEqual(0.8);
    expect(headerAlpha).toBeGreaterThanOrEqual(0.8);
    expect(sidebarAlpha).toBeGreaterThanOrEqual(0.8);
    expect(rules.skyPanelBaseAlpha).toBeGreaterThanOrEqual(0.82);
    expect(rules.subtleBoxAlpha).toBeGreaterThanOrEqual(0.8);
  });

  it('ensures --cadence-svg-gridline reaches >= 3.0:1 against both card and canvas backgrounds', () => {
    for (const style of STYLES) {
      const modes = style === 'celestial' ? (['dark'] as const) : MODES;
      for (const mode of modes) {
        for (const theme of THEMES) {
          for (const hc of [false, true]) {
            const cfg = { style, mode, theme, highContrast: hc };
            const tokens = loadProjectTokens(cfg);
            const gridline = resolveColorToken('--cadence-svg-gridline', tokens);
            const cardBg = getEffectiveCardBackground(cfg, tokens, false);
            const canvasBg = getEffectiveCanvasBackground(cfg, tokens);

            expect(gridline).not.toBeNull();
            expect(
              contrastRatio(gridline!, cardBg),
              `SVG gridline failed on card (${style}/${mode}/${theme}/hc=${hc})`
            ).toBeGreaterThanOrEqual(3.0);
            expect(
              contrastRatio(gridline!, canvasBg),
              `SVG gridline failed on canvas (${style}/${mode}/${theme}/hc=${hc})`
            ).toBeGreaterThanOrEqual(3.0);
          }
        }
      }
    }
  });

  it('switches StatsForest palette to high-contrast ink outlines when .high-contrast is active', () => {
    for (const isDark of [false, true]) {
      globalThis.document = {
        documentElement: {
          classList: {
            contains: (cls: string) =>
              cls === 'high-contrast' || (isDark && cls === 'dark'),
          },
          getAttribute: () => null,
        },
      } as unknown as Document;
      globalThis.getComputedStyle = (() => ({
        getPropertyValue: () => '',
      })) as unknown as typeof getComputedStyle;

      const palette = resolveForestThemePalette();
      expect(palette.isHighContrast).toBe(true);
      expect(palette.inkOutlineHex).toBe(isDark ? '#ffffff' : '#020617');
    }
  });

  it('never uses cadence-text-muted for borders, dividers, or tracks in component templates', () => {
    const componentsDir = path.resolve(process.cwd(), 'src/components');
    const files = fs
      .readdirSync(componentsDir, { recursive: true })
      .filter((f): f is string => typeof f === 'string' && f.endsWith('.tsx'));

    for (const rel of files) {
      const source = fs.readFileSync(path.join(componentsDir, rel), 'utf8');
      expect(source, `${rel} uses cadence-text-muted on border-color`).not.toMatch(
        /border-\[color:var\(--cadence-text-muted\)\]|divide-\[color:var\(--cadence-text-muted\)\]/
      );
      expect(source, `${rel} uses cadence-text-muted as background track`).not.toMatch(
        /bg-\[color:var\(--cadence-text-muted\)\]/
      );
    }
  });
});
