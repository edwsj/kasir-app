export const BOM = '\ufeff';

type Cell = string | number;

const quote = (value: string) =>
  /[";,\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

/** CSV untuk Excel Indonesia: UTF-8 dengan BOM, dipisah titik koma. */
export const toCsv = (rows: Cell[][]) =>
  BOM + rows.map((r) => r.map((v) => quote(String(v))).join(';') + '\r\n').join('');

/** Teks bebas yang diawali = + - @ akan dibaca Excel sebagai rumus; tanda kutip mencegahnya. */
export const plainText = (value: string) => (/^[=+\-@]/.test(value) ? `'${value}` : value);
