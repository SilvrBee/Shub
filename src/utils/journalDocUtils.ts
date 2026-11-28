import { formatDateKey } from '../data/initialData';
import {
  JournalDayStat,
  JournalDocConnection,
  JournalLiveEntry,
} from '../types/dashboard';
import { normalizeDateKey } from './taskUtils';

const MONTH_ALIASES: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const MONTH_SHORT_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MONTH_FULL_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function extractGoogleDocId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Published-to-web URLs (/document/d/e/2PACX-...) use a publish token rather than a Docs API documentId.
  if (/docs\.google\.com\/(?:a\/[^/]+\/)?document\/(?:u\/\d+\/)?d\/e\//i.test(trimmed)) {
    return null;
  }

  const docsMatch = trimmed.match(
    /docs\.google\.com\/(?:a\/[^/]+\/)?document\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,200})/i
  );
  if (docsMatch?.[1]) {
    return docsMatch[1];
  }

  const driveFileMatch = trimmed.match(
    /drive\.google\.com\/(?:a\/[^/]+\/)?(?:u\/\d+\/)?file\/d\/([a-zA-Z0-9_-]{10,200})/i
  );
  if (driveFileMatch?.[1]) {
    return driveFileMatch[1];
  }

  const driveOpenMatch = trimmed.match(
    /(?:drive|docs)\.google\.com\/.*[?&]id=([a-zA-Z0-9_-]{10,200})/i
  );
  if (driveOpenMatch?.[1]) {
    return driveOpenMatch[1];
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  if (/^[a-zA-Z0-9_-]{10,200}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function buildGoogleDocUrl(
  docId: string,
  tabId?: string,
  headingId?: string
): string {
  const cleanId = encodeURIComponent(docId.trim());
  const tabQuery = tabId ? `?tab=${encodeURIComponent(tabId)}` : '';
  const headingHash = headingId ? `#heading=${encodeURIComponent(headingId)}` : '';
  return `https://docs.google.com/document/d/${cleanId}/edit${tabQuery}${headingHash}`;
}

export function detectYearFromText(text: string): number | null {
  const matches = text.match(/\b(19\d{2}|20\d{2}|21\d{2})\b/g);
  if (!matches || matches.length === 0) return null;
  const yr = Number(matches[0]);
  return Number.isInteger(yr) && yr >= 1900 && yr <= 2200 ? yr : null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return false;
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(day) || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

const WEEKDAY_TOKEN_PATTERN =
  '(?:monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thu|friday|fri|saturday|sat|sunday|sun)';

export interface ParseJournalHeadingOptions {
  allowTrailingNote?: boolean;
  allowTabDayOnly?: boolean;
  fallbackMonth?: number | null;
}

interface InternalHeadingParseResult {
  dateKey: string;
  explicitYear: number | null;
}

function parseJournalHeadingInternal(
  headingText: string,
  docYear: number,
  options?: ParseJournalHeadingOptions
): InternalHeadingParseResult | null {
  if (!Number.isInteger(docYear) || docYear < 1900 || docYear > 2200) return null;

  let cleaned = headingText
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    // Strip optional leading bullet/emoji markers and trailing punctuation
    .replace(/^[\s•·*#@\-–—📅📝✨]+\s*/gu, '')
    .replace(/[:.\-–—]+$/g, '')
    .trim();

  if (!cleaned) return null;

  // Strip optional leading weekday: "Sun, Nov 22", "Sunday - Nov 22"
  cleaned = cleaned
    .replace(new RegExp(`^${WEEKDAY_TOKEN_PATTERN}\\.?\\s*[,\\-–—:|]?\\s+`, 'i'), '')
    .trim();

  // Strip optional trailing weekday in parens or after comma/dash: "Nov 22 (Sun)", "Nov 22, Sunday"
  cleaned = cleaned
    .replace(new RegExp(`\\s*[,(]\\s*${WEEKDAY_TOKEN_PATTERN}\\.?\\)?$`, 'i'), '')
    .replace(new RegExp(`\\s*[\\-–—]\\s*${WEEKDAY_TOKEN_PATTERN}\\.?$`, 'i'), '')
    .trim();

  if (!cleaned) return null;

  const trailingNoteSuffix = options?.allowTrailingNote
    ? '(?:\\s*(?:[-–—:|]|\\([^)]*\\))\\s*.*)?'
    : '';

  let monthNum: number | undefined;
  let dayNum: number | undefined;
  let explicitYear: number | null = null;

  // Format A: "Nov 22", "Nov. 22", "Nov 22nd", "Nov 22, 2026", "November 22 2026"
  const monthFirst = cleaned.match(
    new RegExp(
      `^([A-Za-z]+)\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?${trailingNoteSuffix}$`,
      'i'
    )
  );
  const monthFirstAlias = monthFirst ? MONTH_ALIASES[monthFirst[1].toLowerCase()] : undefined;

  // Format B: "22 Nov", "22nd Nov", "22 of November", "22 Nov 2026", "22 November, 2026"
  const dayFirst = cleaned.match(
    new RegExp(
      `^(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?([A-Za-z]+)\\.?(?:\\s*,?\\s*(\\d{4}))?${trailingNoteSuffix}$`,
      'i'
    )
  );
  const dayFirstAlias = dayFirst ? MONTH_ALIASES[dayFirst[2].toLowerCase()] : undefined;

  if (monthFirst && monthFirstAlias) {
    monthNum = monthFirstAlias;
    dayNum = Number(monthFirst[2]);
    if (monthFirst[3]) explicitYear = Number(monthFirst[3]);
  } else if (dayFirst && dayFirstAlias) {
    dayNum = Number(dayFirst[1]);
    monthNum = dayFirstAlias;
    if (dayFirst[3]) explicitYear = Number(dayFirst[3]);
  } else {
    // Format C: ISO date "2026-11-22" or "2026/11/22"
    const isoMatch = cleaned.match(
      new RegExp(`^(\\d{4})[-/](\\d{1,2})[-/](\\d{1,2})${trailingNoteSuffix}$`)
    );
    if (isoMatch) {
      explicitYear = Number(isoMatch[1]);
      monthNum = Number(isoMatch[2]);
      dayNum = Number(isoMatch[3]);
    } else {
      // Format D: Slash/dash numeric "11/22", "22/11", "11/22/2026"
      const slashMatch = cleaned.match(
        new RegExp(
          `^(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{2,4}))?${trailingNoteSuffix}$`
        )
      );
      if (slashMatch) {
        const p1 = Number(slashMatch[1]);
        const p2 = Number(slashMatch[2]);
        if (slashMatch[3]) {
          const rawY = Number(slashMatch[3]);
          explicitYear = rawY < 100 ? 2000 + rawY : rawY;
        }
        if (p1 > 12 && p2 >= 1 && p2 <= 12) {
          dayNum = p1;
          monthNum = p2;
        } else if (p2 > 12 && p1 >= 1 && p1 <= 12) {
          monthNum = p1;
          dayNum = p2;
        } else if (options?.fallbackMonth && p1 === options.fallbackMonth) {
          monthNum = p1;
          dayNum = p2;
        } else if (options?.fallbackMonth && p2 === options.fallbackMonth) {
          dayNum = p1;
          monthNum = p2;
        } else if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31) {
          monthNum = p1;
          dayNum = p2;
        }
      } else if (options?.allowTabDayOnly && options.fallbackMonth) {
        // Format E: "22", "22nd", "Day 22" inside a known month tab (e.g., "November")
        const tabDayMatch = cleaned.match(
          new RegExp(`^(?:day\\s+)?(\\d{1,2})(?:st|nd|rd|th)?${trailingNoteSuffix}$`, 'i')
        );
        if (tabDayMatch) {
          monthNum = options.fallbackMonth;
          dayNum = Number(tabDayMatch[1]);
        }
      }
    }
  }

  if (!monthNum || !dayNum) return null;
  if (!isValidCalendarDate(docYear, monthNum, dayNum)) return null;

  return {
    dateKey: `${String(docYear).padStart(4, '0')}-${String(monthNum).padStart(2, '0')}-${String(
      dayNum
    ).padStart(2, '0')}`,
    explicitYear:
      explicitYear && explicitYear >= 1900 && explicitYear <= 2200 ? explicitYear : null,
  };
}

/**
 * Parses a journal heading into YYYY-MM-DD using `docYear` as the authoritative year.
 * Tolerates "Nov 22", "22 Nov", "Nov 22, 2026", "November 22nd", "Sun, Nov 22", "2026-11-22", etc.
 * Non-date headings return null and are ignored.
 */
export function parseJournalHeadingDate(
  headingText: string,
  docYear: number,
  options?: ParseJournalHeadingOptions
): string | null {
  return parseJournalHeadingInternal(headingText, docYear, options)?.dateKey ?? null;
}

export function extractMonthFromTabTitle(title: string): number | null {
  const cleaned = title
    .replace(/([a-z])(\d)/gi, '$1 $2')
    .replace(/(\d)([a-z])/gi, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!cleaned) return null;

  const words = cleaned.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (const w of words) {
    if (MONTH_ALIASES[w]) {
      return MONTH_ALIASES[w];
    }
  }
  return null;
}

interface DocsTextStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontSize?: {
    magnitude?: number;
    unit?: string;
  };
  foregroundColor?: unknown;
}

interface DocsTextRun {
  content?: string;
  textStyle?: DocsTextStyle;
}

interface DocsDateElement {
  dateElementProperties?: {
    displayText?: string;
    timestamp?: string;
  };
}

interface DocsParagraphElement {
  textRun?: DocsTextRun;
  richLink?: { richLinkProperties?: { title?: string } };
  dateElement?: DocsDateElement;
  person?: { personProperties?: { name?: string } };
}

interface DocsParagraph {
  elements?: DocsParagraphElement[];
  bullet?: unknown;
  paragraphStyle?: {
    namedStyleType?: string;
    headingId?: string;
  };
}

interface DocsStructuralElement {
  paragraph?: DocsParagraph;
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        content?: DocsStructuralElement[];
      }>;
    }>;
  };
}

