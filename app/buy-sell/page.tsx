"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";

const DEFAULT_COUNTRY_ID = 1; // Greece

interface CountryOption {
  id: number;
  name: string;
}

interface MarketplaceItem {
  key: string;
  href: string;
  name: string;
  year: number | null;
  kind: "coin" | "set" | "lots" | "other";
  activeCount: number;
  soldCount: number;
}

export default function BuySellPage() {
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [selectedCountryId, setSelectedCountryId] =
    useState<number>(DEFAULT_COUNTRY_ID);
  const [items, setItems] = useState<MarketplaceItem[]>([]);
  const [loading, setLoading] = useState(true);

  async function fetchCountries() {
    const { data, error } = await supabase
      .from("countries")
      .select("id, name")
      .order("id", { ascending: true });

    if (error) {
      console.error("Error fetching countries:", error.message);
      return;
    }

    const list = (data || []) as CountryOption[];
    // Put real countries first (1, 2, 3...) and Unassigned (0) at the bottom of the dropdown
    const ordered = [
      ...list.filter((c) => c.id > 0),
      ...list.filter((c) => c.id === 0),
    ];
    setCountries(ordered);

    if (ordered.length > 0 && !ordered.some((c) => c.id === DEFAULT_COUNTRY_ID)) {
      setSelectedCountryId(ordered[0].id);
    }
  }

  async function fetchCatalogForCountry(countryId: number) {
    setLoading(true);

    // 1. Fetch all coins for this country past Supabase's 1,000-row cap
    const allCoins: any[] = [];
    const chunkSize = 1000;
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from("coins")
        .select("id, name, year, denomination, active_count, sold_count")
        .eq("country_id", countryId)
        .not("name", "is", null)
        .order("year", { ascending: true })
        .order("denomination", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + chunkSize - 1);

      if (error) {
        console.error("Error fetching marketplace coins:", error.message);
        break;
      }
      if (!data || data.length === 0) break;

      allCoins.push(...data);
      if (data.length < chunkSize) break;
      from += chunkSize;
    }

    // 2. Fetch sets and live Lots/Other listing statuses in parallel
    const [setsRes, specialListingsRes] = await Promise.all([
      supabase
        .from("sets")
        .select("id, name, year, active_count, sold_count")
        .eq("country", countryId)
        .order("year", { ascending: true })
        .order("id", { ascending: true }),
      supabase
        .from("coin_listings")
        .select("category, status")
        .eq("country_id", countryId)
        .in("category", ["lots", "other"]),
    ]);

    if (setsRes.error) {
      console.error("Error fetching sets:", setsRes.error.message);
    }
    if (specialListingsRes.error) {
      console.error(
        "Error fetching lots/other counts:",
        specialListingsRes.error.message
      );
    }

    const setsList = setsRes.data || [];
    const specialRows = specialListingsRes.data || [];

    // 3. Group coins & sets by year so sets always appear last within their year (sorted by id)
    const yearsSet = new Set<number>();
    const coinsByYear = new Map<number, any[]>();
    const setsByYear = new Map<number, any[]>();

    for (const c of allCoins) {
      const y = Number(c.year);
      yearsSet.add(y);
      if (!coinsByYear.has(y)) coinsByYear.set(y, []);
      coinsByYear.get(y)!.push(c);
    }

    for (const s of setsList) {
      const y = Number(s.year);
      yearsSet.add(y);
      if (!setsByYear.has(y)) setsByYear.set(y, []);
      setsByYear.get(y)!.push(s);
    }

    const sortedYears = Array.from(yearsSet).sort((a, b) => a - b);
    const merged: MarketplaceItem[] = [];

    for (const year of sortedYears) {
      const yearCoins = (coinsByYear.get(year) || []).sort((a, b) => {
        const denomDiff = Number(a.denomination) - Number(b.denomination);
        if (Math.abs(denomDiff) > 1e-6) return denomDiff;
        return Number(a.id) - Number(b.id);
      });

      for (const coin of yearCoins) {
        merged.push({
          key: `coin-${coin.id}`,
          href: `/buy-sell/${coin.id}`,
          name: coin.name,
          year,
          kind: "coin",
          activeCount: coin.active_count ?? 0,
          soldCount: coin.sold_count ?? 0,
        });
      }

      const yearSets = (setsByYear.get(year) || []).sort(
        (a, b) => Number(a.id) - Number(b.id)
      );

      for (const setItem of yearSets) {
        merged.push({
          key: `set-${setItem.id}`,
          href: `/buy-sell/set-${setItem.id}`,
          name: setItem.name,
          year,
          kind: "set",
          activeCount: setItem.active_count ?? 0,
          soldCount: setItem.sold_count ?? 0,
        });
      }
    }

    // 4. Compute live active/sold counts for Lots and Other and append at the end
    const countFor = (cat: "lots" | "other") => {
      let active = 0;
      let sold = 0;
      for (const row of specialRows) {
        if (row.category !== cat) continue;
        if (row.status === "sold") sold++;
        else active++;
      }
      return { active, sold };
    };

    const lotsCounts = countFor("lots");
    const otherCounts = countFor("other");

    merged.push(
      {
        key: `lots-${countryId}`,
        href: `/buy-sell/lots-${countryId}`,
        name: "Lots",
        year: null,
        kind: "lots",
        activeCount: lotsCounts.active,
        soldCount: lotsCounts.sold,
      },
      {
        key: `other-${countryId}`,
        href: `/buy-sell/other-${countryId}`,
        name: "Other",
        year: null,
        kind: "other",
        activeCount: otherCounts.active,
        soldCount: otherCounts.sold,
      }
    );

    setItems(merged);
    setLoading(false);
  }

  useEffect(() => {
    fetchCountries();
  }, []);

  useEffect(() => {
    fetchCatalogForCountry(selectedCountryId);
  }, [selectedCountryId]);

  const selectedCountryLabel = useMemo(() => {
    if (selectedCountryId === 0) return "Unassigned (Multi-Country)";
    const match = countries.find((c) => c.id === selectedCountryId);
    return match ? match.name : "Greece";
  }, [countries, selectedCountryId]);

  return (
    <main className="min-h-screen p-8 bg-blue-50 text-black">
      <div className="max-w-4xl mx-auto">
        {/* Header Section */}
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-4xl font-bold">Coin Marketplace</h1>
            <p className="text-sm text-gray-600 mt-1">
              Select a coin, official set, or category below to browse available trades or create a listing.
            </p>
          </div>

          <Link
            href="/"
            className="text-blue-600 font-semibold underline hover:text-blue-800 transition"
          >
            ← Main Collection
          </Link>
        </div>

        {/* Country Selector */}
        <div className="flex justify-center mb-6">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-white border border-blue-200 shadow-sm">
            <label
              htmlFor="marketplace-country-select"
              className="text-sm font-semibold text-blue-900"
            >
              Country:
            </label>
            <select
              id="marketplace-country-select"
              value={selectedCountryId}
              onChange={(e) => setSelectedCountryId(Number(e.target.value))}
              className="border border-blue-200 rounded px-2.5 py-1 text-sm font-semibold bg-blue-50 text-blue-950 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              {countries.length === 0 ? (
                <option value={DEFAULT_COUNTRY_ID}>Greece</option>
              ) : (
                countries.map((country) => (
                  <option key={country.id} value={country.id}>
                    {country.id === 0
                      ? "Unassigned (Multi-Country)"
                      : country.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Marketplace Catalog List */}
        <div className="bg-white rounded-lg shadow border p-6">
          <h2 className="text-xl font-bold border-b pb-3 mb-4 text-gray-800">
            {selectedCountryLabel} — Select an Item
          </h2>

          {loading ? (
            <div className="text-center py-8 text-gray-500 font-medium">
              Loading marketplace catalog...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {items.map((item) => {
                const isSet = item.kind === "set";
                const isSpecial = item.kind === "lots" || item.kind === "other";

                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    className={`p-3 border rounded-lg transition text-left font-medium flex justify-between items-center group ${
                      isSet
                        ? "bg-amber-50/70 border-amber-200 hover:bg-amber-100/70 hover:border-amber-400 text-amber-950"
                        : isSpecial
                        ? "bg-indigo-50/70 border-indigo-200 hover:bg-indigo-100/70 hover:border-indigo-400 text-indigo-950"
                        : "bg-gray-50 hover:bg-blue-50 hover:border-blue-300 text-gray-700"
                    }`}
                  >
                    <span className="group-hover:text-blue-700 transition flex items-center gap-2 min-w-0">
                      <span className="truncate">{item.name}</span>
                      {isSet && (
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 shrink-0">
                          Set
                        </span>
                      )}
                      <span className="text-xs flex items-center gap-1 font-normal shrink-0">
                        <span className="text-green-600 font-bold">
                          ({item.activeCount})
                        </span>
                        <span className="text-red-600 font-bold">
                          ({item.soldCount})
                        </span>
                      </span>
                    </span>
                    <span className="text-xs text-gray-400 group-hover:text-blue-400 transition shrink-0 ml-2">
                      Trade →
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}