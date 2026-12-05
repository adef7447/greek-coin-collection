"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { achievements, Coin, CatalogTotals } from "../../lib/achievements";
import {
  checkAchievements,
  fetchUserOwnedCoins,
  getCatalogTotals,
} from "../../lib/checkAchievements";

const EMPTY_TOTALS: CatalogTotals = {
  years: {},
  centuries: {},
  yearPointsPool: {},
  decades: {},
  decadePointsPool: {},
  eras: {},
  eraPointsPool: {},
  yearsEasier: {},
  yearEasierPointsPool: {},
  decadesEasier: {},
  decadeEasierPointsPool: {},
  erasEasier: {},
  eraEasierPointsPool: {},
};

export default function AchievementsPage() {
  const router = useRouter();
  const [userCoins, setUserCoins] = useState<Coin[]>([]);
  const [catalogTotals, setCatalogTotals] = useState<CatalogTotals>(EMPTY_TOTALS);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadAchievements() {
      try {
        setLoading(true);
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          router.push("/login");
          return;
        }

        // Sync database achievements & score before displaying
        await checkAchievements(user.id);

        const [totals, ownedCoins] = await Promise.all([
          getCatalogTotals(),
          fetchUserOwnedCoins(user.id),
        ]);

        if (totals) setCatalogTotals(totals);
        if (ownedCoins) setUserCoins(ownedCoins);
      } catch (err) {
        console.error("An error occurred while loading achievements:", err);
      } finally {
        setLoading(false);
      }
    }

    loadAchievements();
  }, [router]);

  // Compute progress, completion, and points once per state update
  const { completedList, notCompletedList } = useMemo(() => {
    const completed: Array<{
      achievement: (typeof achievements)[number];
      progress: { current: number; target: number };
      points: number;
    }> = [];
    const locked: typeof completed = [];

    for (const achievement of achievements) {
      const progress = achievement.getProgress(userCoins, catalogTotals);
      if (progress.target <= 0) continue;

      const points = achievement.getDynamicPoints
        ? achievement.getDynamicPoints(catalogTotals)
        : achievement.points;

      const isCompleted = achievement.check(userCoins, catalogTotals);
      if (isCompleted) {
        completed.push({ achievement, progress, points });
      } else {
        locked.push({ achievement, progress, points });
      }
    }

    return { completedList: completed, notCompletedList: locked };
  }, [userCoins, catalogTotals]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-screen font-mono text-gray-500">
        Syncing collection data metrics...
      </div>
    );
  }

  return (
    <main className="p-6 max-w-7xl mx-auto">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold">Achievements</h1>
        <Link
          href="/"
          className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 transition"
        >
          Back Home
        </Link>
      </div>

      <h2 className="text-2xl font-bold text-green-700 mb-4">
        Completed Achievements ({completedList.length})
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {completedList.map(({ achievement, progress, points }) => (
          <div
            key={achievement.id}
            className="border p-4 rounded shadow bg-green-50 border-green-400 text-green-900"
          >
            <h3 className="text-xl font-bold capitalize">{achievement.name}</h3>
            <p className="mt-1 text-sm opacity-80">Category: {achievement.category}</p>
            <p className="mt-2 font-bold text-sm">Reward: +{points} pts</p>
            <div className="mt-4 flex justify-between items-center bg-green-200/50 px-2 py-1 rounded font-mono text-xs">
              <span>Progress:</span>
              <span>
                {progress.current} / {progress.target}
              </span>
            </div>
            <p className="mt-4 font-bold text-xs flex items-center gap-1 text-green-700">
              <span>✅ Unlocked</span>
            </p>
          </div>
        ))}
      </div>

      <div className="my-10 border-t border-gray-200"></div>

      <h2 className="text-2xl font-bold text-gray-600 mb-4">
        Locked Milestones ({notCompletedList.length})
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {notCompletedList.map(({ achievement, progress, points }) => (
          <div
            key={achievement.id}
            className="border border-gray-200 p-4 rounded shadow bg-white text-gray-800"
          >
            <h3 className="text-xl font-bold capitalize text-gray-700">
              {achievement.name}
            </h3>
            <p className="mt-1 text-sm text-gray-400">Category: {achievement.category}</p>
            <p className="mt-2 font-bold text-sm text-gray-600">Reward: {points} pts</p>
            <div className="mt-4 flex justify-between items-center bg-gray-100 px-2 py-1 rounded font-mono text-xs text-gray-600">
              <span>Progress:</span>
              <span>
                {progress.current} / {progress.target}
              </span>
            </div>
            <p className="mt-4 font-bold text-xs text-gray-400">Locked</p>
          </div>
        ))}
      </div>
    </main>
  );
}