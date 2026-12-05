import { supabase } from "./supabase";
import {
  achievements,
  CatalogTotals,
  Coin,
  computeCatalogTotals,
} from "./achievements";

const CHUNK_SIZE = 1000;

// Per-user serialization lock to prevent overlapping race conditions / double awards
const inFlightChecks = new Map<string, Promise<void>>();

// Fetch all rows past Supabase's 1,000-row default cap
async function fetchAllRows<T>(
  fetchChunk: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<{ data: T[] | null; error: any }> {
  const allRows: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await fetchChunk(from, from + CHUNK_SIZE - 1);
    if (error) return { data: null, error };
    if (!data || data.length === 0) break;

    allRows.push(...data);
    if (data.length < CHUNK_SIZE) break;
    from += CHUNK_SIZE;
  }

  return { data: allRows, error: null };
}

export async function getCatalogTotals(): Promise<CatalogTotals | null> {
  const { data: masterCoins, error } = await fetchAllRows<{
    id: number;
    year: number;
    rarity: number;
  }>((from, to) =>
    supabase.from("coins").select("id, year, rarity").range(from, to)
  );

  if (error || !masterCoins) {
    console.error("Error fetching master coins:", error);
    return null;
  }

  return computeCatalogTotals(masterCoins);
}

export async function fetchUserOwnedCoins(userId: string): Promise<Coin[] | null> {
  const { data, error } = await fetchAllRows<any>((from, to) =>
    supabase
      .from("user_coins")
      .select(`condition, coins (id, year, rarity, metal)`)
      .eq("user_id", userId)
      .range(from, to)
  );

  if (error || !data) {
    console.error("Error fetching user coins:", error);
    return null;
  }

  return data
    .map((row: any) => {
      const coin = Array.isArray(row.coins) ? row.coins[0] : row.coins;
      if (!coin) return null;
      return {
        id: coin.id,
        year: Number(coin.year),
        rarity: Number(coin.rarity),
        metal: coin.metal || "",
        condition: Number(row.condition),
      };
    })
    .filter((c): c is Coin => c !== null);
}

async function runCheckAchievements(userId: string): Promise<void> {
  const [catalogTotals, ownedCoins, achievementsResponse] = await Promise.all([
    getCatalogTotals(),
    fetchUserOwnedCoins(userId),
    fetchAllRows<{ achievement_name: string; points: number | null }>((from, to) =>
      supabase
        .from("user_achievements")
        .select("achievement_name, points")
        .eq("user_id", userId)
        .range(from, to)
    ),
  ]);

  if (!catalogTotals || !ownedCoins || achievementsResponse.error || !achievementsResponse.data) {
    if (achievementsResponse.error) {
      console.error("Error fetching user achievements:", achievementsResponse.error);
    }
    return;
  }

  const unlockedMap = new Map<string, number | null>(
    achievementsResponse.data.map((a) => [a.achievement_name, a.points])
  );

  const achievementsToInsert: Array<{
    user_id: string;
    achievement_name: string;
    points: number;
  }> = [];
  const achievementsToDelete: Array<{ name: string; pointsToDeduct: number }> = [];

  for (const achievement of achievements) {
    const completed = achievement.check(ownedCoins, catalogTotals);
    const dynamicPointsSnapshot = achievement.getDynamicPoints
      ? achievement.getDynamicPoints(catalogTotals)
      : achievement.points;

    const alreadyUnlocked = unlockedMap.has(achievement.name);

    if (completed && !alreadyUnlocked) {
      achievementsToInsert.push({
        user_id: userId,
        achievement_name: achievement.name,
        points: dynamicPointsSnapshot,
      });
    } else if (!completed && alreadyUnlocked) {
      const previouslyAwardedPoints = unlockedMap.get(achievement.name);
      achievementsToDelete.push({
        name: achievement.name,
        pointsToDeduct: previouslyAwardedPoints ?? dynamicPointsSnapshot,
      });
    }
  }

  // Apply DB mutations sequentially and only adjust score for operations that succeed
  let appliedScoreDelta = 0;

  if (achievementsToInsert.length > 0) {
    const { error: insertError } = await supabase
      .from("user_achievements")
      .insert(achievementsToInsert);

    if (insertError) {
      console.error("Error inserting newly unlocked achievements:", insertError);
    } else {
      appliedScoreDelta += achievementsToInsert.reduce((sum, a) => sum + a.points, 0);
    }
  }

  if (achievementsToDelete.length > 0) {
    const { error: deleteError } = await supabase
      .from("user_achievements")
      .delete()
      .eq("user_id", userId)
      .in(
        "achievement_name",
        achievementsToDelete.map((a) => a.name)
      );

    if (deleteError) {
      console.error("Error revoking canceled achievements:", deleteError);
    } else {
      appliedScoreDelta -= achievementsToDelete.reduce(
        (sum, a) => sum + a.pointsToDeduct,
        0
      );
    }
  }

  // Use increment_score with signed amount (positive to award, negative to deduct)
  if (appliedScoreDelta !== 0) {
    const { error: scoreError } = await supabase.rpc("increment_score", {
      user_id_input: userId,
      amount: appliedScoreDelta,
    });

    if (scoreError) {
      console.error("Error updating profile score for achievements:", scoreError);
    }
  }
}

export async function checkAchievements(userId: string): Promise<void> {
  const previous = inFlightChecks.get(userId) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(() => runCheckAchievements(userId));

  inFlightChecks.set(userId, next);

  try {
    await next;
  } finally {
    if (inFlightChecks.get(userId) === next) {
      inFlightChecks.delete(userId);
    }
  }
}