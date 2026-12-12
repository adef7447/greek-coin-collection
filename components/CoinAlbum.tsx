"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALBUM_BG_URL,
  AlbumCoinSlot,
  AlbumPageData,
  AlbumSortMode,
  BLOCK_TITLE_HEIGHT,
  buildAlbumPages,
  CatalogCoin,
  CIRCULATION_OPTIONS,
  CirculationType,
  COIN_TITLE_HEIGHT,
  DEFAULT_INCLUDED_CIRCULATIONS,
  DEFAULT_INCLUDED_RARITIES,
  fetchAllCatalogCoins,
  getRarityTier,
  OwnedCoinPhotos,
  PAGE_H,
  PAGE_W,
  RARITY_OPTIONS,
  RarityTier,
  TITLE_OFFSET_BELOW_HOLE,
} from "../lib/albumLayout";

export interface CoinAlbumProps {
  /** Pass pre-fetched catalog coins, or omit to let CoinAlbum fetch them automatically */
  catalogCoins?: CatalogCoin[];
  /** Map of coin.id -> user's custom image1/image2 URLs and optional grade score */
  ownedMap?: Map<number, OwnedCoinPhotos>;
  /** Country name displayed on line 1 of Page 0 (default: "Greece") */
  countryName?: string;
  /** Optional custom cover text (supports "\n" for line breaks; overrides countryName + Date/Type Set) */
  coverTitle?: string;
  /** Override background texture URL */
  backgroundUrl?: string;
  /** Show the More Options panel toggle above the album (default: true) */
  showRarityFilter?: boolean;
  /** Show catalog default obverse/reverse images instead of user photos/black/magenta (default: false) */
  useCatalogPhotos?: boolean;
  /** Override initial rarity checkboxes */
  initialIncludedRarities?: Record<RarityTier, boolean>;
  /** Override initial circulation checkboxes */
  initialIncludedCirculations?: Record<CirculationType, boolean>;
  /** Change this value (e.g. targetUserId or countryId) to reset back to Page 0 */
  resetKey?: string | number | null;
}

interface FullscreenCoinState {
  title: string;
  coinName: string;
  side: "front" | "back";
  status: "photo" | "magenta" | "black";
  photoUrl?: string;
}

// Pick the highest-scored owned coin with a photo for a slot (supports multi-coin Type Set holes)
function resolveOwnedForSlot(
  slot: AlbumCoinSlot,
  ownedMap: Map<number, OwnedCoinPhotos>
): { owned?: OwnedCoinPhotos; winningCoinId: number } {
  let bestWithPhoto: { owned: OwnedCoinPhotos; coinId: number; score: number } | null =
    null;
  let bestWithoutPhoto: { owned: OwnedCoinPhotos; coinId: number; score: number } | null =
    null;

  for (const id of slot.coinIds) {
    const owned = ownedMap.get(id);
    if (!owned) continue;

    const score = owned.score ?? 0;
    const hasPhoto = Boolean(owned.image1.trim() || owned.image2.trim());

    if (hasPhoto) {
      if (!bestWithPhoto || score > bestWithPhoto.score) {
        bestWithPhoto = { owned, coinId: id, score };
      }
    } else {
      if (!bestWithoutPhoto || score > bestWithoutPhoto.score) {
        bestWithoutPhoto = { owned, coinId: id, score };
      }
    }
  }

  if (bestWithPhoto) {
    return { owned: bestWithPhoto.owned, winningCoinId: bestWithPhoto.coinId };
  }
  if (bestWithoutPhoto) {
    return {
      owned: bestWithoutPhoto.owned,
      winningCoinId: bestWithoutPhoto.coinId,
    };
  }
  return { owned: undefined, winningCoinId: slot.coinId };
}

