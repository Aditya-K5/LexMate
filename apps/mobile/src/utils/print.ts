import { Alert } from 'react-native';
import * as Print from 'expo-print';
import { getLocalTodayDisplay } from './date';

export interface PrintSection {
  heading: string;
  rows?: Array<{ label: string; value?: string | null }>;
  table?: {
    headers: string[];
    rows: string[][];
  };
  paragraphs?: Array<string | null | undefined>;
}

export interface PrintReportOptions {
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  sections: PrintSection[];
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSection(section: PrintSection): string {
  const parts: string[] = [`<section class="section"><h2>${escapeHtml(section.heading)}</h2>`];

  if (section.rows && section.rows.length > 0) {
    const validRows = section.rows.filter((r) => r.value !== undefined && r.value !== null && String(r.value).trim() !== '');
    if (validRows.length > 0) {
      parts.push('<div class="kv-grid">');
      for (const row of validRows) {
        parts.push(
          `<div class="kv-item"><span class="kv-label">${escapeHtml(row.label)}</span><span class="kv-value">${escapeHtml(row.value)}</span></div>`,
        );
      }
      parts.push('</div>');
    }
  }

  if (section.paragraphs && section.paragraphs.length > 0) {
    for (const p of section.paragraphs) {
      if (p && p.trim()) {
        parts.push(`<p class="paragraph">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`);
      }
    }
  }

  if (section.table && section.table.rows.length > 0) {
    parts.push('<table><thead><tr>');
    for (const h of section.table.headers) {
      parts.push(`<th>${escapeHtml(h)}</th>`);
    }
    parts.push('</tr></thead><tbody>');
    for (const row of section.table.rows) {
      parts.push('<tr>');
      for (const cell of row) {
        parts.push(`<td>${escapeHtml(cell)}</td>`);
      }
      parts.push('</tr>');
    }
    parts.push('</tbody></table>');
  }

  parts.push('</section>');
  return parts.join('');
}

export function buildPrintHtml(options: PrintReportOptions): string {
  const printedOn = getLocalTodayDisplay();
  const sectionsHtml = options.sections.map(renderSection).join('');

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(options.title)} - KanoonDeck</title>
    <style>
      * { box-sizing: border-box; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
        color: #111827;
        margin: 0;
        padding: 28px 32px;
        font-size: 13px;
        line-height: 1.45;
      }
      .brand-bar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-bottom: 2px solid #1E3A8A;
        padding-bottom: 12px;
        margin-bottom: 20px;
      }
      .brand-name {
        font-size: 16px;
        font-weight: 800;
        letter-spacing: 0.4px;
        color: #1E3A8A;
      }
      .printed-on {
        font-size: 11px;
        color: #6B7280;
      }
      .doc-header {
        margin-bottom: 20px;
      }
      .title-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      h1 {
        font-size: 21px;
        font-weight: 800;
        margin: 0 0 4px 0;
        color: #111827;
      }
      .badge {
        display: inline-block;
        padding: 3px 10px;
        border-radius: 999px;
        background: #EFF6FF;
        color: #1E3A8A;
        border: 1px solid #BFDBFE;
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
      }
      .subtitle {
        color: #4B5563;
        font-size: 13px;
        margin: 0;
      }
      .section {
        margin-bottom: 18px;
        page-break-inside: avoid;
      }
      h2 {
        font-size: 12px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.6px;
        color: #1E3A8A;
        border-bottom: 1px solid #E5E7EB;
        padding-bottom: 4px;
        margin: 0 0 10px 0;
      }
      .kv-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px 16px;
      }
      .kv-item {
        display: flex;
        flex-direction: column;
      }
      .kv-label {
        font-size: 11px;
        color: #6B7280;
        font-weight: 600;
      }
      .kv-value {
        font-size: 13px;
        color: #111827;
        font-weight: 500;
      }
      .paragraph {
        margin: 0 0 8px 0;
        color: #1F2937;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 4px;
        font-size: 12px;
      }
      th, td {
        border: 1px solid #E5E7EB;
        padding: 7px 9px;
        text-align: left;
        vertical-align: top;
      }
      th {
        background: #F3F4F6;
        font-weight: 700;
        color: #374151;
      }
      tr:nth-child(even) td {
        background: #FAFAFA;
      }
      .footer {
        margin-top: 26px;
        padding-top: 10px;
        border-top: 1px solid #E5E7EB;
        font-size: 11px;
        color: #9CA3AF;
        text-align: center;
      }
    </style>
  </head>
  <body>
    <div class="brand-bar">
      <div class="brand-name">KanoonDeck</div>
      <div class="printed-on">Printed: ${escapeHtml(printedOn)}</div>
    </div>
    <div class="doc-header">
      <div class="title-row">
        <h1>${escapeHtml(options.title)}</h1>
        ${options.badge ? `<span class="badge">${escapeHtml(options.badge)}</span>` : ''}
      </div>
      ${options.subtitle ? `<p class="subtitle">${escapeHtml(options.subtitle)}</p>` : ''}
    </div>
    ${sectionsHtml}
    <div class="footer">Generated by KanoonDeck Legal Practice Suite</div>
  </body>
</html>`;
}

export async function printReport(options: PrintReportOptions): Promise<void> {
  try {
    const html = buildPrintHtml(options);
    await Print.printAsync({ html });
  } catch (err) {
    Alert.alert('Print Failed', err instanceof Error ? err.message : 'Unable to open print dialog');
  }
}
