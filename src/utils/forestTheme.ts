import * as THREE from 'three';
import { ForestSpeciesId } from './forestUtils';

export interface SpeciesPalette {
  bark: string;
  canopy: string;
  accent: string;
}

export interface ForestThemePalette {
  isDoodle: boolean;
  isDark: boolean;
  backgroundHex: string;
  fogHex: string;
  groundTopHex: string;
  groundRimHex: string;
  ringAccentHex: string;
  inkOutlineHex: string;
  keyLightHex: string;
  hemiSkyHex: string;
  hemiGroundHex: string;
  wilted: SpeciesPalette;
  species: Record<ForestSpeciesId, SpeciesPalette>;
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

function cssColorToThreeColor(rawCss: string, fallbackHex: string): THREE.Color {
  const trimmed = rawCss.trim();
  if (!trimmed) return new THREE.Color(fallbackHex);

  // Fast path for plain hex or rgb strings
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) {
    return new THREE.Color(trimmed.slice(0, 7));
  }

  const ctx = getColorResolverCtx();
  if (ctx) {
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = trimmed;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return new THREE.Color().setRGB(
        data[0] / 255,
        data[1] / 255,
        data[2] / 255,
        THREE.SRGBColorSpace
      );
    } catch {
      // Fallback below
    }
  }

  return new THREE.Color(fallbackHex);
}

function mixHex(a: THREE.Color, b: THREE.Color, t: number): string {
  return `#${a.clone().lerp(b, t).getHexString()}`;
}

function readTokenColor(
  styles: CSSStyleDeclaration | null,
  varName: string,
  fallbackHex: string
): THREE.Color {
  if (!styles) return new THREE.Color(fallbackHex);
  const raw = styles.getPropertyValue(varName);
  return cssColorToThreeColor(raw, fallbackHex);
}

/**
 * Reads live CSS design tokens from document.documentElement so the 3D Forest
 * and Focus 3D plant automatically match every theme, dark mode, and Doodle style.
 */
