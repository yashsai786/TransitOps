const FORMULA_TRIGGER_REGEX = /^[\s\u0000-\u001F]*[=+\-@\t\r]/;

/**
 * Sanitize user-controlled text cells against spreadsheet formula injection
 * (CSV/DDE injection via '=', '+', '-', '@', tab, or carriage return).
 */
export const sanitizeCsvText = (value) => {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (str.length === 0) {
    return '';
  }
  if (FORMULA_TRIGGER_REGEX.test(str)) {
    return `'${str}`;
  }
  return str;
};

/**
 * Format numeric values cleanly for machine-readable CSV output without currency symbols
 * and without corrupting legitimate negative numbers (e.g. negative ROI).
 */
export const formatCsvNumber = (value) => {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  return String(value);
};

/**
 * Escape a single CSV cell per RFC 4180 (quotes when containing comma, quote, newline, or outer spaces).
 */
export const escapeCsvCell = (rawCell) => {
  const str = rawCell === null || rawCell === undefined ? '' : String(rawCell);
  if (/[",\r\n]/.test(str) || /^\s|\s$/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/**
 * Serialize headers and rows into a UTF-8 CSV string with BOM for spreadsheet compatibility.
 * @param {string[]} headers
 * @param {Array<Array<string | number | null | undefined>>} rows
 * @returns {string}
 */
export const serializeCsv = (headers, rows) => {
  const headerLine = headers.map((h) => escapeCsvCell(sanitizeCsvText(h))).join(',');
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
};
