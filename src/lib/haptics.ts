/** Getar singkat sebagai umpan balik sentuhan; diabaikan bila tidak didukung. */
export function vibrate(ms = 10) {
  navigator.vibrate?.(ms);
}