interface DocsTab {
  tabProperties?: {
    tabId?: string;
    title?: string;
  };
  documentTab?: {
    body?: {
      content?: DocsStructuralElement[];
    };
  };
  childTabs?: DocsTab[];
}

interface DocsDocumentShape {
  documentId?: string;
  title?: string;
  body?: {
    content?: DocsStructuralElement[];
  };
  tabs?: DocsTab[];
}

interface ParagraphLogicalLine {
  text: string;
  isStyledHeading: boolean;
}

function isHeadingTextStyle(style: DocsTextStyle | undefined): boolean {
  if (!style) return false;
  if (style.bold) return true;
  if (style.underline) return true;
  const fontMag = style.fontSize?.magnitude;
  if (typeof fontMag === 'number' && fontMag >= 12) return true;
  if (style.foregroundColor) return true;
  return false;
}

function extractParagraphLines(paragraph: DocsParagraph | undefined): ParagraphLogicalLine[] {
  if (!paragraph?.elements) return [];

  interface Segment {
    text: string;
    styled: boolean;
  }

  const lines: Segment[][] = [[]];

  const pushSegment = (text: string, styled: boolean) => {
    // Google Docs uses \u000b (Shift+Enter) for soft line breaks inside a paragraph
    const parts = text.split(/\u000b|\r?\n/);
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) {
        lines.push([]);
      }
      if (parts[i]) {
        lines[lines.length - 1].push({ text: parts[i], styled });
      }
    }
  };

  for (const el of paragraph.elements) {
    if (typeof el.textRun?.content === 'string') {
      pushSegment(el.textRun.content, isHeadingTextStyle(el.textRun.textStyle));
    } else if (typeof el.dateElement?.dateElementProperties?.displayText === 'string') {
      pushSegment(el.dateElement.dateElementProperties.displayText, true);
    } else if (typeof el.richLink?.richLinkProperties?.title === 'string') {
      pushSegment(el.richLink.richLinkProperties.title, false);
    } else if (typeof el.person?.personProperties?.name === 'string') {
      pushSegment(el.person.personProperties.name, false);
    }
  }

  const result: ParagraphLogicalLine[] = [];
  for (const segs of lines) {
    const raw = segs.map((s) => s.text).join('');
    // Ignore trailing empty newline segment produced by Google Docs paragraph-terminating "\n"
    if (!raw && result.length > 0 && segs === lines[lines.length - 1]) {
      continue;
    }
    const trimmed = raw.trim();
    let totalNonWsChars = 0;
    let styledNonWsChars = 0;
    for (const seg of segs) {
      const nonWs = seg.text.replace(/\s+/g, '').length;
      if (nonWs > 0) {
        totalNonWsChars += nonWs;
        if (seg.styled) styledNonWsChars += nonWs;
      }
    }
    const isStyledHeading =
      trimmed.length > 0 &&
      trimmed.length <= 100 &&
      totalNonWsChars > 0 &&
      styledNonWsChars === totalNonWsChars;

    result.push({
      text: raw,
      isStyledHeading,
    });
  }

  if (result.length === 0) {
    result.push({ text: '', isStyledHeading: false });
  }
  return result;
}

