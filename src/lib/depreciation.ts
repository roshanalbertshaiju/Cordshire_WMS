import { Asset } from '../types/assetHub';

export interface DepreciationResult {
  cost: number;
  salvageValue: number;
  usefulLifeYears: number;
  annualDepreciation: number;
  accumulatedDepreciation: number;
  netBookValue: number;
  depreciatedPercent: number;
  yearsElapsed: number;
  isEstimatedDate: boolean;
}

/**
 * Computes Straight-Line Depreciation & Net Book Value (NBV) in SAR.
 */
export function calculateDepreciation(
  asset: Pick<Asset, 'cost' | 'salvage_value' | 'useful_life_years' | 'purchase_date'> &
    Partial<Pick<Asset, 'status' | 'disposal_date'>>
): DepreciationResult {
  const cost = Number(asset.cost || 0);
  const salvageValue = Math.min(Number(asset.salvage_value || 0), cost);
  const usefulLifeYears = Math.max(1, Number(asset.useful_life_years || 5));

  if (cost <= 0) {
    return {
      cost: 0,
      salvageValue: 0,
      usefulLifeYears,
      annualDepreciation: 0,
      accumulatedDepreciation: 0,
      netBookValue: 0,
      depreciatedPercent: 0,
      yearsElapsed: 0,
      isEstimatedDate: false,
    };
  }

  const annualDepreciation = (cost - salvageValue) / usefulLifeYears;
  let yearsElapsed = 0;
  let isEstimatedDate = false;

  const endDate =
    asset.status === 'DISPOSED' && asset.disposal_date
      ? new Date(asset.disposal_date)
      : new Date();
  const effectiveEndMs = Number.isNaN(endDate.getTime()) ? Date.now() : endDate.getTime();

  if (asset.purchase_date) {
    const purchased = new Date(asset.purchase_date);
    if (!Number.isNaN(purchased.getTime())) {
      const diffMs = Math.max(0, effectiveEndMs - purchased.getTime());
      yearsElapsed = diffMs / (1000 * 60 * 60 * 24 * 365.25);
    } else {
      yearsElapsed = 0;
      isEstimatedDate = true;
    }
  } else {
    yearsElapsed = 0;
    isEstimatedDate = true;
  }

  const cappedYears = Math.min(yearsElapsed, usefulLifeYears);
  const accumulatedDepreciation = Math.round(annualDepreciation * cappedYears * 100) / 100;
  const isDisposed = asset.status === 'DISPOSED';
  const netBookValue = isDisposed
    ? 0
    : Math.max(salvageValue, Math.round((cost - accumulatedDepreciation) * 100) / 100);
  const depreciableBase = Math.max(1, cost - salvageValue);
  const depreciatedPercent = Math.min(100, Math.round((accumulatedDepreciation / depreciableBase) * 100));

  return {
    cost,
    salvageValue,
    usefulLifeYears,
    annualDepreciation: isDisposed ? 0 : Math.round(annualDepreciation * 100) / 100,
    accumulatedDepreciation,
    netBookValue,
    depreciatedPercent,
    yearsElapsed: Math.round(yearsElapsed * 10) / 10,
    isEstimatedDate,
  };
}

export function formatSar(amount: number | null | undefined, compact = false): string {
  const val = Number(amount || 0);
  if (compact && Math.abs(val) >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(2)}M SAR`;
  }
  if (compact && Math.abs(val) >= 1_000) {
    return `${(val / 1_000).toFixed(1)}K SAR`;
  }
  return `${val.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} SAR`;
}

export function getComplianceStatus(dateStr: string | null): 'expired' | 'expiring_soon' | 'valid' | 'none' {
  if (!dateStr) return 'none';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'none';
  const now = new Date();
  const diffDays = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'expired';
  if (diffDays <= 30) return 'expiring_soon';
  return 'valid';
}

export interface ComplianceDelta {
  status: 'expired' | 'expiring_soon' | 'warning' | 'valid' | 'none';
  days: number;
  label: string;
}

export function getComplianceDelta(dateStr: string | null): ComplianceDelta {
  if (!dateStr) return { status: 'none', days: 0, label: '—' };
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return { status: 'none', days: 0, label: '—' };
  const now = new Date();
  const days = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (days < 0) return { status: 'expired', days, label: `EXPIRED (${Math.abs(days)}d ago)` };
  if (days <= 14) return { status: 'expiring_soon', days, label: `CRITICAL (${days}d left)` };
  if (days <= 45) return { status: 'warning', days, label: `WARNING (${days}d left)` };
  return { status: 'valid', days, label: `VALID (${days}d left)` };
}

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const LETTER_AR: Record<string, string> = {
  A: 'أ', B: 'ب', D: 'د', E: 'ع', G: 'ج', H: 'هـ', J: 'ح', K: 'ك',
  L: 'ل', N: 'ن', R: 'ر', S: 'س', T: 'ط', U: 'و', V: 'ي', W: 'و', X: 'ص', Z: 'م',
};

export function formatDualPlate(plateNo: string | null): string | null {
  if (!plateNo) return null;
  const arabicMapped = plateNo
    .toUpperCase()
    .split('')
    .map((ch) => {
      if (ch >= '0' && ch <= '9') return ARABIC_DIGITS[Number(ch)];
      if (LETTER_AR[ch]) return LETTER_AR[ch];
      return ch === ' ' ? ' ' : '';
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return `${plateNo} | ${arabicMapped}`;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function chunkToWords(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    const t = TENS[Math.floor(n / 10)];
    const o = ONES[n % 10];
    parts.push(o ? `${t}-${o}` : t);
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(' ');
}

function intToWords(n: number): string {
  if (n === 0) return 'Zero';
  const scales = ['', 'Thousand', 'Million', 'Billion'];
  const parts: string[] = [];
  let scaleIdx = 0;
  let rem = Math.floor(Math.abs(n));
  while (rem > 0 && scaleIdx < scales.length) {
    const chunk = rem % 1000;
    if (chunk > 0) {
      const words = chunkToWords(chunk);
      parts.unshift(scales[scaleIdx] ? `${words} ${scales[scaleIdx]}` : words);
    }
    rem = Math.floor(rem / 1000);
    scaleIdx += 1;
  }
  return parts.join(' ');
}

export function sarAmountInWords(amount: number): string {
  const rounded = Math.round((Number(amount) || 0) * 100) / 100;
  const riyals = Math.floor(rounded);
  const halalas = Math.round((rounded - riyals) * 100);
  const riyalWords = intToWords(riyals);
  const halalaPart = halalas > 0 ? ` and ${intToWords(halalas)} Halalas` : '';
  return `Saudi Riyals ${riyalWords}${halalaPart} Only (SAR ${rounded.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })})`;
}