export function resolveForestThemePalette(): ForestThemePalette {
  const hasDoc = typeof document !== 'undefined' && Boolean(document.documentElement);
  const root = hasDoc ? document.documentElement : null;
  const isDark = root ? root.classList.contains('dark') : false;
  const isDoodle = root ? root.getAttribute('data-style') === 'doodle' : false;
  const styles = hasDoc && typeof getComputedStyle === 'function' && root
    ? getComputedStyle(root)
    : null;

  const canvasColor = readTokenColor(
    styles,
    '--cadence-bg-canvas',
    isDark ? '#0b0f17' : '#f8fafc'
  );
  const cardColor = readTokenColor(
    styles,
    '--cadence-bg-card',
    isDark ? '#121927' : '#ffffff'
  );
  const bodyToken = readTokenColor(
    styles,
    '--cadence-area-body',
    isDark ? '#34d399' : '#059669'
  );
  const studyToken = readTokenColor(
    styles,
    '--cadence-area-study',
    isDark ? '#60a5fa' : '#2563eb'
  );
  const mindToken = readTokenColor(
    styles,
    '--cadence-area-mind',
    isDark ? '#a78bfa' : '#7c3aed'
  );
  const peopleToken = readTokenColor(
    styles,
    '--cadence-area-people',
    isDark ? '#fbbf24' : '#d97706'
  );
  const skillsToken = readTokenColor(
    styles,
    '--cadence-area-skills',
    isDark ? '#22d3ee' : '#0891b2'
  );
  const projectsToken = readTokenColor(
    styles,
    '--cadence-area-projects',
    isDark ? '#fb7185' : '#e11d48'
  );
  const inkToken = readTokenColor(
    styles,
    '--cadence-doodle-ink',
    isDark ? '#cbd5e1' : '#1e2433'
  );
  const doodleMint = readTokenColor(styles, '--cadence-doodle-mint', '#34d399');
  const doodleSun = readTokenColor(styles, '--cadence-doodle-sun', '#fbbf24');
  const doodleCoral = readTokenColor(styles, '--cadence-doodle-coral', '#fb7185');

  // Sky / backdrop harmonizes cleanly with theme canvas & card tones
  const skyTint = isDark
    ? new THREE.Color('#0f1b2b')
    : isDoodle
      ? new THREE.Color('#fef7e2')
      : new THREE.Color('#e8f1f8');
  const bgColor = canvasColor.clone().lerp(cardColor, 0.35).lerp(skyTint, 0.25);

  // Ground meadow mixes theme canvas with green life-area token for natural harmony
  const lushBase = isDark ? new THREE.Color('#1d382c') : new THREE.Color('#74b47a');
  const meadowMix = lushBase.clone().lerp(bodyToken, 0.22);
  const groundTopColor = isDark
    ? meadowMix.clone().lerp(canvasColor, 0.28)
    : meadowMix.clone().lerp(canvasColor, 0.14);
  const soilBase = isDark ? new THREE.Color('#2b241d') : new THREE.Color('#8a7158');
  const groundRimColor = soilBase.clone().lerp(canvasColor, isDark ? 0.25 : 0.1);

  const woodWarm = new THREE.Color(isDark ? '#6f4e37' : '#7c553a');
  const woodDeep = new THREE.Color(isDark ? '#543b29' : '#5e402c');
  const birchBark = new THREE.Color(isDark ? '#d8d4ca' : '#ece7dc');
  const palmBark = new THREE.Color(isDark ? '#8a6845' : '#9c7853');

  const oakGreen = new THREE.Color(isDark ? '#3a9b5d' : '#2f8c4e').lerp(bodyToken, 0.18);
  const pineGreen = new THREE.Color(isDark ? '#256c4f' : '#1e5e44').lerp(skillsToken, 0.12);
  const sakuraPink = new THREE.Color(isDark ? '#f49cbb' : '#f48fb1').lerp(projectsToken, 0.22);
  const birchGreen = new THREE.Color(isDark ? '#84cc5c' : '#73be4c').lerp(peopleToken, 0.16);
  const palmGreen = new THREE.Color(isDark ? '#40a85c' : '#339c52').lerp(bodyToken, 0.16);
  const bambooGreen = new THREE.Color(isDark ? '#52b765' : '#43a857').lerp(doodleMint, isDoodle ? 0.28 : 0.1);
  const cactusGreen = new THREE.Color(isDark ? '#4a9868' : '#3e8c5d').lerp(skillsToken, 0.12);
  const bushGreen = new THREE.Color(isDark ? '#328550' : '#2c7d4a').lerp(bodyToken, 0.16);
  const stemGreen = new THREE.Color(isDark ? '#469c5b' : '#3a8f4e');

  const wiltedBark = new THREE.Color(isDark ? '#4b443e' : '#5f564e');
  const wiltedCanopy = new THREE.Color(isDark ? '#6b6257' : '#85796c');
  const wiltedAccent = new THREE.Color(isDark ? '#7d7266' : '#9a8e7f');

  const species: Record<ForestSpeciesId, SpeciesPalette> = {
    oak: {
      bark: `#${woodWarm.getHexString()}`,
      canopy: `#${oakGreen.getHexString()}`,
      accent: mixHex(oakGreen, peopleToken, 0.26),
    },
    pine: {
      bark: `#${woodDeep.getHexString()}`,
      canopy: `#${pineGreen.getHexString()}`,
      accent: mixHex(pineGreen, studyToken, isDark ? 0.18 : 0.14),
    },
    'cherry-blossom': {
      bark: mixHex(woodDeep, mindToken, 0.12),
      canopy: `#${sakuraPink.getHexString()}`,
      accent: mixHex(sakuraPink, new THREE.Color('#fff5f8'), 0.45),
    },
    birch: {
      bark: `#${birchBark.getHexString()}`,
      canopy: `#${birchGreen.getHexString()}`,
      accent: isDark ? '#363a42' : '#2d3138',
    },
    palm: {
      bark: `#${palmBark.getHexString()}`,
      canopy: `#${palmGreen.getHexString()}`,
      accent: mixHex(woodDeep, peopleToken, 0.2),
    },
    bamboo: {
      bark: mixHex(bambooGreen, new THREE.Color('#d8e8a8'), 0.22),
      canopy: `#${bambooGreen.getHexString()}`,
      accent: mixHex(bambooGreen, doodleMint, 0.35),
    },
    cactus: {
      bark: mixHex(soilBase, peopleToken, 0.12),
      canopy: `#${cactusGreen.getHexString()}`,
      accent: mixHex(doodleCoral, projectsToken, 0.5),
    },
    'flowering-bush': {
      bark: `#${woodDeep.getHexString()}`,
      canopy: `#${bushGreen.getHexString()}`,
      accent: mixHex(projectsToken, mindToken, 0.35),
    },
    'tall-flower': {
      bark: `#${stemGreen.getHexString()}`,
      canopy: mixHex(doodleSun, peopleToken, 0.55),
      accent: mixHex(doodleCoral, projectsToken, 0.38),
    },
  };

  return {
    isDoodle,
    isDark,
    backgroundHex: `#${bgColor.getHexString()}`,
    fogHex: `#${bgColor.getHexString()}`,
    groundTopHex: `#${groundTopColor.getHexString()}`,
    groundRimHex: `#${groundRimColor.getHexString()}`,
    ringAccentHex: `#${studyToken.getHexString()}`,
    inkOutlineHex: isDoodle
      ? `#${inkToken.getHexString()}`
      : isDark
        ? '#0f172a'
        : '#1e293b',
    keyLightHex: isDark ? '#ffe8cc' : '#fff7ea',
    hemiSkyHex: isDark ? '#7da6d8' : '#d6ebff',
    hemiGroundHex: `#${groundRimColor.getHexString()}`,
    wilted: {
      bark: `#${wiltedBark.getHexString()}`,
      canopy: `#${wiltedCanopy.getHexString()}`,
      accent: `#${wiltedAccent.getHexString()}`,
    },
    species,
  };
}