function isStructuralHeadingStyle(paragraphStyle: DocsParagraph['paragraphStyle']): boolean {
  if (!paragraphStyle) return false;
  if (paragraphStyle.headingId) return true;
  const named = paragraphStyle.namedStyleType;
  if (!named) return false;
  return /^HEADING_[1-6]$/.test(named) || named === 'TITLE' || named === 'SUBTITLE';
}

function countWordsInText(text: string): number {
  const tokens = text
    .trim()
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token));
  return tokens.length;
}

function countLettersInText(text: string): number {
  const matches = text.match(/\p{L}/gu);
  return matches ? matches.length : 0;
}

function buildLiveSnippet(paragraphs: string[], maxLen = 200): string {
  const flat = paragraphs.join(' ').replace(/\s+/g, ' ').trim();
  if (flat.length <= maxLen) return flat;
  return `${flat.slice(0, maxLen - 1).trimEnd()}…`;
}

export interface JournalParseDiagnostics {
  tabsVisited: number;
  paragraphsVisited: number;
  structuralHeadingsFound: number;
  styledHeadingsFound: number;
  dateHeadingsFound: number;
  nonEmptyEntriesCount: number;
  detectedTitleYear: number | null;
  explicitHeadingYears: number[];
}

export interface ParsedGoogleDocJournal {
  docId: string;
  docTitle: string;
  year: number;
  stats: JournalDayStat[];
  liveEntries: Record<string, JournalLiveEntry>;
  monthTabIds: Record<number, string>;
  diagnostics: JournalParseDiagnostics;
}

