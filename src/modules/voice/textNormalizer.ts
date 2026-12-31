/**
 * Converts displayed assistant Markdown/LaTeX text into faithful spoken text
 * for the browser Web Speech API (SpeechSynthesis).
 *
 * Strictly preserves the wording of the displayed response without adding,
 * summarizing, or inventing any content. Only strips purely visual syntax
 * (Markdown markers, table borders, LaTeX command braces) so the browser voice
 * reads the answer naturally.
 */

function normalizeLatexExpression(expr: string): string {
  let out = expr.trim();

  // Common LaTeX text wrappers
  out = out.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^}]*)\}/g, '$1');

  // Unwrap simple fractions iteratively (supports one nesting level cleanly)
  for (let i = 0; i < 3; i += 1) {
    out = out.replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1) sur ($2)');
  }

  // Square roots
  out = out.replace(/\\sqrt\{([^{}]+)\}/g, 'racine de $1');

  // Mathematical operators & symbols -> faithful French readings
  out = out
    .replace(/\\times|\\cdot/g, ' fois ')
    .replace(/\\div/g, ' divisé par ')
    .replace(/\\pm/g, ' plus ou moins ')
    .replace(/\\leq|\\le/g, ' inférieur ou égal à ')
    .replace(/\\geq|\\ge/g, ' supérieur ou égal à ')
    .replace(/\\neq|\\ne/g, ' différent de ')
    .replace(/\\approx/g, ' environ égal à ')
    .replace(/\\sum(?:_\{[^}]*\})?(?:\^\{[^}]*\})?/g, ' somme ')
    .replace(/\\infty/g, ' infini ')
    .replace(/\\left|\\right/g, '')
    .replace(/\\%/g, ' %')
    .replace(/\\([a-zA-Z]+)/g, ' $1 ')
    .replace(/[{}]/g, '');

  // Clean up spacing
  return out.replace(/\s+/g, ' ').trim();
}

export function normalizeTextForSpeech(rawContent: string): string {
  if (!rawContent) return '';

  let text = rawContent.replace(/\r\n/g, '\n');

  // Block LaTeX $$...$$
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_match, expr: string) => {
    const spoken = normalizeLatexExpression(expr);
    return spoken ? ` ${spoken}. ` : ' ';
  });

  // Inline LaTeX $...$
  text = text.replace(/(?<!\$)\$(?!\$)([^\n$]+?)(?<!\$)\$(?!\$)/g, (_match, expr: string) => {
    return ` ${normalizeLatexExpression(expr)} `;
  });

  // Fenced code blocks -> keep exact text inside without triple backticks
  text = text.replace(/```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g, (_match, code: string) => {
    return `\n${code.trim()}\n`;
  });

  // Markdown links [label](url) -> keep visible label only
  text = text.replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]+\)/g, '$1');

  // Markdown images ![alt](url) -> keep alt text if present
  text = text.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');

  // Process line-by-line for headings, lists, blockquotes, rules, and tables
  const processedLines: string[] = [];
  for (const rawLine of text.split('\n')) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      processedLines.push('');
      continue;
    }

    // Horizontal rules (e.g. --- before verified source footer)
    if (/^([-*_]){3,}$/.test(trimmed)) {
      processedLines.push('');
      continue;
    }

    // Markdown table separator rows (| --- | --- |)
    if (/^\|?[\s:]*-{2,}[\s:]*(\|[\s:]*-{2,}[\s:]*)+\|?$/.test(trimmed)) {
      continue;
    }

    // Markdown table content rows
    if (trimmed.includes('|') && /^\|.*\|$/.test(trimmed)) {
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      if (cells.length > 0) {
        processedLines.push(`${cells.join(', ')}.`);
      }
      continue;
    }

    // Strip heading hashes, blockquote markers, list bullets (preserving wording)
    let line = trimmed
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s?/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^\d+\.\s+/, '');

    // Strip inline formatting markers while keeping exact words
    line = line
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1');

    // Add gentle terminal pause for headings/list items lacking punctuation
    if (line && !/[.!?:;,]$/.test(line)) {
      line = `${line}.`;
    }

    processedLines.push(line);
  }

  return processedLines
    .join('\n')
    .replace(/\n{2,}/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,;:!?])/g, '$1')
    .trim();
}

/**
 * Splits long normalized text into chunks safe for Android Chrome SpeechSynthesis
 * (Chrome Mobile can silently stop single utterances running longer than ~15 seconds).
 */
export function splitTextIntoSpeechChunks(text: string, maxChunkLength = 210): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  const blocks = cleaned
    .split('\n')
    .map((b) => b.trim())
    .filter(Boolean);

  const chunks: string[] = [];

  for (const block of blocks) {
    if (block.length <= maxChunkLength) {
      chunks.push(block);
      continue;
    }

    // Split along sentence boundaries first
    const sentences = block.match(/[^.!?;:]+[.!?;:]*\s*/g) ?? [block];
    let current = '';

    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;

      if (sentence.length > maxChunkLength) {
        if (current) {
          chunks.push(current);
          current = '';
        }
        // Fallback split on commas or spaces for very long sentences
        const words = sentence.split(/\s+/);
        let part = '';
        for (const word of words) {
          const candidate = part ? `${part} ${word}` : word;
          if (candidate.length <= maxChunkLength) {
            part = candidate;
          } else {
            if (part) chunks.push(part);
            part = word;
          }
        }
        if (part) chunks.push(part);
        continue;
      }

      const candidate = current ? `${current} ${sentence}` : sentence;
      if (candidate.length <= maxChunkLength) {
        current = candidate;
      } else {
        if (current) chunks.push(current);
        current = sentence;
      }
    }

    if (current) chunks.push(current);
  }

  return chunks;
}
