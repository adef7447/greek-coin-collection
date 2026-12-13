"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";
import {
  checkAchievements,
  fetchUserOwnedCoins,
  getCatalogTotals,
} from "../lib/checkAchievements";
import { Coin } from "../lib/achievements";
import {
  CoinAddedBanner,
  computeAchievementChanges,
  getRarityLabel,
  useCoinAddedBanner,
} from "../components/CoinAddedBanner";

const DEFAULT_COUNTRY_ID = 1; // Greece
const TARGET_COINS_PER_PAGE = 50;

interface CountryOption {
  id: number;
  name: string;
}

interface CoinPage {
  pageNumber: number;
  label: string;
  coins: any[];
}

type RarityTier =
  | "basic"
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary"
  | "mythic"
  | "unique";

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

// Divide coins into date-boundary pages:
// Sort by year -> denomination -> id, check the 50th remaining coin's year,
// and end the page on the previous existing year.
function buildDatePages(
  coinsList: any[],
  targetSize = TARGET_COINS_PER_PAGE
): CoinPage[] {
  if (coinsList.length === 0) return [];

  const sorted = [...coinsList].sort((a, b) => {
    const yearDiff = Number(a.year) - Number(b.year);
    if (yearDiff !== 0) return yearDiff;
    const denomDiff = Number(a.denomination) - Number(b.denomination);
    if (Math.abs(denomDiff) > 1e-6) return denomDiff;
    return Number(a.id) - Number(b.id);
  });

  const pages: CoinPage[] = [];
  let cursor = 0;

  while (cursor < sorted.length) {
    const remainingCount = sorted.length - cursor;
    let sliceEnd: number;

    if (remainingCount <= targetSize) {
      sliceEnd = sorted.length;
    } else {
      const fiftiethYear = Number(sorted[cursor + targetSize - 1].year);

      let cut = cursor;
      while (cut < sorted.length && Number(sorted[cut].year) < fiftiethYear) {
        cut++;
      }

      // Edge case: 50+ coins all share the exact same year -> keep that year together
      if (cut === cursor) {
        while (cut < sorted.length && Number(sorted[cut].year) === fiftiethYear) {
          cut++;
        }
      }

      sliceEnd = cut;
    }

    const pageCoins = sorted.slice(cursor, sliceEnd);
    const firstYear = pageCoins[0].year;
    const lastYear = pageCoins[pageCoins.length - 1].year;
    const label =
      firstYear === lastYear ? `${firstYear}` : `${firstYear}-${lastYear}`;

    pages.push({
      pageNumber: pages.length + 1,
      label,
      coins: pageCoins,
    });

    cursor = sliceEnd;
  }

  return pages;
}

interface CoinFormState {
  condition: number;
  detailsGrade: boolean;
  damaged: number;
  bent: number;
  cleaned: number;
  environmental: number;
  holed: number;
}

const DEFAULT_COIN_FORM: CoinFormState = {
  condition: 7,
  detailsGrade: false,
  damaged: 0,
  bent: 0,
  cleaned: 0,
  environmental: 0,
  holed: 0,
};

