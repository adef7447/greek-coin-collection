import { createClient } from "@supabase/supabase-js";
import {
  achievements,
  Coin,
  computeCatalogTotals,
  getScoreFromRarity,
} from "../lib/achievements";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const CHUNK_SIZE = 1000;

async function fetchAll<T>(
  fetchChunk: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await fetchChunk(from, from + CHUNK_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;

    rows.push(...data);
    if (data.length < CHUNK_SIZE) break;
    from += CHUNK_SIZE;
  }

  return rows;
}

async function main() {
  console.log("Fetching master coins and profiles...");

  const [masterCoins, profiles] = await Promise.all([
    fetchAll<{ id: number; year: number; rarity: number }>((from, to) =>
      supabase.from("coins").select("id, year, rarity").range(from, to)
    ),
    fetchAll<{ id: string; display_name: string | null; score: number | null }>((from, to) =>
      supabase.from("profiles").select("id, display_name, score").range(from, to)
    ),
  ]);

  const catalogTotals = computeCatalogTotals(masterCoins);
  console.log(`Loaded ${masterCoins.length} coins and ${profiles.length} profiles.\n`);

  for (const profile of profiles) {
    // 1. Read user's coins (never modifies user_coins)
    const rawUserCoins = await fetchAll<any>((from, to) =>
      supabase
        .from("user_coins")
        .select("condition, coins (id, year, rarity, metal)")
        .eq("user_id", profile.id)
        .range(from, to)
    );

    const ownedCoins: Coin[] = rawUserCoins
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

    // 2. Calculate coin score
    const coinScore = ownedCoins.reduce(
      (sum, c) => sum + getScoreFromRarity(c.rarity),
      0
    );

    // 3. Evaluate all valid achievements from scratch
    const validAchievements: Array<{
      user_id: string;
      achievement_name: string;
      points: number;
    }> = [];

    let achievementScore = 0;

    for (const achievement of achievements) {
      if (achievement.check(ownedCoins, catalogTotals)) {
        const pts = achievement.getDynamicPoints
          ? achievement.getDynamicPoints(catalogTotals)
          : achievement.points;

        validAchievements.push({
          user_id: profile.id,
          achievement_name: achievement.name,
          points: pts,
        });
        achievementScore += pts;
      }
    }

    const totalScore = coinScore + achievementScore;

    // 4. Replace user_achievements cleanly for this user
    const { error: delError } = await supabase
      .from("user_achievements")
      .delete()
      .eq("user_id", profile.id);

    if (delError) {
      console.error(`Failed clearing achievements for ${profile.display_name}:`, delError);
      continue;
    }

    if (validAchievements.length > 0) {
      const { error: insError } = await supabase
        .from("user_achievements")
        .insert(validAchievements);

      if (insError) {
        console.error(`Failed inserting achievements for ${profile.display_name}:`, insError);
        continue;
      }
    }

    // 5. Overwrite profiles.score with the exact recalculated total
    const { error: scoreError } = await supabase
      .from("profiles")
      .update({ score: totalScore })
      .eq("id", profile.id);

    if (scoreError) {
      console.error(`Failed updating score for ${profile.display_name}:`, scoreError);
      continue;
    }

    console.log(
      `${profile.display_name || profile.id}: ${profile.score ?? 0} -> ${totalScore} ` +
        `(coins: ${coinScore}, achievements: ${achievementScore} [${validAchievements.length} unlocked])`
    );
  }

  console.log("\nDone! All scores and achievements recalculated.");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});