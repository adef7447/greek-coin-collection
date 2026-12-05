"use client";

import Link from "next/link";
import { useEffect, useState, useRef, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { checkAchievements } from "../../lib/checkAchievements";

const PAGE_SIZE_OPTIONS = [1, 3, 9, 15, 30, 60, 120, 240, 360, 480];
const MAX_VISIBLE_PAGES = 21;
const HALF_WINDOW = 10;

// Album geometric constants (in mm)
const ALBUM_BG_URL =
  "https://knrzwjzmvrfpuinvjggg.supabase.co/storage/v1/object/public/coin%20photos/albumbackround3.png";
const PAGE_W = 183;
const PAGE_H = 250;
const EDGE_MARGIN = 20;
const USABLE_W = PAGE_W - 2 * EDGE_MARGIN; // 143mm
const USABLE_H = PAGE_H - 2 * EDGE_MARGIN; // 210mm
const MIN_HOLE_GAP = 9;
const TITLE_OFFSET_BELOW_HOLE = 4;
const COIN_TITLE_HEIGHT = 2.6;
const BLOCK_TITLE_HEIGHT = 10;
const BLOCK_TITLE_CLEARANCE = 10;

const ALLOWED_DENOMINATIONS = [
  0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 40, 50, 100, 250,
  500, 1000, 2500, 5000, 10000, 20000,
];

type RarityTier =
  | "basic"
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary"
  | "mythic"
  | "unique";

const RARITY_OPTIONS: { key: RarityTier; label: string }[] = [
  { key: "basic", label: "Basic" },
  { key: "common", label: "Common" },
  { key: "uncommon", label: "Uncommon" },
  { key: "rare", label: "Rare" },
  { key: "epic", label: "Epic" },
  { key: "legendary", label: "Legendary" },
  { key: "mythic", label: "Mythic" },
  { key: "unique", label: "Unique" },
];

const DEFAULT_INCLUDED_RARITIES: Record<RarityTier, boolean> = {
  basic: true,
  common: true,
  uncommon: true,
  rare: true,
  epic: true,
  legendary: true,
  mythic: false,
  unique: false,
};

function getRarityTier(rarity: number | null | undefined): RarityTier {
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

interface CollectorCardTheme {
  cardStyle: React.CSSProperties;
  imageBgStyle: React.CSSProperties;
  isDark: boolean;
}

const COLLECTOR_CARD_THEMES: Record<RarityTier, CollectorCardTheme> = {
  basic: {
    cardStyle: { backgroundColor: "#f3f4f6", borderColor: "#d1d5db" },
    imageBgStyle: {
      background: "radial-gradient(circle, #ffffff 35%, #e5e7eb 100%)",
    },
    isDark: false,
  },
  common: {
    cardStyle: { backgroundColor: "#cbd5e1", borderColor: "#94a3b8" },
    imageBgStyle: {
      background: "radial-gradient(circle, #ffffff 35%, #dbeafe 100%)",
    },
    isDark: false,
  },
  uncommon: {
    cardStyle: { backgroundColor: "#22c55e", borderColor: "#15803d" },
    imageBgStyle: {
      background: "radial-gradient(circle, #ffffff 35%, #bbf7d0 100%)",
    },
    isDark: false,
  },
  rare: {
    cardStyle: { backgroundColor: "#f97316", borderColor: "#c2410c" },
    imageBgStyle: {
      background: "radial-gradient(circle, #ffffff 35%, #fed7aa 100%)",
    },
    isDark: false,
  },
  epic: {
    cardStyle: { backgroundColor: "#1e3a8a", borderColor: "#172554" },
    imageBgStyle: {
      background: "radial-gradient(circle, #ffffff 35%, #bfdbfe 100%)",
    },
    isDark: true,
  },
  legendary: {
    cardStyle: { backgroundColor: "#7e22ce", borderColor: "#581c87" },
    imageBgStyle: {
      background: "radial-gradient(circle, #ffffff 35%, #e9d5ff 100%)",
    },
    isDark: true,
  },
  mythic: {
    cardStyle: { backgroundColor: "#dc2626", borderColor: "#991b1b" },
    imageBgStyle: {
      background: "radial-gradient(circle, #ffffff 35%, #fecaca 100%)",
    },
    isDark: true,
  },
  unique: {
    cardStyle: {
      background:
        "linear-gradient(135deg, #ef4444 0%, #f97316 18%, #eab308 36%, #22c55e 54%, #3b82f6 74%, #a855f7 100%)",
      borderColor: "#7e22ce",
    },
    imageBgStyle: {
      background:
        "radial-gradient(circle, rgba(255,255,255,0.96) 38%, rgba(254,202,202,0.55) 60%, rgba(254,240,138,0.55) 75%, rgba(187,247,208,0.55) 88%, rgba(216,180,254,0.65) 100%)",
    },
    isDark: true,
  },
};

interface CatalogCoin {
  id: number;
  name: string;
  year: number;
  denomination: number;
  dimensions: number | string | null;
  rarity: number | null;
}

interface AlbumCoinSlot {
  coinId: number;
  coinName: string;
  cx: number; // center x in mm (front orientation)
  cy: number; // center y in mm
  diameter: number; // in mm
  title: string;
}

interface AlbumBlockHeading {
  text: string;
  y: number; // top y in mm
}

interface AlbumPageData {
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

interface FullscreenCoinState {
  title: string;
  coinName: string;
  side: "front" | "back";
  status: "photo" | "magenta" | "black";
  photoUrl?: string;
}

// Helper map for numeric conditions to friendly grade labels
const CONDITION_MAP: { [key: number]: string } = {
  1: "P (Poor)",
  2: "FR (Fair)",
  3: "AG (About Good)",
  4: "G (Good)",
  5: "VG (Very Good)",
  6: "F (Fine)",
  7: "VF (Very Fine)",
  8: "XF (Extremely Fine)",
  9: "AU (About Uncirculated)",
  10: "LU (Low Uncirculated)",
  11: "MU (Middle Uncirculated)",
  12: "BU (Brilliant Uncirculated)",
  13: "HU (High Uncirculated)",
};

// Helper function to decode the 5-digit damage signature (e.g., 10201)
function decodeDamageSignature(signature: number | string | null): string {
  if (signature === null || signature === undefined) return "None";

  const sigStr = String(signature).padStart(5, "0");

  const damagedVal = Number(sigStr[0]);
  const bentVal = Number(sigStr[1]);
  const cleanedVal = Number(sigStr[2]);
  const envVal = Number(sigStr[3]);
  const holedVal = Number(sigStr[4]);

  const activeDamages: string[] = [];

  if (damagedVal === 1) activeDamages.push("Damaged");
  if (damagedVal === 2) activeDamages.push("Heavy Damage");

  if (bentVal === 1) activeDamages.push("Bent");
  if (bentVal === 2) activeDamages.push("Heavily Bent");

  if (cleanedVal === 1) activeDamages.push("Cleaned");
  if (cleanedVal === 2) activeDamages.push("Harshly Cleaned");

  if (envVal === 1) activeDamages.push("Environmental Damage");
  if (envVal === 2) activeDamages.push("Heavy Environmental Damage");

  if (holedVal === 1) activeDamages.push("Holed");
  if (holedVal === 2) activeDamages.push("Heavily Holed");

  return activeDamages.length > 0 ? activeDamages.join(", ") : "None";
}

// Calculate score based on coin rarity
function getScoreFromRarity(rarity: number) {
  if (rarity >= 70) return 100000; // Unique
  if (rarity >= 60) return 5000;   // Mythic
  if (rarity >= 50) return 500;    // Legendary
  if (rarity >= 40) return 100;    // Epic
  if (rarity >= 30) return 30;     // Rare
  if (rarity >= 20) return 10;     // Uncommon
  if (rarity >= 10) return 3;      // Common
  return 1;                        // Basic
}

// Parse coin diameter in mm; falls back to 5mm if missing or invalid
function parseCoinDiameter(dimensions: number | string | null | undefined): number {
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
function getDenominationTitle(d: number): string {
  if (d === 0.01) return "1 lepton";
  if (d === 0.02 || d === 0.05 || d === 0.1 || d === 0.2 || d === 0.5) {
    return `${Math.round(d * 100)} lepta`;
  }
  if (d === 0.25) return "1/4 drachma";
  if (d === 1) return "1 drachma";
  return `${d} drachmai`;
}

// Minimum required vertical gap between two consecutive page elements
function getMinGapBetween(prev: PageElement, next: PageElement): number {
  if (prev.type === "heading" || next.type === "heading") {
    return BLOCK_TITLE_CLEARANCE;
  }
  return MIN_HOLE_GAP;
}

// Pack coins within a denomination block into horizontal rows maximizing holes per row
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
      const nextWidth = sumDiameters + candidate.diameter + (nextCount - 1) * MIN_HOLE_GAP;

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

// Finalize a page's vertical & horizontal coordinates maximizing equal edge-to-edge gaps
function finalizeAlbumPage(elements: PageElement[], pageNumber: number): AlbumPageData {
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
function buildAlbumPages(catalogCoins: CatalogCoin[]): AlbumPageData[] {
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
      const sameAsNext = idx < coinsInDenom.length - 1 && coinsInDenom[idx + 1].year === coin.year;

      let title = String(coin.year);
      if (sameAsPrev || sameAsNext) {
        const words = (coin.name || "").trim().split(/\s+/);
        title = words.length > 2 ? words.slice(2).join(" ") : coin.name || String(coin.year);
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

      if (currentElements.length > 0 && currentUsedH + gapBefore + rowEl.height > USABLE_H) {
        flushPage();
      }

      if (currentElements.length > 0) {
        currentUsedH += getMinGapBetween(currentElements[currentElements.length - 1], rowEl);
      }
      currentElements.push(rowEl);
      currentUsedH += rowEl.height;
    }
  }

  flushPage();
  return pages;
}

// Single Album Page renderer (exact 183x250mm SVG proportions)
function AlbumPageView({
  kind,
  page,
  side,
  ownedMap,
  onCoinClick,
}: {
  kind: "cover" | "blank" | "coins";
  page?: AlbumPageData;
  side?: "front" | "back";
  ownedMap: Map<number, { image1: string; image2: string }>;
  onCoinClick?: (coin: FullscreenCoinState) => void;
}) {
  return (
    <div className="relative w-full aspect-[183/250] overflow-hidden bg-stone-200 select-none">
      <svg
        viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
        className="w-full h-full block"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Background texture */}
        <image
          href={ALBUM_BG_URL}
          x="0"
          y="0"
          width={PAGE_W}
          height={PAGE_H}
          preserveAspectRatio="none"
        />

        {/* Cover page (Page 0) */}
        {kind === "cover" && (
          <text
            x={PAGE_W / 2}
            y={PAGE_H / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="10"
            fontWeight="700"
            fill="#1f2937"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="0.6"
            paintOrder="stroke"
          >
            Greek Coin Date Set
          </text>
        )}

        {/* Coin page (Front or Back) */}
        {kind === "coins" && page && side && (
          <>
            <defs>
              {page.slots.map((slot) => {
                const x = side === "back" ? PAGE_W - slot.cx : slot.cx;
                const r = slot.diameter / 2;
                return (
                  <clipPath
                    key={`clip-${side}-${slot.coinId}`}
                    id={`clip-${side}-${page.pageNumber}-${slot.coinId}`}
                  >
                    <circle cx={x} cy={slot.cy} r={r} />
                  </clipPath>
                );
              })}
            </defs>

            {/* Denomination block titles (10mm height) */}
            {page.headings.map((h, i) => (
              <text
                key={`heading-${i}`}
                x={PAGE_W / 2}
                y={h.y}
                textAnchor="middle"
                dominantBaseline="hanging"
                fontSize={BLOCK_TITLE_HEIGHT}
                fontWeight="700"
                fill="#111827"
                stroke="rgba(255,255,255,0.6)"
                strokeWidth="0.5"
                paintOrder="stroke"
              >
                {h.text}
              </text>
            ))}

            {/* Coin holes & individual titles */}
            {page.slots.map((slot) => {
              const x = side === "back" ? PAGE_W - slot.cx : slot.cx;
              const r = slot.diameter / 2;
              const owned = ownedMap.get(slot.coinId);
              const photoUrl = owned
                ? (side === "back" ? owned.image2 : owned.image1).trim()
                : "";

              const handleSlotClick = () => {
                if (!onCoinClick) return;
                if (!owned) {
                  onCoinClick({
                    title: slot.title,
                    coinName: slot.coinName,
                    side,
                    status: "black",
                  });
                } else if (!photoUrl) {
                  onCoinClick({
                    title: slot.title,
                    coinName: slot.coinName,
                    side,
                    status: "magenta",
                  });
                } else {
                  onCoinClick({
                    title: slot.title,
                    coinName: slot.coinName,
                    side,
                    status: "photo",
                    photoUrl,
                  });
                }
              };

              return (
                <g
                  key={`slot-${side}-${slot.coinId}`}
                  onClick={handleSlotClick}
                  className="cursor-pointer"
                >
                  {!owned ? (
                    <circle cx={x} cy={slot.cy} r={r} fill="#000000" />
                  ) : !photoUrl ? (
                    <circle cx={x} cy={slot.cy} r={r} fill="#ff00ff" />
                  ) : (
                    <>
                      <circle cx={x} cy={slot.cy} r={r} fill="#1f2937" />
                      <image
                        href={photoUrl}
                        x={x - r}
                        y={slot.cy - r}
                        width={slot.diameter}
                        height={slot.diameter}
                        preserveAspectRatio="xMidYMid slice"
                        clipPath={`url(#clip-${side}-${page.pageNumber}-${slot.coinId})`}
                      />
                      <circle
                        cx={x}
                        cy={slot.cy}
                        r={r}
                        fill="none"
                        stroke="rgba(0,0,0,0.35)"
                        strokeWidth="0.3"
                      />
                    </>
                  )}

                  {/* Individual coin title: 4mm below hole, 2.6mm font height */}
                  <text
                    x={x}
                    y={slot.cy + r + TITLE_OFFSET_BELOW_HOLE}
                    textAnchor="middle"
                    dominantBaseline="hanging"
                    fontSize={COIN_TITLE_HEIGHT}
                    fontWeight="600"
                    fill="#111827"
                    stroke="rgba(255,255,255,0.75)"
                    strokeWidth="0.3"
                    paintOrder="stroke"
                  >
                    {slot.title}
                  </text>
                </g>
              );
            })}
          </>
        )}
      </svg>
    </div>
  );
}

// Inner component that handles user interaction and uses search params safely
function MyCoinsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Extract target userId from URL query parameter if present
  const targetUserId = searchParams.get("userId");

  const [loading, setLoading] = useState(true);
  const [userCoins, setUserCoins] = useState<any[]>([]);
  const [catalogCoins, setCatalogCoins] = useState<CatalogCoin[]>([]);
  const [binderOwnerName, setBinderOwnerName] = useState("");
  const [isReadOnly, setIsReadOnly] = useState(false);

  // View mode, Collector Cards mode, List pagination, and Album state
  const [viewMode, setViewMode] = useState<"list" | "album">("list");
  const [collectorCardsView, setCollectorCardsView] = useState(false);
  const [itemsPerPage, setItemsPerPage] = useState(15);
  const [startPage, setStartPage] = useState(1);
  const [endPage, setEndPage] = useState(1);
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [includedRarities, setIncludedRarities] = useState<Record<RarityTier, boolean>>(
    DEFAULT_INCLUDED_RARITIES
  );
  const [fullscreenCoin, setFullscreenCoin] = useState<FullscreenCoinState | null>(null);

  // Album zoom & pan state
  const [albumZoom, setAlbumZoom] = useState(1);
  const [albumPan, setAlbumPan] = useState({ x: 0, y: 0 });
  const albumViewportRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef({
    isDragging: false,
    didMove: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  // Track save status per card
  const [saveStatus, setSaveStatus] = useState<{ [userCoinId: number]: "Idle" | "Saving..." | "Saved!" }>({});

  // Local state to manage live editing changes for inputs on each card
  const [editStates, setEditStates] = useState<{
    [userCoinId: number]: { image1: string; image2: string; notes: string };
  }>({});

  // Refs to store timeouts for debounced auto-saving on each specific input field
  const timeoutRefs = useRef<{ [key: string]: NodeJS.Timeout }>({});

  async function fetchAllCatalogCoins(): Promise<CatalogCoin[]> {
    const allCoins: CatalogCoin[] = [];
    const chunkSize = 1000;
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from("coins")
        .select("id, name, year, denomination, dimensions, rarity")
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

  async function fetchMyCollection() {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    const activeUserId = targetUserId && targetUserId !== user.id ? targetUserId : user.id;
    const readOnlyMode = activeUserId !== user.id;
    setIsReadOnly(readOnlyMode);

    // Fetch profile, user's coins, and full universal catalog in parallel
    const [profileRes, userCoinsRes, catalogData] = await Promise.all([
      supabase
        .from("profiles")
        .select("display_name")
        .eq("id", activeUserId)
        .single(),
      supabase
        .from("user_coins")
        .select(`
          id,
          condition,
          damage,
          image1,
          image2,
          notes,
          coins (
            id,
            name,
            year,
            denomination,
            metal,
            obverse_url,
            reverse_url,
            rarity
          )
        `)
        .eq("user_id", activeUserId),
      fetchAllCatalogCoins(),
    ]);

    setBinderOwnerName(profileRes.data?.display_name || "Collector");
    setCatalogCoins(catalogData);

    if (userCoinsRes.error) {
      console.error("Error fetching user coins:", userCoinsRes.error);
    } else if (userCoinsRes.data) {
      const normalizedData = userCoinsRes.data.map((item: any) => ({
        ...item,
        coins: Array.isArray(item.coins) ? item.coins[0] : item.coins,
      }));

      normalizedData.sort((a, b) => {
        const coinA = a.coins;
        const coinB = b.coins;

        if (!coinA || !coinB) return 0;

        if (coinB.year !== coinA.year) {
          return coinB.year - coinA.year;
        }

        if (coinA.denomination !== coinB.denomination) {
          return coinA.denomination - coinB.denomination;
        }

        return coinA.id - coinB.id;
      });

      setUserCoins(normalizedData);

      const initialStates: typeof editStates = {};
      const initialStatus: typeof saveStatus = {};
      normalizedData.forEach((item) => {
        initialStates[item.id] = {
          image1: item.image1 || "",
          image2: item.image2 || "",
          notes: item.notes || "",
        };
        initialStatus[item.id] = "Idle";
      });
      setEditStates(initialStates);
      setSaveStatus(initialStatus);
    }
    setLoading(false);
  }

  // Auto-save logic
  const triggerAutoSave = (userCoinId: number, field: string, value: string) => {
    if (isReadOnly) return;

    const key = `${userCoinId}-${field}`;

    if (timeoutRefs.current[key]) {
      clearTimeout(timeoutRefs.current[key]);
    }

    setSaveStatus((prev) => ({ ...prev, [userCoinId]: "Saving..." }));

    timeoutRefs.current[key] = setTimeout(async () => {
      const { error } = await supabase
        .from("user_coins")
        .update({ [field]: value.trim() })
        .eq("id", userCoinId);

      if (error) {
        console.error(`Auto-save failed for ${field}:`, error.message);
        setSaveStatus((prev) => ({ ...prev, [userCoinId]: "Idle" }));
      } else {
        setSaveStatus((prev) => ({ ...prev, [userCoinId]: "Saved!" }));
        setTimeout(() => {
          setSaveStatus((prev) => ({ ...prev, [userCoinId]: "Idle" }));
        }, 2000);
      }
    }, 1000);
  };

  const handleInputChange = (userCoinId: number, field: "image1" | "image2" | "notes", value: string) => {
    if (isReadOnly) return;

    setEditStates((prev) => ({
      ...prev,
      [userCoinId]: {
        ...prev[userCoinId],
        [field]: value,
      },
    }));

    triggerAutoSave(userCoinId, field, value);
  };

async function removeCoin(userCoinId: number) {
    if (isReadOnly) return;

    const confirmDelete = confirm("Are you sure you want to remove this coin from your collection?");
    if (!confirmDelete) return;

    const targetItem = userCoins.find((uc) => uc.id === userCoinId);
    const coinRarity = targetItem?.coins?.rarity ?? 0;
    const scoreToDeduct = getScoreFromRarity(coinRarity);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { error } = await supabase
      .from("user_coins")
      .delete()
      .eq("id", userCoinId);

    if (error) {
      alert("Failed to remove coin: " + error.message);
      return;
    }

    const { error: scoreError } = await supabase.rpc("increment_score", {
      user_id_input: user.id,
      amount: -scoreToDeduct,
    });

    if (scoreError) {
      console.error("Failed to deduct score:", scoreError);
    }

    await checkAchievements(user.id);

    alert("Coin successfully removed.");
    setUserCoins((prev) => prev.filter((item) => item.id !== userCoinId));
  }

  useEffect(() => {
    return () => {
      Object.values(timeoutRefs.current).forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    setStartPage(1);
    setEndPage(1);
    setSpreadIndex(0);
    fetchMyCollection();
  }, [router, targetUserId]);

  // Keep List View pagination bounds valid
  useEffect(() => {
    const maxPages = Math.max(1, Math.ceil(userCoins.length / itemsPerPage));
    if (startPage > maxPages) setStartPage(maxPages);
    if (endPage > maxPages) setEndPage(maxPages);
  }, [userCoins.length, itemsPerPage, startPage, endPage]);

  // Filter catalog by selected rarities and build album pages
  const filteredCatalogCoins = useMemo(() => {
    return catalogCoins.filter((c) => includedRarities[getRarityTier(c.rarity)]);
  }, [catalogCoins, includedRarities]);

  const albumPages = useMemo(
    () => buildAlbumPages(filteredCatalogCoins),
    [filteredCatalogCoins]
  );

  // Clamp spreadIndex if rarity filters reduce page count
  useEffect(() => {
    if (spreadIndex > albumPages.length) {
      setSpreadIndex(albumPages.length);
    }
  }, [albumPages.length, spreadIndex]);

  // Reset zoom & pan when changing spreads or leaving album view
  useEffect(() => {
    setAlbumZoom(1);
    setAlbumPan({ x: 0, y: 0 });
  }, [spreadIndex, viewMode]);

  // Close fullscreen coin modal on Escape
  useEffect(() => {
    if (!fullscreenCoin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreenCoin(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreenCoin]);

  // Non-passive mouse wheel listener for smooth zoom on the album
  useEffect(() => {
    if (viewMode !== "album") return;
    const el = albumViewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();

      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left - rect.width / 2;
      const cursorY = e.clientY - rect.top - rect.height / 2;

      setAlbumZoom((prevZoom) => {
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        const nextZoom = Math.min(5, Math.max(1, Number((prevZoom * factor).toFixed(4))));

        if (nextZoom === 1) {
          setAlbumPan({ x: 0, y: 0 });
        } else if (nextZoom !== prevZoom) {
          const ratio = nextZoom / prevZoom;
          setAlbumPan((prevPan) => {
            const nextX = cursorX - (cursorX - prevPan.x) * ratio;
            const nextY = cursorY - (cursorY - prevPan.y) * ratio;
            const maxPanX = ((nextZoom - 1) * rect.width) / 2;
            const maxPanY = ((nextZoom - 1) * rect.height) / 2;
            return {
              x: Math.max(-maxPanX, Math.min(maxPanX, nextX)),
              y: Math.max(-maxPanY, Math.min(maxPanY, nextY)),
            };
          });
        }

        return nextZoom;
      });
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [viewMode]);

  // Drag-to-pan handlers when zoomed in
  const handleAlbumMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (albumZoom <= 1) return;
    dragStateRef.current = {
      isDragging: true,
      didMove: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: albumPan.x,
      originY: albumPan.y,
    };
  };

  const handleAlbumMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.isDragging || albumZoom <= 1) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;

    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragStateRef.current.didMove = true;
    }

    const el = albumViewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxPanX = ((albumZoom - 1) * rect.width) / 2;
    const maxPanY = ((albumZoom - 1) * rect.height) / 2;

    setAlbumPan({
      x: Math.max(-maxPanX, Math.min(maxPanX, dragStateRef.current.originX + dx)),
      y: Math.max(-maxPanY, Math.min(maxPanY, dragStateRef.current.originY + dy)),
    });
  };

  const handleAlbumMouseUpOrLeave = () => {
    dragStateRef.current.isDragging = false;
  };

  const handleAlbumCoinClick = (coin: FullscreenCoinState) => {
    if (dragStateRef.current.didMove) {
      dragStateRef.current.didMove = false;
      return;
    }
    setFullscreenCoin(coin);
  };

  // Map coin.id -> user's live image1/image2 values
  const ownedCoinMap = useMemo(() => {
    const map = new Map<number, { image1: string; image2: string }>();
    userCoins.forEach((uc) => {
      if (uc.coins?.id != null) {
        const live = editStates[uc.id];
        map.set(uc.coins.id, {
          image1: live?.image1 ?? uc.image1 ?? "",
          image2: live?.image2 ?? uc.image2 ?? "",
        });
      }
    });
    return map;
  }, [userCoins, editStates]);

  // List View pagination calculations
  const totalPages = Math.ceil(userCoins.length / itemsPerPage);
  const startIndex = (startPage - 1) * itemsPerPage;
  const endIndex = endPage * itemsPerPage;
  const visibleCoins = userCoins.slice(startIndex, endIndex);
  const hasMore = endIndex < userCoins.length;

  const handleItemsPerPageChange = (newSize: number) => {
    setItemsPerPage(newSize);
    setStartPage(1);
    setEndPage(1);
  };

  const handlePageSelect = (page: number) => {
    setStartPage(page);
    setEndPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleShowMore = () => {
    setEndPage((prev) => Math.min(totalPages, prev + 1));
  };

  const toggleRarity = (tier: RarityTier) => {
    setIncludedRarities((prev) => ({ ...prev, [tier]: !prev[tier] }));
  };

  const renderPagination = () => {
    if (totalPages === 0) return null;

    const currentPage = endPage;
    let windowStart = Math.max(1, currentPage - HALF_WINDOW);
    let windowEnd = windowStart + MAX_VISIBLE_PAGES - 1;

    if (windowEnd > totalPages) {
      windowEnd = totalPages;
      windowStart = Math.max(1, windowEnd - MAX_VISIBLE_PAGES + 1);
    }

    const pages: number[] = [];
    for (let p = windowStart; p <= windowEnd; p++) {
      pages.push(p);
    }

    return (
      <div className="flex flex-wrap justify-center items-center gap-2 my-6">
        {pages.map((page) => {
          const isActive = page >= startPage && page <= endPage;

          return (
            <button
              key={page}
              onClick={() => handlePageSelect(page)}
              className={`px-3 py-1.5 rounded text-sm font-semibold border transition ${
                isActive
                  ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                  : "bg-white text-blue-700 border-blue-200 hover:bg-blue-100"
              }`}
            >
              {page}
            </button>
          );
        })}
      </div>
    );
  };

  // Album spread bounds: 0 (Page 0 + 1f) through albumPages.length (Nb + blank end page)
  const maxSpreadIndex = albumPages.length;
  const hasPrevSpread = spreadIndex > 0;
  const hasNextSpread = spreadIndex < maxSpreadIndex;

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-blue-50 text-black">
        <p className="text-xl font-semibold">Loading collection binder...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen p-8 bg-blue-50 text-black">
      <div className="max-w-6xl mx-auto">
        {/* Top utility bar: Coins per page on top left (List View only), Main Page link on top right */}
        <div className="flex justify-between items-center mb-4">
          <div>
            {viewMode === "list" && (
              <div className="flex items-center gap-2">
                <label htmlFor="coins-per-page" className="text-sm font-semibold text-gray-700">
                  Coins per page:
                </label>
                <select
                  id="coins-per-page"
                  value={itemsPerPage}
                  onChange={(e) => handleItemsPerPageChange(Number(e.target.value))}
                  className="border border-blue-200 rounded px-2.5 py-1 text-sm font-semibold bg-white text-blue-900 shadow-sm outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {PAGE_SIZE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <Link href="/" className="text-blue-600 font-semibold underline hover:text-blue-800">
            ← Main Page
          </Link>
        </div>

        {/* Binder title (List View only) */}
        {viewMode === "list" && (
          <div className="mb-4">
            <h1 className="text-4xl font-bold">
              {isReadOnly ? `${binderOwnerName}'s Binder` : "My Personal Binder"}
            </h1>
            {isReadOnly && (
              <p className="text-sm font-semibold text-amber-600 mt-1">
                🔒 Viewing in Read-Only Mode
              </p>
            )}
          </div>
        )}

        {/* Centered Album View / List View toggle + Collector Cards View toggle below it in List View */}
        <div className="flex flex-col items-center gap-3 mb-6">
          <button
            onClick={() => setViewMode((prev) => (prev === "list" ? "album" : "list"))}
            className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow transition"
          >
            {viewMode === "list" ? "Album View" : "List View"}
          </button>

          {viewMode === "list" && (
            <label className="inline-flex items-center gap-2 px-4 py-1.5 rounded-md bg-white border border-blue-200 shadow-sm cursor-pointer select-none text-sm font-semibold text-blue-900 hover:bg-blue-50 transition">
              <input
                type="checkbox"
                checked={collectorCardsView}
                onChange={(e) => setCollectorCardsView(e.target.checked)}
                className="w-4 h-4 accent-blue-600 cursor-pointer"
              />
              Collector Cards View
            </label>
          )}
        </div>

        {/* ALBUM VIEW */}
        {viewMode === "album" ? (
          <div className="w-full">
            {/* Rarity filter checkboxes above the album */}
            <div className="flex flex-wrap justify-center items-center gap-x-4 gap-y-2 mb-5 bg-white/90 border border-stone-300 rounded-md px-4 py-2.5 shadow-sm">
              <span className="text-sm font-bold text-gray-800 mr-1">Include:</span>
              {RARITY_OPTIONS.map((opt) => (
                <label
                  key={opt.key}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-800 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={includedRarities[opt.key]}
                    onChange={() => toggleRarity(opt.key)}
                    className="w-4 h-4 accent-amber-900 cursor-pointer"
                  />
                  {opt.label}
                </label>
              ))}
            </div>

            {/* Zoomable Album Viewport */}
            <div
              ref={albumViewportRef}
              onMouseDown={handleAlbumMouseDown}
              onMouseMove={handleAlbumMouseMove}
              onMouseUp={handleAlbumMouseUpOrLeave}
              onMouseLeave={handleAlbumMouseUpOrLeave}
              className={`w-full overflow-hidden rounded-sm shadow-xl border-2 border-[#3b2314] bg-[#3b2314] ${
                albumZoom > 1 ? "cursor-grab active:cursor-grabbing" : ""
              }`}
            >
              <div
                style={{
                  transform: `translate(${albumPan.x}px, ${albumPan.y}px) scale(${albumZoom})`,
                  transformOrigin: "center center",
                }}
                className="grid grid-cols-[1fr_14px_1fr] items-stretch will-change-transform"
              >
                {/* Left page: Page 0 (cover) on spread 0, otherwise Back of page `spreadIndex` */}
                {spreadIndex === 0 ? (
                  <AlbumPageView kind="cover" ownedMap={ownedCoinMap} />
                ) : (
                  <AlbumPageView
                    kind="coins"
                    page={albumPages[spreadIndex - 1]}
                    side="back"
                    ownedMap={ownedCoinMap}
                    onCoinClick={handleAlbumCoinClick}
                  />
                )}

                {/* Dark brown strip (spine) between the two pages */}
                <div
                  className="w-full h-full bg-[#3b2314] shadow-inner"
                  style={{
                    background:
                      "linear-gradient(90deg, #2a180d 0%, #4a2c1a 50%, #2a180d 100%)",
                  }}
                />

                {/* Right page: Front of page `spreadIndex + 1`, or blank last page */}
                {spreadIndex < albumPages.length ? (
                  <AlbumPageView
                    kind="coins"
                    page={albumPages[spreadIndex]}
                    side="front"
                    ownedMap={ownedCoinMap}
                    onCoinClick={handleAlbumCoinClick}
                  />
                ) : (
                  <AlbumPageView kind="blank" ownedMap={ownedCoinMap} />
                )}
              </div>
            </div>

            {/* Album navigation: Previous on far left, Next on far right */}
            <div className="flex justify-between items-center mt-6">
              <div>
                {hasPrevSpread && (
                  <button
                    onClick={() => setSpreadIndex((prev) => Math.max(0, prev - 1))}
                    className="px-5 py-2 rounded-md bg-white hover:bg-blue-100 text-blue-700 border border-blue-300 font-semibold shadow-sm transition"
                  >
                    ← Previous Page
                  </button>
                )}
              </div>

              <div>
                {hasNextSpread && (
                  <button
                    onClick={() => setSpreadIndex((prev) => Math.min(maxSpreadIndex, prev + 1))}
                    className="px-5 py-2 rounded-md bg-white hover:bg-blue-100 text-blue-700 border border-blue-300 font-semibold shadow-sm transition"
                  >
                    Next Page →
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* LIST VIEW */
          <>
            {userCoins.length === 0 ? (
              <div className="bg-white p-8 rounded shadow text-center text-gray-500">
                {isReadOnly
                  ? "This collector has no coins in their binder."
                  : "You don't own any coins yet! Head back to the main catalog to add some."}
              </div>
            ) : (
              <>
                {/* Top Pagination */}
                {renderPagination()}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {visibleCoins.map((uc) => {
                    const coin = uc.coins;
                    const hasCustomImage = editStates[uc.id]?.image1 || editStates[uc.id]?.image2;

                    if (!coin) return null;

                    const conditionLabel = CONDITION_MAP[uc.condition] || `Unknown (${uc.condition})`;
                    const damageLabel = decodeDamageSignature(uc.damage);

                    const rarityTier = getRarityTier(coin.rarity);
                    const theme = COLLECTOR_CARD_THEMES[rarityTier];
                    const isDarkCard = collectorCardsView && theme.isDark;

                    const imageContainerClass = collectorCardsView
                      ? "w-full aspect-square rounded border overflow-hidden flex items-center justify-center p-2"
                      : "";
                    const imageClass = collectorCardsView
                      ? "w-full h-full object-contain"
                      : "w-full h-48 object-contain rounded border";

                    return (
                      <div
                        key={uc.id}
                        style={collectorCardsView ? theme.cardStyle : undefined}
                        className={`border p-4 rounded shadow flex flex-col justify-between transition ${
                          collectorCardsView
                            ? isDarkCard
                              ? "text-white"
                              : "text-gray-900"
                            : "bg-white text-black"
                        }`}
                      >
                        <div>
                          <div className="flex justify-between items-start">
                            <h2 className="text-2xl font-bold mb-2">{coin.name}</h2>

                            {!isReadOnly && saveStatus[uc.id] !== "Idle" && (
                              <span
                                className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                  saveStatus[uc.id] === "Saving..."
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-green-100 text-green-800"
                                }`}
                              >
                                {saveStatus[uc.id]}
                              </span>
                            )}
                          </div>

                          <div className="space-y-2 mt-4 mb-4">
                            {hasCustomImage ? (
                              <>
                                {editStates[uc.id]?.image1 && (
                                  <div
                                    className={imageContainerClass}
                                    style={collectorCardsView ? theme.imageBgStyle : undefined}
                                  >
                                    <img
                                      src={editStates[uc.id].image1}
                                      alt="Custom obverse view"
                                      className={`${imageClass} ${!collectorCardsView ? "bg-gray-50" : ""}`}
                                      onError={(e) => {
                                        (e.target as HTMLImageElement).src =
                                          "https://placehold.co/400?text=Invalid+Image+1+URL";
                                      }}
                                    />
                                  </div>
                                )}
                                {editStates[uc.id]?.image2 && (
                                  <div
                                    className={imageContainerClass}
                                    style={collectorCardsView ? theme.imageBgStyle : undefined}
                                  >
                                    <img
                                      src={editStates[uc.id].image2}
                                      alt="Custom reverse view"
                                      className={`${imageClass} ${!collectorCardsView ? "bg-gray-50" : ""}`}
                                      onError={(e) => {
                                        (e.target as HTMLImageElement).src =
                                          "https://placehold.co/400?text=Invalid+Image+2+URL";
                                      }}
                                    />
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                <div
                                  className={imageContainerClass}
                                  style={collectorCardsView ? theme.imageBgStyle : undefined}
                                >
                                  <img
                                    src={coin.obverse_url}
                                    alt={`${coin.name} Default Obverse`}
                                    className={imageClass}
                                  />
                                </div>
                                <div
                                  className={`${imageContainerClass} ${!collectorCardsView ? "mt-2" : ""}`}
                                  style={collectorCardsView ? theme.imageBgStyle : undefined}
                                >
                                  <img
                                    src={coin.reverse_url}
                                    alt={`${coin.name} Default Reverse`}
                                    className={imageClass}
                                  />
                                </div>
                              </>
                            )}
                          </div>

                          <div
                            className={`text-sm space-y-1 ${
                              isDarkCard ? "text-gray-100" : "text-gray-700"
                            }`}
                          >
                            <p><strong>Year:</strong> {coin.year}</p>
                            <p><strong>Denomination:</strong> {coin.denomination}</p>
                            <p><strong>Metal:</strong> {coin.metal}</p>
                            <p>
                              <strong>Grade:</strong>{" "}
                              <span
                                className={`font-semibold ${
                                  isDarkCard ? "text-amber-200" : "text-blue-900"
                                }`}
                              >
                                {conditionLabel}
                              </span>
                            </p>
                            <p>
                              <strong>Damage Details:</strong>{" "}
                              <span
                                className={
                                  damageLabel !== "None"
                                    ? isDarkCard
                                      ? "text-yellow-200 font-semibold"
                                      : "text-red-700 font-semibold"
                                    : isDarkCard
                                      ? "text-gray-200"
                                      : "text-gray-600"
                                }
                              >
                                {damageLabel}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div>
                          {isReadOnly ? (
                            editStates[uc.id]?.notes && (
                              <div className="mt-4 p-2.5 bg-white/90 rounded border text-xs text-gray-800">
                                <strong>Collector Notes:</strong> {editStates[uc.id].notes}
                              </div>
                            )
                          ) : (
                            <div
                              className={`mt-6 pt-4 border-t mb-4 ${
                                isDarkCard ? "border-white/25" : "border-gray-200"
                              }`}
                            >
                              <div className="flex flex-wrap gap-2 items-center justify-between">
                                <div className="flex flex-col">
                                  <span
                                    className={`text-[10px] font-bold mb-0.5 ${
                                      isDarkCard ? "text-gray-100" : "text-gray-600"
                                    }`}
                                  >
                                    IMG 1 URL
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="Link 1"
                                    value={editStates[uc.id]?.image1 || ""}
                                    onChange={(e) => handleInputChange(uc.id, "image1", e.target.value)}
                                    className="border text-xs p-1.5 rounded bg-white text-black w-16 focus:w-48 transition-all duration-300 ease-in-out outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="flex flex-col">
                                  <span
                                    className={`text-[10px] font-bold mb-0.5 ${
                                      isDarkCard ? "text-gray-100" : "text-gray-600"
                                    }`}
                                  >
                                    IMG 2 URL
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="Link 2"
                                    value={editStates[uc.id]?.image2 || ""}
                                    onChange={(e) => handleInputChange(uc.id, "image2", e.target.value)}
                                    className="border text-xs p-1.5 rounded bg-white text-black w-16 focus:w-48 transition-all duration-300 ease-in-out outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="flex flex-col">
                                  <span
                                    className={`text-[10px] font-bold mb-0.5 ${
                                      isDarkCard ? "text-gray-100" : "text-gray-600"
                                    }`}
                                  >
                                    Notes
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="Write..."
                                    value={editStates[uc.id]?.notes || ""}
                                    onChange={(e) => handleInputChange(uc.id, "notes", e.target.value)}
                                    className="border text-xs p-1.5 rounded bg-white text-black w-16 focus:w-48 transition-all duration-300 ease-in-out outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {!isReadOnly && (
                            <button
                              onClick={() => removeCoin(uc.id)}
                              className="w-full bg-red-100 hover:bg-red-200 text-red-700 hover:text-red-800 text-xs font-bold py-2 rounded transition"
                            >
                              Remove from Binder
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Bottom Show More & Pagination */}
                <div className="mt-8 flex flex-col items-center">
                  {hasMore && (
                    <button
                      onClick={handleShowMore}
                      className="px-6 py-2.5 rounded-md bg-white hover:bg-blue-100 text-blue-700 border border-blue-300 font-semibold shadow-sm transition"
                    >
                      Show More
                    </button>
                  )}

                  {renderPagination()}
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* Fullscreen Coin Modal */}
      {fullscreenCoin && (
        <div
          onClick={() => setFullscreenCoin(null)}
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-6"
        >
          <button
            onClick={() => setFullscreenCoin(null)}
            aria-label="Close fullscreen coin view"
            className="fixed top-5 right-5 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white text-2xl font-bold flex items-center justify-center transition"
          >
            ✕
          </button>

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col items-center justify-center max-w-[90vw] max-h-[85vh]"
          >
            {fullscreenCoin.status === "photo" && fullscreenCoin.photoUrl ? (
              <img
                src={fullscreenCoin.photoUrl}
                alt={fullscreenCoin.coinName}
                className="max-w-[85vw] max-h-[75vh] object-contain rounded-full shadow-2xl"
              />
            ) : (
              <div
                className="w-72 h-72 sm:w-96 sm:h-96 rounded-full shadow-2xl border-2 border-white/25"
                style={{
                  backgroundColor:
                    fullscreenCoin.status === "magenta" ? "#ff00ff" : "#000000",
                }}
              />
            )}

            <p className="mt-5 text-white text-xl font-bold text-center">
              {fullscreenCoin.coinName} ({fullscreenCoin.side === "front" ? "Obverse" : "Reverse"})
            </p>
          </div>
        </div>
      )}
    </main>
  );
}

export default function MyCoinsPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center bg-blue-50 text-black">
          <p className="text-xl font-semibold">Loading...</p>
        </main>
      }
    >
      <MyCoinsContent />
    </Suspense>
  );
}