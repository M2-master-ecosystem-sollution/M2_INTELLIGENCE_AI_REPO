/**
 * M2 Intelligence AI - Lightweight Chat Export Intent & Filename Helpers
 * Zero-dependency module extracted from chatFileExporter.ts so ChatInterface
 * and MessageRenderer do not eagerly bundle xlsx, jspdf, or jspdf-autotable.
 */

const DOWNLOAD_INTENT_RE =
  /\b(download(?:able)?|sauke|sauko|zazzage|nayi\s+download|yi\s+download|link\s+(?:na|ta|din)?\s*download|export\s+(?:as|to|into)|save\s+(?:as|to)|(?:as|in|to|into|format|file|bani|ban|send|give|create|make|generate)\s+(?:a\s+)?(?:pdf|excell?|xlsx|csv|spreadsheet))\b/i;

/**
 * Detects whether a user message asks for downloadable output, PDF, or Excel format
 * (supports English and Hausa phrasing).
 */
export function isDownloadIntent(prompt: string): boolean {
  const clean = (prompt || '').trim();
  if (!clean) return false;
  return DOWNLOAD_INTENT_RE.test(clean);
}

/**
 * Returns true if an assistant message has structured tabular data or report-length sections
 * suitable for immediate one-tap PDF/Excel download links.
 */
export function hasStructuredDownloadableContent(content: string): boolean {
  if (!content || content.length < 40) return false;
  if (/^\s*\|.+\|\s*\n\s*\|[\s:|-]+\|/m.test(content)) return true;
  if (/\[[^\]]+\]\((?:sandbox:|m2-download:|attachment:)/i.test(content)) return true;
  const headingCount = (content.match(/^#{1,3}\s+/gm) || []).length;
  const bulletCount = (content.match(/^\s*(?:[-*]|\d+\.)\s+/gm) || []).length;
  return headingCount >= 2 && bulletCount >= 4;
}

/**
 * Strips markdown formatting markers into clean readable plain text.
 */
export function stripMarkdownFormatting(input: string): string {
  return (input || '')
    .replace(/\[([^\]]+)\]\((?:sandbox:|m2-download:|attachment:)[^)]*\)/gi, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s+/gm, '')
    .trim();
}

export function sanitizeFileSlug(rawTitle: string, fallback = 'M2_Document'): string {
  const cleaned = stripMarkdownFormatting(rawTitle)
    .replace(/[^a-zA-Z0-9\s_-]/g, ' ')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 48)
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

/**
 * Lightweight filename slug derivation for chat download buttons without parsing
 * full document blocks or importing heavy PDF/Excel libraries.
 */
export function deriveExportFileBaseName(markdown: string, titleHint?: string): string {
  const cleaned = (markdown || '')
    .replace(/\[([^\]]+)\]\((?:sandbox:|m2-download:|attachment:)[^)]*\)/gi, '$1')
    .replace(/\r\n/g, '\n')
    .trim();

  const lines = cleaned.split('\n');
  let detectedTitle = '';
  let inFence = false;
  let firstParagraph = '';

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || /^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) continue;
    if (/^```/.test(trimmed)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const headingText = stripMarkdownFormatting(headingMatch[2]);
      if (headingText.length > 1) {
        detectedTitle = headingText;
        break;
      }
    }

    if (
      !firstParagraph &&
      !trimmed.startsWith('|') &&
      !/^[-*•]\s+/.test(trimmed) &&
      !/^\d+\.\s+/.test(trimmed)
    ) {
      firstParagraph = stripMarkdownFormatting(trimmed);
    }
  }

  let resolvedTitle = detectedTitle || (titleHint ? stripMarkdownFormatting(titleHint) : '');
  if (!resolvedTitle) {
    if (firstParagraph) {
      const withoutGreeting = firstParagraph
        .replace(/^ok(?:,\s*|\s+)(?:m2\s+my\s+)?master[:,!]?\s*/i, '')
        .trim();
      resolvedTitle = withoutGreeting.slice(0, 56) || 'M2 Export Document';
    } else {
      resolvedTitle = 'M2 Export Document';
    }
  }

  return sanitizeFileSlug(resolvedTitle, 'M2_Export');
}
