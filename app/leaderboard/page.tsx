"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import UserBadge from "@/app/src/components/UserBadge";
import {
  BEST_OF_SITE_ID,
  getBestOfSiteCollection,
} from "../../lib/bestOfSite";

// Linear permission rank mapping
const PERM_RANKS = [0, 1, 10, 20, 30, 40, 50, 100, 110, 150, 200, 1000];

export default function Leaderboard() {
  const [players, setPlayers] = useState<any[]>([]);
  const [bestOfSiteScore, setBestOfSiteScore] = useState<number>(0);
  const [bestOfSiteCoins, setBestOfSiteCoins] = useState<number>(0);
  const [currentUserPerms, setCurrentUserPerms] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  async function getLeaderboardAndUser() {
    try {
      setLoading(true);

      // 1. Fetch current logged-in user's permission level
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("perms")
          .eq("id", user.id)
          .single();

        setCurrentUserPerms(profile?.perms ?? 0);
      } else {
        setCurrentUserPerms(0);
      }

      // 2. Fetch real players and Best_of_site stats in parallel
      const [profilesRes, bestOfSite] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, display_name, score, perms")
          .order("score", { ascending: false }),
        getBestOfSiteCollection(),
      ]);

      if (profilesRes.error) {
        console.error("Error fetching leaderboard profiles:", profilesRes.error);
      } else {
        // Ensure Best_of_site never appears in normal or verified leaderboards
        const realPlayers = (profilesRes.data || []).filter(
          (p) =>
            (p.display_name || "").trim().toLowerCase() !==
            BEST_OF_SITE_ID.toLowerCase()
        );
        setPlayers(realPlayers);
      }

      setBestOfSiteScore(bestOfSite.totalScore);
      setBestOfSiteCoins(bestOfSite.coinCount);
    } catch (err) {
      console.error("Unexpected error building leaderboard:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    getLeaderboardAndUser();
  }, []);

  const canViewOtherBinders = currentUserPerms >= 20;
  const canViewBestOfSite = currentUserPerms > 0;

  // Filter out the verified members list (Perm 30 and above)
  const verifiedPlayers = players.filter((player) => (player.perms || 0) >= 30);

  function getPromoteTarget(currentPerms: number) {
    const idx = PERM_RANKS.indexOf(currentPerms);
    if (idx !== -1 && idx < PERM_RANKS.length - 1) {
      return PERM_RANKS[idx + 1];
    }
    return null;
  }

  function getDemoteTarget(currentPerms: number) {
    const idx = PERM_RANKS.indexOf(currentPerms);
    if (idx !== -1 && idx > 0) {
      return PERM_RANKS[idx - 1];
    }
    return null;
  }

  function checkCanPromote(modPerms: number, playerPerms: number): boolean {
    const target = getPromoteTarget(playerPerms);
    if (target === null) return false;

    if (modPerms >= 1000) return playerPerms < 200;
    if (modPerms >= 200) return playerPerms < 100;
    if (modPerms >= 150) return playerPerms < 50;
    if (modPerms >= 110) return playerPerms < 40;
    if (modPerms >= 100) return playerPerms < 30;
    return false;
  }

  function checkCanDemote(modPerms: number, playerPerms: number): boolean {
    const target = getDemoteTarget(playerPerms);
    if (target === null) return false;

    if (modPerms >= 1000) return playerPerms < 1000;
    if (modPerms >= 200) return playerPerms < 200;
    if (modPerms >= 150) return playerPerms < 150;
    if (modPerms >= 110) return playerPerms < 110;
    if (modPerms >= 100) return playerPerms <= 30;
    return false;
  }

  async function handleRankChange(
    targetUserId: string,
    targetPermValue: number,
    actionType: "promote" | "demote"
  ) {
    try {
      setActionLoadingId(targetUserId);

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        alert("Session unauthenticated or expired.");
        return;
      }

      const { data: verifiedProfile } = await supabase
        .from("profiles")
        .select("perms")
        .eq("id", user.id)
        .single();

      const freshModPerms = verifiedProfile?.perms || 1;
      const targetPlayer = players.find((p) => p.id === targetUserId);
      if (!targetPlayer) return;

      const isAllowed =
        actionType === "promote"
          ? checkCanPromote(freshModPerms, targetPlayer.perms || 0)
          : checkCanDemote(freshModPerms, targetPlayer.perms || 0);

      if (!isAllowed) {
        alert(
          "Security Error: Action denied. Your current rank does not possess clearance for this operation."
        );
        return;
      }

      const { error } = await supabase.rpc("update_user_rank", {
        target_user_id: targetUserId,
        target_perm: targetPermValue,
        action_type: actionType,
      });

      if (error) {
        alert(`Database execution rejection: ${error.message}`);
      } else {
        await getLeaderboardAndUser();
      }
    } catch (err: any) {
      console.error(err);
      alert(`Execution Error: ${err?.message || err}`);
    } finally {
      setActionLoadingId(null);
    }
  }

  const renderRow = (player: any, index: number, scopeKey: string) => {
    const pPerms = player.perms || 0;
    const nextRank = getPromoteTarget(pPerms);
    const prevRank = getDemoteTarget(pPerms);

    const showPromote = checkCanPromote(currentUserPerms, pPerms) && nextRank !== null;
    const showDemote = checkCanDemote(currentUserPerms, pPerms) && prevRank !== null;

    return (
      <div
        key={`${scopeKey}-${player.id || index}`}
        className="flex flex-col md:flex-row md:items-center justify-between border-b last:border-b-0 py-3.5 gap-3 text-lg"
      >
        <div className="flex items-center flex-1 min-w-0">
          <div className="w-12 font-bold text-gray-700 text-center md:text-left shrink-0">
            {index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : `#${index + 1}`}
          </div>

          <div className="flex items-center gap-2.5 text-left px-2 font-medium truncate">
            {canViewOtherBinders ? (
              <Link
                href={`/my-coins?userId=${player.id}`}
                className="text-blue-600 hover:text-blue-800 hover:underline transition truncate"
              >
                {player.display_name || "Anonymous Collector"}
              </Link>
            ) : (
              <span className="text-gray-900 truncate">
                {player.display_name || "Anonymous Collector"}
              </span>
            )}
            <UserBadge perms={pPerms} />
          </div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-6 shrink-0 pl-12 md:pl-0">
          {(showPromote || showDemote) && (
            <div className="flex items-center gap-1.5 bg-gray-50 p-1 rounded-lg border border-gray-100">
              {showPromote && (
                <button
                  disabled={actionLoadingId !== null}
                  onClick={() => handleRankChange(player.id, nextRank!, "promote")}
                  className="px-2.5 py-1 text-xs font-bold rounded bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 disabled:opacity-50 transition"
                >
                  Promote
                </button>
              )}
              {showDemote && (
                <button
                  disabled={actionLoadingId !== null}
                  onClick={() => handleRankChange(player.id, prevRank!, "demote")}
                  className="px-2.5 py-1 text-xs font-bold rounded bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 disabled:opacity-50 transition"
                >
                  Demote
                </button>
              )}
            </div>
          )}

          <div className="font-black text-gray-900 tabular-nums text-right min-w-[70px]">
            {player.score ? player.score.toLocaleString() : "0"}
          </div>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-blue-50 text-black">
        <p className="text-xl font-semibold">Loading ranks and standings...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen p-8 bg-blue-50 text-black space-y-8">
      {/* Page Header */}
      <div className="max-w-4xl mx-auto flex justify-between items-center">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-gray-900">Leaderboard</h1>
          <p className="text-sm text-gray-500 mt-1">
            Collector tier ranks and administrative moderation logs
          </p>
        </div>

        <Link
          href="/"
          className="bg-blue-600 text-white px-5 py-2.5 rounded-lg font-semibold hover:bg-blue-700 shadow-sm transition duration-150"
        >
          Back Home
        </Link>
      </div>

      <div className="max-w-4xl mx-auto space-y-10">
        {/* 0. Featured Community Registry: Best_of_site */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold text-amber-800 tracking-wide uppercase text-sm">
              🏆 Site Finest Registry
            </h2>
            <span className="bg-amber-100 text-amber-900 text-xs font-bold px-2 py-0.5 rounded-full">
              {bestOfSiteCoins} Graded Coins
            </span>
          </div>

          <div className="bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-50 rounded-xl shadow border-2 border-amber-300 p-4">
            <div className="flex items-center justify-between gap-4 text-lg">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 text-center text-2xl shrink-0">👑</div>
                <div className="flex flex-col min-w-0">
                  {canViewBestOfSite ? (
                    <Link
                      href={`/my-coins?userId=${BEST_OF_SITE_ID}`}
                      className="text-amber-900 font-extrabold hover:text-amber-700 hover:underline transition truncate"
                    >
                      {BEST_OF_SITE_ID}
                    </Link>
                  ) : (
                    <span className="text-amber-900 font-extrabold truncate">
                      {BEST_OF_SITE_ID}
                    </span>
                  )}
                  <span className="text-xs text-amber-800/80 font-medium">
                    Highest-graded community coins across the entire site
                  </span>
                </div>
              </div>

              <div className="font-black text-amber-950 tabular-nums text-right min-w-[70px]">
                {bestOfSiteScore.toLocaleString()}
              </div>
            </div>
          </div>
        </section>

        {/* 1. Verified Members Leaderboard (Perm >= 30) */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold text-gray-800 tracking-wide uppercase text-sm">
              🛡️ Verified Members Leaderboard
            </h2>
            <span className="bg-blue-100 text-blue-800 text-xs font-bold px-2 py-0.5 rounded-full">
              Perm 30+
            </span>
          </div>

          <div className="bg-white rounded-xl shadow border border-gray-200 p-4">
            {verifiedPlayers.length === 0 ? (
              <p className="text-gray-500 text-sm py-4 text-center italic">
                No verified members recorded yet.
              </p>
            ) : (
              verifiedPlayers.map((player, index) => renderRow(player, index, "verified"))
            )}
          </div>
        </section>

        {/* 2. Global Leaderboard (All Permissions) */}
        <section className="space-y-3">
          <h2 className="text-xl font-extrabold text-gray-800 tracking-wide uppercase text-sm">
            🌍 Global Standings (All Members)
          </h2>

          <div className="bg-white rounded-xl shadow border border-gray-200 p-4">
            {players.length === 0 ? (
              <p className="text-gray-500 text-sm py-4 text-center italic">
                No registered collectors found.
              </p>
            ) : (
              players.map((player, index) => renderRow(player, index, "global"))
            )}
          </div>
        </section>
      </div>
    </main>
  );
}