interface ActiveDayAccumulator {
  dateKey: string;
  tabId?: string;
  headingId?: string;
  headingText: string;
  paragraphs: string[];
}

export function parseGoogleDocJournal(
  rawDoc: unknown,
  docYear: number
): ParsedGoogleDocJournal {
  const docObj = (rawDoc && typeof rawDoc === 'object' ? rawDoc : {}) as DocsDocumentShape;
  const docId = typeof docObj.documentId === 'string' ? docObj.documentId : '';
  const docTitle = typeof docObj.title === 'string' ? docObj.title : `Journal ${docYear}`;
  const monthTabIds: Record<number, string> = {};
  const accumulators = new Map<string, ActiveDayAccumulator>();
  const explicitYearsSet = new Set<number>();

  let tabsVisited = 0;
  let paragraphsVisited = 0;
  let structuralHeadingsFound = 0;
  let styledHeadingsFound = 0;
  let dateHeadingsFound = 0;

  const processBodyContent = (
    elements: DocsStructuralElement[] | undefined,
    tabId: string | undefined,
    tabMonth: number | null
  ) => {
    if (!Array.isArray(elements)) return;
    let active: ActiveDayAccumulator | null = null;

    const pushParagraphText = (rawText: string) => {
      if (!active) return;
      const trimmed = rawText.trim();
      if (!trimmed) return;
      active.paragraphs.push(trimmed);
    };

    const processParagraph = (paragraph: DocsParagraph) => {
      paragraphsVisited += 1;
      const isStructural = isStructuralHeadingStyle(paragraph.paragraphStyle);
      const isBulleted = Boolean(paragraph.bullet);
      const lines = extractParagraphLines(paragraph);

      if (isStructural) {
        structuralHeadingsFound += 1;
      }

      for (const line of lines) {
        const trimmedLine = line.text.trim();
        if (!trimmedLine) continue;

        const isHeadingCandidate = isStructural || line.isStyledHeading;
        if (line.isStyledHeading && !isStructural) {
          styledHeadingsFound += 1;
        }

        if (isHeadingCandidate) {
          const parsed = parseJournalHeadingInternal(trimmedLine, docYear, {
            allowTrailingNote: true,
            allowTabDayOnly: isStructural,
            fallbackMonth: tabMonth,
          });
          if (parsed) {
            dateHeadingsFound += 1;
            if (parsed.explicitYear !== null) {
              explicitYearsSet.add(parsed.explicitYear);
            }
            const existing = accumulators.get(parsed.dateKey);
            if (existing) {
              active = existing;
            } else {
              active = {
                dateKey: parsed.dateKey,
                tabId,
                headingId: paragraph.paragraphStyle?.headingId,
                headingText: trimmedLine,
                paragraphs: [],
              };
              accumulators.set(parsed.dateKey, active);
            }
            continue;
          }

          if (isStructural) {
            // Non-date structural heading terminates any prior entry so subsequent prose isn't misattributed.
            active = null;
            continue;
          }

          // Styled (e.g. bold) non-date line like "Gratitude:" inside an entry remains part of the active entry.
          pushParagraphText(line.text);
          continue;
        }

        // Plain unstyled NORMAL_TEXT: still recognize a standalone pure date line (e.g. "Nov 22")
        if (!isBulleted && trimmedLine.length <= 45) {
          const standaloneParsed = parseJournalHeadingInternal(trimmedLine, docYear, {
            allowTrailingNote: false,
            allowTabDayOnly: false,
            fallbackMonth: tabMonth,
          });
          if (standaloneParsed) {
            dateHeadingsFound += 1;
            if (standaloneParsed.explicitYear !== null) {
              explicitYearsSet.add(standaloneParsed.explicitYear);
            }
            const existing = accumulators.get(standaloneParsed.dateKey);
            if (existing) {
              active = existing;
            } else {
              active = {
                dateKey: standaloneParsed.dateKey,
                tabId,
                headingId: paragraph.paragraphStyle?.headingId,
                headingText: trimmedLine,
                paragraphs: [],
              };
              accumulators.set(standaloneParsed.dateKey, active);
            }
            continue;
          }
        }

        pushParagraphText(line.text);
      }
    };

    for (const el of elements) {
      if (el.paragraph) {
        processParagraph(el.paragraph);
      } else if (el.table) {
        for (const row of el.table.tableRows ?? []) {
          for (const cell of row.tableCells ?? []) {
            for (const cellEl of cell.content ?? []) {
              if (cellEl.paragraph) {
                processParagraph(cellEl.paragraph);
              }
            }
          }
        }
      }
    }
  };

  const traverseTab = (tab: DocsTab) => {
    tabsVisited += 1;
    const tabId = tab.tabProperties?.tabId;
    const tabTitle = tab.tabProperties?.title ?? '';
    const tabMonth = tabTitle ? extractMonthFromTabTitle(tabTitle) : null;
    if (tabId && tabMonth && monthTabIds[tabMonth] === undefined) {
      monthTabIds[tabMonth] = tabId;
    }
    processBodyContent(tab.documentTab?.body?.content, tabId, tabMonth);
    for (const child of tab.childTabs ?? []) {
      traverseTab(child);
    }
  };

  if (Array.isArray(docObj.tabs) && docObj.tabs.length > 0) {
    for (const tab of docObj.tabs) {
      traverseTab(tab);
    }
  } else if (docObj.body?.content) {
    tabsVisited = 1;
    processBodyContent(docObj.body.content, undefined, null);
  }

  const stats: JournalDayStat[] = [];
  const liveEntries: Record<string, JournalLiveEntry> = {};

  for (const acc of accumulators.values()) {
    if (acc.paragraphs.length === 0) continue;
    const joined = acc.paragraphs.join('\n');
    const words = countWordsInText(joined);
    if (words === 0) continue;
    const letters = countLettersInText(joined);
    const characters = acc.paragraphs.reduce((sum, p) => sum + p.length, 0);
    const paragraphs = acc.paragraphs.length;

    stats.push({
      id: acc.dateKey,
      dateKey: acc.dateKey,
      year: docYear,
      words,
      letters,
      characters,
      paragraphs,
      ...(docId ? { docId } : {}),
      ...(acc.tabId ? { tabId: acc.tabId } : {}),
      ...(acc.headingId ? { headingId: acc.headingId } : {}),
    });

    liveEntries[acc.dateKey] = {
      dateKey: acc.dateKey,
      year: docYear,
      docId,
      tabId: acc.tabId,
      headingId: acc.headingId,
      headingText: acc.headingText,
      snippet: buildLiveSnippet(acc.paragraphs, 200),
      words,
      letters,
      characters,
      paragraphs,
    };
  }

  stats.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  return {
    docId,
    docTitle,
    year: docYear,
    stats,
    liveEntries,
    monthTabIds,
    diagnostics: {
      tabsVisited,
      paragraphsVisited,
      structuralHeadingsFound,
      styledHeadingsFound,
      dateHeadingsFound,
      nonEmptyEntriesCount: stats.length,
      detectedTitleYear: detectYearFromText(docTitle),
      explicitHeadingYears: Array.from(explicitYearsSet).sort((a, b) => a - b),
    },
  };
}

