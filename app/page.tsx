"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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

// Define the historical era ranges
const ERA_RANGES = [
  { label: "1828-1831", min: 1828, max: 1831 },
  { label: "1832-1845", min: 1832, max: 1845 },
  { label: "1846-1857", min: 1846, max: 1857 },
  { label: "1868-1884", min: 1868, max: 1884 },
  { label: "1893-1922", min: 1893, max: 1922 },
  { label: "1926-1940", min: 1926, max: 1940 },
  { label: "1954-1965", min: 1954, max: 1965 },
  { label: "1966-1973", min: 1966, max: 1973 },
  { label: "1974-1979", min: 1974, max: 1979 },
  { label: "1980-1989", min: 1980, max: 1989 },
  { label: "1990-2000", min: 1990, max: 2000 },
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
  const [coins, setCoins] = useState<any[]>([]);
  const [isGuest, setIsGuest] = useState(false);
  const [userDisplayName, setUserDisplayName] = useState("");
  const [userScore, setUserScore] = useState(0);
  const [userPerms, setUserPerms] = useState(20);
  const [loading, setLoading] = useState(true);

  // Banner hook
  const { stage: bannerStage, startBanner, cancelBanner } = useCoinAddedBanner();

  // Collector Cards View toggle (off by default)
  const [collectorCardsView, setCollectorCardsView] = useState(false);

  // Era filter state
  const [selectedRange, setSelectedRange] = useState<string>("All");
  const [page, setPage] = useState(1);
  const coinsPerPage = 42;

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

  const filteredCoins = coins.filter((coin) => {
    if (selectedRange === "All") return true;
    const targetRange = ERA_RANGES.find((r) => r.label === selectedRange);
    if (!targetRange) return true;
    return coin.year >= targetRange.min && coin.year <= targetRange.max;
  });

  const totalPages = Math.ceil(filteredCoins.length / coinsPerPage);
  const displayedCoins = filteredCoins.slice(
    (page - 1) * coinsPerPage,
    page * coinsPerPage
  );

  function handleRangeSelect(rangeLabel: string) {
    setSelectedRange(rangeLabel);
    setPage(1);
  }

  async function logout() {
    sessionStorage.removeItem("guestMode");
    await supabase.auth.signOut();
    setUserDisplayName("");
    setIsGuest(false);
    router.push("/login");
  }

  async function getCoins() {
    const { data, error } = await supabase
      .from("coins")
      .select("*")
      .order("year", { ascending: true })
      .order("denomination", { ascending: true })
      .order("coin_id", { ascending: true });

    if (error) {
      console.log(error);
    } else {
      setCoins(data || []);
    }
  }

  async function addToCollection(coin: any) {
    if (isGuest) {
      router.push("/login");
      return;
    }

    // Immediately cancel any currently playing banner sequence
    cancelBanner();

    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    const form = getCoinForm(coin.id);
    const damage = form.detailsGrade
      ? Number(`${form.damaged}${form.bent}${form.cleaned}${form.environmental}${form.holed}`)
      : 0;
    const scoreToAdd = getScoreFromRarity(coin.rarity);

    // Snapshot inventory and catalog totals BEFORE inserting to diff achievement changes
    const [beforeCoins, catalogTotals] = await Promise.all([
      fetchUserOwnedCoins(user.id),
      getCatalogTotals(),
    ]);

    const { error } = await supabase
      .from("user_coins")
      .insert([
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

  useEffect(() => {
    getCoins();

    async function checkUserAndRedirect() {
      const { data: { user } } = await supabase.auth.getUser();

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

  const handleProtectedNav = (e: React.MouseEvent) => {
    if (isGuest) {
      e.preventDefault();
      router.push("/login");
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-blue-50 text-black">
        <p className="text-xl font-semibold">Loading collection data...</p>
      </main>
    );
  }

  const CategoryFilters = () => (
    <div className="flex flex-wrap gap-2 mb-6 p-4 bg-white rounded shadow border">
      <span className="font-bold text-gray-700 self-center mr-2">Filter Eras:</span>
      <button
        onClick={() => handleRangeSelect("All")}
        className={`px-3 py-1.5 rounded text-sm font-semibold transition border ${
          selectedRange === "All"
            ? "bg-blue-600 text-white border-blue-600"
            : "bg-gray-100 hover:bg-gray-200 text-gray-800 border-gray-300"
        }`}
      >
        All Coins ({coins.length})
      </button>
      {ERA_RANGES.map((range) => {
        const count = coins.filter((c) => c.year >= range.min && c.year <= range.max).length;

        return (
          <button
            key={range.label}
            onClick={() => handleRangeSelect(range.label)}
            className={`px-3 py-1.5 rounded text-sm font-semibold transition border ${
              selectedRange === range.label
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-gray-100 hover:bg-gray-200 text-gray-800 border-gray-300"
            }`}
          >
            {range.label} ({count})
          </button>
        );
      })}
    </div>
  );

  return (
    <main className="min-h-screen p-8 bg-blue-50 text-black">
      {/* Coin Added + Achievements Animated Banner */}
      <CoinAddedBanner stage={bannerStage} />

      <div className="flex justify-between items-start mb-6">
        <div>
          <h1 className="text-4xl font-bold mb-2">Greek Coin Collection</h1>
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
        </div>

        <div className="flex flex-wrap gap-4 pt-1 border-t border-gray-100">
          <Link
            href={isGuest ? "/login" : "/recommendations"}
            onClick={handleProtectedNav}
            className="text-green-600 font-semibold underline hover:text-green-800"
          >
            Recommendations ★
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
        </div>

        <Link
          href={isGuest ? "/login" : "/grading"}
          onClick={handleProtectedNav}
          className="text-blue-600 font-semibold underline hover:text-blue-800 w-fit"
        >
          Grading Assistant →
        </Link>
      </div>

      {/* Collector Cards View checkbox */}
      <div className="flex justify-center mb-6">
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

      {/* TOP CATEGORY FILTERS */}
      <CategoryFilters />

      {displayedCoins.length === 0 ? (
        <div className="bg-white p-12 text-center rounded shadow border text-gray-500">
          No coins found in the database for the year range: <strong>{selectedRange}</strong>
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

                {coin.ruling_authority && <p>Ruling Authority: {coin.ruling_authority}</p>}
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
                            updateCoinForm(coin.id, { damaged: Number(e.target.value) })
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
                            updateCoinForm(coin.id, { bent: Number(e.target.value) })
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
                            updateCoinForm(coin.id, { cleaned: Number(e.target.value) })
                          }
                        >
                          <option value={0}>None</option>
                          <option value={1}>Cleaned</option>
                          <option value={2}>Harshly Cleaned</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-semibold">Environmental Damage</label>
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
                            updateCoinForm(coin.id, { holed: Number(e.target.value) })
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

      {/* PAGINATION BUTTONS */}
      {totalPages > 1 && (
        <div className="flex flex-wrap justify-center gap-2 mt-8">
          {Array.from({ length: totalPages }, (_, i) => (
            <button
              key={i + 1}
              onClick={() => setPage(i + 1)}
              className={`px-4 py-2 rounded border ${
                page === i + 1 ? "bg-blue-600 text-white border-blue-600" : "bg-white text-black"
              }`}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}

      {/* BOTTOM CATEGORY FILTERS */}
      <div className="mt-8 border-t pt-8">
        <CategoryFilters />
      </div>
    </main>
  );
}