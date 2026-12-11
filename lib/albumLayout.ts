import { supabase } from "./supabase";

// Album geometric constants (in mm)
export const ALBUM_BG_URL =
  "https://knrzwjzmvrfpuinvjggg.supabase.co/storage/v1/object/public/coin%20photos/albumbackround3.png";
export const PAGE_W = 183;
export const PAGE_H = 250;
export const EDGE_MARGIN = 20;
export const USABLE_W = PAGE_W - 2 * EDGE_MARGIN; // 143mm
export const USABLE_H = PAGE_H - 2 * EDGE_MARGIN; // 210mm
export const MIN_HOLE_GAP = 9;
export const TITLE_OFFSET_BELOW_HOLE = 4;
export const COIN_TITLE_HEIGHT = 2.6;
export const BLOCK_TITLE_HEIGHT = 10;
export const BLOCK_TITLE_CLEARANCE = 10;

export const ALLOWED_DENOMINATIONS = [
  0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 40, 50, 100, 250,
  500, 1000, 2500, 5000, 10000, 20000,
];

export type AlbumSortMode = "denomination" | "date";

export type RarityTier =
  | "basic"
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary"
  | "mythic"
  | "unique";

export const RARITY_OPTIONS: { key: RarityTier; label: string }[] = [
  { key: "basic", label: "Basic" },
  { key: "common", label: "Common" },
  { key: "uncommon", label: "Uncommon" },
  { key: "rare", label: "Rare" },
  { key: "epic", label: "Epic" },
  { key: "legendary", label: "Legendary" },
  { key: "mythic", label: "Mythic" },
  { key: "unique", label: "Unique" },
];

export const DEFAULT_INCLUDED_RARITIES: Record<RarityTier, boolean> = {
  basic: true,
  common: true,
  uncommon: true,
  rare: true,
  epic: true,
  legendary: true,
  mythic: false,
  unique: false,
};

export interface CatalogCoin {
  id: number;
  name: string;
  year: number;
  denomination: number;
  dimensions: number | string | null;
  rarity: number | null;
  obverse_url?: string | null;
  reverse_url?: string | null;
}

export interface OwnedCoinPhotos {
  image1: string;
  image2: string;
}

export interface AlbumCoinSlot {
  coinId: number;
  coinName: string;
  cx: number; // center x in mm (front orientation)
  cy: number; // center y in mm
  diameter: number; // in mm
  title: string;
  obverseUrl?: string | null;
  reverseUrl?: string | null;
}

export interface AlbumBlockHeading {
  text: string;
  y: number; // top y in mm
}

export interface AlbumPageData {
  pageNumber: number;
  headings: AlbumBlockHeading[];
  slots: AlbumCoinSlot[];
}

interface PackedRow {
  coins: { coin: CatalogCoin; diameter: number; title: string }[];
  maxDiameter: number;
}

type PageElement =
  | { type: "heading"; text: string; height: number }
  | { type: "row"; row: PackedRow; height: number };

export function getRarityTier(rarity: number | null | undefined): RarityTier {
  const r = Number(rarity ?? 0);
  if (r >= 70) return "unique";
  if (r >= 60) return "mythic";
  if (r >= 50) return "legendary";
  if (r >= 40) return "epic";
  if (r >= 30) return "rare";
  if (r >= 20) return "uncommon";
  if (r >= 10) return "common";
  return "basic";
}

