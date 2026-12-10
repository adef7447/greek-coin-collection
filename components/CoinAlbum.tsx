"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALBUM_BG_URL,
  AlbumPageData,
  BLOCK_TITLE_HEIGHT,
  buildAlbumPages,
  CatalogCoin,
  COIN_TITLE_HEIGHT,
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
  /** Map of coin.id -> user's custom image1/image2 URLs */
  ownedMap?: Map<number, OwnedCoinPhotos>;
  /** Cover text on Page 0 (default: "Greek Coin Date Set") */
  coverTitle?: string;
  /** Override background texture URL */
  backgroundUrl?: string;
  /** Show rarity filter checkboxes above the album (default: true) */
  showRarityFilter?: boolean;
  /** Show catalog default obverse/reverse images instead of user photos/black/magenta (default: false) */
  useCatalogPhotos?: boolean;
  /** Override initial rarity checkboxes */
  initialIncludedRarities?: Record<RarityTier, boolean>;
  /** Change this value (e.g. targetUserId) to reset back to Page 0 */
  resetKey?: string | number | null;
}

interface FullscreenCoinState {
  title: string;
  coinName: string;
  side: "front" | "back";
  status: "photo" | "magenta" | "black";
  photoUrl?: string;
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
            {coverTitle}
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

            {/* Denomination block titles */}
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

              if (useCatalogPhotos) {
                photoUrl = (
                  (side === "back" ? slot.reverseUrl : slot.obverseUrl) || ""
                ).trim();
                status = photoUrl ? "photo" : "magenta";
              } else {
                const owned = ownedMap.get(slot.coinId);
                photoUrl = owned
                  ? (side === "back" ? owned.image2 : owned.image1).trim()
                  : "";
                status = !owned ? "black" : !photoUrl ? "magenta" : "photo";
              }

              const handleSlotClick = () => {
                if (!onCoinClick) return;
                onCoinClick({
                  title: slot.title,
                  coinName: slot.coinName,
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
  coverTitle = "Greek Coin Date Set",
  backgroundUrl = ALBUM_BG_URL,
  showRarityFilter = true,
  useCatalogPhotos = false,
  initialIncludedRarities = DEFAULT_INCLUDED_RARITIES,
  resetKey,
}: CoinAlbumProps) {
  const [internalCatalog, setInternalCatalog] = useState<CatalogCoin[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(
    externalCatalogCoins === undefined
  );
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [includedRarities, setIncludedRarities] = useState<
    Record<RarityTier, boolean>
  >(initialIncludedRarities);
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

  const filteredCatalogCoins = useMemo(() => {
    return activeCatalog.filter((c) => includedRarities[getRarityTier(c.rarity)]);
  }, [activeCatalog, includedRarities]);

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

  if (loadingCatalog) {
    return (
      <div className="bg-white p-10 rounded shadow text-center font-semibold text-gray-600">
        Loading album pages...
      </div>
    );
  }

  const maxSpreadIndex = albumPages.length;
  const hasPrevSpread = spreadIndex > 0;
  const hasNextSpread = spreadIndex < maxSpreadIndex;

  return (
    <div className="w-full">
      {/* Rarity filter checkboxes above the album */}
      {showRarityFilter && (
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
              coverTitle={coverTitle}
              backgroundUrl={backgroundUrl}
              useCatalogPhotos={useCatalogPhotos}
            />
          ) : (
            <AlbumPageView
              kind="coins"
              page={albumPages[spreadIndex - 1]}
              side="back"
              ownedMap={ownedMap}
              coverTitle={coverTitle}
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
              coverTitle={coverTitle}
              backgroundUrl={backgroundUrl}
              useCatalogPhotos={useCatalogPhotos}
              onCoinClick={handleAlbumCoinClick}
            />
          ) : (
            <AlbumPageView
              kind="blank"
              ownedMap={ownedMap}
              coverTitle={coverTitle}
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