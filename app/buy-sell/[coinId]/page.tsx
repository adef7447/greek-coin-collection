"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import UserBadge from "@/app/src/components/UserBadge";

type ParsedPortalTarget =
  | { kind: "coin"; coinId: number }
  | { kind: "set"; setId: number }
  | { kind: "lots"; countryId: number }
  | { kind: "other"; countryId: number };

function parsePortalParam(raw: string): ParsedPortalTarget | null {
  if (raw.startsWith("set-")) {
    const id = Number(raw.slice(4));
    return Number.isFinite(id) ? { kind: "set", setId: id } : null;
  }
  if (raw.startsWith("lots-")) {
    const countryId = Number(raw.slice(5));
    return Number.isFinite(countryId) ? { kind: "lots", countryId } : null;
  }
  if (raw.startsWith("other-")) {
    const countryId = Number(raw.slice(6));
    return Number.isFinite(countryId) ? { kind: "other", countryId } : null;
  }
  const coinId = Number(raw);
  return Number.isFinite(coinId) ? { kind: "coin", coinId } : null;
}

export default function CoinTradePortal() {
  const params = useParams();
  const router = useRouter();
  const rawCoinId = Array.isArray(params.coinId)
    ? params.coinId[0]
    : params.coinId;

  const [portalTitle, setPortalTitle] = useState<string>("Coin Marketplace");
  const [sellLabel, setSellLabel] = useState<string>("sell this coin");
  const [emptySubject, setEmptySubject] = useState<string>("this coin");
  const [listings, setListings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [userPerms, setUserPerms] = useState<number>(0);

  async function fetchPageData() {
    if (!rawCoinId) return;

    const target = parsePortalParam(rawCoinId);
    if (!target) {
      setLoading(false);
      return;
    }

    // 1. Get user and permission level
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("perms")
        .eq("id", user.id)
        .single();
      setUserPerms(profile?.perms || 1);
    }

    // 2. Fetch header metadata & matching listings based on target kind
    let listingsQuery = supabase
      .from("coin_listings")
      .select(`
        *,
        seller_profile:profiles(perms)
      `)
      .order("created_at", { ascending: false });

    if (target.kind === "coin") {
      setSellLabel("sell this coin");
      setEmptySubject("this coin");

      const { data: coinData, error: coinError } = await supabase
        .from("coins")
        .select("name, year, denomination")
        .eq("id", target.coinId)
        .single();

      if (coinError) {
        console.error("Error loading coin context:", coinError.message);
      } else if (coinData) {
        setPortalTitle(`${coinData.name} (${coinData.year})`);
      }

      listingsQuery = listingsQuery
        .eq("category", "coin")
        .eq("coin_id", target.coinId);
    } else if (target.kind === "set") {
      setSellLabel("sell this set");
      setEmptySubject("this set");

      const { data: setData, error: setError } = await supabase
        .from("sets")
        .select("name, year")
        .eq("id", target.setId)
        .single();

      if (setError) {
        console.error("Error loading set context:", setError.message);
      } else if (setData) {
        setPortalTitle(`${setData.name} (${setData.year})`);
      }

      listingsQuery = listingsQuery
        .eq("category", "set")
        .eq("set_id", target.setId);
    } else {
      const isLots = target.kind === "lots";
      setSellLabel(isLots ? "sell a lot" : "sell item");
      setEmptySubject(isLots ? "Lots" : "Other");

      let countryLabel =
        target.countryId === 0 ? "Unassigned (Multi-Country)" : "Country";
      if (target.countryId > 0) {
        const { data: countryData } = await supabase
          .from("countries")
          .select("name")
          .eq("id", target.countryId)
          .single();
        if (countryData?.name) countryLabel = countryData.name;
      }

      setPortalTitle(`${isLots ? "Lots" : "Other"} — ${countryLabel}`);

      listingsQuery = listingsQuery
        .eq("category", target.kind)
        .eq("country_id", target.countryId);
    }

    const { data: listingsData, error: listingsError } = await listingsQuery;

    if (listingsError) {
      console.error("Error loading listings:", listingsError.message);
    } else {
      const getGradeScore = (listing: any) => {
        if (
          listing.numeric_grade !== null &&
          listing.numeric_grade !== undefined &&
          !isNaN(Number(listing.numeric_grade))
        ) {
          return Number(listing.numeric_grade);
        }
        const text = (listing.condition || listing.graded || "").toUpperCase();
        if (text.includes("HU")) return 59.9;
        if (text.includes("BU")) return 59.8;
        if (text.includes("MU")) return 59.7;
        if (text.includes("LU") || text.includes("UNC")) return 59.6;
        if (text.includes("AU")) return 49.9;
        if (text.includes("XF")) return 39.9;
        if (text.includes("VF")) return 19.0;
        if (text.includes("VG")) return 7.9;
        if (text.includes("G")) return 3.9;
        if (text.includes("AF")) return 2.9;
        if (text.includes("FAIR") || text.includes("FR")) return 1.9;
        if (text.includes("F")) return 11.9;
        if (text.includes("P")) return 0.9;
        return 0;
      };

      const sortedListings = (listingsData || []).sort(
        (a, b) => getGradeScore(b) - getGradeScore(a)
      );
      setListings(sortedListings);
    }

    setLoading(false);
  }

  useEffect(() => {
    fetchPageData();
  }, [rawCoinId]);

  function generateListingSentence(listing: any) {
    const parts: string[] = [];

    if (listing.graded === "ngc/pcgs graded") {
      parts.push("NGC/PCGS Graded");
    } else if (listing.graded === "other graded") {
      parts.push("Other Graded");
    } else {
      parts.push("Raw");
    }

    const isCleanGraded = listing.graded !== "raw" && !listing.is_problem;
    if (isCleanGraded) {
      parts.push(listing.numeric_grade ? `${listing.numeric_grade}` : "");
    } else {
      parts.push(listing.condition || "");
    }

    if (
      isCleanGraded &&
      listing.grade_suffix &&
      listing.grade_suffix !== "normal"
    ) {
      parts.push(listing.grade_suffix);
    }

    if (listing.is_problem && listing.problems) {
      const activeProblems = Object.entries(listing.problems)
        .filter(([_, isActive]) => isActive)
        .map(([probName]) => probName);

      if (activeProblems.length > 0) {
        parts.push(`(${activeProblems.join(", ")})`);
      }
    }

    if (isCleanGraded && listing.color && listing.color !== "none") {
      parts.push(listing.color);
    }

    if (isCleanGraded && listing.designation && listing.designation !== "none") {
      parts.push(listing.designation);
    }

    const descriptiveString = parts.filter(Boolean).join(" ");
    const formattedPrice = `€${parseFloat(listing.price).toFixed(2)}`;

    return `${descriptiveString} ${formattedPrice}`;
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-blue-50 text-black">
        <p className="text-xl font-semibold">Opening trade portal...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen p-8 bg-blue-50 text-black">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-start mb-8">
          <div>
            <h1 className="text-3xl font-bold">{portalTitle}</h1>
            <p className="text-sm text-gray-600 mt-1">
              Active Trade and Sale Listings
            </p>
          </div>

          <div className="flex items-center gap-4">
            {/* SELL ACTION: ONLY Visible if perms >= 10 */}
            {userPerms >= 10 && (
              <div className="flex flex-col items-center">
                <button
                  onClick={() => router.push(`/buy-sell/${rawCoinId}/sell`)}
                  className="bg-green-500 hover:bg-green-600 text-white rounded-full h-12 w-12 flex items-center justify-center text-2xl font-bold shadow-md hover:shadow-lg transition duration-200"
                  title="Create a new listing"
                >
                  +
                </button>
                <span className="text-xs font-bold text-green-700 mt-1">
                  {sellLabel}
                </span>
              </div>
            )}

            <Link
              href="/buy-sell"
              className="text-blue-600 font-semibold underline hover:text-blue-800 transition"
            >
              ← Back to Marketplace
            </Link>
          </div>
        </div>

        {/* Listings Output */}
        <div className="bg-white rounded-lg shadow border p-6">
          <h2 className="text-xl font-bold border-b pb-3 mb-4 text-gray-800">
            Available Listings
          </h2>

          {listings.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <div className="text-4xl mb-4">🤝</div>
              <p className="font-semibold text-gray-800">
                No active listings for {emptySubject}.
              </p>
              <p className="text-sm text-gray-400 mt-1">
                Check back later or list yours if you have permission!
              </p>
            </div>
          ) : (
            <div className="flex flex-col space-y-3">
              {listings.map((listing) => {
                const isSold = listing.status === "sold";
                const sellerPerms = listing.seller_profile?.perms || 1;

                return (
                  <div key={listing.id} className="flex items-center gap-2">
                    <Link
                      href={`/buy-sell/${rawCoinId}/listing/${listing.id}`}
                      className={`font-bold text-lg hover:underline transition truncate ${
                        isSold
                          ? "text-red-600 hover:text-red-800"
                          : "text-green-600 hover:text-green-800"
                      }`}
                    >
                      {generateListingSentence(listing)}{" "}
                      {isSold && "• [SOLD]"}
                    </Link>

                    <UserBadge perms={sellerPerms} showTitle={false} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}