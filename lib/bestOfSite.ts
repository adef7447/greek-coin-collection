import { supabase } from "./supabase";
import {
  achievements,
  Coin,
  computeCatalogTotals,
  getScoreFromRarity,
} from "./achievements";

// Easily adjustable minimum grader weight required for Best_of_site eligibility
export const BEST_OF_SITE_MIN_GRADER_WEIGHT = 10;
export const BEST_OF_SITE_ID = "Best_of_site";

const NUMERIC_GRADES = [
  1, 2, 3, 4, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 53, 55, 58, 60,
  61, 62, 63, 64, 65, 66, 67, 68, 69, 70,
];

const DETAILS_GRADE_MAP: Record<string, number> = {
  P: 1,
  FR: 2,
  AG: 3,
  G: 4,
  VG: 8,
  F: 12,
  VF: 20,
  XF: 40,
  AU: 50,
  UNC: 60,
};

const STRIKE_MAP: Record<string, number> = {
  Normal: 10,
  "Proof-like": 20,
  "Deep Mirror Proof-like": 30,
  Proof: 50,
  "Proof Cameo": 60,
  "Deep Mirror Proof Cameo": 80,
};

interface CoinPhotoRow {
  id: number;
  coin_id: number;
  owner: string | null;
  obverse_url: string;
  reverse_url: string | null;
  condition_score: number;
  total_grader_weight: number;
  beauty_score: number;
  color_score: number;
  proof_score: number;
  cleaning: number;
  polishing: number;
  environmental_damage: number;
  holed: number;
  bent: number;
  damaged: number;
  altered: number;
}

interface GradeStep {
  baseGrade: number;
  isPlus: boolean;
  value: number;
  label: string;
}

const GRADE_STEPS: GradeStep[] = (() => {
  const steps: GradeStep[] = [];
  for (let i = 0; i < NUMERIC_GRADES.length; i++) {
    const g = NUMERIC_GRADES[i];
    steps.push({ baseGrade: g, isPlus: false, value: g, label: `${g}` });
    if (g < 70 && i < NUMERIC_GRADES.length - 1) {
      const nextG = NUMERIC_GRADES[i + 1];
      steps.push({
        baseGrade: g,
        isPlus: true,
        value: g + (nextG - g) * 0.5,
        label: `${g}+`,
      });
    }
  }
  return steps;
})();

function getGradePrefix(val: number): string {
  if (val >= 60) return "MS";
  if (val >= 50) return "AU";
  if (val >= 40) return "XF";
  if (val >= 25) return "VF";
  if (val >= 12) return "F";
  if (val >= 8) return "VG";
  if (val >= 4) return "G";
  if (val === 3) return "AG";
  if (val === 2) return "FR";
  return "P";
}

function snapConditionScore(score: number): { step: GradeStep; stepIndex: number } {
  if (score <= GRADE_STEPS[0].value) {
    return { step: GRADE_STEPS[0], stepIndex: 0 };
  }
  const lastIdx = GRADE_STEPS.length - 1;
  if (score >= GRADE_STEPS[lastIdx].value) {
    return { step: GRADE_STEPS[lastIdx], stepIndex: lastIdx };
  }

  for (let i = 0; i < lastIdx; i++) {
    const curr = GRADE_STEPS[i];
    const next = GRADE_STEPS[i + 1];
    if (score >= curr.value && score <= next.value) {
      const span = next.value - curr.value;
      const cutoff = !curr.isPlus
        ? curr.value + span * 0.75
        : curr.value + span * 0.25;
      return score < cutoff
        ? { step: curr, stepIndex: i }
        : { step: next, stepIndex: i + 1 };
    }
  }

  return { step: GRADE_STEPS[0], stepIndex: 0 };
}

// Map Sheldon 1-70 grade to binder 1-13 condition scale for achievements & display
function sheldonToBinderCondition(sheldonVal: number): number {
  if (sheldonVal >= 67) return 13; // HU
  if (sheldonVal >= 65) return 12; // BU
  if (sheldonVal >= 63) return 11; // MU
  if (sheldonVal >= 60) return 10; // LU
  if (sheldonVal >= 50) return 9;  // AU
  if (sheldonVal >= 40) return 8;  // XF
  if (sheldonVal >= 20) return 7;  // VF
  if (sheldonVal >= 12) return 6;  // F
  if (sheldonVal >= 8) return 5;   // VG
  if (sheldonVal >= 4) return 4;   // G
  if (sheldonVal >= 3) return 3;   // AG
  if (sheldonVal >= 2) return 2;   // FR
  return 1;                        // P
}

