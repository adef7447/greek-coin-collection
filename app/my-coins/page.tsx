"use client";

import Link from "next/link";
import { useEffect, useState, useRef, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../lib/supabase";

const PAGE_SIZE_OPTIONS = [1, 3, 9, 15, 30, 60, 120, 240, 360, 480];
const MAX_VISIBLE_PAGES = 21;
const HALF_WINDOW = 10;

// Album geometric constants (in mm)
const ALBUM_BG_URL =
  "https://knrzwjzmvrfpuinvjggg.supabase.co/storage/v1/object/public/coin%20photos/image_2026-12-05_004525546.png";
const PAGE_W = 183;
const PAGE_H = 250;
const EDGE_MARGIN = 20;
const USABLE_W = PAGE_W - 2 * EDGE_MARGIN; // 143mm
const USABLE_H = PAGE_H - 2 * EDGE_MARGIN; // 210mm
const MIN_HOLE_GAP = 9;
const TITLE_OFFSET_BELOW_HOLE = 4;
const COIN_TITLE_HEIGHT = 2;
const BLOCK_TITLE_HEIGHT = 5;
const BLOCK_TITLE_CLEARANCE = 10;

const ALLOWED_DENOMINATIONS = [
  0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 40, 50, 100, 250,
  500, 1000, 2500, 5000, 10000, 20000,
];

interface CatalogCoin {
  id: number;
  name: string;
  year: number;
  denomination: number;
  dimensions: number | string | null;
}

interface AlbumCoinSlot {
  coinId: number;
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
      // All gaps (row-to-row and heading-to-row) can be identically equal
      for (let i = 0; i < gapCount; i++) {
        gaps.push(equalGap);
      }
    } else {
      // Tight page with heading(s): lock heading gaps at 10mm and distribute remainder equally across row gaps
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

// Compute the full set of album pages from the universal catalog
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

    // Check if this block can start on the current page (needs title + 2 rows, or 1 if block only has 1 row)
    if (currentElements.length > 0) {
      const requiredRows = Math.min(2, rows.length);
      let neededH =
        BLOCK_TITLE_CLEARANCE + // gap from previous row to new heading
        BLOCK_TITLE_HEIGHT +    // heading height
        BLOCK_TITLE_CLEARANCE + // gap from heading to row 0
        rows[0].maxDiameter;

      if (requiredRows === 2) {
        neededH += MIN_HOLE_GAP + rows[1].maxDiameter;
      }

      if (currentUsedH + neededH > USABLE_H) {
        flushPage();
      }
    }

    // Place heading on the active page
    if (currentElements.length > 0) {
      currentUsedH += BLOCK_TITLE_CLEARANCE;
    }
    currentElements.push(headingEl);
    currentUsedH += BLOCK_TITLE_HEIGHT;

    // Place each row sequentially, starting a new page when full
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
}: {
  kind: "cover" | "blank" | "coins";
  page?: AlbumPageData;
  side?: "front" | "back";
  ownedMap: Map<number, { image1: string; image2: string }>;
}) {
  return (
    <div className="relative w-full aspect-[183/250] rounded-sm overflow-hidden shadow-lg border border-stone-400 bg-stone-200 select-none">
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
        {kind === "coins" && page && (
          <>
            <defs>
              {page.slots.map((slot) => {
                const x = side === "back" ? PAGE_W - slot.cx : slot.cx;
                const r = slot.diameter / 2;
                return (
                  <clipPath key={`clip-${side}-${slot.coinId}`} id={`clip-${side}-${page.pageNumber}-${slot.coinId}`}>
                    <circle cx={x} cy={slot.cy} r={r} />
                  </clipPath>
                );
              })}
            </defs>

            {/* Denomination block titles (5mm height) */}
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
                strokeWidth="0.4"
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

              return (
                <g key={`slot-${side}-${slot.coinId}`}>
                  {!owned ? (
                    // Missing coin: black circle
                    <circle cx={x} cy={slot.cy} r={r} fill="#000000" />
                  ) : !photoUrl ? (
                    // Owned coin without link: magenta circle
                    <circle cx={x} cy={slot.cy} r={r} fill="#ff00ff" />
                  ) : (
                    // Owned coin with photo link scaled to exact diameter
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

                  {/* Individual coin title: 4mm below hole, 2mm font height */}
                  <text
                    x={x}
                    y={slot.cy + r + TITLE_OFFSET_BELOW_HOLE}
                    textAnchor="middle"
                    dominantBaseline="hanging"
                    fontSize={COIN_TITLE_HEIGHT}
                    fontWeight="600"
                    fill="#111827"
                    stroke="rgba(255,255,255,0.7)"
                    strokeWidth="0.25"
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

  // View mode, List pagination, and Album spread state
  const [viewMode, setViewMode] = useState<"list" | "album">("list");
  const [itemsPerPage, setItemsPerPage] = useState(15);
  const [startPage, setStartPage] = useState(1);
  const [endPage, setEndPage] = useState(1);
  const [spreadIndex, setSpreadIndex] = useState(0);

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
        .select("id, name, year, denomination, dimensions")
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

    // 1. Locate coin details to determine its score value before deleting
    const targetItem = userCoins.find((uc) => uc.id === userCoinId);
    const coinRarity = targetItem?.coins?.rarity ?? 0;
    const scoreToDeduct = getScoreFromRarity(coinRarity);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // 2. Delete the user coin entry from the database
    const { error } = await supabase
      .from("user_coins")
      .delete()
      .eq("id", userCoinId);

    if (error) {
      alert("Failed to remove coin: " + error.message);
      return;
    }

    // 3. Deduct score by passing a negative integer to increment_score
    const { error: scoreError } = await supabase.rpc("increment_score", {
      user_id_input: user.id,
      amount: -scoreToDeduct,
    });

    if (scoreError) {
      console.error("Failed to deduct score:", scoreError);
    }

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

  // Keep pagination bounds valid if coins are removed or page size changes
  useEffect(() => {
    const maxPages = Math.max(1, Math.ceil(userCoins.length / itemsPerPage));
    if (startPage > maxPages) setStartPage(maxPages);
    if (endPage > maxPages) setEndPage(maxPages);
  }, [userCoins.length, itemsPerPage, startPage, endPage]);

  // Build album pages once from the universal catalog
  const albumPages = useMemo(() => buildAlbumPages(catalogCoins), [catalogCoins]);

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

  const renderPagination = () => {
    if (totalPages === 0) return null;

    // Window of at most 21 pages, centered on the current page when possible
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

        {/* Centered Album View / List View toggle button */}
        <div className="flex justify-center mb-8">
          <button
            onClick={() => setViewMode((prev) => (prev === "list" ? "album" : "list"))}
            className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow transition"
          >
            {viewMode === "list" ? "Album View" : "List View"}
          </button>
        </div>

        {/* ALBUM VIEW */}
        {viewMode === "album" ? (
          <div className="w-full">
            {/* Two-page spread */}
            <div className="grid grid-cols-2 gap-1 md:gap-2 items-start">
              {/* Left page: Page 0 (cover) on spread 0, otherwise Back of page `spreadIndex` */}
              {spreadIndex === 0 ? (
                <AlbumPageView kind="cover" ownedMap={ownedCoinMap} />
              ) : (
                <AlbumPageView
                  kind="coins"
                  page={albumPages[spreadIndex - 1]}
                  side="back"
                  ownedMap={ownedCoinMap}
                />
              )}

              {/* Right page: Front of page `spreadIndex + 1`, or blank last page */}
              {spreadIndex < albumPages.length ? (
                <AlbumPageView
                  kind="coins"
                  page={albumPages[spreadIndex]}
                  side="front"
                  ownedMap={ownedCoinMap}
                />
              ) : (
                <AlbumPageView kind="blank" ownedMap={ownedCoinMap} />
              )}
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

                    return (
                      <div key={uc.id} className="border p-4 rounded bg-white shadow flex flex-col justify-between">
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
                                  <img
                                    src={editStates[uc.id].image1}
                                    alt="Custom obverse view"
                                    className="w-full h-48 object-contain rounded border bg-gray-50"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src =
                                        "https://placehold.co/400?text=Invalid+Image+1+URL";
                                    }}
                                  />
                                )}
                                {editStates[uc.id]?.image2 && (
                                  <img
                                    src={editStates[uc.id].image2}
                                    alt="Custom reverse view"
                                    className="w-full h-48 object-contain rounded border bg-gray-50"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src =
                                        "https://placehold.co/400?text=Invalid+Image+2+URL";
                                    }}
                                  />
                                )}
                              </>
                            ) : (
                              <>
                                <img
                                  src={coin.obverse_url}
                                  alt={`${coin.name} Default Obverse`}
                                  className="w-full h-48 object-contain rounded border"
                                />
                                <img
                                  src={coin.reverse_url}
                                  alt={`${coin.name} Default Reverse`}
                                  className="w-full h-48 object-contain rounded border mt-2"
                                />
                              </>
                            )}
                          </div>

                          <div className="text-sm space-y-1 text-gray-700">
                            <p><strong>Year:</strong> {coin.year}</p>
                            <p><strong>Denomination:</strong> {coin.denomination}</p>
                            <p><strong>Metal:</strong> {coin.metal}</p>
                            <p>
                              <strong>Grade:</strong>{" "}
                              <span className="font-semibold text-blue-900">{conditionLabel}</span>
                            </p>
                            <p>
                              <strong>Damage Details:</strong>{" "}
                              <span className={damageLabel !== "None" ? "text-red-600 font-semibold" : "text-gray-500"}>
                                {damageLabel}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div>
                          {isReadOnly ? (
                            editStates[uc.id]?.notes && (
                              <div className="mt-4 p-2.5 bg-gray-50 rounded border text-xs text-gray-600">
                                <strong>Collector Notes:</strong> {editStates[uc.id].notes}
                              </div>
                            )
                          ) : (
                            <div className="mt-6 pt-4 border-t border-gray-100 mb-4">
                              <div className="flex flex-wrap gap-2 items-center justify-between">
                                <div className="flex flex-col">
                                  <span className="text-[10px] text-gray-500 font-bold mb-0.5">IMG 1 URL</span>
                                  <input
                                    type="text"
                                    placeholder="Link 1"
                                    value={editStates[uc.id]?.image1 || ""}
                                    onChange={(e) => handleInputChange(uc.id, "image1", e.target.value)}
                                    className="border text-xs p-1.5 rounded bg-gray-50 w-16 focus:w-48 transition-all duration-300 ease-in-out outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="flex flex-col">
                                  <span className="text-[10px] text-gray-500 font-bold mb-0.5">IMG 2 URL</span>
                                  <input
                                    type="text"
                                    placeholder="Link 2"
                                    value={editStates[uc.id]?.image2 || ""}
                                    onChange={(e) => handleInputChange(uc.id, "image2", e.target.value)}
                                    className="border text-xs p-1.5 rounded bg-gray-50 w-16 focus:w-48 transition-all duration-300 ease-in-out outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="flex flex-col">
                                  <span className="text-[10px] text-gray-500 font-bold mb-0.5">Notes</span>
                                  <input
                                    type="text"
                                    placeholder="Write..."
                                    value={editStates[uc.id]?.notes || ""}
                                    onChange={(e) => handleInputChange(uc.id, "notes", e.target.value)}
                                    className="border text-xs p-1.5 rounded bg-gray-50 w-16 focus:w-48 transition-all duration-300 ease-in-out outline-none focus:ring-1 focus:ring-blue-500"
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