export default function Home() {
  const router = useRouter();
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [selectedCountryId, setSelectedCountryId] =
    useState<number>(DEFAULT_COUNTRY_ID);
  const [coins, setCoins] = useState<any[]>([]);
  const [coinsLoading, setCoinsLoading] = useState(true);
  const [isGuest, setIsGuest] = useState(false);
  const [userDisplayName, setUserDisplayName] = useState("");
  const [userScore, setUserScore] = useState(0);
  const [userPerms, setUserPerms] = useState(20);
  const [loading, setLoading] = useState(true);

  // Banner hook
  const { stage: bannerStage, startBanner, cancelBanner } = useCoinAddedBanner();

  // Collector Cards View toggle (off by default)
  const [collectorCardsView, setCollectorCardsView] = useState(false);

  // Dynamic date-chunked page state
  const [page, setPage] = useState(1);

  // Per-coin form state keyed by coin.id
  const [coinForms, setCoinForms] = useState<Record<number, CoinFormState>>({});

  const getCoinForm = (coinId: number): CoinFormState =>
    coinForms[coinId] || DEFAULT_COIN_FORM;

  const updateCoinForm = (coinId: number, patch: Partial<CoinFormState>) => {
    setCoinForms((prev) => ({
      ...prev,
      [coinId]: {
        ...(prev[coinId] || DEFAULT_COIN_FORM),
        ...patch,
      },
    }));
  };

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

  const coinPages = useMemo(() => buildDatePages(coins), [coins]);
  const currentPageData = coinPages[page - 1] ?? coinPages[0] ?? null;
  const displayedCoins = currentPageData ? currentPageData.coins : [];

  const selectedCountryName = useMemo(() => {
    const match = countries.find((c) => c.id === selectedCountryId);
    return match ? match.name : "Greece";
  }, [countries, selectedCountryId]);

  async function logout() {
    sessionStorage.removeItem("guestMode");
    await supabase.auth.signOut();
    setUserDisplayName("");
    setIsGuest(false);
    router.push("/login");
  }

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

    // Default to Greece (id = 1) if present, otherwise first available country
    if (list.length > 0 && !list.some((c) => c.id === DEFAULT_COUNTRY_ID)) {
      const greece = list.find((c) => c.name.toLowerCase() === "greece");
      setSelectedCountryId(greece ? greece.id : list[0].id);
    }
  }

  async function getCoinsForCountry(countryId: number) {
    setCoinsLoading(true);
    const allCoins: any[] = [];
    const chunkSize = 1000;
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from("coins")
        .select("*")
        .eq("country_id", countryId)
        .order("year", { ascending: true })
        .order("denomination", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + chunkSize - 1);

      if (error) {
        console.log(error);
        break;
      }

      if (!data || data.length === 0) break;

      allCoins.push(...data);
      if (data.length < chunkSize) break;
      from += chunkSize;
    }

    setCoins(allCoins);
    setCoinsLoading(false);
  }

  async function addToCollection(coin: any) {
    if (isGuest) {
      router.push("/login");
      return;
    }

    // Immediately cancel any currently playing banner sequence
    cancelBanner();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    const form = getCoinForm(coin.id);
    const damage = form.detailsGrade
      ? Number(
          `${form.damaged}${form.bent}${form.cleaned}${form.environmental}${form.holed}`
        )
      : 0;
    const scoreToAdd = getScoreFromRarity(coin.rarity);

    // Snapshot inventory and catalog totals BEFORE inserting to diff achievement changes
    const [beforeCoins, catalogTotals] = await Promise.all([
      fetchUserOwnedCoins(user.id),
      getCatalogTotals(),
    ]);

    const { error } = await supabase.from("user_coins").insert([
      {
        user_id: user.id,
        coin_id: coin.id,
        condition: form.condition,
        damage: damage,
      },
    ]);

    if (error) {
      alert(error.message);
      return;
    }

    const { error: scoreError } = await supabase.rpc("increment_score", {
      user_id_input: user.id,
      amount: scoreToAdd,
    });

    if (scoreError) {
      console.log(scoreError);
    }

    await checkAchievements(user.id);

    const { data: updatedProfile } = await supabase
      .from("profiles")
      .select("score")
      .eq("id", user.id)
      .single();

    setUserScore(updatedProfile?.score || 0);

    // Compute completed & progressed achievements and start the banner sequence
    let completed: ReturnType<typeof computeAchievementChanges>["completed"] = [];
    let progressed: ReturnType<typeof computeAchievementChanges>["progressed"] = [];

    if (beforeCoins && catalogTotals) {
      const addedCoin: Coin = {
        id: coin.id,
        year: Number(coin.year),
        rarity: Number(coin.rarity),
        metal: coin.metal || "",
        condition: form.condition,
      };
      const diff = computeAchievementChanges(
        beforeCoins,
        [...beforeCoins, addedCoin],
        catalogTotals
      );
      completed = diff.completed;
      progressed = diff.progressed;
    }

    startBanner({
      rarityLabel: getRarityLabel(coin.rarity),
      coinName: coin.name,
      username: userDisplayName || "Collector",
      completed,
      progressed,
    });
  }

  // Initial auth & countries load
  useEffect(() => {
    fetchCountries();

    async function checkUserAndRedirect() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        const guestFlag = sessionStorage.getItem("guestMode") === "true";
        if (guestFlag) {
          setIsGuest(true);
          setLoading(false);
          return;
        }
        router.push("/login");
        return;
      }

      sessionStorage.removeItem("guestMode");
      setIsGuest(false);
      await checkAchievements(user.id);

      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, score, perms")
        .eq("id", user.id)
        .single();

      setUserDisplayName(profile?.display_name || "");
      setUserScore(profile?.score || 0);
      setUserPerms(profile?.perms ?? 20);
      setLoading(false);
    }

    checkUserAndRedirect();
  }, [router]);

  // Refetch coins and reset to page 1 whenever selected country changes
  useEffect(() => {
    setPage(1);
    getCoinsForCountry(selectedCountryId);
  }, [selectedCountryId]);

  const handleProtectedNav = (e: React.MouseEvent) => {
    if (isGuest) {
      e.preventDefault();
      router.push("/login");
    }
  };

  const handlePageChange = (nextPage: number, scrollTop = false) => {
    setPage(nextPage);
    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-blue-50 text-black">
        <p className="text-xl font-semibold">Loading collection data...</p>
      </main>
    );
  }

  const PageSelector = ({ scrollTop = false }: { scrollTop?: boolean }) => {
    if (coinPages.length === 0) return null;

    return (
      <div className="flex flex-wrap gap-2 mb-6 p-4 bg-white rounded shadow border items-center">
        <span className="font-bold text-gray-700 mr-2">
          Pages ({coins.length} coins):
        </span>
        {coinPages.map((p) => (
          <button
            key={p.pageNumber}
            onClick={() => handlePageChange(p.pageNumber, scrollTop)}
            className={`px-3 py-1.5 rounded text-sm font-semibold transition border ${
              page === p.pageNumber
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-gray-100 hover:bg-gray-200 text-gray-800 border-gray-300"
            }`}
          >
            {p.label} ({p.coins.length})
          </button>
        ))}
      </div>
    );
  };

  return (
    <main className="min-h-screen p-8 bg-blue-50 text-black">
      {/* Coin Added + Achievements Animated Banner */}
      <CoinAddedBanner stage={bannerStage} />

      <div className="flex justify-between items-start mb-6">
        <div>
          <h1 className="text-4xl font-bold mb-2">
            {selectedCountryName} Coin Collection
          </h1>
          {isGuest ? (
            <p className="text-lg text-gray-700">
              Browsing as <span className="font-bold">Guest</span>
            </p>
          ) : (
            <>
              <p className="text-lg text-gray-700">
                Collector: <span className="font-bold">{userDisplayName}</span> | Score:{" "}
                <span className="font-bold">{userScore}</span>
              </p>
              {userPerms >= 500 && (
                <p className="text-sm text-purple-700 font-semibold mt-1">
                  ⭐ Premium Permissions Level: {userPerms}
                </p>
              )}
            </>
          )}
        </div>

        {isGuest ? (
          <button
            className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded shadow font-semibold transition"
            onClick={() => {
              sessionStorage.removeItem("guestMode");
              router.push("/login");
            }}
          >
            Sign In / Register
          </button>
        ) : (
          <button
            className="bg-red-500 hover:bg-red-600 text-white px-5 py-2 rounded shadow font-semibold transition"
            onClick={logout}
          >
            Logout
          </button>
        )}
      </div>

{/* Navigation Matrix Links */}
      <div className="flex flex-col gap-3 mb-6 bg-white p-4 rounded shadow border">
        <div className="flex flex-wrap gap-4">
          <Link
            href={isGuest ? "/login" : "/my-coins"}
            onClick={handleProtectedNav}
            className="text-blue-600 font-semibold underline hover:text-blue-800"
          >
            My Coins
          </Link>
          <Link
            href="/leaderboard"
            className="text-blue-600 font-semibold underline hover:text-blue-800"
          >
            Leaderboard
          </Link>
          <Link
            href={isGuest ? "/login" : "/achievements"}
            onClick={handleProtectedNav}
            className="text-blue-600 font-semibold underline hover:text-blue-800"
          >
            Achievements
          </Link>
          <Link
            href={isGuest ? "/login" : "/profile"}
            onClick={handleProtectedNav}
            className="text-blue-600 font-semibold underline hover:text-blue-800"
          >
            Profile
          </Link>
        </div>

        <div className="flex flex-wrap gap-4 pt-1 border-t border-gray-100">
          <Link
            href={isGuest ? "/login" : "/recommendations"}
            onClick={handleProtectedNav}
            className="text-blue-600 font-semibold underline hover:text-blue-800"
          >
            Recommendations
          </Link>
          <Link
            href="/info"
            className="text-blue-600 font-semibold underline hover:text-blue-800"
          >
            Info Page
          </Link>
          <Link
            href={isGuest ? "/login" : "/buy-sell"}
            onClick={handleProtectedNav}
            className="text-blue-600 font-semibold underline hover:text-blue-800"
          >
            Buy/Sell
          </Link>
          <Link
            href={isGuest ? "/login" : "/grading"}
            onClick={handleProtectedNav}
            className="text-blue-600 font-semibold underline hover:text-blue-800"
          >
            Grading Assistant
          </Link>
         {!isGuest && userPerms >= 20 && (
          <Link
             href="/submissions"
             className="text-blue-600 font-semibold underline hover:text-blue-800"
           >
             Submissions
          </Link>
         )}
        </div>
      </div>

      {/* Country Selector & Collector Cards View Toggle */}
      <div className="flex flex-wrap justify-center items-center gap-4 mb-6">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-white border border-blue-200 shadow-sm">
          <label
            htmlFor="country-select"
            className="text-sm font-semibold text-blue-900"
          >
            Country:
          </label>
          <select
            id="country-select"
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

        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-white border border-blue-200 shadow-sm cursor-pointer select-none text-sm font-semibold text-blue-900 hover:bg-blue-50 transition">
          <input
            type="checkbox"
            checked={collectorCardsView}
            onChange={(e) => setCollectorCardsView(e.target.checked)}
            className="w-4 h-4 accent-blue-600 cursor-pointer"
          />
          Collector Cards View
        </label>
      </div>

      {/* TOP DYNAMIC DATE-BOUNDARY PAGE SELECTOR */}
      <PageSelector />

      {coinsLoading ? (
        <div className="bg-white p-12 text-center rounded shadow border text-gray-600 font-semibold">
          Loading {selectedCountryName} coins...
        </div>
      ) : displayedCoins.length === 0 ? (
        <div className="bg-white p-12 text-center rounded shadow border text-gray-500">
          No coins found in the database for <strong>{selectedCountryName}</strong>.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedCoins.map((coin) => {
            const form = getCoinForm(coin.id);
            const rarityTier = getRarityTier(coin.rarity);
            const theme = COLLECTOR_CARD_THEMES[rarityTier];
            const isDarkCard = collectorCardsView && theme.isDark;

            const imageContainerClass = collectorCardsView
              ? "w-full aspect-square rounded border overflow-hidden flex items-center justify-center p-2"
              : "";
            const imageClass = collectorCardsView
              ? "w-full h-full object-contain"
              : "w-full h-48 object-contain";

            return (
              <div
                key={coin.id}
                style={collectorCardsView ? theme.cardStyle : undefined}
                className={`border p-4 rounded shadow transition ${
                  collectorCardsView
                    ? isDarkCard
                      ? "text-white"
                      : "text-gray-900"
                    : "bg-white text-black"
                }`}
              >
                <h2 className="text-2xl font-bold">{coin.name}</h2>

                <div className="space-y-2 mt-4">
                  <div
                    className={imageContainerClass}
                    style={collectorCardsView ? theme.imageBgStyle : undefined}
                  >
                    <img
                      src={coin.obverse_url}
                      alt={coin.name}
                      className={imageClass}
                    />
                  </div>

                  <div
                    className={imageContainerClass}
                    style={collectorCardsView ? theme.imageBgStyle : undefined}
                  >
                    <img
                      src={coin.reverse_url}
                      alt={coin.name}
                      className={imageClass}
                    />
                  </div>
                </div>

                <p className="mt-2">Year: {coin.year}</p>
                <p>Denomination: {coin.denomination}</p>
                <p>Metal: {coin.metal}</p>

                {coin.ruling_authority && (
                  <p>Ruling Authority: {coin.ruling_authority}</p>
                )}
                {coin.fineness > 0 && <p>Fineness: {coin.fineness}</p>}
                <p>Mintage: {coin.mintage}</p>

                <p>
                  Rarity:
                  <span
                    className={
                      isDarkCard
                        ? "font-bold ml-2 text-white underline"
                        : coin.rarity >= 70
                        ? "text-transparent bg-clip-text bg-gradient-to-r from-red-500 via-yellow-500 to-blue-500 font-bold ml-2"
                        : coin.rarity >= 60
                        ? "text-red-600 font-bold ml-2"
                        : coin.rarity >= 50
                        ? "text-purple-600 font-bold ml-2"
                        : coin.rarity >= 40
                        ? "text-blue-900 font-bold ml-2"
                        : coin.rarity >= 30
                        ? "text-yellow-600 font-bold ml-2"
                        : coin.rarity >= 20
                        ? "text-green-700 font-bold ml-2"
                        : coin.rarity >= 10
                        ? "text-blue-700 font-bold ml-2"
                        : "text-gray-600 font-bold ml-2"
                    }
                  >
                    {getRarityLabel(coin.rarity)}
                  </span>
                </p>

                {/* Per-coin Condition selector */}
                <div className="mt-4">
                  <label className="block font-bold mb-1">Condition</label>
                  <select
                    className="border p-2 w-full bg-white text-black rounded"
                    value={form.condition}
                    onChange={(e) =>
                      updateCoinForm(coin.id, { condition: Number(e.target.value) })
                    }
                  >
                    <option value={1}>P</option>
                    <option value={2}>FR</option>
                    <option value={3}>AG</option>
                    <option value={4}>G</option>
                    <option value={5}>VG</option>
                    <option value={6}>F</option>
                    <option value={7}>VF</option>
                    <option value={8}>XF</option>
                    <option value={9}>AU</option>
                    <option value={10}>LU</option>
                    <option value={11}>MU</option>
                    <option value={12}>BU</option>
                    <option value={13}>HU</option>
                  </select>
                </div>

                {/* Details Grade toggle & conditional Damage options */}
                <div className="mt-3">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.detailsGrade}
                      onChange={(e) =>
                        updateCoinForm(coin.id, { detailsGrade: e.target.checked })
                      }
                      className="w-4 h-4 accent-blue-600 cursor-pointer"
                    />
                    Details Grade
                  </label>

                  {form.detailsGrade && (
                    <div className="mt-3 space-y-2 p-2.5 rounded bg-white/90 text-black border border-gray-200">
                      <div>
                        <label className="block text-sm font-semibold">Damaged</label>
                        <select
                          className="border p-1 w-full bg-white text-black rounded"
                          value={form.damaged}
                          onChange={(e) =>
                            updateCoinForm(coin.id, {
                              damaged: Number(e.target.value),
                            })
                          }
                        >
                          <option value={0}>None</option>
                          <option value={1}>Damaged</option>
                          <option value={2}>Heavy Damage</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-semibold">Bent</label>
                        <select
                          className="border p-1 w-full bg-white text-black rounded"
                          value={form.bent}
                          onChange={(e) =>
                            updateCoinForm(coin.id, {
                              bent: Number(e.target.value),
                            })
                          }
                        >
                          <option value={0}>None</option>
                          <option value={1}>Bent</option>
                          <option value={2}>Heavily Bent</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-semibold">Cleaned</label>
                        <select
                          className="border p-1 w-full bg-white text-black rounded"
                          value={form.cleaned}
                          onChange={(e) =>
                            updateCoinForm(coin.id, {
                              cleaned: Number(e.target.value),
                            })
                          }
                        >
                          <option value={0}>None</option>
                          <option value={1}>Cleaned</option>
                          <option value={2}>Harshly Cleaned</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-semibold">
                          Environmental Damage
                        </label>
                        <select
                          className="border p-1 w-full bg-white text-black rounded"
                          value={form.environmental}
                          onChange={(e) =>
                            updateCoinForm(coin.id, {
                              environmental: Number(e.target.value),
                            })
                          }
                        >
                          <option value={0}>None</option>
                          <option value={1}>Environmental Damage</option>
                          <option value={2}>Heavy Environmental Damage</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-semibold">Holed</label>
                        <select
                          className="border p-1 w-full bg-white text-black rounded"
                          value={form.holed}
                          onChange={(e) =>
                            updateCoinForm(coin.id, {
                              holed: Number(e.target.value),
                            })
                          }
                        >
                          <option value={0}>None</option>
                          <option value={1}>Holed</option>
                          <option value={2}>Heavily Holed</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 mt-4 rounded w-full font-semibold transition shadow-sm"
                  onClick={() => addToCollection(coin)}
                >
                  I Own This
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* BOTTOM DYNAMIC DATE-BOUNDARY PAGE SELECTOR */}
      <div className="mt-8 border-t pt-8">
        <PageSelector scrollTop />
      </div>
    </main>
  );
}