export interface EvaluatedPhotoGrade {
  gradeScore: number;
  gradeLabel: string;
  binderCondition: number;
  isDetails: boolean;
  damages: string[];
}

// Compute a coin photo's ranking score (P = 1 .. MS70 = 30, + bonuses, - capped penalties, + 100)
export function evaluateCoinPhotoGrade(photo: CoinPhotoRow): EvaluatedPhotoGrade {
  const weight = photo.total_grader_weight > 0 ? photo.total_grader_weight : 1;

  const isDetails =
    photo.cleaning > 0 ||
    photo.polishing > 0 ||
    photo.environmental_damage > 0 ||
    photo.holed > 0 ||
    photo.bent > 0 ||
    photo.damaged > 0 ||
    photo.altered > 0;

  const snapped = snapConditionScore(photo.condition_score);

  let closestDetailsKey = "VF";
  let minDetailsDiff = Infinity;
  for (const [k, val] of Object.entries(DETAILS_GRADE_MAP)) {
    const diff = Math.abs(val - photo.condition_score);
    if (diff < minDetailsDiff) {
      minDetailsDiff = diff;
      closestDetailsKey = k;
    }
  }

  // Base grade on 1..30 ladder (P = 1, MS70 = 30)
  const baseSheldon = isDetails
    ? DETAILS_GRADE_MAP[closestDetailsKey]
    : snapped.step.baseGrade;
  const baseLadderIndex = NUMERIC_GRADES.indexOf(baseSheldon);
  let score = baseLadderIndex !== -1 ? baseLadderIndex + 1 : 1;

  // Popular strike & color
  let popStrike = "Normal";
  let minStrikeDiff = Infinity;
  for (const [k, val] of Object.entries(STRIKE_MAP)) {
    const diff = Math.abs(val - photo.proof_score);
    if (diff < minStrikeDiff) {
      minStrikeDiff = diff;
      popStrike = k;
    }
  }

  const colorRatio = photo.color_score / weight;
  let popColor = "Normal/BN";
  if (colorRatio >= 1.5) popColor = "RD";
  else if (colorRatio >= 0.5) popColor = "RB";

  const popHasStar = photo.beauty_score > 0;

  // Positive bonuses (apply to non-details coins)
  if (!isDetails) {
    if (snapped.step.isPlus) score += 0.5;
    if (popHasStar) score += 0.5;

    if (popColor === "RD") score += 1.01;
    else if (popColor === "RB") score += 0.51;

    if (popStrike === "Proof-like") score += 0.51;
    else if (popStrike === "Deep Mirror Proof-like") score += 1.01;
    else if (popStrike === "Proof Cameo") score += 0.51;
    else if (popStrike === "Deep Mirror Proof Cameo") score += 1.01;
  }

  // Negative penalties
  const negatives: number[] = [];
  const damages: string[] = [];

  if (photo.cleaning > 0) {
    const harsh = photo.cleaning / weight >= 1.5;
    negatives.push(harsh ? 3 : 2);
    damages.push(harsh ? "Harshly Cleaned" : "Cleaned");
  }
  if (photo.polishing > 0) {
    const harsh = photo.polishing / weight >= 1.5;
    negatives.push(harsh ? 3.5 : 3);
    damages.push(harsh ? "Harshly Polished" : "Polished");
  }
  if (photo.environmental_damage > 0) {
    const heavy = photo.environmental_damage / weight >= 1.5;
    negatives.push(heavy ? 4 : 3);
    damages.push(heavy ? "Heavy Environmental Damage" : "Environmental Damage");
  }
  if (photo.holed > 0) {
    negatives.push(5);
    damages.push("Holed");
  }
  if (photo.bent > 0) {
    negatives.push(2);
    damages.push("Bent");
  }
  if (photo.damaged > 0) {
    negatives.push(5);
    damages.push("Damaged");
  }
  if (photo.altered > 0) {
    negatives.push(3);
    damages.push("Altered");
  }

  if (negatives.length > 0) {
    negatives.sort((a, b) => b - a);
    const highest = negatives[0];
    const othersSum = negatives.slice(1).reduce((sum, n) => sum + n, 0);
    const totalPenalty = Math.min(6.5, highest + othersSum * 0.2);
    score -= totalPenalty;
  }

  // Always add +100 so score is never negative
  score = Number((score + 100).toFixed(2));

  const gradeLabel = isDetails
    ? `${closestDetailsKey} Details${damages.length ? ` (${damages.join(", ")})` : ""}`
    : `${getGradePrefix(snapped.step.baseGrade)} ${snapped.step.label}${
        popHasStar ? "*" : ""
      }${popStrike !== "Normal" ? ` ${popStrike}` : ""}${
        popColor !== "Normal/BN" ? ` ${popColor}` : ""
      }`;

  return {
    gradeScore: score,
    gradeLabel,
    binderCondition: sheldonToBinderCondition(baseSheldon),
    isDetails,
    damages,
  };
}

