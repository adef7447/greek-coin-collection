"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";

const DEFAULT_COUNTRY_ID = 1; // Greece

type SubpageTab = "photo" | "coin" | "check";

interface CountryOption {
  id: number;
  name: string;
}

interface PhotoSubmissionInputs {
  obverse_url: string;
  reverse_url: string;
}

interface TypeCandidate {
  key: string;
  source: "coins" | "submissions";
  relationLabel: string;
  record: any;
}

type SelectedTypeChoice =
  | { mode: "existing"; key: string; typeValue: number; label: string }
  | { mode: "new"; typeValue: number };

const RARITY_CHOICES = [
  { label: "Basic", value: 0 },
  { label: "Common", value: 10 },
  { label: "Uncommon", value: 20 },
  { label: "Rare", value: 30 },
  { label: "Epic", value: 40 },
  { label: "Legendary", value: 50 },
  { label: "Mythic", value: 60 },
  { label: "Unique", value: 70 },
];

const CIRCULATION_CHOICES = [
  { label: "Standard Circulation", value: 1 },
  { label: "Circulating Commemorative", value: 2 },
  { label: "Non-Circulation", value: 3 },
  { label: "Pattern", value: 4 },
];

// Pick closest <= year and closest >= year from a list without returning the same record twice
function pickClosestNeighbors(rows: any[], targetYear: number): {
  lowerOrEqual: any | null;
  higherOrEqual: any | null;
} {
  if (rows.length === 0) {
    return { lowerOrEqual: null, higherOrEqual: null };
  }

  // Closest year <= targetYear (highest year <= targetYear, tie-break by id asc)
  const lowerPool = rows
    .filter((r) => Number(r.year) <= targetYear)
    .sort((a, b) => {
      const yDiff = Number(b.year) - Number(a.year);
      if (yDiff !== 0) return yDiff;
      return Number(a.id) - Number(b.id);
    });

  const lowerOrEqual = lowerPool.length > 0 ? lowerPool[0] : null;

  // Closest year >= targetYear (lowest year >= targetYear, excluding lowerOrEqual)
  const higherPool = rows
    .filter(
      (r) =>
        Number(r.year) >= targetYear &&
        (!lowerOrEqual || Number(r.id) !== Number(lowerOrEqual.id))
    )
    .sort((a, b) => {
      const yDiff = Number(a.year) - Number(b.year);
      if (yDiff !== 0) return yDiff;
      return Number(a.id) - Number(b.id);
    });

  const higherOrEqual = higherPool.length > 0 ? higherPool[0] : null;

  return { lowerOrEqual, higherOrEqual };
}

