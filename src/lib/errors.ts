/** Kesalahan yang pesannya memang ditujukan untuk kasir. */
export class UserError extends Error {}

export function errorMessage(error: unknown): string {
  if (error instanceof UserError) return error.message;
  console.error(error);
  return 'Gagal menyimpan. Coba lagi.';
}
