"use client";

import Link from "next/link";
import { useEffect, useState, useRef, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { checkAchievements } from "../../lib/checkAchievements";
import {
  BEST_OF_SITE_ID,
  getBestOfSiteCollection,
} from "../../lib/bestOfSite";
import {
  CatalogCoin,
  computeUserCoinGradeScore,
  fetchAllCatalogCoins,
  getRarityTier,
  OwnedCoinPhotos,
  RarityTier,
} from "../../lib/albumLayout";
import CoinAlbum from "../../components/CoinAlbum";

const DEFAULT_COUNTRY_ID = 1; // Greece
const PAGE_SIZE_OPTIONS = [1, 3, 9, 15, 30, 60, 120, 240, 360, 480];
const MAX_VISIBLE_PAGES = 21;
const HALF_WINDOW = 10;

interface CountryOption {
  id: number;
  name: string;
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

const CONDITION_MAP: { [key: number]: string } = {
  0: "U (Ungraded)",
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

function getScoreFromRarity(rarity: number) {
  if (rarity >= 70) return 100000;
  if (rarity >= 60) return 5000;
  if (rarity >= 50) return 500;
  if (rarity >= 40) return 100;
  if (rarity >= 30) return 30;
  if (rarity >= 20) return 10;
  if (rarity >= 10) return 3;
  return 1;
}

function MyCoinsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const targetUserId = searchParams.get("userId");

  const [loading, setLoading] = useState(true);
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [selectedCountryId, setSelectedCountryId] =
    useState<number>(DEFAULT_COUNTRY_ID);
  const [userCoins, setUserCoins] = useState<any[]>([]);
  const [catalogCoins, setCatalogCoins] = useState<CatalogCoin[]>([]);
  const [binderOwnerName, setBinderOwnerName] = useState("");
  const [isReadOnly, setIsReadOnly] = useState(false);

  // View mode & List pagination state
  const [viewMode, setViewMode] = useState<"list" | "album">("list");
  const [collectorCardsView, setCollectorCardsView] = useState(false);
  const [itemsPerPage, setItemsPerPage] = useState(15);
  const [startPage, setStartPage] = useState(1);
  const [endPage, setEndPage] = useState(1);

  const [saveStatus, setSaveStatus] = useState<{
    [userCoinId: number]: "Idle" | "Saving..." | "Saved!";
  }>({});

  const [editStates, setEditStates] = useState<{
    [userCoinId: number]: { image1: string; image2: string; notes: string };
  }>({});

  const timeoutRefs = useRef<{ [key: string]: NodeJS.Timeout }>({});

  async function fetchCountries() {
    const { data, error } = await supabase
      .from("countries")
      .select("id, name")
      .gt("id", 0)
      .order("id", { ascending: true });

    if (error) {
      console.error("Error fetching countries:", error);
      return;
    }

    const list = (data || []) as CountryOption[];
    setCountries(list);

    if (list.length > 0 && !list.some((c) => c.id === DEFAULT_COUNTRY_ID)) {
      const greece = list.find((c) => c.name.toLowerCase() === "greece");
      setSelectedCountryId(greece ? greece.id : list[0].id);
    }
  }

  async function fetchMyCollection() {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    // Special virtual binder: Best_of_site (accessible to anyone with perms > 0)
    if (targetUserId === BEST_OF_SITE_ID) {
      const { data: viewerProfile } = await supabase
        .from("profiles")
        .select("perms")
        .eq("id", user.id)
        .single();

      if ((viewerProfile?.perms ?? 0) <= 0) {
        router.push("/leaderboard");
        return;
      }

      setIsReadOnly(true);
      setBinderOwnerName(BEST_OF_SITE_ID);

      const [bestCollection, catalogData] = await Promise.all([
        getBestOfSiteCollection(),
        fetchAllCatalogCoins(),
      ]);

      setCatalogCoins(catalogData);
      const countryByCoinId = new Map(
        catalogData.map((c) => [c.id, c.country_id ?? DEFAULT_COUNTRY_ID])
      );

      const normalizedBest = bestCollection.entries.map((entry) => ({
        id: entry.photo.id,
        condition: entry.evaluation.binderCondition,
        damage: 0,
        gradeScore: entry.evaluation.gradeScore,
        image1: entry.photo.obverse_url || "",
        image2: entry.photo.reverse_url || "",
        notes: `Owner: ${entry.photo.owner} | Grade: ${entry.evaluation.gradeLabel} (Score: ${entry.evaluation.gradeScore})`,
        coins: {
          ...entry.coin,
          country_id: countryByCoinId.get(entry.coin.id) ?? DEFAULT_COUNTRY_ID,
        },
      }));

      normalizedBest.sort((a, b) => {
        if (b.coins.year !== a.coins.year) return b.coins.year - a.coins.year;
        if (a.coins.denomination !== b.coins.denomination) {
          return a.coins.denomination - b.coins.denomination;
        }
        return a.coins.id - b.coins.id;
      });

      setUserCoins(normalizedBest);

      const initialStates: typeof editStates = {};
      const initialStatus: typeof saveStatus = {};
      normalizedBest.forEach((item) => {
        initialStates[item.id] = {
          image1: item.image1,
          image2: item.image2,
          notes: item.notes,
        };
        initialStatus[item.id] = "Idle";
      });
      setEditStates(initialStates);
      setSaveStatus(initialStatus);
      setLoading(false);
      return;
    }

    const activeUserId =
      targetUserId && targetUserId !== user.id ? targetUserId : user.id;
    const readOnlyMode = activeUserId !== user.id;
    setIsReadOnly(readOnlyMode);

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
            rarity,
            country_id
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
        if (coinB.year !== coinA.year) return coinB.year - coinA.year;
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

  const handleInputChange = (
    userCoinId: number,
    field: "image1" | "image2" | "notes",
    value: string
  ) => {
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

    const confirmDelete = confirm(
      "Are you sure you want to remove this coin from your collection?"
    );
    if (!confirmDelete) return;

    const targetItem = userCoins.find((uc) => uc.id === userCoinId);
    const coinRarity = targetItem?.coins?.rarity ?? 0;
    const scoreToDeduct = getScoreFromRarity(coinRarity);

    const {
      data: { user },
    } = await supabase.auth.getUser();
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
    fetchCountries();
  }, []);

  useEffect(() => {
    setStartPage(1);
    setEndPage(1);
    fetchMyCollection();
  }, [router, targetUserId]);

  // Filter both List View and Album View by the selected country
  const selectedCountryName = useMemo(() => {
    const match = countries.find((c) => c.id === selectedCountryId);
    return match ? match.name : "Greece";
  }, [countries, selectedCountryId]);

  const filteredUserCoins = useMemo(() => {
    return userCoins.filter(
      (uc) => Number(uc.coins?.country_id ?? DEFAULT_COUNTRY_ID) === selectedCountryId
    );
  }, [userCoins, selectedCountryId]);

  const filteredCatalogCoins = useMemo(() => {
    return catalogCoins.filter(
      (c) => Number(c.country_id ?? DEFAULT_COUNTRY_ID) === selectedCountryId
    );
  }, [catalogCoins, selectedCountryId]);

  // Reset pagination when country changes
  useEffect(() => {
    setStartPage(1);
    setEndPage(1);
  }, [selectedCountryId]);

  useEffect(() => {
    const maxPages = Math.max(1, Math.ceil(filteredUserCoins.length / itemsPerPage));
    if (startPage > maxPages) setStartPage(maxPages);
    if (endPage > maxPages) setEndPage(maxPages);
  }, [filteredUserCoins.length, itemsPerPage, startPage, endPage]);

  // Map coin.id -> user's live image1/image2 values & grade score for CoinAlbum
  const ownedCoinMap = useMemo(() => {
    const map = new Map<number, OwnedCoinPhotos>();
    filteredUserCoins.forEach((uc) => {
      if (uc.coins?.id == null) return;
      const live = editStates[uc.id];
      const image1 = live?.image1 ?? uc.image1 ?? "";
      const image2 = live?.image2 ?? uc.image2 ?? "";
      const score =
        typeof uc.gradeScore === "number"
          ? uc.gradeScore
          : computeUserCoinGradeScore(uc.condition, uc.damage);

      const existing = map.get(uc.coins.id);
      const candidateHasPhoto = Boolean(image1.trim() || image2.trim());
      const existingHasPhoto = existing
        ? Boolean(existing.image1.trim() || existing.image2.trim())
        : false;

      if (
        !existing ||
        (candidateHasPhoto && !existingHasPhoto) ||
        (candidateHasPhoto === existingHasPhoto && score > (existing.score ?? 0))
      ) {
        map.set(uc.coins.id, { image1, image2, score });
      }
    });
    return map;
  }, [filteredUserCoins, editStates]);

  const totalPages = Math.ceil(filteredUserCoins.length / itemsPerPage);
  const startIndex = (startPage - 1) * itemsPerPage;
  const endIndex = endPage * itemsPerPage;
  const visibleCoins = filteredUserCoins.slice(startIndex, endIndex);
  const hasMore = endIndex < filteredUserCoins.length;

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
        {/* Top utility bar */}
        <div className="flex justify-between items-center mb-4">
          <div>
            {viewMode === "list" && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="coins-per-page"
                  className="text-sm font-semibold text-gray-700"
                >
                  Coins per page:
                </label>
                <select
                  id="coins-per-page"
                  value={itemsPerPage}
                  onChange={(e) =>
                    handleItemsPerPageChange(Number(e.target.value))
                  }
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

          <Link
            href="/"
            className="text-blue-600 font-semibold underline hover:text-blue-800"
          >
            ← Main Page
          </Link>
        </div>

        {/* Binder title (List View only) */}
        {viewMode === "list" && (
          <div className="mb-4">
            <h1 className="text-4xl font-bold">
              {isReadOnly
                ? `${binderOwnerName}'s Binder`
                : "My Personal Binder"}
            </h1>
            {isReadOnly && (
              <p className="text-sm font-semibold text-amber-600 mt-1">
                🔒 Viewing in Read-Only Mode
              </p>
            )}
          </div>
        )}

        {/* View Mode toggle + Country Selector (both List & Album) + Collector Cards View toggle */}
        <div className="flex flex-col items-center gap-3 mb-6">
          <div className="flex flex-wrap justify-center items-center gap-3">
            <button
              onClick={() =>
                setViewMode((prev) => (prev === "list" ? "album" : "list"))
              }
              className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow transition"
            >
              {viewMode === "list" ? "Album View" : "List View"}
            </button>

            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-md bg-white border border-blue-200 shadow-sm">
              <label
                htmlFor="my-coins-country-select"
                className="text-sm font-semibold text-blue-900"
              >
                Country:
              </label>
              <select
                id="my-coins-country-select"
                value={selectedCountryId}
                onChange={(e) => setSelectedCountryId(Number(e.target.value))}
                className="border border-blue-200 rounded px-2.5 py-1 text-sm font-semibold bg-blue-50 text-blue-950 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {countries.length === 0 ? (
                  <option value={DEFAULT_COUNTRY_ID}>Greece</option>
                ) : (
                  countries.map((country) => (
                    <option key={country.id} value={country.id}>
                      {country.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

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
          <CoinAlbum
            catalogCoins={filteredCatalogCoins}
            ownedMap={ownedCoinMap}
            countryName={selectedCountryName}
            resetKey={`${targetUserId ?? "self"}-${selectedCountryId}`}
          />
        ) : (
          /* LIST VIEW */
          <>
            {filteredUserCoins.length === 0 ? (
              <div className="bg-white p-8 rounded shadow text-center text-gray-500">
                {isReadOnly
                  ? `This collector has no coins from ${selectedCountryName} in their binder.`
                  : `You don't own any coins from ${selectedCountryName} yet! Head back to the main catalog to add some.`}
              </div>
            ) : (
              <>
                {renderPagination()}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {visibleCoins.map((uc) => {
                    const coin = uc.coins;
                    const hasCustomImage =
                      editStates[uc.id]?.image1 || editStates[uc.id]?.image2;

                    if (!coin) return null;

                    const conditionLabel =
                      CONDITION_MAP[uc.condition] || `Unknown (${uc.condition})`;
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
                            <h2 className="text-2xl font-bold mb-2">
                              {coin.name}
                            </h2>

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
                                    style={
                                      collectorCardsView
                                        ? theme.imageBgStyle
                                        : undefined
                                    }
                                  >
                                    <img
                                      src={editStates[uc.id].image1}
                                      alt="Custom obverse view"
                                      className={`${imageClass} ${
                                        !collectorCardsView ? "bg-gray-50" : ""
                                      }`}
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
                                    style={
                                      collectorCardsView
                                        ? theme.imageBgStyle
                                        : undefined
                                    }
                                  >
                                    <img
                                      src={editStates[uc.id].image2}
                                      alt="Custom reverse view"
                                      className={`${imageClass} ${
                                        !collectorCardsView ? "bg-gray-50" : ""
                                      }`}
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
                                  style={
                                    collectorCardsView
                                      ? theme.imageBgStyle
                                      : undefined
                                  }
                                >
                                  <img
                                    src={coin.obverse_url}
                                    alt={`${coin.name} Default Obverse`}
                                    className={imageClass}
                                  />
                                </div>
                                <div
                                  className={`${imageContainerClass} ${
                                    !collectorCardsView ? "mt-2" : ""
                                  }`}
                                  style={
                                    collectorCardsView
                                      ? theme.imageBgStyle
                                      : undefined
                                  }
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
                            <p>
                              <strong>Year:</strong> {coin.year}
                            </p>
                            <p>
                              <strong>Denomination:</strong> {coin.denomination}
                            </p>
                            <p>
                              <strong>Metal:</strong> {coin.metal}
                            </p>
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
                                <strong>Collector Notes:</strong>{" "}
                                {editStates[uc.id].notes}
                              </div>
                            )
                          ) : (
                            <div
                              className={`mt-6 pt-4 border-t mb-4 ${
                                isDarkCard
                                  ? "border-white/25"
                                  : "border-gray-200"
                              }`}
                            >
                              <div className="flex flex-wrap gap-2 items-center justify-between">
                                <div className="flex flex-col">
                                  <span
                                    className={`text-[10px] font-bold mb-0.5 ${
                                      isDarkCard
                                        ? "text-gray-100"
                                        : "text-gray-600"
                                    }`}
                                  >
                                    IMG 1 URL
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="Link 1"
                                    value={editStates[uc.id]?.image1 || ""}
                                    onChange={(e) =>
                                      handleInputChange(
                                        uc.id,
                                        "image1",
                                        e.target.value
                                      )
                                    }
                                    className="border text-xs p-1.5 rounded bg-white text-black w-16 focus:w-48 transition-all duration-300 ease-in-out outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="flex flex-col">
                                  <span
                                    className={`text-[10px] font-bold mb-0.5 ${
                                      isDarkCard
                                        ? "text-gray-100"
                                        : "text-gray-600"
                                    }`}
                                  >
                                    IMG 2 URL
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="Link 2"
                                    value={editStates[uc.id]?.image2 || ""}
                                    onChange={(e) =>
                                      handleInputChange(
                                        uc.id,
                                        "image2",
                                        e.target.value
                                      )
                                    }
                                    className="border text-xs p-1.5 rounded bg-white text-black w-16 focus:w-48 transition-all duration-300 ease-in-out outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="flex flex-col">
                                  <span
                                    className={`text-[10px] font-bold mb-0.5 ${
                                      isDarkCard
                                        ? "text-gray-100"
                                        : "text-gray-600"
                                    }`}
                                  >
                                    Notes
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="Write..."
                                    value={editStates[uc.id]?.notes || ""}
                                    onChange={(e) =>
                                      handleInputChange(
                                        uc.id,
                                        "notes",
                                        e.target.value
                                      )
                                    }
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