export function formatMoney(
  grosze: number,
  currency: string,
  showPlus = false
): string {
  const sign = grosze < 0 ? "-" : showPlus && grosze > 0 ? "+" : "";
  const abs = Math.abs(grosze) / 100;
  const formatted = abs.toLocaleString("pl-PL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}${formatted} ${currency}`;
}

export function parsePositiveGrosze(raw: string): number | null {
  const normalized = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!normalized || !/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const val = Math.round(Number(normalized) * 100);
  return Number.isFinite(val) && val > 0 ? val : null;
}

export function parseNonNegativeGrosze(raw: string): number | null {
  const normalized = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!normalized || !/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const val = Math.round(Number(normalized) * 100);
  return Number.isFinite(val) && val >= 0 ? val : null;
}

export function previewWeightedDistribution(
  totalGrosze: number,
  weightsMap: Record<string, number>
): Record<string, number> {
  const entries = Object.entries(weightsMap).filter(([, w]) => w > 0);
  const sumW = entries.reduce((acc, [, w]) => acc + w, 0);
  if (totalGrosze <= 0 || sumW <= 0) return {};

  const rows = entries.map(([uid, w]) => {
    const exact = (totalGrosze * w) / sumW;
    const floorVal = Math.floor(exact);
    return { uid, floorVal, frac: exact - floorVal };
  });

  const allocated = rows.reduce((acc, r) => acc + r.floorVal, 0);
  const remainder = totalGrosze - allocated;

  const sorted = [...rows].sort((a, b) =>
    b.frac !== a.frac ? b.frac - a.frac : b.uid.localeCompare(a.uid)
  );
  const bonus = new Set(sorted.slice(0, remainder).map((r) => r.uid));

  const out: Record<string, number> = {};
  for (const r of rows) {
    out[r.uid] = r.floorVal + (bonus.has(r.uid) ? 1 : 0);
  }
  return out;
}