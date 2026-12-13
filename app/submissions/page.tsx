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

export default function SubmissionsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [userPerms, setUserPerms] = useState<number>(0);
  const [username, setUsername] = useState<string>("");

  // Active subpage tab
  const [activeTab, setActiveTab] = useState<SubpageTab>("photo");

  // Country dropdown options
  const [countries, setCountries] = useState<CountryOption[]>([]);

  // Subpage 1: Search inputs
  const [nameInput, setNameInput] = useState("");
  const [denominationInput, setDenominationInput] = useState("");
  const [yearInput, setYearInput] = useState("");
  const [selectedCountryId, setSelectedCountryId] =
    useState<number>(DEFAULT_COUNTRY_ID);

  // Subpage 1: Search results & status
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [matchedCoins, setMatchedCoins] = useState<any[]>([]);

  // Per-card missing photo inputs & submission states
  const [photoInputs, setPhotoInputs] = useState<
    Record<number, PhotoSubmissionInputs>
  >({});
  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [submittedIds, setSubmittedIds] = useState<Record<number, boolean>>({});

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
      }

      setLoading(false);
    }

    init();
  }, [router]);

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

    // Block empty search when only default Greece is selected
    if (selectedCountryId === DEFAULT_COUNTRY_ID && !hasAnyText) {
      setMatchedCoins([]);
      setSearchMessage(
        "Please enter a name, denomination, or year (or choose another country) to search."
      );
      return;
    }

    // Validate numeric fields if provided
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
      // Case-insensitive exact match (escape LIKE wildcards)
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

      // Initialize empty input boxes for each returned coin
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

    // Save ONLY username, coin_id, submitted URL(s), and photo = true (all other columns remain NULL)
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

        {/* SUBPAGE 1: Submit Missing Official Photo */}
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

            {/* Status Message (Too many matches / No matches) */}
            {searchMessage && (
              <div className="bg-white p-6 rounded-lg shadow border text-center font-semibold text-gray-700">
                {searchMessage}
              </div>
            )}

            {/* 1–3 Matched Coin Cards */}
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
                            {/* Obverse slot */}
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

                            {/* Reverse slot */}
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

                      {/* Submit Button below the card */}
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

        {/* SUBPAGE 2: Submit Missing Coin (placeholder) */}
        {activeTab === "coin" && (
          <div className="bg-white p-10 rounded-lg shadow border text-center text-gray-500">
            <h2 className="text-xl font-bold text-gray-800 mb-2">
              Submit Missing Coin
            </h2>
            <p className="text-sm">Coming soon.</p>
          </div>
        )}

        {/* SUBPAGE 3: Check Submissions (perms >= 200 only, placeholder) */}
        {activeTab === "check" && userPerms >= 200 && (
          <div className="bg-white p-10 rounded-lg shadow border text-center text-gray-500">
            <h2 className="text-xl font-bold text-gray-800 mb-2">
              Check Submissions
            </h2>
            <p className="text-sm">Coming soon.</p>
          </div>
        )}
      </div>
    </main>
  );
}