// Parse coin diameter in mm; falls back to 5mm if missing or invalid
export function parseCoinDiameter(
  dimensions: number | string | null | undefined
): number {
  if (dimensions === null || dimensions === undefined) return 5;
  if (typeof dimensions === "number") {
    return Number.isFinite(dimensions) && dimensions > 0 ? dimensions : 5;
  }
  const match = String(dimensions).match(/[\d.]+/);
  if (!match) return 5;
  const parsed = parseFloat(match[0]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

// Denomination block title formatting
export function getDenominationTitle(d: number): string {
  if (d === 0.01) return "1 lepton";
  if (d === 0.02 || d === 0.05 || d === 0.1 || d === 0.2 || d === 0.5) {
    return `${Math.round(d * 100)} lepta`;
  }
  if (d === 0.25) return "1/4 drachma";
  if (d === 1) return "1 drachma";
  return `${d} drachmai`;
}

// Remove the 3rd word (index 2, the date) from a coin name for Sort by Date hole labels
function removeThirdWord(name: string): string {
  const words = (name || "").trim().split(/\s+/);
  if (words.length < 3) return (name || "").trim();
  return words.filter((_, idx) => idx !== 2).join(" ");
}

// Fetch all rows from `coins` ordered deterministically past Supabase's 1,000-row cap
export async function fetchAllCatalogCoins(): Promise<CatalogCoin[]> {
  const allCoins: CatalogCoin[] = [];
  const chunkSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("coins")
      .select("id, name, year, denomination, dimensions, rarity, obverse_url, reverse_url")
      .order("id", { ascending: true })
      .range(from, from + chunkSize - 1);

    if (error) {
      console.error("Error fetching catalog coins:", error);
      break;
    }

    if (!data || data.length === 0) break;

    allCoins.push(...(data as CatalogCoin[]));
    if (data.length < chunkSize) break;
    from += chunkSize;
  }

  return allCoins;
}

function getMinGapBetween(prev: PageElement, next: PageElement): number {
  if (prev.type === "heading" || next.type === "heading") {
    return BLOCK_TITLE_CLEARANCE;
  }
  return MIN_HOLE_GAP;
}

function packBlockIntoRows(
  items: { coin: CatalogCoin; diameter: number; title: string }[]
): PackedRow[] {
  const rows: PackedRow[] = [];
  let idx = 0;

  while (idx < items.length) {
    const current: typeof items = [];
    let sumDiameters = 0;

    while (idx < items.length) {
      const candidate = items[idx];
      const nextCount = current.length + 1;
      const nextWidth =
        sumDiameters + candidate.diameter + (nextCount - 1) * MIN_HOLE_GAP;

      if (current.length > 0 && nextWidth > USABLE_W) {
        break;
      }

      current.push(candidate);
      sumDiameters += candidate.diameter;
      idx++;
    }

    const maxDiameter = Math.max(...current.map((c) => c.diameter));
    rows.push({ coins: current, maxDiameter });
  }

  return rows;
}

function finalizeAlbumPage(
  elements: PageElement[],
  pageNumber: number
): AlbumPageData {
  const headings: AlbumBlockHeading[] = [];
  const slots: AlbumCoinSlot[] = [];

  if (elements.length === 0) {
    return { pageNumber, headings, slots };
  }

  const gapCount = elements.length - 1;
  const sumHeights = elements.reduce((acc, el) => acc + el.height, 0);
  const gaps: number[] = [];

  if (gapCount > 0) {
    const equalGap = (USABLE_H - sumHeights) / gapCount;

    if (equalGap >= BLOCK_TITLE_CLEARANCE) {
      for (let i = 0; i < gapCount; i++) {
        gaps.push(equalGap);
      }
    } else {
      let lockedSum = 0;
      let rowGapCount = 0;
      const isHeadingGap: boolean[] = [];

      for (let i = 0; i < gapCount; i++) {
        const minG = getMinGapBetween(elements[i], elements[i + 1]);
        if (minG === BLOCK_TITLE_CLEARANCE) {
          isHeadingGap.push(true);
          lockedSum += BLOCK_TITLE_CLEARANCE;
        } else {
          isHeadingGap.push(false);
          rowGapCount++;
        }
      }

      const rowGap =
        rowGapCount > 0
          ? Math.max(MIN_HOLE_GAP, (USABLE_H - sumHeights - lockedSum) / rowGapCount)
          : MIN_HOLE_GAP;

      for (let i = 0; i < gapCount; i++) {
        gaps.push(isHeadingGap[i] ? BLOCK_TITLE_CLEARANCE : rowGap);
      }
    }
  }

  let cursorY = EDGE_MARGIN;

  elements.forEach((el, elIdx) => {
    if (el.type === "heading") {
      headings.push({ text: el.text, y: cursorY });
    } else {
      const row = el.row;
      const centerY = cursorY + row.maxDiameter / 2;
      const count = row.coins.length;

      if (count === 1) {
        const item = row.coins[0];
        slots.push({
          coinId: item.coin.id,
          coinName: item.coin.name,
          cx: PAGE_W / 2,
          cy: centerY,
          diameter: item.diameter,
          title: item.title,
          obverseUrl: item.coin.obverse_url,
          reverseUrl: item.coin.reverse_url,
        });
      } else {
        const sumDiameters = row.coins.reduce((acc, c) => acc + c.diameter, 0);
        const gapX = (USABLE_W - sumDiameters) / (count - 1);
        let cursorX = EDGE_MARGIN;

        row.coins.forEach((item) => {
          const cx = cursorX + item.diameter / 2;
          slots.push({
            coinId: item.coin.id,
            coinName: item.coin.name,
            cx,
            cy: centerY,
            diameter: item.diameter,
            title: item.title,
            obverseUrl: item.coin.obverse_url,
            reverseUrl: item.coin.reverse_url,
          });
          cursorX += item.diameter + gapX;
        });
      }
    }

    cursorY += el.height + (elIdx < gaps.length ? gaps[elIdx] : 0);
  });

  return { pageNumber, headings, slots };
}

// Compute the full set of album pages from the filtered catalog
export function buildAlbumPages(
  catalogCoins: CatalogCoin[],
  sortBy: AlbumSortMode = "denomination"
): AlbumPageData[] {
  const pages: AlbumPageData[] = [];
  let currentElements: PageElement[] = [];
  let currentUsedH = 0;

  const flushPage = () => {
    if (currentElements.length > 0) {
      pages.push(finalizeAlbumPage(currentElements, pages.length + 1));
      currentElements = [];
      currentUsedH = 0;
    }
  };

  if (sortBy === "date") {
    // Group eligible coins by year (ascending)
    const coinsByYear = new Map<number, CatalogCoin[]>();
    for (const coin of catalogCoins) {
      const y = Number(coin.year);
      if (!Number.isFinite(y)) continue;
      if (!coinsByYear.has(y)) coinsByYear.set(y, []);
      coinsByYear.get(y)!.push(coin);
    }

    const sortedYears = Array.from(coinsByYear.keys()).sort((a, b) => a - b);

    for (const year of sortedYears) {
      const coinsInYear = coinsByYear.get(year)!.sort((a, b) => {
        const denomDiff = Number(a.denomination) - Number(b.denomination);
        if (Math.abs(denomDiff) > 1e-6) return denomDiff;
        return a.id - b.id;
      });

      const preparedCoins = coinsInYear.map((coin) => ({
        coin,
        diameter: parseCoinDiameter(coin.dimensions),
        title: removeThirdWord(coin.name),
      }));

      const rows = packBlockIntoRows(preparedCoins);
      if (rows.length === 0) continue;

      const headingEl: PageElement = {
        type: "heading",
        text: String(year),
        height: BLOCK_TITLE_HEIGHT,
      };

      // Calculate total minimum height of the entire year block
      const rowsHeightSum = rows.reduce((sum, r) => sum + r.maxDiameter, 0);
      const interRowGaps = Math.max(0, rows.length - 1) * MIN_HOLE_GAP;
      const fullYearBlockHeight =
        BLOCK_TITLE_HEIGHT + BLOCK_TITLE_CLEARANCE + rowsHeightSum + interRowGaps;

      // Keep the entire year on one page: start a new page if the full year won't fit
      if (
        currentElements.length > 0 &&
        currentUsedH + BLOCK_TITLE_CLEARANCE + fullYearBlockHeight > USABLE_H
      ) {
        flushPage();
      }

      if (currentElements.length > 0) {
        currentUsedH += BLOCK_TITLE_CLEARANCE;
      }
      currentElements.push(headingEl);
      currentUsedH += BLOCK_TITLE_HEIGHT;

      for (const row of rows) {
        const rowEl: PageElement = { type: "row", row, height: row.maxDiameter };
        const gapBefore =
          currentElements.length > 0
            ? getMinGapBetween(currentElements[currentElements.length - 1], rowEl)
            : 0;

        // Safety fallback only if a single year itself exceeds an entire page
        if (
          currentElements.length > 0 &&
          currentUsedH + gapBefore + rowEl.height > USABLE_H
        ) {
          flushPage();
        }

        if (currentElements.length > 0) {
          currentUsedH += getMinGapBetween(
            currentElements[currentElements.length - 1],
            rowEl
          );
        }
        currentElements.push(rowEl);
        currentUsedH += rowEl.height;
      }
    }

    flushPage();
    return pages;
  }

  // Default: Sort by Denomination
  for (const denom of ALLOWED_DENOMINATIONS) {
    const coinsInDenom = catalogCoins
      .filter((c) => Math.abs(Number(c.denomination) - denom) < 1e-6)
      .sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        return a.id - b.id;
      });

    if (coinsInDenom.length === 0) continue;

    // Assign individual coin titles (trim first 2 words if consecutive coins share a year)
    const preparedCoins = coinsInDenom.map((coin, idx) => {
      const sameAsPrev = idx > 0 && coinsInDenom[idx - 1].year === coin.year;
      const sameAsNext =
        idx < coinsInDenom.length - 1 && coinsInDenom[idx + 1].year === coin.year;

      let title = String(coin.year);
      if (sameAsPrev || sameAsNext) {
        const words = (coin.name || "").trim().split(/\s+/);
        title =
          words.length > 2 ? words.slice(2).join(" ") : coin.name || String(coin.year);
      }

      return {
        coin,
        diameter: parseCoinDiameter(coin.dimensions),
        title,
      };
    });

    const rows = packBlockIntoRows(preparedCoins);
    const headingEl: PageElement = {
      type: "heading",
      text: getDenominationTitle(denom),
      height: BLOCK_TITLE_HEIGHT,
    };

    // Start on current page only if title + 2 rows fit (or 1 if block only has 1 row)
    if (currentElements.length > 0) {
      const requiredRows = Math.min(2, rows.length);
      let neededH =
        BLOCK_TITLE_CLEARANCE +
        BLOCK_TITLE_HEIGHT +
        BLOCK_TITLE_CLEARANCE +
        rows[0].maxDiameter;

      if (requiredRows === 2) {
        neededH += MIN_HOLE_GAP + rows[1].maxDiameter;
      }

      if (currentUsedH + neededH > USABLE_H) {
        flushPage();
      }
    }

    if (currentElements.length > 0) {
      currentUsedH += BLOCK_TITLE_CLEARANCE;
    }
    currentElements.push(headingEl);
    currentUsedH += BLOCK_TITLE_HEIGHT;

    for (const row of rows) {
      const rowEl: PageElement = { type: "row", row, height: row.maxDiameter };
      const gapBefore =
        currentElements.length > 0
          ? getMinGapBetween(currentElements[currentElements.length - 1], rowEl)
          : 0;

      if (
        currentElements.length > 0 &&
        currentUsedH + gapBefore + rowEl.height > USABLE_H
      ) {
        flushPage();
      }

      if (currentElements.length > 0) {
        currentUsedH += getMinGapBetween(
          currentElements[currentElements.length - 1],
          rowEl
        );
      }
      currentElements.push(rowEl);
      currentUsedH += rowEl.height;
    }
  }

  flushPage();
  return pages;
}