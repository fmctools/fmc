// Number formatting shared by the shelves: a card has room for "1.3K", not "1335".
const compactFormat = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** 1335 -> "1.3K". Counters come back from PocketBase as 0 or missing interchangeably. */
export const compact = (n: number | undefined): string => compactFormat.format(n || 0);

export const day = (iso: string): string => new Date(iso).toLocaleDateString();

/** 1450000 -> "1.4 MB", 900000 -> "879 KB": a file's size on a card. */
export const bytes = (n: number | undefined): string =>
  (n || 0) >= 1024 * 1024
    ? `${((n || 0) / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round((n || 0) / 1024)} KB`;