export function validateJournalDocs(raw: unknown): JournalDocConnection[] {
  if (!Array.isArray(raw)) return [];
  const byYear = new Map<number, JournalDocConnection>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const yearNum =
      typeof rec.year === 'number'
        ? Math.round(rec.year)
        : typeof rec.id === 'string' && /^\d{4}$/.test(rec.id)
          ? Number(rec.id)
          : NaN;
    if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 2200) continue;
    const docId =
      typeof rec.docId === 'string' && rec.docId.trim()
        ? rec.docId.trim().slice(0, 200)
        : '';
    if (!docId) continue;

    byYear.set(yearNum, {
      id: String(yearNum),
      year: yearNum,
      docId,
      ...(typeof rec.docUrl === 'string' && rec.docUrl.trim()
        ? { docUrl: rec.docUrl.trim().slice(0, 500) }
        : {}),
      ...(typeof rec.docTitle === 'string' && rec.docTitle.trim()
        ? { docTitle: rec.docTitle.trim().slice(0, 300) }
        : {}),
      ...(typeof rec.lastSyncedAt === 'string' && rec.lastSyncedAt.trim()
        ? { lastSyncedAt: rec.lastSyncedAt.trim().slice(0, 64) }
        : {}),
      ...(typeof rec.createdAt === 'string' ? { createdAt: rec.createdAt } : {}),
      ...(typeof rec.updatedAt === 'string' ? { updatedAt: rec.updatedAt } : {}),
    });
  }
  return Array.from(byYear.values()).sort((a, b) => b.year - a.year);
}

