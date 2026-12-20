/** Rapikan spasi di tepi dan spasi ganda. */
export const cleanText = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Kunci pembanding nama: tidak peka huruf besar/kecil dan spasi. */
export const nameKey = (text: string) => cleanText(text).toLowerCase();
