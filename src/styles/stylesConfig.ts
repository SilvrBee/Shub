import { AppStyleId, ColorMode } from '../types/dashboard';

export type SupportedColorMode = 'light' | 'dark';

export interface StyleDefinition {
  id: AppStyleId;
  name: string;
  description: string;
  supportedModes: readonly SupportedColorMode[];
  preview: {
    canvasLight: string;
    canvasDark: string;
    sidebarLight: string;
    sidebarDark: string;
    cardLight: string;
    cardDark: string;
    borderLight: string;
    borderDark: string;
    radius: string;
    displayFont: string;
    effect:
      | 'crisp'
      | 'celestial'
      | 'doodle'
      | 'magazine'
      | 'brutalism'
      | 'motion-3d';
  };
}

export const STYLE_DEFINITIONS: readonly StyleDefinition[] = [
  {
    id: 'classic',
    name: 'Classic',
    description: 'Crisp productivity layout with sharp slate borders and zero distraction',
    supportedModes: ['light', 'dark'],
    preview: {
      canvasLight: '#f8fafc',
      canvasDark: '#0b0f17',
      sidebarLight: '#ffffff',
      sidebarDark: '#0f1521',
      cardLight: '#ffffff',
      cardDark: '#121927',
      borderLight: '#e2e8f0',
      borderDark: '#1e293b',
      radius: '8px',
      displayFont: '"Plus Jakarta Sans", sans-serif',
      effect: 'crisp',
    },
  },
  {
    id: 'celestial',
    name: 'Celestial',
    description: 'Deep space starfield, nearly transparent luminous panels, Cormorant Garamond type, and night-sky constellations',
    supportedModes: ['dark'],
    preview: {
      canvasLight: '#030612',
      canvasDark: '#030612',
      sidebarLight: 'rgba(5, 9, 22, 0.72)',
      sidebarDark: 'rgba(5, 9, 22, 0.72)',
      cardLight: 'rgba(6, 11, 26, 0.42)',
      cardDark: 'rgba(6, 11, 26, 0.42)',
      borderLight: 'rgba(186, 210, 255, 0.24)',
      borderDark: 'rgba(186, 210, 255, 0.24)',
      radius: '12px',
      displayFont: '"Cormorant Garamond", Georgia, serif',
      effect: 'celestial',
    },
  },
  {
    id: 'doodle',
    name: 'Doodle',
    description: 'Playful paper-cut cards, chunky ink outlines, Fredoka type, and animated vector illustrations',
    supportedModes: ['light', 'dark'],
    preview: {
      canvasLight: '#fffbf0',
      canvasDark: '#161925',
      sidebarLight: '#fffdf7',
      sidebarDark: '#1c2030',
      cardLight: '#ffffff',
      cardDark: '#23283b',
      borderLight: '#1e2433',
      borderDark: '#dbe4f5',
      radius: '14px',
      displayFont: '"Fredoka", sans-serif',
      effect: 'doodle',
    },
  },
  {
    id: 'editorial-style',
    name: 'Editorial Style',
    description: 'Print magazine and broadsheet hierarchy with Playfair Display type, large feature visuals, and expressive layouts',
    supportedModes: ['light', 'dark'],
    preview: {
      canvasLight: '#faf8f3',
      canvasDark: '#121110',
      sidebarLight: '#f3efe6',
      sidebarDark: '#171614',
      cardLight: '#faf8f3',
      cardDark: '#161513',
      borderLight: '#1c1917',
      borderDark: '#d6d0c4',
      radius: '0px',
      displayFont: '"Playfair Display", Georgia, serif',
      effect: 'magazine',
    },
  },
  {
    id: 'brutalism',
    name: 'Neobrutalism & Brutalism',
    description: 'Bold ink outlines, raw grid geometry, oversized Archivo type, hard offset shadows, and clashing high-contrast colors',
    supportedModes: ['light', 'dark'],
    preview: {
      canvasLight: '#f3efe0',
      canvasDark: '#0b0b0b',
      sidebarLight: '#fffdf7',
      sidebarDark: '#121212',
      cardLight: '#ffffff',
      cardDark: '#161616',
      borderLight: '#000000',
      borderDark: '#f5f5f0',
      radius: '0px',
      displayFont: '"Archivo", sans-serif',
      effect: 'brutalism',
    },
  },
  {
    id: 'motion-3d',
    name: '3D & Interactive / Motion',
    description: 'Interactive 3D spatial backdrop, pointer-tilted metric surfaces, scroll depth reveals, and spring micro-interactions',
    supportedModes: ['light', 'dark'],
    preview: {
      canvasLight: '#eef2f9',
      canvasDark: '#070a12',
      sidebarLight: '#ffffff',
      sidebarDark: '#0b0f1b',
      cardLight: '#ffffff',
      cardDark: '#101626',
      borderLight: 'rgba(148, 163, 184, 0.36)',
      borderDark: 'rgba(148, 163, 184, 0.24)',
      radius: '14px',
      displayFont: '"Outfit", sans-serif',
      effect: 'motion-3d',
    },
  },
];

export const VALID_STYLES = new Set<string>(STYLE_DEFINITIONS.map((s) => s.id));

export function getStyleDefinition(styleId: AppStyleId | string | undefined): StyleDefinition {
  const found = STYLE_DEFINITIONS.find((s) => s.id === styleId);
  return found ?? STYLE_DEFINITIONS[0];
}

export function resolveEffectiveColorMode(
  requestedMode: ColorMode,
  supportedModes: readonly SupportedColorMode[]
): ColorMode {
  const allowsLight = supportedModes.includes('light');
  const allowsDark = supportedModes.includes('dark');
  if (!allowsLight && allowsDark) return 'dark';
  if (allowsLight && !allowsDark) return 'light';
  return requestedMode;
}

export function formatSupportedModesLabel(supportedModes: readonly SupportedColorMode[]): string {
  const allowsLight = supportedModes.includes('light');
  const allowsDark = supportedModes.includes('dark');
  if (allowsLight && allowsDark) return 'Light · Dark';
  if (allowsDark) return 'Dark only';
  return 'Light only';
}
