import { ParsedGoogleDocJournal, parseGoogleDocJournal } from '../utils/journalDocUtils';
import { inspectGoogleAccessToken } from './googleAuth';

export type JournalFetchErrorKind =
  | 'missing_token'
  | 'expired_token'
  | 'missing_scope'
  | 'api_disabled'
  | 'permission_denied'
  | 'not_found'
  | 'unsupported_doc'
  | 'no_headings'
  | 'firestore_error'
  | 'network';

export class JournalFetchError extends Error {
  readonly kind: JournalFetchErrorKind;
  readonly docId?: string;
  readonly httpStatus?: number;
  readonly detail?: string;

  constructor(
    kind: JournalFetchErrorKind,
    message: string,
    docId?: string,
    options?: { httpStatus?: number; detail?: string }
  ) {
    super(message);
    this.name = 'JournalFetchError';
    this.kind = kind;
    this.docId = docId;
    this.httpStatus = options?.httpStatus;
    this.detail = options?.detail;
  }
}

interface GoogleApiErrorPayload {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
    details?: Array<{
      reason?: string;
      metadata?: Record<string, string>;
    }>;
  };
}

/**
 * Strictly read-only fetch of a Google Doc with all document tabs expanded.
 * Cadence NEVER writes to the user's Google Doc.
 */
export async function fetchAndParseGoogleDocJournal(
  docId: string,
  docYear: number,
  accessToken: string | null
): Promise<ParsedGoogleDocJournal> {
  if (!accessToken) {
    throw new JournalFetchError(
      'missing_token',
      'Reconnect Google to grant read-only access to your Google Docs journal.',
      docId
    );
  }

  const endpoint = `https://docs.googleapis.com/v1/documents/${encodeURIComponent(
    docId
  )}?includeTabsContent=true`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch (err) {
    throw new JournalFetchError(
      'network',
      'Could not reach Google Docs right now. Check your connection and try again.',
      docId,
      { detail: err instanceof Error ? err.message : undefined }
    );
  }

  if (!response.ok) {
    let payload: GoogleApiErrorPayload | null = null;
    let fallbackText = '';
    try {
      fallbackText = await response.text();
      payload = JSON.parse(fallbackText) as GoogleApiErrorPayload;
    } catch {
      payload = null;
    }

    const msg = payload?.error?.message || fallbackText.slice(0, 300) || '';
    const detailReasons = (payload?.error?.details ?? [])
      .map((d) => d.reason || '')
      .filter(Boolean);
    const errReasons = (payload?.error?.errors ?? [])
      .map((e) => e.reason || '')
      .filter(Boolean);
    const allReasons = [payload?.error?.status || '', ...detailReasons, ...errReasons]
      .join(' ')
      .toUpperCase();
    const detailSummary = [
      `HTTP ${response.status}`,
      allReasons.trim() ? `[${allReasons.trim()}]` : '',
      msg,
    ]
      .filter(Boolean)
      .join(' ');

    if (response.status === 401) {
      throw new JournalFetchError(
        'expired_token',
        'Your Google session expired. Reconnect Google to refresh your journal.',
        docId,
        { httpStatus: 401, detail: detailSummary }
      );
    }

    if (response.status === 403) {
      if (
        allReasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') ||
        allReasons.includes('INSUFFICIENTPERMISSIONS') ||
        /insufficient|scope/i.test(msg)
      ) {
        throw new JournalFetchError(
          'missing_scope',
          'Cadence needs read-only Google Docs permission (documents.readonly) to sync your journal. Click Reconnect Google and allow Google Docs access.',
          docId,
          { httpStatus: 403, detail: detailSummary }
        );
      }

      if (
        allReasons.includes('SERVICE_DISABLED') ||
        allReasons.includes('ACCESSNOTCONFIGURED') ||
        /docs\.googleapis\.com.*not been used|api.*disabled|not enabled/i.test(msg)
      ) {
        throw new JournalFetchError(
          'api_disabled',
          'The Google Docs API (docs.googleapis.com) is disabled on the Google Cloud project. Enable Google Docs API in Google Cloud Console and retry.',
          docId,
          { httpStatus: 403, detail: detailSummary }
        );
      }

      // Inspect the token's actual granted scopes to distinguish missing scope from file access denial
      const tokenInfo = await inspectGoogleAccessToken(accessToken);
      if (tokenInfo && !tokenInfo.valid) {
        throw new JournalFetchError(
          'expired_token',
          'Your Google access token is no longer valid. Click Reconnect Google to sign in again.',
          docId,
          { httpStatus: 403, detail: detailSummary }
        );
      }
      if (tokenInfo && !tokenInfo.hasDocsScope) {
        throw new JournalFetchError(
          'missing_scope',
          'Your Google sign-in token is missing the read-only Google Docs scope (documents.readonly). Click Reconnect Google and approve Google Docs access.',
          docId,
          { httpStatus: 403, detail: detailSummary }
        );
      }

      throw new JournalFetchError(
        'permission_denied',
        'Google Docs denied access to this document. Verify that the document belongs to or is shared with your signed-in Google account.',
        docId,
        { httpStatus: 403, detail: detailSummary }
      );
    }

    if (response.status === 400) {
      const isUnsupportedType = /not supported for this document|FAILED_PRECONDITION/i.test(
        `${msg} ${allReasons}`
      );
      throw new JournalFetchError(
        isUnsupportedType ? 'unsupported_doc' : 'not_found',
        isUnsupportedType
          ? 'This file cannot be read by the Google Docs API (for example, an uploaded .docx file or Google Sheet). Open it in Google Docs and choose File → Save as Google Docs.'
          : 'Invalid Google Doc request or document ID. Double-check the pasted link.',
        docId,
        { httpStatus: 400, detail: detailSummary }
      );
    }

    if (response.status === 404) {
      throw new JournalFetchError(
        'not_found',
        'Google Doc not found. Double-check the URL or document ID.',
        docId,
        { httpStatus: 404, detail: detailSummary }
      );
    }

    throw new JournalFetchError(
      'network',
      msg || `Google Docs returned an unexpected error (${response.status}).`,
      docId,
      { httpStatus: response.status, detail: detailSummary }
    );
  }

  const json = (await response.json()) as unknown;
  return parseGoogleDocJournal(json, docYear);
}
