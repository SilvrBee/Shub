import { ForestThemePalette, SpeciesPalette, shadeHex } from './forestTheme';
import { ForestSpeciesId, PlantSizeTier } from './forestUtils';

export const ISO_TILE_X = 21;
export const ISO_TILE_Y = 10.5;

export interface IsoPoint {
  x: number;
  y: number;
}

/**
 * 2:1 isometric projection mapping (world x, z, y) into 2D diorama coordinates.
 */
export function projectIso(worldX: number, worldZ: number, worldY = 0): IsoPoint {
  return {
    x: (worldX - worldZ) * ISO_TILE_X,
    y: (worldX + worldZ) * ISO_TILE_Y - worldY,
  };
}

export interface DrawPlantOptions {
  species: ForestSpeciesId;
  variant: 0 | 1 | 2;
  sizeTier: PlantSizeTier;
  scale: number;
  wilted: boolean;
  swayRad: number;
  flipX?: boolean;
  shadeOffset?: number; // -0.06..+0.06 subtle natural hue/lightness offset
  palette: ForestThemePalette;
  drawShadow?: boolean;
  growthRatio?: number; // 0..1 for live Focus growth bud/stage feel
}

function adjustPalette(
  base: SpeciesPalette,
  delta: number
): SpeciesPalette {
  if (!delta || Math.abs(delta) < 0.005) return base;
  return {
    bark: shadeHex(base.bark, delta * 0.5),
    barkDark: shadeHex(base.barkDark, delta * 0.5),
    canopy: shadeHex(base.canopy, delta),
    canopyLight: shadeHex(base.canopyLight, delta),
    canopyDark: shadeHex(base.canopyDark, delta),
    accent: shadeHex(base.accent, delta * 0.7),
  };
}

function fillAndMaybeInk(
  ctx: CanvasRenderingContext2D,
  fillStyle: string,
  inkColor: string,
  isDoodle: boolean,
  lineWidth = 1.35
) {
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (isDoodle) {
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function drawRoundedBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number
) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
}

/**
 * Draws the floating sculpted 2.5D isometric meadow island with stratified soil cutaway,
 * ambient underside shadow, subtle topographic grass rings, and tiny wild tufts.
 */