export function validateJournalStats(raw: unknown): JournalDayStat[] {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map<string, JournalDayStat>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const dateKey = normalizeDateKey(rec.dateKey ?? rec.id);
    if (!dateKey) continue;
    const yearFromKey = Number(dateKey.slice(0, 4));
    const year =
      typeof rec.year === 'number' && Number.isInteger(rec.year)
        ? rec.year
        : yearFromKey;
    if (year !== yearFromKey) continue;

    const toNonNegInt = (v: unknown, max: number) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(0, Math.min(max, Math.round(v)))
        : 0;

    const words = toNonNegInt(rec.words, 500_000);
    const letters = toNonNegInt(rec.letters, 2_500_000);
    const characters = toNonNegInt(rec.characters, 5_000_000);
    const paragraphs = toNonNegInt(rec.paragraphs, 50_000);

    byDate.set(dateKey, {
      id: dateKey,
      dateKey,
      year,
      words,
      letters,
      characters,
      paragraphs,
      ...(typeof rec.docId === 'string' && rec.docId.trim()
        ? { docId: rec.docId.trim().slice(0, 200) }
        : {}),
      ...(typeof rec.tabId === 'string' && rec.tabId.trim()
        ? { tabId: rec.tabId.trim().slice(0, 128) }
        : {}),
      ...(typeof rec.headingId === 'string' && rec.headingId.trim()
        ? { headingId: rec.headingId.trim().slice(0, 200) }
        : {}),
      ...(typeof rec.updatedAt === 'string' ? { updatedAt: rec.updatedAt } : {}),
    });
  }
  return Array.from(byDate.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function dateKeyToEpochDay(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export interface JournalSummaryStats {
  year: number;
  entriesWritten: number;
  totalWords: number;
  totalLetters: number;
  currentStreak: number;
  longestStreak: number;
  averageWords: number;
  lifetimeEntries: number;
  lifetimeWords: number;
  lifetimeLetters: number;
}

export function computeJournalSummaryStats(
  allStats: JournalDayStat[],
  selectedYear: number,
  now = new Date()
): JournalSummaryStats {
  const todayKey = formatDateKey(now);
  const todayEpoch = dateKeyToEpochDay(todayKey);

  const writtenAll = allStats.filter((s) => s.words > 0);
  const writtenForYear = writtenAll.filter((s) => s.year === selectedYear);

  const entriesWritten = writtenForYear.length;
  const totalWords = writtenForYear.reduce((sum, s) => sum + s.words, 0);
  const totalLetters = writtenForYear.reduce((sum, s) => sum + s.letters, 0);
  const averageWords = entriesWritten > 0 ? Math.round(totalWords / entriesWritten) : 0;

  const lifetimeEntries = writtenAll.length;
  const lifetimeWords = writtenAll.reduce((sum, s) => sum + s.words, 0);
  const lifetimeLetters = writtenAll.reduce((sum, s) => sum + s.letters, 0);

  const epochSet = new Set<number>();
  for (const s of writtenAll) {
    if (s.dateKey <= todayKey) {
      epochSet.add(dateKeyToEpochDay(s.dateKey));
    }
  }

  let currentStreak = 0;
  let cursor = epochSet.has(todayEpoch) ? todayEpoch : todayEpoch - 1;
  while (epochSet.has(cursor)) {
    currentStreak += 1;
    cursor -= 1;
  }

  const sortedEpochs = Array.from(epochSet).sort((a, b) => a - b);
  let longestStreak = 0;
  let run = 0;
  let prev: number | null = null;
  for (const ep of sortedEpochs) {
    if (prev !== null && ep === prev + 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prev = ep;
  }

  return {
    year: selectedYear,
    entriesWritten,
    totalWords,
    totalLetters,
    currentStreak,
    longestStreak,
    averageWords,
    lifetimeEntries,
    lifetimeWords,
    lifetimeLetters,
  };
}

export interface JournalHeatmapCell {
  dateKey: string;
  words: number;
  level: 0 | 1 | 2 | 3 | 4;
  status: 'past' | 'today' | 'future';
  monthIndex: number;
  dayOfMonth: number;
}

export interface JournalYearHeatmapData {
  year: number;
  weeks: Array<Array<JournalHeatmapCell | null>>;
  monthLabels: Array<{ monthIndex: number; label: string; colIndex: number }>;
  maxWords: number;
}

export function buildJournalYearHeatmap(
  allStats: JournalDayStat[],
  year: number,
  now = new Date()
): JournalYearHeatmapData {
  const safeYear = Number.isFinite(year)
    ? Math.max(1900, Math.min(2200, Math.round(year)))
    : now.getFullYear();
  const todayKey = formatDateKey(now);

  const wordsByDate = new Map<string, number>();
  let maxWords = 0;
  for (const s of allStats) {
    if (s.year !== safeYear || s.words <= 0) continue;
    wordsByDate.set(s.dateKey, s.words);
    if (s.words > maxWords) maxWords = s.words;
  }

  const scaleCeiling = Math.max(400, maxWords);
  const toLevel = (words: number): 0 | 1 | 2 | 3 | 4 => {
    if (words <= 0) return 0;
    const ratio = words / scaleCeiling;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };

  const jan1 = new Date(Date.UTC(safeYear, 0, 1));
  const dec31 = new Date(Date.UTC(safeYear, 11, 31));
  // Mon=0 .. Sun=6
  const startOffset = (jan1.getUTCDay() + 6) % 7;
  const totalDays = Math.round((dec31.getTime() - jan1.getTime()) / MS_PER_DAY) + 1;
  const numWeeks = Math.ceil((startOffset + totalDays) / 7);

  const weeks: Array<Array<JournalHeatmapCell | null>> = Array.from(
    { length: numWeeks },
    () => Array.from({ length: 7 }, () => null)
  );
  const monthLabels: Array<{ monthIndex: number; label: string; colIndex: number }> = [];
  const seenMonths = new Set<number>();

  for (let dayOffset = 0; dayOffset < totalDays; dayOffset += 1) {
    const dt = new Date(Date.UTC(safeYear, 0, 1 + dayOffset));
    const gridPos = startOffset + dayOffset;
    const colIndex = Math.floor(gridPos / 7);
    const rowIndex = gridPos % 7;

    const mIdx = dt.getUTCMonth();
    const dNum = dt.getUTCDate();
    const dateKey = `${safeYear}-${String(mIdx + 1).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
    const status: 'past' | 'today' | 'future' =
      dateKey > todayKey ? 'future' : dateKey === todayKey ? 'today' : 'past';
    const words = status === 'future' ? 0 : wordsByDate.get(dateKey) ?? 0;

    if (dNum === 1 && !seenMonths.has(mIdx)) {
      seenMonths.add(mIdx);
      monthLabels.push({
        monthIndex: mIdx,
        label: MONTH_SHORT_LABELS[mIdx],
        colIndex,
      });
    }

    weeks[colIndex][rowIndex] = {
      dateKey,
      words,
      level: status === 'future' ? 0 : toLevel(words),
      status,
      monthIndex: mIdx,
      dayOfMonth: dNum,
    };
  }

  return {
    year: safeYear,
    weeks,
    monthLabels,
    maxWords,
  };
}

export interface JournalMonthlyWordBar {
  monthIndex: number;
  label: string;
  fullLabel: string;
  words: number;
  entries: number;
}

export function buildJournalMonthlyWords(
  allStats: JournalDayStat[],
  year: number
): JournalMonthlyWordBar[] {
  const buckets = MONTH_SHORT_LABELS.map((label, idx) => ({
    monthIndex: idx,
    label,
    fullLabel: MONTH_FULL_LABELS[idx],
    words: 0,
    entries: 0,
  }));

  for (const s of allStats) {
    if (s.year !== year || s.words <= 0) continue;
    const monthIdx = Number(s.dateKey.slice(5, 7)) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      buckets[monthIdx].words += s.words;
      buckets[monthIdx].entries += 1;
    }
  }

  return buckets;
}

export interface OnThisDayJournalMemory {
  dateKey: string;
  year: number;
  docId: string;
  docUrl: string;
  words: number;
  snippet: string | null;
  isLoadedLive: boolean;
}

export function findOnThisDayEntries(
  todayKey: string,
  docs: JournalDocConnection[],
  allStats: JournalDayStat[],
  liveEntries: Record<string, JournalLiveEntry>
): OnThisDayJournalMemory[] {
  const currentYear = Number(todayKey.slice(0, 4));
  const mmDd = todayKey.slice(5, 10);
  const docsByYear = new Map(docs.map((d) => [d.year, d]));
  const statsByDate = new Map(allStats.map((s) => [s.dateKey, s]));

  const memories: OnThisDayJournalMemory[] = [];

  for (const docConn of docs) {
    if (docConn.year >= currentYear) continue;
    const dateKey = `${docConn.year}-${mmDd}`;
    const live = liveEntries[dateKey];
    const stat = statsByDate.get(dateKey);

    if (live && live.words > 0) {
      memories.push({
        dateKey,
        year: docConn.year,
        docId: docConn.docId,
        docUrl: buildGoogleDocUrl(docConn.docId, live.tabId, live.headingId),
        words: live.words,
        snippet: live.snippet,
        isLoadedLive: true,
      });
    } else if (stat && stat.words > 0) {
      memories.push({
        dateKey,
        year: docConn.year,
        docId: docConn.docId,
        docUrl: buildGoogleDocUrl(
          stat.docId || docsByYear.get(docConn.year)?.docId || docConn.docId,
          stat.tabId,
          stat.headingId
        ),
        words: stat.words,
        snippet: null,
        isLoadedLive: false,
      });
    }
  }

  return memories.sort((a, b) => b.year - a.year);
}

export function resolveTodayJournalUrl(
  todayKey: string,
  docs: JournalDocConnection[],
  allStats: JournalDayStat[],
  monthTabIdsByYear: Record<number, Record<number, string>>
): string | null {
  const year = Number(todayKey.slice(0, 4));
  const month = Number(todayKey.slice(5, 7));
  const docConn = docs.find((d) => d.year === year);
  if (!docConn) return null;

  const todayStat = allStats.find((s) => s.dateKey === todayKey && s.docId === docConn.docId);
  if (todayStat?.headingId) {
    return buildGoogleDocUrl(docConn.docId, todayStat.tabId, todayStat.headingId);
  }
  const fallbackTabId = todayStat?.tabId ?? monthTabIdsByYear[year]?.[month];
  return buildGoogleDocUrl(docConn.docId, fallbackTabId);
}
