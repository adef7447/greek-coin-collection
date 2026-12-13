"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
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

interface ReviewDraft {
  country_id: number;
  name: string;
  denomination: string;
  year: string;
  metal: string;
  weight: string;
  fineness: string;
  dimensions: string;
  circulationBase: number;
  isVariety: boolean;
  rulingAuthority: string;
  mintage: string;
  rarity: number;
  type: string;
  obverse_url: string;
  reverse_url: string;
}

const PERM_RANKS = [
  { min: 1000, label: "Owner" },
  { min: 200, label: "Admin" },
  { min: 150, label: "Senior Mod" },
  { min: 110, label: "Mod" },
  { min: 100, label: "Assistant Mod" },
  { min: 50, label: "Verified Seller" },
  { min: 40, label: "Official Seller" },
  { min: 20, label: "Contributor" },
  { min: 10, label: "Seller" },
  { min: 1, label: "Member" },
  { min: 0, label: "Punished" },
];

function getPermRankLabel(perms: number | null | undefined): string {
  const p = Number(perms ?? 0);
  const match = PERM_RANKS.find((r) => p >= r.min);
  return match ? `${match.label} (${p})` : `Punished (${p})`;
}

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
function pickClosestNeighbors(
  rows: any[],
  targetYear: number
): {
  lowerOrEqual: any | null;
  higherOrEqual: any | null;
} {
  if (rows.length === 0) {
    return { lowerOrEqual: null, higherOrEqual: null };
  }

  const lowerPool = rows
    .filter((r) => Number(r.year) <= targetYear)
    .sort((a, b) => {
      const yDiff = Number(b.year) - Number(a.year);
      if (yDiff !== 0) return yDiff;
      return Number(a.id) - Number(b.id);
    });

  const lowerOrEqual = lowerPool.length > 0 ? lowerPool[0] : null;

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

function buildReviewDraftFromSubmission(sub: any): ReviewDraft {
  const rawCirc = Number(sub.circulation ?? 1);
  const isVariety = rawCirc > 4;
  const circulationBase = isVariety ? rawCirc - 4 : rawCirc;

  return {
    country_id: Number(sub.country_id ?? DEFAULT_COUNTRY_ID),
    name: sub.name ?? "",
    denomination:
      sub.denomination !== null && sub.denomination !== undefined
        ? String(sub.denomination)
        : "",
    year:
      sub.year !== null && sub.year !== undefined ? String(sub.year) : "",
    metal: sub.metal ?? "",
    weight:
      sub.weight !== null && sub.weight !== undefined ? String(sub.weight) : "",
    fineness:
      sub.fineness !== null && sub.fineness !== undefined
        ? String(sub.fineness)
        : "0",
    dimensions:
      sub.dimensions !== null && sub.dimensions !== undefined
        ? String(sub.dimensions)
        : "",
    circulationBase:
      circulationBase >= 1 && circulationBase <= 4 ? circulationBase : 1,
    isVariety,
    rulingAuthority: sub["ruling authority"] ?? "",
    mintage: sub.mintage ?? "",
    rarity: Number(sub.rarity ?? 0),
    type:
      sub.type !== null && sub.type !== undefined ? String(sub.type) : "",
    obverse_url: sub.obverse_url ?? "",
    reverse_url: sub.reverse_url ?? "",
  };
}

function reviewDraftToDbPayload(draft: ReviewDraft) {
  const parsedDenom = draft.denomination.trim()
    ? Number(draft.denomination.trim())
    : null;
  const parsedYear = draft.year.trim() ? parseInt(draft.year.trim(), 10) : null;
  const parsedWeight = draft.weight.trim()
    ? Number(draft.weight.trim())
    : null;
  const parsedFineness = draft.fineness.trim()
    ? Number(draft.fineness.trim())
    : null;
  const parsedDiameter = draft.dimensions.trim()
    ? Number(draft.dimensions.trim())
    : null;
  const parsedType = draft.type.trim() ? parseInt(draft.type.trim(), 10) : null;

  return {
    country_id: draft.country_id || null,
    name: draft.name.trim() || null,
    denomination:
      parsedDenom !== null && Number.isFinite(parsedDenom) ? parsedDenom : null,
    year:
      parsedYear !== null && Number.isFinite(parsedYear) ? parsedYear : null,
    metal: draft.metal.trim() || null,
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
    circulation: draft.circulationBase + (draft.isVariety ? 4 : 0),
    "ruling authority": draft.rulingAuthority.trim() || null,
    mintage: draft.mintage.trim() || null,
    rarity: Number.isFinite(draft.rarity) ? draft.rarity : null,
    type:
      parsedType !== null && Number.isFinite(parsedType) ? parsedType : null,
    obverse_url: draft.obverse_url.trim() || null,
    reverse_url: draft.reverse_url.trim() || null,
  };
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

  // ============================================================
  // SUBPAGE 3: Check Submissions (perms >= 200)
  // ============================================================
  const [reviewLoading, setReviewLoading] = useState(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [currentSub, setCurrentSub] = useState<any | null>(null);
  const [photoTargetCoin, setPhotoTargetCoin] = useState<any | null>(null);
  const [submitterPerms, setSubmitterPerms] = useState<number | null>(null);
  const [reviewDraft, setReviewDraft] = useState<ReviewDraft | null>(null);
  const [reviewSaveStatus, setReviewSaveStatus] = useState<
    "Idle" | "Saving..." | "Saved!"
  >("Idle");
  const [reviewActionBusy, setReviewActionBusy] = useState(false);
  const [demoting, setDemoting] = useState(false);

  // Type comparison state for coin submissions in Subpage 3
  const [reviewTypeMatchedCoin, setReviewTypeMatchedCoin] = useState<any | null>(
    null
  );
  const [reviewTypeNeighbors, setReviewTypeNeighbors] = useState<{
    lowerOrEqual: any | null;
    higherOrEqual: any | null;
  }>({ lowerOrEqual: null, higherOrEqual: null });
  const [reviewNextTypeNum, setReviewNextTypeNum] = useState<number>(1);

  const autosaveTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, []);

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

  const getCountryName = (countryId: number | null | undefined) => {
    if (!countryId) return "Unassigned";
    const found = countries.find((c) => c.id === Number(countryId));
    return found ? found.name : `Country #${countryId}`;
  };

  // ============================================================
  // SUBPAGE 3: Fetch Lowest-ID Submission & Type Comparison
  // ============================================================
  const loadReviewTypeContext = useCallback(
    async (
      countryId: number,
      denominationStr: string,
      yearStr: string,
      typeStr: string
    ) => {
      const parsedDenom = Number(denominationStr.trim());
      if (!countryId || !denominationStr.trim() || !Number.isFinite(parsedDenom)) {
        setReviewTypeMatchedCoin(null);
        setReviewTypeNeighbors({ lowerOrEqual: null, higherOrEqual: null });
        setReviewNextTypeNum(1);
        return;
      }

      const { data: sameDenomCoins, error } = await supabase
        .from("coins")
        .select(
          'id, name, year, denomination, metal, "ruling authority", type, obverse_url, reverse_url'
        )
        .eq("country_id", countryId)
        .eq("denomination", parsedDenom);

      if (error) {
        console.error("Error fetching type comparison coins:", error.message);
        return;
      }

      const rows = sameDenomCoins || [];
      const allTypes = rows
        .map((r) => Number(r.type))
        .filter((t) => Number.isFinite(t) && t > 0);
      const maxType = allTypes.length > 0 ? Math.max(...allTypes) : 0;
      setReviewNextTypeNum(maxType + 1);

      const targetYear = parseInt(yearStr.trim(), 10);
      const safeYear = Number.isFinite(targetYear) ? targetYear : 0;
      const selectedType = parseInt(typeStr.trim(), 10);

      if (Number.isFinite(selectedType) && selectedType > 0) {
        const matchingTypeRows = rows.filter(
          (r) => Number(r.type) === selectedType
        );
        if (matchingTypeRows.length > 0) {
          // Pick the coin of that type closest in year
          matchingTypeRows.sort(
            (a, b) =>
              Math.abs(Number(a.year) - safeYear) -
                Math.abs(Number(b.year) - safeYear) ||
              Number(a.id) - Number(b.id)
          );
          setReviewTypeMatchedCoin(matchingTypeRows[0]);
          setReviewTypeNeighbors({ lowerOrEqual: null, higherOrEqual: null });
          return;
        }
      }

      setReviewTypeMatchedCoin(null);
      setReviewTypeNeighbors(pickClosestNeighbors(rows, safeYear));
    },
    []
  );

  const fetchNextSubmission = useCallback(async () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    setReviewLoading(true);
    setReviewSaveStatus("Idle");
    setPhotoTargetCoin(null);
    setSubmitterPerms(null);
    setReviewDraft(null);
    setReviewTypeMatchedCoin(null);
    setReviewTypeNeighbors({ lowerOrEqual: null, higherOrEqual: null });

    const [nextRes, countRes] = await Promise.all([
      supabase
        .from("submissions")
        .select("*")
        .order("id", { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("submissions")
        .select("id", { count: "exact", head: true }),
    ]);

    setPendingCount(countRes.count ?? 0);

    if (nextRes.error) {
      console.error("Error fetching next submission:", nextRes.error.message);
      setCurrentSub(null);
      setReviewLoading(false);
      return;
    }

    const sub = nextRes.data;
    setCurrentSub(sub || null);

    if (!sub) {
      setReviewLoading(false);
      return;
    }

    // Fetch submitter's current perm level
    if (sub.username) {
      const escapedUser = String(sub.username).replace(/[\\%_]/g, "\\$&");
      const { data: submitterProfile } = await supabase
        .from("profiles")
        .select("perms")
        .ilike("display_name", escapedUser)
        .limit(1)
        .maybeSingle();

      setSubmitterPerms(
        submitterProfile ? Number(submitterProfile.perms ?? 0) : null
      );
    }

    if (sub.photo) {
      if (sub.coin_id) {
        const { data: coinRow } = await supabase
          .from("coins")
          .select("*")
          .eq("id", sub.coin_id)
          .maybeSingle();
        setPhotoTargetCoin(coinRow || null);
      }
    } else {
      const draft = buildReviewDraftFromSubmission(sub);
      setReviewDraft(draft);
      await loadReviewTypeContext(
        draft.country_id,
        draft.denomination,
        draft.year,
        draft.type
      );
    }

    setReviewLoading(false);
  }, [loadReviewTypeContext]);

  useEffect(() => {
    if (activeTab === "check" && userPerms >= 200) {
      fetchNextSubmission();
    }
  }, [activeTab, userPerms, fetchNextSubmission]);

  // Update editable coin submission draft & autosave to `submissions`
  const updateReviewDraft = (patch: Partial<ReviewDraft>) => {
    if (!currentSub || !reviewDraft) return;

    const updated: ReviewDraft = { ...reviewDraft, ...patch };
    setReviewDraft(updated);

    // Refresh type preview if country, denomination, year, or type changed
    if (
      patch.country_id !== undefined ||
      patch.denomination !== undefined ||
      patch.year !== undefined ||
      patch.type !== undefined
    ) {
      loadReviewTypeContext(
        updated.country_id,
        updated.denomination,
        updated.year,
        updated.type
      );
    }

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }

    const subId = currentSub.id;
    setReviewSaveStatus("Saving...");

    autosaveTimerRef.current = setTimeout(async () => {
      const { error } = await supabase
        .from("submissions")
        .update(reviewDraftToDbPayload(updated))
        .eq("id", subId);

      if (error) {
        console.error("Autosave failed:", error.message);
        setReviewSaveStatus("Idle");
      } else {
        setReviewSaveStatus("Saved!");
        setTimeout(() => {
          setReviewSaveStatus((prev) => (prev === "Saved!" ? "Idle" : prev));
        }, 1800);
      }
    }, 700);
  };

  async function handleAcceptSubmission() {
    if (!currentSub || reviewActionBusy) return;
    setReviewActionBusy(true);

    // Flush any pending edits on coin submissions before running accept_submission
    if (!currentSub.photo && reviewDraft) {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }

      const { error: flushErr } = await supabase
        .from("submissions")
        .update(reviewDraftToDbPayload(reviewDraft))
        .eq("id", currentSub.id);

      if (flushErr) {
        alert(`Failed to save latest edits before accepting: ${flushErr.message}`);
        setReviewActionBusy(false);
        return;
      }
    }

    const { error } = await supabase.rpc("accept_submission", {
      submission_id_input: currentSub.id,
    });

    setReviewActionBusy(false);

    if (error) {
      alert(`Accept failed: ${error.message}`);
      console.error(error);
      return;
    }

    await fetchNextSubmission();
  }

  async function handleRejectSubmission() {
    if (!currentSub || reviewActionBusy) return;
    setReviewActionBusy(true);

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    const { error } = await supabase
      .from("submissions")
      .delete()
      .eq("id", currentSub.id);

    setReviewActionBusy(false);

    if (error) {
      alert(`Reject failed: ${error.message}`);
      console.error(error);
      return;
    }

    await fetchNextSubmission();
  }

  async function handleDemoteSubmitter() {
    if (!currentSub?.username || demoting) return;
    if (submitterPerms === null || submitterPerms >= userPerms || submitterPerms <= 0) {
      return;
    }

    setDemoting(true);
    const { data: newPerms, error } = await supabase.rpc(
      "demote_user_by_username",
      {
        target_username: currentSub.username,
      }
    );
    setDemoting(false);

    if (error) {
      alert(`Demote failed: ${error.message}`);
      console.error(error);
      return;
    }

    if (typeof newPerms === "number") {
      setSubmitterPerms(newPerms);
    }
  }

  const canDemoteSubmitter =
    Boolean(currentSub?.username) &&
    submitterPerms !== null &&
    submitterPerms < userPerms &&
    submitterPerms > 0;

  // ============================================================
  // SUBPAGE 1 & 2 HANDLERS
  // ============================================================
  const invalidateTypeSelection = () => {
    setTypeSearchDone(false);
    setTypeSearchError(null);
    setTypeCandidates([]);
    setSelectedTypeChoice(null);
  };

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

    const finalCirculation = coinCirculationBase + (coinIsVariety ? 4 : 0);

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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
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
          <div className="space-y-6">
            {reviewLoading ? (
              <div className="bg-white p-12 rounded-lg shadow border text-center font-semibold text-gray-600">
                Loading next submission...
              </div>
            ) : !currentSub ? (
              <div className="bg-white p-12 rounded-lg shadow border text-center space-y-2">
                <p className="text-xl font-bold text-gray-800">
                  All caught up!
                </p>
                <p className="text-sm text-gray-500">
                  There are no pending submissions to review.
                </p>
              </div>
            ) : currentSub.photo ? (
              /* ---- PHOTO SUBMISSION CARD ---- */
              <div className="bg-white p-6 rounded-lg shadow border space-y-6">
                <div className="flex flex-wrap justify-between items-center border-b pb-3 gap-2">
                  <div>
                    <span className="inline-block px-3 py-1 rounded bg-blue-100 text-blue-900 font-bold text-xs uppercase tracking-wider mb-1">
                      Photo Submission
                    </span>
                    <h2 className="text-2xl font-bold text-gray-900">
                      Submission #{currentSub.id}
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-gray-500">
                    Pending in queue: {pendingCount}
                  </span>
                </div>

                {/* Photos Grid (Red arrows under newly submitted photo(s)) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {/* Obverse */}
                  <div className="flex flex-col items-center space-y-2">
                    <span className="text-xs font-bold uppercase text-gray-500">
                      Obverse{" "}
                      {currentSub.obverse_url ? "(Submitted)" : "(Original)"}
                    </span>
                    {currentSub.obverse_url ? (
                      <>
                        <img
                          src={currentSub.obverse_url}
                          alt="Submitted obverse"
                          className="w-full h-64 object-contain rounded-lg border-2 border-red-400 bg-gray-50 p-1"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              "https://placehold.co/300?text=Invalid+Obverse+URL";
                          }}
                        />
                        <div className="flex items-center gap-4 text-red-600 font-black text-3xl leading-none select-none">
                          <span>↑</span>
                          <span>↑</span>
                          <span>↑</span>
                        </div>
                        <p className="text-xs font-bold text-red-600">
                          New Submitted Obverse
                        </p>
                      </>
                    ) : photoTargetCoin?.obverse_url ? (
                      <img
                        src={photoTargetCoin.obverse_url}
                        alt="Original obverse"
                        className="w-full h-64 object-contain rounded-lg border bg-gray-50 p-1"
                      />
                    ) : (
                      <div className="w-full h-64 rounded-lg border bg-gray-100 flex items-center justify-center text-sm text-gray-400">
                        No Obverse Photo
                      </div>
                    )}
                  </div>

                  {/* Reverse */}
                  <div className="flex flex-col items-center space-y-2">
                    <span className="text-xs font-bold uppercase text-gray-500">
                      Reverse{" "}
                      {currentSub.reverse_url ? "(Submitted)" : "(Original)"}
                    </span>
                    {currentSub.reverse_url ? (
                      <>
                        <img
                          src={currentSub.reverse_url}
                          alt="Submitted reverse"
                          className="w-full h-64 object-contain rounded-lg border-2 border-red-400 bg-gray-50 p-1"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              "https://placehold.co/300?text=Invalid+Reverse+URL";
                          }}
                        />
                        <div className="flex items-center gap-4 text-red-600 font-black text-3xl leading-none select-none">
                          <span>↑</span>
                          <span>↑</span>
                          <span>↑</span>
                        </div>
                        <p className="text-xs font-bold text-red-600">
                          New Submitted Reverse
                        </p>
                      </>
                    ) : photoTargetCoin?.reverse_url ? (
                      <img
                        src={photoTargetCoin.reverse_url}
                        alt="Original reverse"
                        className="w-full h-64 object-contain rounded-lg border bg-gray-50 p-1"
                      />
                    ) : (
                      <div className="w-full h-64 rounded-lg border bg-gray-100 flex items-center justify-center text-sm text-gray-400">
                        No Reverse Photo
                      </div>
                    )}
                  </div>
                </div>

                {/* Coin & Submitter Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-gray-50 border text-sm">
                  <div className="space-y-1">
                    <p>
                      <strong>Coin:</strong>{" "}
                      {photoTargetCoin?.name || `Coin #${currentSub.coin_id}`}
                    </p>
                    <p>
                      <strong>Country:</strong>{" "}
                      {getCountryName(photoTargetCoin?.country_id)}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p>
                      <strong>Submitted by:</strong> {currentSub.username}
                    </p>
                    <p>
                      <strong>Rank:</strong>{" "}
                      <span className="font-semibold text-purple-800">
                        {submitterPerms !== null
                          ? getPermRankLabel(submitterPerms)
                          : "Unknown"}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Accept / Reject / Demote Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t">
                  <button
                    type="button"
                    disabled={reviewActionBusy}
                    onClick={handleAcceptSubmission}
                    className="bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-4 rounded-lg shadow transition disabled:opacity-50"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={reviewActionBusy}
                    onClick={handleRejectSubmission}
                    className="bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-lg shadow transition disabled:opacity-50"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={!canDemoteSubmitter || demoting || reviewActionBusy}
                    onClick={handleDemoteSubmitter}
                    title={
                      canDemoteSubmitter
                        ? "Lower submitter by one full rank"
                        : "Cannot demote this user"
                    }
                    className="bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 px-4 rounded-lg shadow transition disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {demoting ? "Demoting..." : "Demote"}
                  </button>
                </div>
              </div>
            ) : (
              /* ---- COIN SUBMISSION CARD (EDITABLE + AUTOSAVE) ---- */
              reviewDraft && (
                <div className="bg-white p-6 rounded-lg shadow border space-y-6">
                  <div className="flex flex-wrap justify-between items-center border-b pb-3 gap-2">
                    <div>
                      <span className="inline-block px-3 py-1 rounded bg-purple-100 text-purple-900 font-bold text-xs uppercase tracking-wider mb-1">
                        Coin Submission
                      </span>
                      <h2 className="text-2xl font-bold text-gray-900">
                        Submission #{currentSub.id}
                      </h2>
                    </div>

                    <div className="flex items-center gap-3">
                      {reviewSaveStatus !== "Idle" && (
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded ${
                            reviewSaveStatus === "Saving..."
                              ? "bg-amber-100 text-amber-800"
                              : "bg-green-100 text-green-800"
                          }`}
                        >
                          {reviewSaveStatus}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-gray-500">
                        Pending in queue: {pendingCount}
                      </span>
                    </div>
                  </div>

                  {/* 1. Photos First (with editable URLs) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="block text-xs font-bold uppercase text-gray-600">
                        Obverse Photo & URL
                      </label>
                      {reviewDraft.obverse_url.trim() ? (
                        <img
                          src={reviewDraft.obverse_url.trim()}
                          alt="Submitted obverse"
                          className="w-full h-56 object-contain rounded-lg border bg-gray-50 p-1"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              "https://placehold.co/300?text=Invalid+Obverse+URL";
                          }}
                        />
                      ) : (
                        <div className="w-full h-56 rounded-lg border bg-gray-100 flex items-center justify-center text-sm text-gray-400">
                          No Obverse Photo
                        </div>
                      )}
                      <input
                        type="text"
                        value={reviewDraft.obverse_url}
                        onChange={(e) =>
                          updateReviewDraft({ obverse_url: e.target.value })
                        }
                        placeholder="Obverse URL"
                        className="w-full border p-2 rounded text-xs bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-bold uppercase text-gray-600">
                        Reverse Photo & URL
                      </label>
                      {reviewDraft.reverse_url.trim() ? (
                        <img
                          src={reviewDraft.reverse_url.trim()}
                          alt="Submitted reverse"
                          className="w-full h-56 object-contain rounded-lg border bg-gray-50 p-1"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              "https://placehold.co/300?text=Invalid+Reverse+URL";
                          }}
                        />
                      ) : (
                        <div className="w-full h-56 rounded-lg border bg-gray-100 flex items-center justify-center text-sm text-gray-400">
                          No Reverse Photo
                        </div>
                      )}
                      <input
                        type="text"
                        value={reviewDraft.reverse_url}
                        onChange={(e) =>
                          updateReviewDraft({ reverse_url: e.target.value })
                        }
                        placeholder="Reverse URL"
                        className="w-full border p-2 rounded text-xs bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>

                  {/* 2. Editable Coin Fields (Autosaving) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 border-t pt-4">
                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Country
                      </label>
                      <select
                        value={reviewDraft.country_id}
                        onChange={(e) =>
                          updateReviewDraft({
                            country_id: Number(e.target.value),
                          })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                      >
                        {countries.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Name
                      </label>
                      <input
                        type="text"
                        value={reviewDraft.name}
                        onChange={(e) =>
                          updateReviewDraft({ name: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Denomination
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={reviewDraft.denomination}
                        onChange={(e) =>
                          updateReviewDraft({ denomination: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Year
                      </label>
                      <input
                        type="number"
                        step="1"
                        value={reviewDraft.year}
                        onChange={(e) =>
                          updateReviewDraft({ year: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Metal
                      </label>
                      <input
                        type="text"
                        value={reviewDraft.metal}
                        onChange={(e) =>
                          updateReviewDraft({ metal: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Weight (g)
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={reviewDraft.weight}
                        onChange={(e) =>
                          updateReviewDraft({ weight: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Fineness
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={reviewDraft.fineness}
                        onChange={(e) =>
                          updateReviewDraft({ fineness: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Diameter (mm)
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={reviewDraft.dimensions}
                        onChange={(e) =>
                          updateReviewDraft({ dimensions: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Ruling Authority
                      </label>
                      <input
                        type="text"
                        value={reviewDraft.rulingAuthority}
                        onChange={(e) =>
                          updateReviewDraft({ rulingAuthority: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Mintage
                      </label>
                      <input
                        type="text"
                        value={reviewDraft.mintage}
                        onChange={(e) =>
                          updateReviewDraft({ mintage: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Rarity
                      </label>
                      <select
                        value={reviewDraft.rarity}
                        onChange={(e) =>
                          updateReviewDraft({ rarity: Number(e.target.value) })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                      >
                        {RARITY_CHOICES.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Type
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        value={reviewDraft.type}
                        onChange={(e) =>
                          updateReviewDraft({ type: e.target.value })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                        Circulation
                      </label>
                      <select
                        value={reviewDraft.circulationBase}
                        onChange={(e) =>
                          updateReviewDraft({
                            circulationBase: Number(e.target.value),
                          })
                        }
                        className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                      >
                        {CIRCULATION_CHOICES.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={reviewDraft.isVariety}
                          onChange={(e) =>
                            updateReviewDraft({ isVariety: e.target.checked })
                          }
                          className="w-4 h-4 accent-purple-600 cursor-pointer"
                        />
                        Variety (+4)
                      </label>
                    </div>
                  </div>

                  {/* 3. Type Verification Preview */}
                  <div className="border-t pt-4 space-y-3">
                    {reviewTypeMatchedCoin ? (
                      <>
                        <div className="p-3 rounded bg-green-50 border border-green-300 text-sm font-bold text-green-900">
                          Type selected (Type #{reviewTypeMatchedCoin.type})
                        </div>
                        <div className="border rounded-lg p-4 bg-gray-50 flex flex-col sm:flex-row gap-4 items-center">
                          <div className="flex gap-2 shrink-0">
                            {reviewTypeMatchedCoin.obverse_url ? (
                              <img
                                src={reviewTypeMatchedCoin.obverse_url}
                                alt="Matched type obverse"
                                className="w-28 h-28 object-contain rounded border bg-white"
                              />
                            ) : (
                              <div className="w-28 h-28 rounded border bg-gray-100 flex items-center justify-center text-xs text-gray-400">
                                No Obverse
                              </div>
                            )}
                            {reviewTypeMatchedCoin.reverse_url ? (
                              <img
                                src={reviewTypeMatchedCoin.reverse_url}
                                alt="Matched type reverse"
                                className="w-28 h-28 object-contain rounded border bg-white"
                              />
                            ) : (
                              <div className="w-28 h-28 rounded border bg-gray-100 flex items-center justify-center text-xs text-gray-400">
                                No Reverse
                              </div>
                            )}
                          </div>
                          <div className="text-sm text-gray-800 space-y-1">
                            <p className="font-bold text-base">
                              {reviewTypeMatchedCoin.name}
                            </p>
                            <p>
                              <strong>Year:</strong>{" "}
                              {reviewTypeMatchedCoin.year} |{" "}
                              <strong>Type:</strong>{" "}
                              {reviewTypeMatchedCoin.type}
                            </p>
                            <p>
                              <strong>Metal:</strong>{" "}
                              {reviewTypeMatchedCoin.metal || "—"}
                            </p>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="p-3 rounded bg-amber-50 border border-amber-300 text-sm font-bold text-amber-950">
                          None of the shown was selected as type (will be
                          assigned new Type #{reviewNextTypeNum} on accept)
                        </div>

                        {!reviewTypeNeighbors.lowerOrEqual &&
                        !reviewTypeNeighbors.higherOrEqual ? (
                          <p className="text-sm text-gray-500 text-center py-2">
                            No existing coins in catalog for this country and
                            denomination.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {[
                              {
                                label: "Closest earlier or equal year in catalog",
                                coin: reviewTypeNeighbors.lowerOrEqual,
                              },
                              {
                                label: "Closest later or equal year in catalog",
                                coin: reviewTypeNeighbors.higherOrEqual,
                              },
                            ]
                              .filter((item) => item.coin !== null)
                              .map((item) => (
                                <div
                                  key={item.coin.id}
                                  className="border rounded-lg p-4 bg-gray-50 space-y-2"
                                >
                                  <span className="inline-block text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-900">
                                    {item.label}
                                  </span>
                                  <p className="font-bold text-gray-900">
                                    {item.coin.name}
                                  </p>
                                  <div className="grid grid-cols-2 gap-2">
                                    {item.coin.obverse_url ? (
                                      <img
                                        src={item.coin.obverse_url}
                                        alt="Catalog obverse"
                                        className="w-full h-28 object-contain rounded border bg-white"
                                      />
                                    ) : (
                                      <div className="w-full h-28 rounded border bg-gray-100 flex items-center justify-center text-xs text-gray-400">
                                        No Obverse
                                      </div>
                                    )}
                                    {item.coin.reverse_url ? (
                                      <img
                                        src={item.coin.reverse_url}
                                        alt="Catalog reverse"
                                        className="w-full h-28 object-contain rounded border bg-white"
                                      />
                                    ) : (
                                      <div className="w-full h-28 rounded border bg-gray-100 flex items-center justify-center text-xs text-gray-400">
                                        No Reverse
                                      </div>
                                    )}
                                  </div>
                                  <p className="text-xs text-gray-700">
                                    <strong>Year:</strong> {item.coin.year} |{" "}
                                    <strong>Type:</strong> {item.coin.type ?? "—"}
                                  </p>
                                </div>
                              ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* 4. Submitter Info */}
                  <div className="p-4 rounded-lg bg-gray-50 border text-sm flex flex-wrap justify-between gap-2">
                    <p>
                      <strong>Submitted by:</strong> {currentSub.username}
                    </p>
                    <p>
                      <strong>Rank:</strong>{" "}
                      <span className="font-semibold text-purple-800">
                        {submitterPerms !== null
                          ? getPermRankLabel(submitterPerms)
                          : "Unknown"}
                      </span>
                    </p>
                  </div>

                  {/* 5. Accept / Reject / Demote Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t">
                    <button
                      type="button"
                      disabled={reviewActionBusy}
                      onClick={handleAcceptSubmission}
                      className="bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-4 rounded-lg shadow transition disabled:opacity-50"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={reviewActionBusy}
                      onClick={handleRejectSubmission}
                      className="bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-lg shadow transition disabled:opacity-50"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canDemoteSubmitter || demoting || reviewActionBusy
                      }
                      onClick={handleDemoteSubmitter}
                      title={
                        canDemoteSubmitter
                          ? "Lower submitter by one full rank"
                          : "Cannot demote this user"
                      }
                      className="bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 px-4 rounded-lg shadow transition disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {demoting ? "Demoting..." : "Demote"}
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </div>
    </main>
  );
}