const CURRENCY_SYMBOL: Record<string, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
};

export function formatMoney(
  amount: number | null | undefined,
  currency = "INR",
  compact = false
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "N/A";
  const sym = CURRENCY_SYMBOL[currency] ?? `${currency} `;

  if (compact) {
    const abs = Math.abs(amount);
    const sign = amount < 0 ? "-" : "";

    if (currency === "INR") {
      // Indian market convention: Crores (1e7) and Lakh Crores (1e12)
      if (abs >= 1e12) return `${sign}${sym}${(abs / 1e12).toFixed(2)}L Cr`;
      if (abs >= 1e7) return `${sign}${sym}${(abs / 1e7).toFixed(2)} Cr`;
      if (abs >= 1e5) return `${sign}${sym}${(abs / 1e5).toFixed(2)} L`;
    } else {
      if (abs >= 1e12) return `${sign}${sym}${(abs / 1e12).toFixed(2)}T`;
      if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(2)}B`;
      if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(2)}M`;
    }
  }

  const locale = currency === "INR" ? "en-IN" : undefined;
  return `${amount < 0 ? "-" : ""}${sym}${Math.abs(amount).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatVolume(volume: number | null | undefined): string {
  if (!volume) return "N/A";
  if (volume >= 1e7) return `${(volume / 1e7).toFixed(2)} Cr`;
  if (volume >= 1e5) return `${(volume / 1e5).toFixed(2)} L`;
  if (volume >= 1e3) return `${(volume / 1e3).toFixed(1)}K`;
  return volume.toLocaleString("en-IN");
}

export function formatPct(val: number): string {
  const sign = val >= 0 ? "+" : "";
  return `${sign}${val.toFixed(2)}%`;
}