export function drawIsometricIsland(
  ctx: CanvasRenderingContext2D,
  groundRadiusWorld: number,
  palette: ForestThemePalette
) {
  const rx = groundRadiusWorld * ISO_TILE_X * 1.44;
  const ry = groundRadiusWorld * ISO_TILE_Y * 1.44;
  const skirtDepth = Math.max(20, Math.min(34, rx * 0.085));
  const ink = palette.inkOutlineHex;

  // 1. Soft ambient floating shadow beneath the earth slice
  ctx.save();
  ctx.fillStyle = palette.ambientShadowRgba;
  ctx.beginPath();
  ctx.ellipse(0, skirtDepth + 14, rx * 0.94, ry * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Stratified soil cutaway cliff along bottom arc
  const soilGrad = ctx.createLinearGradient(-rx, 0, rx, skirtDepth);
  soilGrad.addColorStop(0, palette.groundRimHex);
  soilGrad.addColorStop(0.55, palette.groundRimDarkHex);
  soilGrad.addColorStop(1, shadeHex(palette.groundRimDarkHex, -0.18));

  ctx.beginPath();
  ctx.ellipse(0, skirtDepth, rx * 0.95, ry * 0.95, 0, 0, Math.PI, false);
  ctx.lineTo(-rx, 0);
  ctx.ellipse(0, 0, rx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = soilGrad;
  ctx.fill();

  if (palette.isDoodle || palette.isHighContrast) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = palette.isHighContrast ? 1.9 : 1.6;
    ctx.stroke();
  }

  // Subtle vertical geological strata facets along the cutaway cliff
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, skirtDepth, rx * 0.95, ry * 0.95, 0, 0, Math.PI, false);
  ctx.lineTo(-rx, 0);
  ctx.ellipse(0, 0, rx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = palette.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.08)';
  for (let i = -3; i <= 3; i += 2) {
    const xStart = (i / 4) * rx * 0.72;
    ctx.beginPath();
    ctx.moveTo(xStart, 0);
    ctx.lineTo(xStart + rx * 0.14, 0);
    ctx.lineTo(xStart + rx * 0.1, skirtDepth + ry);
    ctx.lineTo(xStart - rx * 0.04, skirtDepth + ry);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 3. Lush sunlit top meadow surface
  const topGrad = ctx.createRadialGradient(
    -rx * 0.28,
    -ry * 0.28,
    rx * 0.1,
    0,
    0,
    rx * 1.05
  );
  topGrad.addColorStop(0, palette.groundTopHex);
  topGrad.addColorStop(1, palette.groundMidHex);

  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = topGrad;
  ctx.fill();

  // Grass lip / subtle rim bevel
  ctx.strokeStyle =
    palette.isDoodle || palette.isHighContrast
      ? ink
      : shadeHex(palette.groundMidHex, palette.isDark ? -0.35 : -0.18);
  ctx.lineWidth = palette.isHighContrast ? 1.9 : palette.isDoodle ? 1.6 : 1.25;
  ctx.stroke();

  // 4. Subtle concentric meadow contour rings (gentle craft texture without noise)
  ctx.save();
  ctx.strokeStyle = palette.isDark
    ? 'rgba(255,255,255,0.045)'
    : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  for (const ratio of [0.38, 0.68]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * ratio, ry * ratio, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a sculpted perimeter pebble with soft directional shadow.
 */
export function drawTerrainStone(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  screenY: number,
  size: number,
  seed: number,
  palette: ForestThemePalette
) {
  ctx.save();
  ctx.translate(screenX, screenY);

  // Soft shadow
  ctx.fillStyle = palette.shadowRgba;
  ctx.beginPath();
  ctx.ellipse(size * 0.45, size * 0.15, size * 0.95, size * 0.42, 0.1, 0, Math.PI * 2);
  ctx.fill();

  const w = size * (0.9 + (seed % 3) * 0.12);
  const h = size * (0.55 + (seed % 2) * 0.1);

  ctx.beginPath();
  ctx.moveTo(-w, 0);
  ctx.lineTo(-w * 0.65, -h * 0.95);
  ctx.lineTo(w * 0.25, -h);
  ctx.lineTo(w, -h * 0.25);
  ctx.lineTo(w * 0.72, h * 0.2);
  ctx.lineTo(-w * 0.55, h * 0.2);
  ctx.closePath();
  fillAndMaybeInk(
    ctx,
    palette.stoneDarkHex,
    palette.inkOutlineHex,
    palette.isDoodle || palette.isHighContrast,
    palette.isHighContrast ? 1.5 : 1.1
  );

  // Sunlit top facet
  ctx.beginPath();
  ctx.moveTo(-w * 0.65, -h * 0.95);
  ctx.lineTo(w * 0.25, -h);
  ctx.lineTo(w * 0.52, -h * 0.4);
  ctx.lineTo(-w * 0.25, -h * 0.35);
  ctx.closePath();
  ctx.fillStyle = palette.stoneHex;
  ctx.fill();

  ctx.restore();
}

/**
 * Draws one of 9 procedural botanical species in crisp 2.5D isometric style.
 * Origin (0, 0) is where the trunk/stem meets the soil; negative Y grows upward.
 */
export function drawPlant2D(
  ctx: CanvasRenderingContext2D,
  opts: DrawPlantOptions
) {
  const {
    species,
    variant,
    sizeTier,
    scale,
    wilted,
    swayRad,
    flipX = false,
    shadeOffset = 0,
    palette,
    drawShadow = true,
  } = opts;

  const baseColors = wilted ? palette.wilted : palette.species[species];
  const colors = adjustPalette(baseColors, shadeOffset);
  const ink = palette.inkOutlineHex;
  const doodle = palette.isDoodle || palette.isHighContrast;

  // Canonical height scale (world unit scale ~0.44..1.56 mapped into clean pixel height)
  const pxScale = scale * 46;
  const tilt = wilted ? 0.18 : 0;
  const verticalSquash = wilted ? 0.85 : 1;

  ctx.save();

  // Ground cast shadow (upper-left sun casting toward lower-right)
  if (drawShadow) {
    const shadowRx = pxScale * (species === 'flowering-bush' ? 0.52 : 0.46);
    const shadowRy = shadowRx * 0.44;
    ctx.fillStyle = palette.shadowRgba;
    ctx.beginPath();
    ctx.ellipse(
      pxScale * (wilted ? 0.26 : 0.2),
      pxScale * 0.05,
      shadowRx,
      shadowRy,
      0.16,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Transform root for optional mirroring, wilt tilt, and vertical squash
  ctx.scale(flipX ? -pxScale : pxScale, pxScale * verticalSquash);
  if (tilt !== 0) {
    ctx.rotate(tilt);
  }

  // Hairline ink thickness adjusted inversely to pxScale so outlines stay crisp
  const strokeMultiplier = palette.isHighContrast ? 1.85 : 1.45;
  const strokeW = Math.max(0.024, Math.min(0.064, strokeMultiplier / Math.max(18, pxScale)));
  const canopySway = wilted ? swayRad * 0.25 : swayRad;

  switch (species) {
    case 'oak':
      drawOak(ctx, variant, sizeTier, canopySway, colors, ink, doodle, strokeW, wilted);
      break;
    case 'pine':
      drawPine(ctx, variant, sizeTier, canopySway, colors, ink, doodle, strokeW, wilted);
      break;
    case 'cherry-blossom':
      drawCherryBlossom(
        ctx,
        variant,
        sizeTier,
        canopySway,
        colors,
        ink,
        doodle,
        strokeW,
        wilted
      );
      break;
    case 'birch':
      drawBirch(ctx, variant, sizeTier, canopySway, colors, ink, doodle, strokeW, wilted);
      break;
    case 'palm':
      drawPalm(ctx, variant, sizeTier, canopySway, colors, ink, doodle, strokeW, wilted);
      break;
    case 'bamboo':
      drawBamboo(ctx, variant, sizeTier, canopySway, colors, ink, doodle, strokeW, wilted);
      break;
    case 'cactus':
      drawCactus(ctx, variant, sizeTier, canopySway, colors, ink, doodle, strokeW, wilted);
      break;
    case 'flowering-bush':
      drawFloweringBush(
        ctx,
        variant,
        sizeTier,
        canopySway,
        colors,
        ink,
        doodle,
        strokeW,
        wilted
      );
      break;
    case 'tall-flower':
      drawTallFlower(
        ctx,
        variant,
        sizeTier,
        canopySway,
        colors,
        ink,
        doodle,
        strokeW,
        wilted
      );
      break;
  }

  ctx.restore();
}

function drawOak(
  ctx: CanvasRenderingContext2D,
  variant: 0 | 1 | 2,
  tier: PlantSizeTier,
  sway: number,
  c: SpeciesPalette,
  ink: string,
  doodle: boolean,
  sw: number,
  wilted: boolean
) {
  // Flared oak trunk + two subtle root toes
  ctx.beginPath();
  ctx.moveTo(-0.14, 0.02);
  ctx.quadraticCurveTo(-0.07, -0.18, -0.065, -0.46);
  ctx.lineTo(0.065, -0.46);
  ctx.quadraticCurveTo(0.075, -0.18, 0.14, 0.02);
  ctx.quadraticCurveTo(0, 0.06, -0.14, 0.02);
  ctx.closePath();
  fillAndMaybeInk(ctx, c.bark, ink, doodle, sw);

  // Trunk right-side shadow strip
  ctx.beginPath();
  ctx.moveTo(0.01, -0.44);
  ctx.lineTo(0.065, -0.44);
  ctx.quadraticCurveTo(0.075, -0.18, 0.13, 0.015);
  ctx.lineTo(0.02, 0.03);
  ctx.closePath();
  ctx.fillStyle = c.barkDark;
  ctx.fill();

  // Gentle sway of lush multi-lobed canopy
  ctx.save();
  ctx.translate(0, -0.46);
  ctx.rotate(sway * 0.7);

  const puffShift = variant === 1 ? -0.05 : variant === 2 ? 0.05 : 0;
  const lobes: Array<[number, number, number, number]> =
    tier === 'sprout'
      ? [
          [0, -0.18, 0.24, 0.2],
          [-0.1, -0.12, 0.15, 0.13],
          [0.11, -0.11, 0.14, 0.12],
        ]
      : [
          [-0.22 + puffShift, -0.14, 0.24, 0.2],
          [0.22 + puffShift, -0.12, 0.22, 0.19],
          [puffShift * 0.4, -0.28, 0.29, 0.25],
          [-0.08, -0.1, 0.22, 0.17],
        ];

  // Shadow underside puff
  drawRoundedBlob(ctx, 0.03, -0.08, 0.34, 0.19);
  fillAndMaybeInk(ctx, c.canopyDark, ink, doodle, sw * 0.85);

  for (const [lx, ly, rx, ry] of lobes) {
    drawRoundedBlob(ctx, lx, ly, rx, ry);
    fillAndMaybeInk(ctx, c.canopy, ink, doodle, sw);
  }

  // Warm sunlit crown highlights
  if (!wilted) {
    drawRoundedBlob(ctx, -0.06 + puffShift * 0.5, -0.34, 0.16, 0.11);
    ctx.fillStyle = c.canopyLight;
    ctx.fill();

    drawRoundedBlob(ctx, -0.22 + puffShift, -0.2, 0.1, 0.07);
    ctx.fillStyle = c.accent;
    ctx.fill();
  }

  ctx.restore();
}

function drawPine(
  ctx: CanvasRenderingContext2D,
  variant: 0 | 1 | 2,
  tier: PlantSizeTier,
  sway: number,
  c: SpeciesPalette,
  ink: string,
  doodle: boolean,
  sw: number,
  wilted: boolean
) {
  // Tapered pine trunk
  ctx.beginPath();
  ctx.moveTo(-0.085, 0.02);
  ctx.lineTo(-0.045, -0.36);
  ctx.lineTo(0.045, -0.36);
  ctx.lineTo(0.085, 0.02);
  ctx.closePath();
  fillAndMaybeInk(ctx, c.bark, ink, doodle, sw);

  ctx.save();
  ctx.translate(0, -0.24);
  ctx.rotate(sway * 0.55);

  const tierCount = tier === 'sprout' ? 2 : variant === 1 ? 4 : 3;
  const widthScale = variant === 2 ? 0.92 : 1.04;

  for (let i = 0; i < tierCount; i++) {
    const t = i / Math.max(1, tierCount - 1);
    const yBase = -i * 0.24;
    const halfW = (0.37 - t * 0.17) * widthScale;
    const peakY = yBase - (0.38 - t * 0.06);

    // Full evergreen cone tier with slight bough curve
    ctx.beginPath();
    ctx.moveTo(0, peakY);
    ctx.quadraticCurveTo(halfW * 0.65, yBase - 0.12, halfW, yBase);
    ctx.quadraticCurveTo(0, yBase + 0.07, -halfW, yBase);
    ctx.quadraticCurveTo(-halfW * 0.65, yBase - 0.12, 0, peakY);
    ctx.closePath();
    fillAndMaybeInk(ctx, i % 2 === 0 ? c.canopyDark : c.canopy, ink, doodle, sw);

    // Sunlit left face
    ctx.beginPath();
    ctx.moveTo(0, peakY);
    ctx.lineTo(0.03, yBase + 0.03);
    ctx.quadraticCurveTo(-halfW * 0.55, yBase + 0.03, -halfW * 0.92, yBase - 0.01);
    ctx.quadraticCurveTo(-halfW * 0.5, yBase - 0.14, 0, peakY);
    ctx.closePath();
    ctx.fillStyle = wilted ? c.canopy : c.canopyLight;
    ctx.fill();
  }

  ctx.restore();
}

function drawCherryBlossom(
  ctx: CanvasRenderingContext2D,
  variant: 0 | 1 | 2,
  tier: PlantSizeTier,
  sway: number,
  c: SpeciesPalette,
  ink: string,
  doodle: boolean,
  sw: number,
  wilted: boolean
) {
  const lean = variant === 1 ? -0.1 : variant === 2 ? 0.1 : 0.04;

  // Graceful forked cherry trunk
  ctx.beginPath();
  ctx.moveTo(-0.09, 0.02);
  ctx.quadraticCurveTo(-0.03, -0.22, lean * 0.6 - 0.05, -0.44);
  ctx.lineTo(lean * 0.6 + 0.05, -0.44);
  ctx.quadraticCurveTo(0.06, -0.2, 0.1, 0.02);
  ctx.closePath();
  fillAndMaybeInk(ctx, c.bark, ink, doodle, sw);

  // Sweeping boughs
  ctx.strokeStyle = c.barkDark;
  ctx.lineWidth = 0.055;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lean * 0.5, -0.42);
  ctx.quadraticCurveTo(-0.14, -0.52, -0.24, -0.58);
  ctx.moveTo(lean * 0.5, -0.4);
  ctx.quadraticCurveTo(0.16, -0.5, 0.25, -0.55);
  ctx.stroke();

  ctx.save();
  ctx.translate(lean * 0.5, -0.48);
  ctx.rotate(sway * 0.85);

  const clouds: Array<[number, number, number, number]> =
    tier === 'sprout'
      ? [
          [0, -0.12, 0.24, 0.17],
          [-0.12, -0.06, 0.14, 0.11],
        ]
      : [
          [-0.24, -0.08, 0.22, 0.16],
          [0.24, -0.06, 0.21, 0.15],
          [0, -0.2, 0.28, 0.2],
          [-0.08, 0.01, 0.19, 0.13],
        ];

  drawRoundedBlob(ctx, 0.02, -0.04, 0.34, 0.15);
  fillAndMaybeInk(ctx, c.canopyDark, ink, doodle, sw * 0.85);

  for (const [cx, cy, rx, ry] of clouds) {
    drawRoundedBlob(ctx, cx, cy, rx, ry);
    fillAndMaybeInk(ctx, c.canopy, ink, doodle, sw);
  }

  if (!wilted) {
    // Soft white-pink sakura highlights + drifting petal
    drawRoundedBlob(ctx, -0.08, -0.24, 0.14, 0.09);
    ctx.fillStyle = c.accent;
    ctx.fill();
    drawRoundedBlob(ctx, -0.25, -0.12, 0.09, 0.06);
    ctx.fill();
    drawRoundedBlob(ctx, 0.22, -0.1, 0.08, 0.05);
    ctx.fill();

    // Subtle floating blossom petal
    ctx.beginPath();
    ctx.ellipse(
      0.32 + Math.sin(sway * 6) * 0.04,
      0.16,
      0.028,
      0.016,
      0.5 + sway * 2,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = c.accent;
    ctx.fill();
  }

  ctx.restore();
}

function drawBirch(
  ctx: CanvasRenderingContext2D,
  variant: 0 | 1 | 2,
  tier: PlantSizeTier,
  sway: number,
  c: SpeciesPalette,
  ink: string,
  doodle: boolean,
  sw: number,
  wilted: boolean
) {
  const spread = variant === 1 ? 0.09 : 0.05;

  // Slender pale birch trunk (plus twin slender stem on variant 2)
  const stems = variant === 2 ? [-0.045, 0.055] : [0];
  for (const sx of stems) {
    ctx.beginPath();
    ctx.moveTo(sx - 0.045, 0.02);
    ctx.quadraticCurveTo(sx - 0.02, -0.35, sx + spread * 0.2 - 0.025, -0.72);
    ctx.lineTo(sx + spread * 0.2 + 0.025, -0.72);
    ctx.quadraticCurveTo(sx + 0.03, -0.35, sx + 0.045, 0.02);
    ctx.closePath();
    fillAndMaybeInk(ctx, c.bark, ink, doodle, sw);

    // Charcoal horizontal birch bark markings
    ctx.fillStyle = c.accent;
    for (const h of [-0.14, -0.28, -0.42, -0.56]) {
      ctx.fillRect(sx - 0.028, h, 0.036, 0.018);
    }
  }

  ctx.save();
  ctx.translate(0, -0.64);
  ctx.rotate(sway * 0.9);

  const clusters: Array<[number, number, number, number]> =
    tier === 'sprout'
      ? [[0, -0.1, 0.2, 0.16]]
      : [
          [-0.16, -0.05, 0.17, 0.16],
          [0.17, -0.03, 0.16, 0.15],
          [0, -0.19, 0.21, 0.22],
          [-0.06, -0.28, 0.14, 0.13],
        ];

  for (const [cx, cy, rx, ry] of clusters) {
    drawRoundedBlob(ctx, cx, cy, rx, ry);
    fillAndMaybeInk(ctx, c.canopy, ink, doodle, sw);
  }

  if (!wilted) {
    drawRoundedBlob(ctx, -0.06, -0.26, 0.11, 0.09);
    ctx.fillStyle = c.canopyLight;
    ctx.fill();
  }

  ctx.restore();
}

function drawPalm(
  ctx: CanvasRenderingContext2D,
  variant: 0 | 1 | 2,
  _tier: PlantSizeTier,
  sway: number,
  c: SpeciesPalette,
  ink: string,
  doodle: boolean,
  sw: number,
  wilted: boolean
) {
  const curveX = variant === 1 ? -0.14 : variant === 2 ? 0.15 : 0.1;

  // Curved ringed palm trunk
  ctx.beginPath();
  ctx.moveTo(-0.065, 0.02);
  ctx.quadraticCurveTo(curveX * 0.35 - 0.04, -0.4, curveX - 0.03, -0.78);
  ctx.lineTo(curveX + 0.03, -0.78);
  ctx.quadraticCurveTo(curveX * 0.35 + 0.05, -0.4, 0.065, 0.02);
  ctx.closePath();
  fillAndMaybeInk(ctx, c.bark, ink, doodle, sw);

  ctx.save();
  ctx.translate(curveX, -0.78);
  ctx.rotate(sway * 1.05);

  // Coconuts tucked under crown
  if (!wilted) {
    ctx.fillStyle = c.accent;
    for (const [cx, cy] of [
      [-0.035, 0.04],
      [0.035, 0.045],
      [0, 0.015],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 0.036, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Fanning arching palm fronds (drooping sharply when wilted)
  const droop = wilted ? 0.35 : 0;
  const fronds: Array<[number, number, number]> = [
    [-0.36, 0.08 + droop, -0.16],
    [-0.28, -0.16 + droop, -0.22],
    [-0.08, -0.25 + droop * 0.7, -0.12],
    [0.14, -0.24 + droop * 0.7, -0.1],
    [0.32, -0.12 + droop, -0.18],
    [0.36, 0.11 + droop, -0.12],
  ];

  fronds.forEach(([tx, ty, archY], idx) => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(tx * 0.5, archY, tx, ty);
    ctx.quadraticCurveTo(tx * 0.48, archY + 0.095, 0, 0.025);
    ctx.closePath();
    fillAndMaybeInk(
      ctx,
      idx % 2 === 0 ? c.canopy : c.canopyLight,
      ink,
      doodle,
      sw * 0.9
    );
  });

  ctx.restore();
}

function drawBamboo(
  ctx: CanvasRenderingContext2D,
  variant: 0 | 1 | 2,
  tier: PlantSizeTier,
  sway: number,
  c: SpeciesPalette,
  ink: string,
  doodle: boolean,
  sw: number,
  wilted: boolean
) {
  const stalks: Array<{ x: number; h: number; lean: number }> =
    tier === 'sprout'
      ? [{ x: 0, h: 0.65, lean: 0.03 }]
      : variant === 1
        ? [
            { x: -0.09, h: 0.85, lean: -0.05 },
            { x: 0.02, h: 1.05, lean: 0.02 },
            { x: 0.11, h: 0.74, lean: 0.06 },
          ]
        : [
            { x: -0.08, h: 0.98, lean: -0.03 },
            { x: 0.06, h: 0.86, lean: 0.04 },
          ];

  for (const s of stalks) {
    ctx.save();
    ctx.translate(s.x, 0);
    ctx.rotate(s.lean + sway * 0.8);

    const segments = 4;
    const segH = s.h / segments;
    for (let i = 0; i < segments; i++) {
      const y0 = -i * segH;
      const y1 = -(i + 1) * segH + 0.015;
      ctx.beginPath();
      ctx.roundRect(-0.036, y1, 0.072, segH - 0.02, 0.015);
      fillAndMaybeInk(ctx, c.bark, ink, doodle, sw * 0.85);

      // Node collar ring
      ctx.fillStyle = c.canopyLight;
      ctx.fillRect(-0.044, y1 - 0.012, 0.088, 0.018);
    }

    // Crisp lancet bamboo leaves near upper nodes
    const leafAngles = wilted ? [1.2, 1.9, -1.3] : [-0.45, -0.9, 0.45, 0.85];
    for (let j = 0; j < leafAngles.length; j++) {
      const ly = -s.h * (j < 2 ? 0.72 : 0.92);
      ctx.save();
      ctx.translate(0, ly);
      ctx.rotate(leafAngles[j]);
      ctx.beginPath();
      ctx.ellipse(0.11, 0, 0.11, 0.026, 0, 0, Math.PI * 2);
      fillAndMaybeInk(ctx, c.canopy, ink, doodle, sw * 0.75);
      ctx.restore();
    }

    ctx.restore();
  }
}

function drawCactus(
  ctx: CanvasRenderingContext2D,
  variant: 0 | 1 | 2,
  tier: PlantSizeTier,
  sway: number,
  c: SpeciesPalette,
  ink: string,
  doodle: boolean,
  sw: number,
  wilted: boolean
) {
  ctx.save();
  ctx.rotate(sway * 0.2);

  // Side arms (variants vary left/right height or twin arms)
  if (tier !== 'sprout') {
    if (variant !== 2) {
      // Left arm
      ctx.beginPath();
      ctx.moveTo(-0.06, -0.34);
      ctx.lineTo(-0.2, -0.34);
      ctx.quadraticCurveTo(-0.26, -0.34, -0.26, -0.44);
      ctx.lineTo(-0.26, -0.62);
      ctx.arc(-0.21, -0.62, 0.05, Math.PI, 0, false);
      ctx.lineTo(-0.16, -0.44);
      ctx.lineTo(-0.06, -0.44);
      ctx.closePath();
      fillAndMaybeInk(ctx, c.canopyDark, ink, doodle, sw);
    }
    if (variant !== 1) {
      // Right arm
      ctx.beginPath();
      ctx.moveTo(0.06, -0.44);
      ctx.lineTo(0.2, -0.44);
      ctx.quadraticCurveTo(0.26, -0.44, 0.26, -0.54);
      ctx.lineTo(0.26, -0.7);
      ctx.arc(0.21, -0.7, 0.05, 0, Math.PI, true);
      ctx.lineTo(0.16, -0.54);
      ctx.lineTo(0.06, -0.54);
      ctx.closePath();
      fillAndMaybeInk(ctx, c.canopy, ink, doodle, sw);
    }
  }

  // Main saguaro column
  ctx.beginPath();
  ctx.roundRect(-0.095, -0.84, 0.19, 0.86, 0.09);
  fillAndMaybeInk(ctx, c.canopy, ink, doodle, sw);

  // Vertical rib highlight
  ctx.strokeStyle = wilted ? c.canopyDark : c.canopyLight;
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  ctx.moveTo(-0.032, -0.78);
  ctx.lineTo(-0.032, -0.05);
  ctx.stroke();

  // Desert cactus bloom on crown when healthy
  if (!wilted) {
    ctx.beginPath();
    ctx.arc(0, -0.87, 0.058, 0, Math.PI * 2);
    fillAndMaybeInk(ctx, c.accent, ink, doodle, sw * 0.8);
  }

  ctx.restore();
}

function drawFloweringBush(
  ctx: CanvasRenderingContext2D,
  variant: 0 | 1 | 2,
  tier: PlantSizeTier,
  sway: number,
  c: SpeciesPalette,
  ink: string,
  doodle: boolean,
  sw: number,
  wilted: boolean
) {
  // Short woody stem peeking below shrub
  ctx.fillStyle = c.bark;
  ctx.fillRect(-0.05, -0.1, 0.1, 0.12);

  ctx.save();
  ctx.translate(0, -0.08);
  ctx.rotate(sway * 0.45);

  const mounds: Array<[number, number, number, number]> =
    tier === 'sprout'
      ? [[0, -0.14, 0.22, 0.17]]
      : [
          [-0.2, -0.14, 0.21, 0.17],
          [0.2, -0.13, 0.2, 0.16],
          [0, -0.24, 0.26, 0.21],
        ];

  drawRoundedBlob(ctx, 0.02, -0.09, 0.34, 0.16);
  fillAndMaybeInk(ctx, c.canopyDark, ink, doodle, sw * 0.85);

  for (const [mx, my, rx, ry] of mounds) {
    drawRoundedBlob(ctx, mx, my, rx, ry);
    fillAndMaybeInk(ctx, c.canopy, ink, doodle, sw);
  }

  if (!wilted) {
    drawRoundedBlob(ctx, -0.07, -0.28, 0.13, 0.09);
    ctx.fillStyle = c.canopyLight;
    ctx.fill();

    const blooms: Array<[number, number]> =
      variant === 1
        ? [
            [-0.22, -0.18],
            [0.04, -0.32],
            [0.22, -0.16],
          ]
        : [
            [-0.17, -0.16],
            [-0.04, -0.28],
            [0.14, -0.24],
            [0.2, -0.12],
          ];
    for (const [bx, by] of blooms) {
      ctx.beginPath();
      ctx.arc(bx, by, 0.048, 0, Math.PI * 2);
      fillAndMaybeInk(ctx, c.accent, ink, doodle, sw * 0.75);
    }
  }

  ctx.restore();
}

function drawTallFlower(
  ctx: CanvasRenderingContext2D,
  variant: 0 | 1 | 2,
  _tier: PlantSizeTier,
  sway: number,
  c: SpeciesPalette,
  ink: string,
  doodle: boolean,
  sw: number,
  wilted: boolean
) {
  const bend = wilted ? 0.22 : variant === 1 ? -0.06 : 0.06;

  // Stem with basal leaves
  ctx.beginPath();
  ctx.moveTo(0, 0.02);
  ctx.quadraticCurveTo(bend * 0.5, -0.34, bend + Math.sin(sway) * 0.08, -0.68);
  ctx.strokeStyle = c.bark;
  ctx.lineWidth = 0.048;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Two slender basal leaves
  ctx.save();
  ctx.translate(0, -0.16);
  ctx.beginPath();
  ctx.ellipse(-0.1, -0.04, 0.11, 0.042, -0.45 + (wilted ? 0.6 : 0), 0, Math.PI * 2);
  fillAndMaybeInk(ctx, c.bark, ink, doodle, sw * 0.8);
  ctx.beginPath();
  ctx.ellipse(0.1, -0.02, 0.1, 0.04, 0.45 + (wilted ? 0.6 : 0), 0, Math.PI * 2);
  fillAndMaybeInk(ctx, c.bark, ink, doodle, sw * 0.8);
  ctx.restore();

  // Flower head
  ctx.save();
  ctx.translate(bend + Math.sin(sway) * 0.08, -0.68);
  ctx.rotate(wilted ? 0.85 : sway * 0.9);

  const petalCount = variant === 2 ? 8 : 6;
  const petalColor = wilted ? c.canopy : c.accent;
  for (let i = 0; i < petalCount; i++) {
    const a = (i / petalCount) * Math.PI * 2;
    const px = Math.cos(a) * 0.13;
    const py = Math.sin(a) * 0.11;
    ctx.beginPath();
    ctx.ellipse(px, py, 0.095, 0.056, a, 0, Math.PI * 2);
    fillAndMaybeInk(ctx, petalColor, ink, doodle, sw * 0.8);
  }

  // Sunlit center disk
  ctx.beginPath();
  ctx.arc(0, 0, 0.09, 0, Math.PI * 2);
  fillAndMaybeInk(ctx, c.canopy, ink, doodle, sw * 0.85);

  ctx.restore();
}