export default function SubmissionsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [userPerms, setUserPerms] = useState<number>(0);
  const [username, setUsername] = useState<string>("");

  // Active subpage tab
  const [activeTab, setActiveTab] = useState<SubpageTab>("photo");

  // Country dropdown options
  const [countries, setCountries] = useState<CountryOption[]>([]);

  // ============================================================
  // SUBPAGE 1: Submit Missing Official Photo
  // ============================================================
  const [nameInput, setNameInput] = useState("");
  const [denominationInput, setDenominationInput] = useState("");
  const [yearInput, setYearInput] = useState("");
  const [selectedCountryId, setSelectedCountryId] =
    useState<number>(DEFAULT_COUNTRY_ID);

  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [matchedCoins, setMatchedCoins] = useState<any[]>([]);

  const [photoInputs, setPhotoInputs] = useState<
    Record<number, PhotoSubmissionInputs>
  >({});
  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [submittedIds, setSubmittedIds] = useState<Record<number, boolean>>({});

  // ============================================================
  // SUBPAGE 2: Submit Missing Coin
  // ============================================================
  const [coinCountryId, setCoinCountryId] =
    useState<number>(DEFAULT_COUNTRY_ID);
  const [coinName, setCoinName] = useState("");
  const [nameLocked, setNameLocked] = useState(false);
  const [checkingName, setCheckingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [coinDenomination, setCoinDenomination] = useState("");
  const [coinYear, setCoinYear] = useState("");
  const [coinMetal, setCoinMetal] = useState("");
  const [coinWeight, setCoinWeight] = useState("");
  const [coinFineness, setCoinFineness] = useState("0");
  const [coinDiameter, setCoinDiameter] = useState("");
  const [coinCirculationBase, setCoinCirculationBase] = useState<number>(1);
  const [coinIsVariety, setCoinIsVariety] = useState(false);
  const [coinRulingAuthority, setCoinRulingAuthority] = useState("");
  const [coinMintage, setCoinMintage] = useState("");
  const [coinRarity, setCoinRarity] = useState<number>(0);
  const [coinObverseUrl, setCoinObverseUrl] = useState("");
  const [coinReverseUrl, setCoinReverseUrl] = useState("");

  // Find Type state
  const [findingType, setFindingType] = useState(false);
  const [typeSearchDone, setTypeSearchDone] = useState(false);
  const [typeSearchError, setTypeSearchError] = useState<string | null>(null);
  const [typeCandidates, setTypeCandidates] = useState<TypeCandidate[]>([]);
  const [nextNewTypeNumber, setNextNewTypeNumber] = useState<number>(1);
  const [selectedTypeChoice, setSelectedTypeChoice] =
    useState<SelectedTypeChoice | null>(null);

  const [submittingNewCoin, setSubmittingNewCoin] = useState(false);
  const [newCoinSuccessMsg, setNewCoinSuccessMsg] = useState<string | null>(
    null
  );

  useEffect(() => {
    async function init() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/");
        return;
      }

      const [profileRes, countriesRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("display_name, perms")
          .eq("id", user.id)
          .single(),
        supabase
          .from("countries")
          .select("id, name")
          .gt("id", 0)
          .order("id", { ascending: true }),
      ]);

      const perms = Number(profileRes.data?.perms ?? 0);
      if (perms < 20) {
        router.replace("/");
        return;
      }

      setUserPerms(perms);
      setUsername(profileRes.data?.display_name || "Collector");

      const countryList = (countriesRes.data || []) as CountryOption[];
      setCountries(countryList);
      if (
        countryList.length > 0 &&
        !countryList.some((c) => c.id === DEFAULT_COUNTRY_ID)
      ) {
        setSelectedCountryId(countryList[0].id);
        setCoinCountryId(countryList[0].id);
      }

      setLoading(false);
    }

    init();
  }, [router]);

  // Reset Find Type results if Country, Denomination, or Year changes
  const invalidateTypeSelection = () => {
    setTypeSearchDone(false);
    setTypeSearchError(null);
    setTypeCandidates([]);
    setSelectedTypeChoice(null);
  };

  // ============================================================
  // SUBPAGE 1 HANDLERS
  // ============================================================
  const updatePhotoInput = (
    coinId: number,
    field: keyof PhotoSubmissionInputs,
    value: string
  ) => {
    setPhotoInputs((prev) => ({
      ...prev,
      [coinId]: {
        obverse_url: prev[coinId]?.obverse_url ?? "",
        reverse_url: prev[coinId]?.reverse_url ?? "",
        [field]: value,
      },
    }));
  };

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();

    const trimmedName = nameInput.trim();
    const trimmedDenom = denominationInput.trim();
    const trimmedYear = yearInput.trim();
    const hasAnyText = Boolean(trimmedName || trimmedDenom || trimmedYear);

    if (selectedCountryId === DEFAULT_COUNTRY_ID && !hasAnyText) {
      setMatchedCoins([]);
      setSearchMessage(
        "Please enter a name, denomination, or year (or choose another country) to search."
      );
      return;
    }

    let parsedDenom: number | null = null;
    if (trimmedDenom) {
      parsedDenom = Number(trimmedDenom);
      if (!Number.isFinite(parsedDenom)) {
        setMatchedCoins([]);
        setSearchMessage("No matches found, check your data again.");
        return;
      }
    }

    let parsedYear: number | null = null;
    if (trimmedYear) {
      parsedYear = parseInt(trimmedYear, 10);
      if (!Number.isFinite(parsedYear) || String(parsedYear) !== trimmedYear) {
        setMatchedCoins([]);
        setSearchMessage("No matches found, check your data again.");
        return;
      }
    }

    setSearching(true);
    setSearchMessage(null);
    setMatchedCoins([]);

    let query = supabase
      .from("coins")
      .select("*")
      .eq("country_id", selectedCountryId)
      .or(
        "obverse_url.is.null,obverse_url.eq.,reverse_url.is.null,reverse_url.eq."
      )
      .order("year", { ascending: true })
      .order("denomination", { ascending: true })
      .order("id", { ascending: true })
      .limit(4);

    if (trimmedName) {
      const escapedName = trimmedName.replace(/[\\%_]/g, "\\$&");
      query = query.ilike("name", escapedName);
    }

    if (parsedDenom !== null) {
      query = query.eq("denomination", parsedDenom);
    }

    if (parsedYear !== null) {
      query = query.eq("year", parsedYear);
    }

    const { data, error } = await query;
    setSearching(false);

    if (error) {
      console.error("Error searching coins:", error.message);
      setSearchMessage(`Search failed: ${error.message}`);
      return;
    }

    const results = data || [];
    if (results.length > 3) {
      setMatchedCoins([]);
      setSearchMessage("Too many matches, narrow down your search.");
    } else if (results.length === 0) {
      setMatchedCoins([]);
      setSearchMessage("No matches found, check your data again.");
    } else {
      setMatchedCoins(results);
      setSearchMessage(null);

      const initialInputs: Record<number, PhotoSubmissionInputs> = {};
      results.forEach((c) => {
        initialInputs[c.id] = { obverse_url: "", reverse_url: "" };
      });
      setPhotoInputs(initialInputs);
      setSubmittedIds({});
    }
  }

  async function handleSubmitPhoto(coin: any) {
    const missingObverse = !coin.obverse_url || !String(coin.obverse_url).trim();
    const missingReverse = !coin.reverse_url || !String(coin.reverse_url).trim();

    const inputs = photoInputs[coin.id] || { obverse_url: "", reverse_url: "" };
    const newObverse = missingObverse ? inputs.obverse_url.trim() : "";
    const newReverse = missingReverse ? inputs.reverse_url.trim() : "";

    if (!newObverse && !newReverse) {
      alert("Please paste at least one missing photo URL before submitting.");
      return;
    }

    setSubmittingId(coin.id);

    const { error } = await supabase.from("submissions").insert([
      {
        username,
        coin_id: coin.id,
        obverse_url: newObverse || null,
        reverse_url: newReverse || null,
        photo: true,
      },
    ]);

    setSubmittingId(null);

    if (error) {
      alert(`Error submitting photo: ${error.message}`);
      console.error(error);
    } else {
      setSubmittedIds((prev) => ({ ...prev, [coin.id]: true }));
    }
  }

  // ============================================================
  // SUBPAGE 2 HANDLERS (Submit Missing Coin)
  // ============================================================
  async function handlePickName() {
    const trimmed = coinName.trim();
    setNameError(null);
    setNewCoinSuccessMsg(null);

    if (!trimmed) {
      setNameError("Please enter a coin name first.");
      return;
    }

    setCheckingName(true);
    const escaped = trimmed.replace(/[\\%_]/g, "\\$&");

    const [coinsCheck, subsCheck] = await Promise.all([
      supabase
        .from("coins")
        .select("id")
        .eq("country_id", coinCountryId)
        .ilike("name", escaped)
        .limit(1),
      supabase
        .from("submissions")
        .select("id")
        .eq("country_id", coinCountryId)
        .eq("photo", false)
        .ilike("name", escaped)
        .limit(1),
    ]);

    setCheckingName(false);

    if (coinsCheck.error || subsCheck.error) {
      setNameError(
        `Error checking name: ${coinsCheck.error?.message || subsCheck.error?.message}`
      );
      return;
    }

    if (
      (coinsCheck.data && coinsCheck.data.length > 0) ||
      (subsCheck.data && subsCheck.data.length > 0)
    ) {
      setNameError("This name coin already exists.");
      setNameLocked(false);
      return;
    }

    setCoinName(trimmed);
    setNameLocked(true);
  }

  function handleChangeName() {
    setNameLocked(false);
    setNameError(null);
    setNewCoinSuccessMsg(null);
  }

  async function handleFindType() {
    setTypeSearchError(null);
    setNewCoinSuccessMsg(null);
    setSelectedTypeChoice(null);

    const parsedDenom = Number(coinDenomination.trim());
    const parsedYear = parseInt(coinYear.trim(), 10);

    if (!coinDenomination.trim() || !Number.isFinite(parsedDenom)) {
      setTypeSearchError(
        "Please enter a valid Denomination before searching for type."
      );
      return;
    }

    if (
      !coinYear.trim() ||
      !Number.isFinite(parsedYear) ||
      String(parsedYear) !== coinYear.trim()
    ) {
      setTypeSearchError("Please enter a valid Year before searching for type.");
      return;
    }

    setFindingType(true);

    const [coinsRes, subsRes] = await Promise.all([
      supabase
        .from("coins")
        .select(
          'id, name, year, denomination, metal, "ruling authority", type, obverse_url, reverse_url'
        )
        .eq("country_id", coinCountryId)
        .eq("denomination", parsedDenom),
      supabase
        .from("submissions")
        .select(
          'id, name, year, denomination, metal, "ruling authority", type, obverse_url, reverse_url'
        )
        .eq("country_id", coinCountryId)
        .eq("denomination", parsedDenom)
        .eq("photo", false),
    ]);

    setFindingType(false);

    if (coinsRes.error || subsRes.error) {
      setTypeSearchError(
        `Error finding types: ${coinsRes.error?.message || subsRes.error?.message}`
      );
      return;
    }

    const coinRows = coinsRes.data || [];
    const subRows = subsRes.data || [];

    // Compute highest existing type across both tables for this country + denomination
    const allTypes = [...coinRows, ...subRows]
      .map((r) => Number(r.type))
      .filter((t) => Number.isFinite(t) && t > 0);
    const maxType = allTypes.length > 0 ? Math.max(...allTypes) : 0;
    setNextNewTypeNumber(maxType + 1);

    const coinNeighbors = pickClosestNeighbors(coinRows, parsedYear);
    const subNeighbors = pickClosestNeighbors(subRows, parsedYear);

    const candidates: TypeCandidate[] = [];

    if (coinNeighbors.lowerOrEqual) {
      candidates.push({
        key: `coin-${coinNeighbors.lowerOrEqual.id}`,
        source: "coins",
        relationLabel: "Catalog — Closest date ≤ picked year",
        record: coinNeighbors.lowerOrEqual,
      });
    }
    if (coinNeighbors.higherOrEqual) {
      candidates.push({
        key: `coin-${coinNeighbors.higherOrEqual.id}`,
        source: "coins",
        relationLabel: "Catalog — Closest date ≥ picked year",
        record: coinNeighbors.higherOrEqual,
      });
    }
    if (subNeighbors.lowerOrEqual) {
      candidates.push({
        key: `sub-${subNeighbors.lowerOrEqual.id}`,
        source: "submissions",
        relationLabel: "Pending Submission — Closest date ≤ picked year",
        record: subNeighbors.lowerOrEqual,
      });
    }
    if (subNeighbors.higherOrEqual) {
      candidates.push({
        key: `sub-${subNeighbors.higherOrEqual.id}`,
        source: "submissions",
        relationLabel: "Pending Submission — Closest date ≥ picked year",
        record: subNeighbors.higherOrEqual,
      });
    }

    setTypeCandidates(candidates);
    setTypeSearchDone(true);
  }

  // Check if all mandatory fields are present for Submit Missing Coin
  const missingMandatoryFields: string[] = [];
  if (!nameLocked || !coinName.trim()) missingMandatoryFields.push("Locked Name");
  if (!coinDenomination.trim() || !Number.isFinite(Number(coinDenomination)))
    missingMandatoryFields.push("Denomination");
  if (
    !coinYear.trim() ||
    !Number.isFinite(parseInt(coinYear, 10)) ||
    String(parseInt(coinYear, 10)) !== coinYear.trim()
  )
    missingMandatoryFields.push("Year");
  if (!coinMetal.trim()) missingMandatoryFields.push("Metal");
  if (!coinWeight.trim() || !Number.isFinite(Number(coinWeight)))
    missingMandatoryFields.push("Weight");
  if (!coinFineness.trim() || !Number.isFinite(Number(coinFineness)))
    missingMandatoryFields.push("Fineness");
  if (!coinDiameter.trim() || !Number.isFinite(Number(coinDiameter)))
    missingMandatoryFields.push("Diameter");
  if (!coinRulingAuthority.trim())
    missingMandatoryFields.push("Ruling Authority");
  if (!coinObverseUrl.trim()) missingMandatoryFields.push("Obverse URL");
  if (!coinReverseUrl.trim()) missingMandatoryFields.push("Reverse URL");
  if (!selectedTypeChoice) missingMandatoryFields.push("Coin Type");

  const isNewCoinReadyToSubmit = missingMandatoryFields.length === 0;

  async function handleSubmitNewCoin() {
    if (!isNewCoinReadyToSubmit || !selectedTypeChoice) return;

    setSubmittingNewCoin(true);
    setNewCoinSuccessMsg(null);

    const parsedDenom = coinDenomination.trim()
      ? Number(coinDenomination.trim())
      : null;
    const parsedYear = coinYear.trim() ? parseInt(coinYear.trim(), 10) : null;
    const parsedWeight = coinWeight.trim() ? Number(coinWeight.trim()) : null;
    const parsedFineness = coinFineness.trim()
      ? Number(coinFineness.trim())
      : null;
    const parsedDiameter = coinDiameter.trim()
      ? Number(coinDiameter.trim())
      : null;

    const finalCirculation =
      coinCirculationBase + (coinIsVariety ? 4 : 0);

    const payload = {
      username,
      coin_id: null,
      photo: false,
      country_id: coinCountryId || null,
      name: coinName.trim() || null,
      denomination:
        parsedDenom !== null && Number.isFinite(parsedDenom)
          ? parsedDenom
          : null,
      year:
        parsedYear !== null && Number.isFinite(parsedYear) ? parsedYear : null,
      metal: coinMetal.trim() || null,
      weight:
        parsedWeight !== null && Number.isFinite(parsedWeight)
          ? parsedWeight
          : null,
      fineness:
        parsedFineness !== null && Number.isFinite(parsedFineness)
          ? parsedFineness
          : null,
      dimensions:
        parsedDiameter !== null && Number.isFinite(parsedDiameter)
          ? parsedDiameter
          : null,
      circulation: finalCirculation || null,
      "ruling authority": coinRulingAuthority.trim() || null,
      mintage: coinMintage.trim() || null,
      rarity: Number.isFinite(coinRarity) ? coinRarity : null,
      obverse_url: coinObverseUrl.trim() || null,
      reverse_url: coinReverseUrl.trim() || null,
      type: selectedTypeChoice.typeValue || null,
    };

    const { error } = await supabase.from("submissions").insert([payload]);

    setSubmittingNewCoin(false);

    if (error) {
      alert(`Error submitting coin: ${error.message}`);
      console.error(error);
      return;
    }

    // Reset form after successful submission
    setNewCoinSuccessMsg(
      `"${coinName.trim()}" has been submitted for review (Type ${selectedTypeChoice.typeValue}).`
    );
    setCoinName("");
    setNameLocked(false);
    setNameError(null);
    setCoinDenomination("");
    setCoinYear("");
    setCoinMetal("");
    setCoinWeight("");
    setCoinFineness("0");
    setCoinDiameter("");
    setCoinCirculationBase(1);
    setCoinIsVariety(false);
    setCoinRulingAuthority("");
    setCoinMintage("");
    setCoinRarity(0);
    setCoinObverseUrl("");
    setCoinReverseUrl("");
    invalidateTypeSelection();
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-blue-50 text-black">
        <p className="text-xl font-semibold">Loading submissions...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen p-8 bg-blue-50 text-black">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-4xl font-bold">Submissions</h1>
            <p className="text-sm text-gray-600 mt-1">
              Help expand the official coin catalog and photo archive.
            </p>
          </div>
          <Link
            href="/"
            className="text-blue-600 font-semibold underline hover:text-blue-800 transition"
          >
            ← Main Page
          </Link>
        </div>

        {/* Subpage Navigation Tabs */}
        <div className="flex flex-wrap gap-3 bg-white p-4 rounded-lg shadow border">
          <button
            type="button"
            onClick={() => setActiveTab("photo")}
            className={`px-4 py-2 rounded font-semibold text-sm transition border ${
              activeTab === "photo"
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-gray-100 hover:bg-gray-200 text-gray-800 border-gray-300"
            }`}
          >
            Submit Missing Official Photo
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("coin")}
            className={`px-4 py-2 rounded font-semibold text-sm transition border ${
              activeTab === "coin"
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-gray-100 hover:bg-gray-200 text-gray-800 border-gray-300"
            }`}
          >
            Submit Missing Coin
          </button>

          {userPerms >= 200 && (
            <button
              type="button"
              onClick={() => setActiveTab("check")}
              className={`px-4 py-2 rounded font-semibold text-sm transition border ${
                activeTab === "check"
                  ? "bg-purple-600 text-white border-purple-600"
                  : "bg-purple-50 hover:bg-purple-100 text-purple-900 border-purple-300"
              }`}
            >
              Check Submissions
            </button>
          )}
        </div>

        {/* ============================================================ */}
        {/* SUBPAGE 1: Submit Missing Official Photo                     */}
        {/* ============================================================ */}
        {activeTab === "photo" && (
          <div className="space-y-6">
            <form
              onSubmit={handleSearch}
              className="bg-white p-6 rounded-lg shadow border space-y-4"
            >
              <h2 className="text-xl font-bold text-gray-900">
                Find a Coin Missing an Official Photo
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label
                    htmlFor="sub-name"
                    className="block text-xs font-bold uppercase text-gray-600 mb-1"
                  >
                    Name
                  </label>
                  <input
                    id="sub-name"
                    type="text"
                    placeholder="Exact coin name"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sub-denomination"
                    className="block text-xs font-bold uppercase text-gray-600 mb-1"
                  >
                    Denomination
                  </label>
                  <input
                    id="sub-denomination"
                    type="text"
                    placeholder="e.g. 0.2, 1, 5"
                    value={denominationInput}
                    onChange={(e) => setDenominationInput(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sub-year"
                    className="block text-xs font-bold uppercase text-gray-600 mb-1"
                  >
                    Year
                  </label>
                  <input
                    id="sub-year"
                    type="text"
                    placeholder="e.g. 1834"
                    value={yearInput}
                    onChange={(e) => setYearInput(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sub-country"
                    className="block text-xs font-bold uppercase text-gray-600 mb-1"
                  >
                    Country
                  </label>
                  <select
                    id="sub-country"
                    value={selectedCountryId}
                    onChange={(e) =>
                      setSelectedCountryId(Number(e.target.value))
                    }
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    {countries.length === 0 ? (
                      <option value={DEFAULT_COUNTRY_ID}>Greece</option>
                    ) : (
                      countries.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={searching}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2.5 rounded shadow transition disabled:opacity-50"
              >
                {searching ? "Searching..." : "Search"}
              </button>
            </form>

            {searchMessage && (
              <div className="bg-white p-6 rounded-lg shadow border text-center font-semibold text-gray-700">
                {searchMessage}
              </div>
            )}

            {matchedCoins.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {matchedCoins.map((coin) => {
                  const missingObverse =
                    !coin.obverse_url || !String(coin.obverse_url).trim();
                  const missingReverse =
                    !coin.reverse_url || !String(coin.reverse_url).trim();
                  const inputs = photoInputs[coin.id] || {
                    obverse_url: "",
                    reverse_url: "",
                  };
                  const isSubmitted = Boolean(submittedIds[coin.id]);
                  const isSubmitting = submittingId === coin.id;

                  return (
                    <div key={coin.id} className="flex flex-col gap-3">
                      <div className="bg-white border p-4 rounded-lg shadow flex-1 flex flex-col justify-between space-y-4">
                        <div>
                          <h3 className="text-2xl font-bold mb-3">
                            {coin.name}
                          </h3>

                          <div className="space-y-3">
                            {missingObverse ? (
                              <div className="p-3 rounded border border-dashed border-amber-400 bg-amber-50/50 space-y-2">
                                <label className="block text-xs font-bold uppercase text-amber-900">
                                  Missing Obverse URL
                                </label>
                                <input
                                  type="text"
                                  placeholder="Paste obverse image URL..."
                                  value={inputs.obverse_url}
                                  disabled={isSubmitted}
                                  onChange={(e) =>
                                    updatePhotoInput(
                                      coin.id,
                                      "obverse_url",
                                      e.target.value
                                    )
                                  }
                                  className="w-full border p-2 rounded text-xs bg-white outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                                />
                                {inputs.obverse_url.trim() && (
                                  <img
                                    src={inputs.obverse_url.trim()}
                                    alt="Obverse preview"
                                    className="w-full h-36 object-contain rounded border bg-white"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src =
                                        "https://placehold.co/300?text=Invalid+URL";
                                    }}
                                  />
                                )}
                              </div>
                            ) : (
                              <div>
                                <p className="text-xs font-bold uppercase text-gray-400 mb-1">
                                  Obverse (Official)
                                </p>
                                <img
                                  src={coin.obverse_url}
                                  alt={`${coin.name} obverse`}
                                  className="w-full h-44 object-contain rounded border bg-gray-50"
                                />
                              </div>
                            )}

                            {missingReverse ? (
                              <div className="p-3 rounded border border-dashed border-amber-400 bg-amber-50/50 space-y-2">
                                <label className="block text-xs font-bold uppercase text-amber-900">
                                  Missing Reverse URL
                                </label>
                                <input
                                  type="text"
                                  placeholder="Paste reverse image URL..."
                                  value={inputs.reverse_url}
                                  disabled={isSubmitted}
                                  onChange={(e) =>
                                    updatePhotoInput(
                                      coin.id,
                                      "reverse_url",
                                      e.target.value
                                    )
                                  }
                                  className="w-full border p-2 rounded text-xs bg-white outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                                />
                                {inputs.reverse_url.trim() && (
                                  <img
                                    src={inputs.reverse_url.trim()}
                                    alt="Reverse preview"
                                    className="w-full h-36 object-contain rounded border bg-white"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src =
                                        "https://placehold.co/300?text=Invalid+URL";
                                    }}
                                  />
                                )}
                              </div>
                            ) : (
                              <div>
                                <p className="text-xs font-bold uppercase text-gray-400 mb-1">
                                  Reverse (Official)
                                </p>
                                <img
                                  src={coin.reverse_url}
                                  alt={`${coin.name} reverse`}
                                  className="w-full h-44 object-contain rounded border bg-gray-50"
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="text-sm text-gray-700 space-y-1 border-t pt-3">
                          <p>
                            <strong>Year:</strong> {coin.year}
                          </p>
                          <p>
                            <strong>Denomination:</strong> {coin.denomination}
                          </p>
                          <p>
                            <strong>Metal:</strong> {coin.metal}
                          </p>
                          {coin["ruling authority"] && (
                            <p>
                              <strong>Ruling Authority:</strong>{" "}
                              {coin["ruling authority"]}
                            </p>
                          )}
                        </div>
                      </div>

                      {isSubmitted ? (
                        <div className="w-full py-2.5 px-4 rounded-lg bg-green-100 border border-green-300 text-green-800 font-bold text-center text-sm">
                          ✓ Submitted for Review
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleSubmitPhoto(coin)}
                          className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-2.5 px-4 rounded-lg shadow transition disabled:opacity-50"
                        >
                          {isSubmitting ? "Submitting..." : "Submit"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* SUBPAGE 2: Submit Missing Coin                               */}
        {/* ============================================================ */}
        {activeTab === "coin" && (
          <div className="space-y-6">
            {newCoinSuccessMsg && (
              <div className="p-4 rounded-lg bg-green-100 border border-green-300 text-green-900 font-bold text-sm">
                ✓ {newCoinSuccessMsg}
              </div>
            )}

            {/* Step 1: Country + Name Lock */}
            <div className="bg-white p-6 rounded-lg shadow border space-y-4">
              <h2 className="text-xl font-bold text-gray-900">
                1. Country & Coin Name
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label
                    htmlFor="new-coin-country"
                    className="block text-xs font-bold uppercase text-gray-600 mb-1"
                  >
                    Country *
                  </label>
                  <select
                    id="new-coin-country"
                    value={coinCountryId}
                    disabled={nameLocked}
                    onChange={(e) => {
                      setCoinCountryId(Number(e.target.value));
                      setNameError(null);
                      invalidateTypeSelection();
                    }}
                    className="w-full border p-2.5 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {countries.length === 0 ? (
                      <option value={DEFAULT_COUNTRY_ID}>Greece</option>
                    ) : (
                      countries.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="new-coin-name"
                    className="block text-xs font-bold uppercase text-gray-600 mb-1"
                  >
                    Name *
                  </label>
                  <input
                    id="new-coin-name"
                    type="text"
                    placeholder="e.g. 5 lepta 1834"
                    value={coinName}
                    disabled={nameLocked}
                    onChange={(e) => {
                      setCoinName(e.target.value);
                      setNameError(null);
                    }}
                    className="w-full border p-2.5 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!nameLocked ? (
                  <button
                    type="button"
                    disabled={checkingName}
                    onClick={handlePickName}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-5 py-2 rounded shadow transition disabled:opacity-50"
                  >
                    {checkingName ? "Checking..." : "Pick Name"}
                  </button>
                ) : (
                  <>
                    <span className="text-sm font-bold text-green-700 bg-green-50 border border-green-200 px-3 py-1.5 rounded">
                      ✓ Name locked: {coinName}
                    </span>
                    <button
                      type="button"
                      onClick={handleChangeName}
                      className="bg-amber-500 hover:bg-amber-600 text-white font-bold px-4 py-1.5 rounded shadow transition text-sm"
                    >
                      Change Name
                    </button>
                  </>
                )}

                {nameError && (
                  <span className="text-sm font-bold text-red-600">
                    {nameError}
                  </span>
                )}
              </div>
            </div>

            {/* Step 2: Coin Specifications */}
            <div className="bg-white p-6 rounded-lg shadow border space-y-5">
              <h2 className="text-xl font-bold text-gray-900">
                2. Coin Details
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Denomination *
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="e.g. 0.05, 1, 5"
                    value={coinDenomination}
                    onChange={(e) => {
                      setCoinDenomination(e.target.value);
                      invalidateTypeSelection();
                    }}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Year *
                  </label>
                  <input
                    type="number"
                    step="1"
                    placeholder="e.g. 1834"
                    value={coinYear}
                    onChange={(e) => {
                      setCoinYear(e.target.value);
                      invalidateTypeSelection();
                    }}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Metal *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. copper, silver, bronze, gold"
                    value={coinMetal}
                    onChange={(e) => setCoinMetal(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Weight (grams) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="e.g. 5.00"
                    value={coinWeight}
                    onChange={(e) => setCoinWeight(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Fineness (e.g. 0.900) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max="1"
                    placeholder="0 for non-precious"
                    value={coinFineness}
                    onChange={(e) => setCoinFineness(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Leave as 0 for non-precious metal coins.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Diameter (mm) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="e.g. 21.5"
                    value={coinDiameter}
                    onChange={(e) => setCoinDiameter(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Circulation + Variety */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center p-4 rounded-lg bg-gray-50 border">
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Issue / Circulation Type *
                  </label>
                  <select
                    value={coinCirculationBase}
                    onChange={(e) =>
                      setCoinCirculationBase(Number(e.target.value))
                    }
                    className="w-full border p-2 rounded text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    {CIRCULATION_CHOICES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="pt-4 sm:pt-5">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={coinIsVariety}
                      onChange={(e) => setCoinIsVariety(e.target.checked)}
                      className="w-4 h-4 accent-blue-600 cursor-pointer"
                    />
                    This coin is a variety (circulation + 4)
                  </label>
                </div>
              </div>

              {/* Ruling Authority, Mintage, Rarity */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Ruling Authority *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. George 5 or Democracy 3"
                    value={coinRulingAuthority}
                    onChange={(e) => setCoinRulingAuthority(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Format: King's name + number (e.g. George 5) or
                    republic + number (e.g. Democracy 3 for the 3rd Democracy).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Mintage (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Leave empty if unknown"
                    value={coinMintage}
                    onChange={(e) => setCoinMintage(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                    Rarity *
                  </label>
                  <select
                    value={coinRarity}
                    onChange={(e) => setCoinRarity(Number(e.target.value))}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    {RARITY_CHOICES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Obverse & Reverse URLs with live previews */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t pt-4">
                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase text-gray-600">
                    Obverse URL *
                  </label>
                  <input
                    type="text"
                    placeholder="https://..."
                    value={coinObverseUrl}
                    onChange={(e) => setCoinObverseUrl(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {coinObverseUrl.trim() && (
                    <img
                      src={coinObverseUrl.trim()}
                      alt="Obverse preview"
                      className="w-full h-44 object-contain rounded border bg-gray-50"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          "https://placehold.co/300?text=Invalid+Obverse+URL";
                      }}
                    />
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase text-gray-600">
                    Reverse URL *
                  </label>
                  <input
                    type="text"
                    placeholder="https://..."
                    value={coinReverseUrl}
                    onChange={(e) => setCoinReverseUrl(e.target.value)}
                    className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {coinReverseUrl.trim() && (
                    <img
                      src={coinReverseUrl.trim()}
                      alt="Reverse preview"
                      className="w-full h-44 object-contain rounded border bg-gray-50"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          "https://placehold.co/300?text=Invalid+Reverse+URL";
                      }}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Step 3: Find Type */}
            <div className="bg-white p-6 rounded-lg shadow border space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-gray-900">
                  3. Determine Coin Type
                </h2>
                <button
                  type="button"
                  disabled={findingType}
                  onClick={handleFindType}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 py-2 rounded shadow transition disabled:opacity-50"
                >
                  {findingType ? "Searching..." : "Find Type"}
                </button>
              </div>

              {typeSearchError && (
                <p className="text-sm font-bold text-red-600">
                  {typeSearchError}
                </p>
              )}

              {typeSearchDone && (
                <div className="space-y-5">
                  {/* Type definition disclaimer */}
                  <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-950">
                    <strong>Note:</strong> Coins of the same type are coins that
                    are completely similar other than the date and mintmark (if
                    it exists), or are a variety of the same type.
                  </div>

                  {typeCandidates.length === 0 ? (
                    <p className="text-sm text-gray-600 text-center py-4">
                      No existing coins or pending submissions found for this
                      country and denomination yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {typeCandidates.map((cand) => {
                        const isSelected =
                          selectedTypeChoice?.mode === "existing" &&
                          selectedTypeChoice.key === cand.key;
                        const rec = cand.record;

                        return (
                          <div
                            key={cand.key}
                            className={`border rounded-lg p-4 flex flex-col justify-between space-y-3 transition ${
                              isSelected
                                ? "border-green-600 bg-green-50/50 ring-2 ring-green-500"
                                : "border-gray-200 bg-gray-50/40"
                            }`}
                          >
                            <div className="space-y-2">
                              <span
                                className={`inline-block text-[11px] font-bold uppercase px-2 py-0.5 rounded ${
                                  cand.source === "coins"
                                    ? "bg-blue-100 text-blue-900"
                                    : "bg-amber-100 text-amber-900"
                                }`}
                              >
                                {cand.relationLabel}
                              </span>

                              <h3 className="text-lg font-bold text-gray-900">
                                {rec.name}
                              </h3>

                              <div className="grid grid-cols-2 gap-2">
                                {rec.obverse_url ? (
                                  <img
                                    src={rec.obverse_url}
                                    alt={`${rec.name} obverse`}
                                    className="w-full h-32 object-contain rounded border bg-white"
                                  />
                                ) : (
                                  <div className="w-full h-32 rounded border bg-gray-100 flex items-center justify-center text-xs text-gray-400">
                                    No Obverse
                                  </div>
                                )}

                                {rec.reverse_url ? (
                                  <img
                                    src={rec.reverse_url}
                                    alt={`${rec.name} reverse`}
                                    className="w-full h-32 object-contain rounded border bg-white"
                                  />
                                ) : (
                                  <div className="w-full h-32 rounded border bg-gray-100 flex items-center justify-center text-xs text-gray-400">
                                    No Reverse
                                  </div>
                                )}
                              </div>

                              <div className="text-xs text-gray-700 space-y-0.5">
                                <p>
                                  <strong>Year:</strong> {rec.year} |{" "}
                                  <strong>Type:</strong> {rec.type ?? "—"}
                                </p>
                                <p>
                                  <strong>Metal:</strong> {rec.metal || "—"}
                                </p>
                                {rec["ruling authority"] && (
                                  <p>
                                    <strong>Ruling Authority:</strong>{" "}
                                    {rec["ruling authority"]}
                                  </p>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setSelectedTypeChoice({
                                  mode: "existing",
                                  key: cand.key,
                                  typeValue: Number(rec.type ?? 1),
                                  label: `${rec.name} (Type ${rec.type ?? 1})`,
                                })
                              }
                              className={`w-full py-2 px-4 rounded font-bold text-sm transition ${
                                isSelected
                                  ? "bg-green-600 text-white"
                                  : "bg-white hover:bg-green-50 text-green-800 border border-green-500"
                              }`}
                            >
                              {isSelected
                                ? "✓ Selected: It is this type"
                                : "It is this type"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* None of those types button + disclaimer */}
                  <div className="border-t pt-4 space-y-2 text-center">
                    <p className="text-xs font-bold text-amber-800">
                      ⚠️ Make sure it isn't one of the types above before
                      creating a new type.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedTypeChoice({
                          mode: "new",
                          typeValue: nextNewTypeNumber,
                        })
                      }
                      className={`px-6 py-2.5 rounded-lg font-bold text-sm transition border ${
                        selectedTypeChoice?.mode === "new"
                          ? "bg-amber-600 text-white border-amber-600 shadow"
                          : "bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-400"
                      }`}
                    >
                      {selectedTypeChoice?.mode === "new"
                        ? `✓ Selected: None of those types (New Type #${nextNewTypeNumber})`
                        : "It is none of those types"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Step 4: Final Submit Button (appears once type is picked & all required fields filled) */}
            {selectedTypeChoice && (
              <div className="bg-white p-6 rounded-lg shadow border space-y-3">
                {isNewCoinReadyToSubmit ? (
                  <button
                    type="button"
                    disabled={submittingNewCoin}
                    onClick={handleSubmitNewCoin}
                    className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3.5 px-6 rounded-lg shadow-md transition disabled:opacity-50 text-base"
                  >
                    {submittingNewCoin ? "Submitting Coin..." : "Submit"}
                  </button>
                ) : (
                  <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-red-800 font-semibold">
                    Complete all mandatory fields to submit. Missing:{" "}
                    {missingMandatoryFields.join(", ")}.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* SUBPAGE 3: Check Submissions (perms >= 200 only)             */}
        {/* ============================================================ */}
        {activeTab === "check" && userPerms >= 200 && (
          <div className="bg-white p-10 rounded-lg shadow border text-center text-gray-500">
            <h2 className="text-xl font-bold text-gray-800 mb-2">
              Check Submissions
            </h2>
            <p className="text-sm">Coming soon.</p>//
          </div>
        )}
      </div>
    </main>
  );
}