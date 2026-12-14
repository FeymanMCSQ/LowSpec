// Quote every cell, preserve embedded newlines, and keep text from becoming
// a spreadsheet formula when a CSV is opened in Excel or LibreOffice.
export function csvCell(value) {
  let text = value == null ? "" : String(value);
  if (typeof value === "string" && (/^\s*[=+@-]/u.test(text) || /^[\t\r\n]/u.test(text))) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function csvText(columns, records, header = true) {
  return (header ? [columns, ...records] : records).map((row) => row.map(csvCell).join(",") + "\r\n").join("");
}