export interface BestOfSiteEntry {
  photo: CoinPhotoRow;
  coin: {
    id: number;
    name: string;
    year: number;
    denomination: number;
    metal: string;
    obverse_url: string;
    reverse_url: string;
    rarity: number;
  };
  evaluation: EvaluatedPhotoGrade;
}

export interface BestOfSiteCollection {
  entries: BestOfSiteEntry[];
  totalScore: number;
  coinCount: number;
}

const CHUNK_SIZE = 1000;

async function fetchAllChunks<T>(
  fetchChunk: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const all: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await fetchChunk(from, from + CHUNK_SIZE - 1);
    if (error) {
      console.error("Best_of_site query error:", error);
      break;
    }
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < CHUNK_SIZE) break;
    from += CHUNK_SIZE;
  }

  return all;
}

export async function getBestOfSiteCollection(): Promise<BestOfSiteCollection> {
  const [eligiblePhotos, masterCoins] = await Promise.all([
    fetchAllChunks<CoinPhotoRow>((from, to) =>
      supabase
        .from("coin_photos")
        .select("*")
        .not("owner", "is", null)
        .neq("owner", "")
        .neq("owner", BEST_OF_SITE_ID)
        .gte("total_grader_weight", BEST_OF_SITE_MIN_GRADER_WEIGHT)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllChunks<{
      id: number;
      name: string;
      year: number;
      denomination: number;
      metal: string;
      obverse_url: string;
      reverse_url: string;
      rarity: number;
    }>((from, to) =>
      supabase
        .from("coins")
        .select("id, name, year, denomination, metal, obverse_url, reverse_url, rarity")
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  const coinById = new Map(masterCoins.map((c) => [c.id, c]));

  // Select the single highest-scoring photo per coin_id (never from Best_of_site)
  const bestByCoinId = new Map<number, BestOfSiteEntry>();

  for (const photo of eligiblePhotos) {
    const cleanOwner = (photo.owner || "").trim();
    if (!cleanOwner || cleanOwner.toLowerCase() === BEST_OF_SITE_ID.toLowerCase()) {
      continue;
    }

    const coin = coinById.get(photo.coin_id);
    if (!coin) continue;

    const evaluation = evaluateCoinPhotoGrade(photo);
    const existing = bestByCoinId.get(photo.coin_id);

    if (
      !existing ||
      evaluation.gradeScore > existing.evaluation.gradeScore ||
      (evaluation.gradeScore === existing.evaluation.gradeScore &&
        photo.total_grader_weight > existing.photo.total_grader_weight)
    ) {
      bestByCoinId.set(photo.coin_id, { photo, coin, evaluation });
    }
  }

  const entries = Array.from(bestByCoinId.values());

  // Compute normal collection score (rarity points + unlocked achievements)
  const catalogTotals = computeCatalogTotals(masterCoins);
  const ownedCoinsForAchievements: Coin[] = entries.map((e) => ({
    id: e.coin.id,
    year: Number(e.coin.year),
    rarity: Number(e.coin.rarity),
    metal: e.coin.metal || "",
    condition: e.evaluation.binderCondition,
  }));

  const coinScore = ownedCoinsForAchievements.reduce(
    (sum, c) => sum + getScoreFromRarity(c.rarity),
    0
  );

  let achievementScore = 0;
  for (const achievement of achievements) {
    if (achievement.check(ownedCoinsForAchievements, catalogTotals)) {
      achievementScore += achievement.getDynamicPoints
        ? achievement.getDynamicPoints(catalogTotals)
        : achievement.points;
    }
  }

  return {
    entries,
    totalScore: coinScore + achievementScore,
    coinCount: entries.length,
  };
}