function AlbumPageView({
  kind,
  page,
  side,
  ownedMap,
  coverTitle,
  backgroundUrl,
  useCatalogPhotos,
  onCoinClick,
}: {
  kind: "cover" | "blank" | "coins";
  page?: AlbumPageData;
  side?: "front" | "back";
  ownedMap: Map<number, OwnedCoinPhotos>;
  coverTitle: string;
  backgroundUrl: string;
  useCatalogPhotos: boolean;
  onCoinClick?: (coin: FullscreenCoinState) => void;
}) {
  const coverLines = coverTitle.split("\n");
  const coverLineHeight = 14;
  const coverStartY =
    PAGE_H / 2 - ((coverLines.length - 1) * coverLineHeight) / 2;

  return (
    <div className="relative w-full aspect-[183/250] overflow-hidden bg-stone-200 select-none">
      <svg
        viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
        className="w-full h-full block"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Background texture */}
        <image
          href={backgroundUrl}
          x="0"
          y="0"
          width={PAGE_W}
          height={PAGE_H}
          preserveAspectRatio="none"
        />

        {/* Cover page (Page 0) — multi-line centered title */}
        {kind === "cover" && (
          <text
            x={PAGE_W / 2}
            y={coverStartY}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="10"
            fontWeight="700"
            fill="#1f2937"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="0.6"
            paintOrder="stroke"
          >
            {coverLines.map((line, idx) => (
              <tspan
                key={idx}
                x={PAGE_W / 2}
                dy={idx === 0 ? 0 : coverLineHeight}
              >
                {line}
              </tspan>
            ))}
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

            {/* Block titles (Denomination or Year) */}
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

              let status: "photo" | "magenta" | "black";
              let photoUrl = "";
              let displayCoinName = slot.coinName;

              if (useCatalogPhotos) {
                photoUrl = (
                  (side === "back" ? slot.reverseUrl : slot.obverseUrl) || ""
                ).trim();
                status = photoUrl ? "photo" : "magenta";
              } else {
                const { owned, winningCoinId } = resolveOwnedForSlot(
                  slot,
                  ownedMap
                );
                displayCoinName =
                  slot.coinNamesById[winningCoinId] || slot.coinName;
                photoUrl = owned
                  ? (side === "back" ? owned.image2 : owned.image1).trim()
                  : "";
                status = !owned ? "black" : !photoUrl ? "magenta" : "photo";
              }

              const handleSlotClick = () => {
                if (!onCoinClick) return;
                onCoinClick({
                  title: slot.title,
                  coinName: displayCoinName,
                  side,
                  status,
                  photoUrl: status === "photo" ? photoUrl : undefined,
                });
              };

              return (
                <g
                  key={`slot-${side}-${slot.coinId}`}
                  onClick={handleSlotClick}
                  className="cursor-pointer"
                >
                  {status === "black" ? (
                    <circle cx={x} cy={slot.cy} r={r} fill="#000000" />
                  ) : status === "magenta" ? (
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

                  {/* Individual coin title */}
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

const EMPTY_OWNED_MAP = new Map<number, OwnedCoinPhotos>();

export default function CoinAlbum({
  catalogCoins: externalCatalogCoins,
  ownedMap = EMPTY_OWNED_MAP,
  countryName = "Greece",
  coverTitle,
  backgroundUrl = ALBUM_BG_URL,
  showRarityFilter = true,
  useCatalogPhotos = false,
  initialIncludedRarities = DEFAULT_INCLUDED_RARITIES,
  initialIncludedCirculations = DEFAULT_INCLUDED_CIRCULATIONS,
  resetKey,
}: CoinAlbumProps) {
  const [internalCatalog, setInternalCatalog] = useState<CatalogCoin[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(
    externalCatalogCoins === undefined
  );
  const [spreadIndex, setSpreadIndex] = useState(0);

  // More Options panel & filter/sort state
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);
  const [includedRarities, setIncludedRarities] = useState<
    Record<RarityTier, boolean>
  >(initialIncludedRarities);
  const [includedCirculations, setIncludedCirculations] = useState<
    Record<CirculationType, boolean>
  >(initialIncludedCirculations);
  const [startYearInput, setStartYearInput] = useState<string>("");
  const [endYearInput, setEndYearInput] = useState<string>("");
  const [minDenomInput, setMinDenomInput] = useState<string>("");
  const [maxDenomInput, setMaxDenomInput] = useState<string>("");
  const [sortBy, setSortBy] = useState<AlbumSortMode>("denomination");

  const [fullscreenCoin, setFullscreenCoin] =
    useState<FullscreenCoinState | null>(null);

  // Zoom & pan state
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

  // Self-fetch catalog if the parent page did not pass catalogCoins
  useEffect(() => {
    if (externalCatalogCoins !== undefined) {
      setLoadingCatalog(false);
      return;
    }

    let cancelled = false;
    setLoadingCatalog(true);
    fetchAllCatalogCoins().then((coins) => {
      if (!cancelled) {
        setInternalCatalog(coins);
        setLoadingCatalog(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [externalCatalogCoins]);

  // Reset to cover spread when resetKey changes
  useEffect(() => {
    setSpreadIndex(0);
  }, [resetKey]);

  const activeCatalog = externalCatalogCoins ?? internalCatalog;

  // Parse numeric constraints (empty or <= 0 means 0 / unconstrained)
  const startYear = useMemo(() => {
    const n = parseInt(startYearInput, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [startYearInput]);

  const endYear = useMemo(() => {
    const n = parseInt(endYearInput, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [endYearInput]);

  const minDenom = useMemo(() => {
    const n = parseFloat(minDenomInput);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [minDenomInput]);

  const maxDenom = useMemo(() => {
    const n = parseFloat(maxDenomInput);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [maxDenomInput]);

  const filteredCatalogCoins = useMemo(() => {
    return activeCatalog.filter((c) => {
      if (!includedRarities[getRarityTier(c.rarity)]) return false;

      const circ = Number(c.circulation ?? 1) as CirculationType;
      if (circ >= 1 && circ <= 4 && !includedCirculations[circ]) return false;

      const y = Number(c.year);
      if (startYear > 0 && y < startYear) return false;
      if (endYear > 0 && y > endYear) return false;

      const d = Number(c.denomination);
      if (minDenom > 0 && d + 1e-9 < minDenom) return false;
      if (maxDenom > 0 && d - 1e-9 > maxDenom) return false;

      return true;
    });
  }, [
    activeCatalog,
    includedRarities,
    includedCirculations,
    startYear,
    endYear,
    minDenom,
    maxDenom,
  ]);

  const albumPages = useMemo(
    () => buildAlbumPages(filteredCatalogCoins, sortBy),
    [filteredCatalogCoins, sortBy]
  );

  // Clamp spreadIndex if filters reduce page count
  useEffect(() => {
    if (spreadIndex > albumPages.length) {
      setSpreadIndex(albumPages.length);
    }
  }, [albumPages.length, spreadIndex]);

  // Reset zoom & pan when changing spreads
  useEffect(() => {
    setAlbumZoom(1);
    setAlbumPan({ x: 0, y: 0 });
  }, [spreadIndex]);

  // Close fullscreen coin modal on Escape
  useEffect(() => {
    if (!fullscreenCoin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreenCoin(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreenCoin]);

  // Non-passive mouse wheel listener for smooth zoom
  useEffect(() => {
    const el = albumViewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();

      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left - rect.width / 2;
      const cursorY = e.clientY - rect.top - rect.height / 2;

      setAlbumZoom((prevZoom) => {
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        const nextZoom = Math.min(
          5,
          Math.max(1, Number((prevZoom * factor).toFixed(4)))
        );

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
  }, [loadingCatalog]);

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

  const toggleRarity = (tier: RarityTier) => {
    setIncludedRarities((prev) => ({ ...prev, [tier]: !prev[tier] }));
  };

  const toggleCirculation = (circ: CirculationType) => {
    setIncludedCirculations((prev) => ({ ...prev, [circ]: !prev[circ] }));
  };

  if (loadingCatalog) {
    return (
      <div className="bg-white p-10 rounded shadow text-center font-semibold text-gray-600">
        Loading album pages...
      </div>
    );
  }

  const effectiveCoverTitle =
    coverTitle ?? `${countryName}\n${sortBy === "type" ? "Type Set" : "Date Set"}`;

  const maxSpreadIndex = albumPages.length;
  const hasPrevSpread = spreadIndex > 0;
  const hasNextSpread = spreadIndex < maxSpreadIndex;

  return (
    <div className="w-full">
      {/* More Options Toggle & Expandable Panel */}
      {showRarityFilter && (
        <div className="mb-5 flex flex-col items-center">
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-white border border-stone-300 shadow-sm cursor-pointer select-none text-sm font-semibold text-gray-800 hover:bg-stone-50 transition">
            <input
              type="checkbox"
              checked={moreOptionsOpen}
              onChange={(e) => setMoreOptionsOpen(e.target.checked)}
              className="w-4 h-4 accent-amber-900 cursor-pointer"
            />
            More Options
          </label>

          {moreOptionsOpen && (
            <div className="mt-3 w-full bg-white/95 border border-stone-300 rounded-lg shadow-sm overflow-hidden">
              <div className="p-4 space-y-4">
                {/* 1. Rarity checkboxes */}
                <div className="flex flex-wrap justify-center items-center gap-x-4 gap-y-2 pb-3 border-b border-stone-200">
                  <span className="text-sm font-bold text-gray-800 mr-1">
                    Include:
                  </span>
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

                {/* 2. Circulation category checkboxes */}
                <div className="flex flex-wrap justify-center items-center gap-x-5 gap-y-2 pb-3 border-b border-stone-200">
                  <span className="text-sm font-bold text-gray-800 mr-1">
                    Issue Type:
                  </span>
                  {CIRCULATION_OPTIONS.map((opt) => (
                    <label
                      key={opt.key}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-800 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={includedCirculations[opt.key]}
                        onChange={() => toggleCirculation(opt.key)}
                        className="w-4 h-4 accent-amber-900 cursor-pointer"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>

                {/* 3. Year & Denomination Range Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pb-3 border-b border-stone-200">
                  <div className="flex flex-col">
                    <label
                      htmlFor="album-start-year"
                      className="text-xs font-bold text-gray-700 mb-1"
                    >
                      Start Year
                    </label>
                    <input
                      id="album-start-year"
                      type="number"
                      step="1"
                      min="0"
                      placeholder="Any"
                      value={startYearInput}
                      onChange={(e) => setStartYearInput(e.target.value)}
                      className="border border-stone-300 rounded px-2.5 py-1.5 text-sm bg-white text-gray-900 outline-none focus:ring-2 focus:ring-amber-700"
                    />
                  </div>

                  <div className="flex flex-col">
                    <label
                      htmlFor="album-end-year"
                      className="text-xs font-bold text-gray-700 mb-1"
                    >
                      End Year
                    </label>
                    <input
                      id="album-end-year"
                      type="number"
                      step="1"
                      min="0"
                      placeholder="Any"
                      value={endYearInput}
                      onChange={(e) => setEndYearInput(e.target.value)}
                      className="border border-stone-300 rounded px-2.5 py-1.5 text-sm bg-white text-gray-900 outline-none focus:ring-2 focus:ring-amber-700"
                    />
                  </div>

                  <div className="flex flex-col">
                    <label
                      htmlFor="album-min-denom"
                      className="text-xs font-bold text-gray-700 mb-1"
                    >
                      Min Denomination
                    </label>
                    <input
                      id="album-min-denom"
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Any"
                      value={minDenomInput}
                      onChange={(e) => setMinDenomInput(e.target.value)}
                      className="border border-stone-300 rounded px-2.5 py-1.5 text-sm bg-white text-gray-900 outline-none focus:ring-2 focus:ring-amber-700"
                    />
                  </div>

                  <div className="flex flex-col">
                    <label
                      htmlFor="album-max-denom"
                      className="text-xs font-bold text-gray-700 mb-1"
                    >
                      Max Denomination
                    </label>
                    <input
                      id="album-max-denom"
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Any"
                      value={maxDenomInput}
                      onChange={(e) => setMaxDenomInput(e.target.value)}
                      className="border border-stone-300 rounded px-2.5 py-1.5 text-sm bg-white text-gray-900 outline-none focus:ring-2 focus:ring-amber-700"
                    />
                  </div>
                </div>

                {/* 4. Mutually exclusive Sort Mode */}
                <div className="flex flex-wrap justify-center items-center gap-6">
                  <span className="text-sm font-bold text-gray-800">
                    Order By:
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-800 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="album-sort-mode"
                      checked={sortBy === "denomination"}
                      onChange={() => {
                        setSortBy("denomination");
                        setSpreadIndex(0);
                      }}
                      className="w-4 h-4 accent-amber-900 cursor-pointer"
                    />
                    Sort by Denomination
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-800 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="album-sort-mode"
                      checked={sortBy === "date"}
                      onChange={() => {
                        setSortBy("date");
                        setSpreadIndex(0);
                      }}
                      className="w-4 h-4 accent-amber-900 cursor-pointer"
                    />
                    Sort by Date
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-800 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="album-sort-mode"
                      checked={sortBy === "type"}
                      onChange={() => {
                        setSortBy("type");
                        setSpreadIndex(0);
                      }}
                      className="w-4 h-4 accent-amber-900 cursor-pointer"
                    />
                    Type Set
                  </label>
                </div>
              </div>

              {/* Bottom Collapse Arrow */}
              <button
                type="button"
                onClick={() => setMoreOptionsOpen(false)}
                aria-label="Collapse more options"
                className="w-full py-1.5 bg-stone-100 hover:bg-stone-200 border-t border-stone-200 text-stone-700 text-xs font-bold flex items-center justify-center transition"
              >
                ▲
              </button>
            </div>
          )}
        </div>
      )}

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
          {/* Left page */}
          {spreadIndex === 0 ? (
            <AlbumPageView
              kind="cover"
              ownedMap={ownedMap}
              coverTitle={effectiveCoverTitle}
              backgroundUrl={backgroundUrl}
              useCatalogPhotos={useCatalogPhotos}
            />
          ) : (
            <AlbumPageView
              kind="coins"
              page={albumPages[spreadIndex - 1]}
              side="back"
              ownedMap={ownedMap}
              coverTitle={effectiveCoverTitle}
              backgroundUrl={backgroundUrl}
              useCatalogPhotos={useCatalogPhotos}
              onCoinClick={handleAlbumCoinClick}
            />
          )}

          {/* Dark brown spine */}
          <div
            className="w-full h-full bg-[#3b2314] shadow-inner"
            style={{
              background:
                "linear-gradient(90deg, #2a180d 0%, #4a2c1a 50%, #2a180d 100%)",
            }}
          />

          {/* Right page */}
          {spreadIndex < albumPages.length ? (
            <AlbumPageView
              kind="coins"
              page={albumPages[spreadIndex]}
              side="front"
              ownedMap={ownedMap}
              coverTitle={effectiveCoverTitle}
              backgroundUrl={backgroundUrl}
              useCatalogPhotos={useCatalogPhotos}
              onCoinClick={handleAlbumCoinClick}
            />
          ) : (
            <AlbumPageView
              kind="blank"
              ownedMap={ownedMap}
              coverTitle={effectiveCoverTitle}
              backgroundUrl={backgroundUrl}
              useCatalogPhotos={useCatalogPhotos}
            />
          )}
        </div>
      </div>

      {/* Album navigation */}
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
              onClick={() =>
                setSpreadIndex((prev) => Math.min(maxSpreadIndex, prev + 1))
              }
              className="px-5 py-2 rounded-md bg-white hover:bg-blue-100 text-blue-700 border border-blue-300 font-semibold shadow-sm transition"
            >
              Next Page →
            </button>
          )}
        </div>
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
              {fullscreenCoin.coinName} (
              {fullscreenCoin.side === "front" ? "Obverse" : "Reverse"})
            </p>
          </div>
        </div>
      )}
    </div>
  );
}