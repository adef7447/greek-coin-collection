"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

const MIN_ACCEPTED_WEIGHT = 10;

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

const STRIKE_OPTIONS = Object.keys(STRIKE_MAP);
const COLOR_OPTIONS = ["Normal/BN", "RB", "RD"];
const DESIGNATION_OPTIONS = ["None", "+", "*", "+*"];
const DETAILS_GRADES = Object.keys(DETAILS_GRADE_MAP);
const CLEANING_OPTIONS = ["None", "Cleaned", "Harshly Cleaned"];
const POLISHING_OPTIONS = ["None", "Polished", "Harshly Polished"];
const ENVIRONMENTAL_OPTIONS = [
  "None",
  "Environmental Damage",
  "Heavy Environmental Damage",
];

interface CoinPhoto {
  id: number;
  coin_id: number;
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

interface SubmissionResult {
  isLowWeight: boolean;
  popularSummary?: string;
  userSummary?: string;
  accuracy?: number;
  eloChange?: number;
}

// Build ordered ladder of all discrete whole grades and "+" half-grades
const GRADE_STEPS: GradeStep[] = (() => {
  const steps: GradeStep[] = [];
  for (let i = 0; i < NUMERIC_GRADES.length; i++) {
    const g = NUMERIC_GRADES[i];
    steps.push({
      baseGrade: g,
      isPlus: false,
      value: g,
      label: `${g}`,
    });
    if (g < 70 && i < NUMERIC_GRADES.length - 1) {
      const nextG = NUMERIC_GRADES[i + 1];
      const mid = g + (nextG - g) * 0.5;
      steps.push({
        baseGrade: g,
        isPlus: true,
        value: mid,
        label: `${g}+`,
      });
    }
  }
  return steps;
})();

/**
 * Snaps a continuous condition_score to the nearest discrete whole or "+" half-grade,
 * giving whole grades double the interval width of "+" half-grades (3:1 split per step).
 */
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
      // Whole grade gets 75% (3/4) of the interval to the adjacent "+" grade;
      // "+" grade gets 25% (1/4) on each side (total 50% width vs 100% width for whole).
      const cutoff = !curr.isPlus
        ? curr.value + span * 0.75
        : curr.value + span * 0.25;

      if (score < cutoff) {
        return { step: curr, stepIndex: i };
      } else {
        return { step: next, stepIndex: i + 1 };
      }
    }
  }

  return { step: GRADE_STEPS[0], stepIndex: 0 };
}

export default function GradingPage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [currentPhoto, setCurrentPhoto] = useState<CoinPhoto | null>(null);
  const [userGraderWeight, setUserGraderWeight] = useState<number>(100);
  const [userId, setUserId] = useState<string | null>(null);

  // Results Modal State
  const [showModal, setShowModal] = useState(false);
  const [submissionResult, setSubmissionResult] =
    useState<SubmissionResult | null>(null);

  // Grade mode state
  const [isDetailsGrade, setIsDetailsGrade] = useState(false);

  // Standard Numeric Grade States
  const [numericGrade, setNumericGrade] = useState<number>(60);
  const [strikeType, setStrikeType] = useState("Normal");
  const [colorType, setColorType] = useState("Normal/BN");
  const [designation, setDesignation] = useState("None");

  // Details Grade States
  const [detailsGrade, setDetailsGrade] = useState("VF");
  const [cleaning, setCleaning] = useState("None");
  const [polishing, setPolishing] = useState("None");
  const [environmental, setEnvironmental] = useState("None");

  // Physical Damage Checkboxes
  const [holed, setHoled] = useState(false);
  const [bent, setBent] = useState(false);
  const [exJewelry, setExJewelry] = useState(false);
  const [damaged, setDamaged] = useState(false);
  const [altered, setAltered] = useState(false);

  function resetForm() {
    setIsDetailsGrade(false);
    setNumericGrade(60);
    setStrikeType("Normal");
    setColorType("Normal/BN");
    setDesignation("None");
    setDetailsGrade("VF");
    setCleaning("None");
    setPolishing("None");
    setEnvironmental("None");
    setHoled(false);
    setBent(false);
    setExJewelry(false);
    setDamaged(false);
    setAltered(false);
  }

  useEffect(() => {
    async function fetchUserProfile() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        setUserId(user.id);
        const { data: profile } = await supabase
          .from("profiles")
          .select("grader_weight")
          .eq("id", user.id)
          .single();

        if (
          profile?.grader_weight !== undefined &&
          profile?.grader_weight !== null
        ) {
          setUserGraderWeight(profile.grader_weight);
        }
      }
    }
    fetchUserProfile();
  }, []);

  async function fetchRandomPhoto() {
    setLoading(true);
    setShowModal(false);
    setSubmissionResult(null);
    resetForm();

    const { count, error: countError } = await supabase
      .from("coin_photos")
      .select("*", { count: "exact", head: true });

    if (countError || count === null || count === 0) {
      console.error("No coin photos found or query failed:", countError);
      setCurrentPhoto(null);
      setLoading(false);
      return;
    }

    const randomIndex = Math.floor(Math.random() * count);

    const { data, error } = await supabase
      .from("coin_photos")
      .select("*")
      .range(randomIndex, randomIndex)
      .single();

    if (error) {
      console.error("Error fetching random coin photo:", error);
    } else {
      setCurrentPhoto(data as CoinPhoto);
    }

    setLoading(false);
  }

  useEffect(() => {
    fetchRandomPhoto();
  }, []);

  // Extract popular specifications from the coin row BEFORE updating with user's submission
  function getPopularSpecs(photo: CoinPhoto) {
    const isDetails =
      photo.cleaning > 0 ||
      photo.polishing > 0 ||
      photo.environmental_damage > 0 ||
      photo.holed > 0 ||
      photo.bent > 0 ||
      photo.damaged > 0 ||
      photo.altered > 0;

    const snapped = snapConditionScore(photo.condition_score);
    const weight = photo.total_grader_weight > 0 ? photo.total_grader_weight : 1;

    // Popular Details Grade (closest DETAILS_GRADE_MAP key)
    let closestDetailsKey = "VF";
    let minDetailsDiff = Infinity;
    for (const [k, val] of Object.entries(DETAILS_GRADE_MAP)) {
      const diff = Math.abs(val - photo.condition_score);
      if (diff < minDetailsDiff) {
        minDetailsDiff = diff;
        closestDetailsKey = k;
      }
    }

    // Popular Strike
    let popStrike = "Normal";
    let minStrikeDiff = Infinity;
    for (const [k, val] of Object.entries(STRIKE_MAP)) {
      const diff = Math.abs(val - photo.proof_score);
      if (diff < minStrikeDiff) {
        minStrikeDiff = diff;
        popStrike = k;
      }
    }

    // Popular Color
    const colorRatio = photo.color_score / weight;
    let popColor = "Normal/BN";
    if (colorRatio >= 1.5) popColor = "RD";
    else if (colorRatio >= 0.5) popColor = "RB";

    // Popular Beauty Star (*)
    const popHasStar = photo.beauty_score > 0;
    let popDesignation = "None";
    if (snapped.step.isPlus && popHasStar) popDesignation = "+*";
    else if (snapped.step.isPlus) popDesignation = "+";
    else if (popHasStar) popDesignation = "*";

    // Popular Damages (using multi-stage ratio > 1.5 for Harshly/Heavy vs Tier 1)
    const damages: string[] = [];
    if (photo.cleaning > 0) {
      damages.push(
        photo.cleaning / weight >= 1.5 ? "Harshly Cleaned" : "Cleaned"
      );
    }
    if (photo.polishing > 0) {
      damages.push(
        photo.polishing / weight >= 1.5 ? "Harshly Polished" : "Polished"
      );
    }
    if (photo.environmental_damage > 0) {
      damages.push(
        photo.environmental_damage / weight >= 1.5
          ? "Heavy Environmental Damage"
          : "Environmental Damage"
      );
    }
    if (photo.holed > 0) damages.push("Holed");
    if (photo.bent > 0) damages.push("Bent");
    if (photo.damaged > 0) damages.push("Damaged");
    if (photo.altered > 0) damages.push("Altered");

    return {
      isDetails,
      snappedStep: snapped.step,
      snappedStepIndex: snapped.stepIndex,
      closestDetailsKey,
      closestDetailsValue: DETAILS_GRADE_MAP[closestDetailsKey],
      popStrike,
      popColor,
      popHasStar,
      popDesignation,
      damages,
    };
  }

  async function handleSubmitGrade() {
    if (!currentPhoto) return;

    setSubmitting(true);

    // 1. Compute User's Submitted Condition Value & Snapped Step
    let userConditionScore = 0;
    if (isDetailsGrade) {
      userConditionScore = DETAILS_GRADE_MAP[detailsGrade] || 20;
    } else {
      let effectiveGrade = numericGrade;
      const hasPlus = designation === "+" || designation === "+*";
      if (hasPlus && numericGrade < 70) {
        const currentIndex = NUMERIC_GRADES.indexOf(numericGrade);
        if (currentIndex !== -1 && currentIndex < NUMERIC_GRADES.length - 1) {
          const nextGrade = NUMERIC_GRADES[currentIndex + 1];
          effectiveGrade = numericGrade + (nextGrade - numericGrade) * 0.5;
        }
      }
      userConditionScore = effectiveGrade;
    }

    const userSnapped = snapConditionScore(userConditionScore);
    const pop = getPopularSpecs(currentPhoto);
    const oldTotalWeight = currentPhoto.total_grader_weight || 0;
    const isLowWeight = oldTotalWeight < MIN_ACCEPTED_WEIGHT;

    let accuracyScore = 0;
    let eloDelta = 0;
    let updatedUserElo = userGraderWeight;
    let popularSummary = "";
    let userSummary = "";

    if (!isLowWeight) {
      // --- A. GRADE ACCURACY (ga) ---
      const userGradeVal = isDetailsGrade
        ? DETAILS_GRADE_MAP[detailsGrade]
        : userSnapped.step.value;
      const popGradeVal = pop.isDetails
        ? pop.closestDetailsValue
        : pop.snappedStep.value;

      let ga = 100;
      const bothMintState = userGradeVal >= 60 && popGradeVal >= 60;

      if (bothMintState) {
        const pointDiff = Math.abs(userGradeVal - popGradeVal);
        if (pointDiff === 0) ga = 100;
        else if (pointDiff <= 0.5) ga = 97;
        else if (pointDiff <= 1.0) ga = 93;
        else if (pointDiff <= 1.5) ga = 89;
        else if (pointDiff <= 2.0) ga = 85;
        else if (pointDiff <= 2.5) ga = 79;
        else if (pointDiff <= 3.0) ga = 70;
        else if (pointDiff <= 3.5) ga = 65;
        else if (pointDiff <= 4.0) ga = 60;
        else if (pointDiff <= 4.5) ga = 55;
        else if (pointDiff <= 5.0) ga = 50;
        else if (pointDiff <= 5.5) ga = 45;
        else ga = 40; // 6-10 points apart
      } else {
        const userStepIdx = isDetailsGrade
          ? snapConditionScore(DETAILS_GRADE_MAP[detailsGrade]).stepIndex
          : userSnapped.stepIndex;
        const popStepIdx = pop.isDetails
          ? snapConditionScore(pop.closestDetailsValue).stepIndex
          : pop.snappedStepIndex;

        const halfGradesOff = Math.abs(userStepIdx - popStepIdx);
        ga = Math.max(0, 100 - halfGradesOff * 7);
      }

      // --- B. COLOR ACCURACY (ca) ---
      const effectiveUserColor = isDetailsGrade ? "Normal/BN" : colorType;
      let ca = 0;
      if (effectiveUserColor === pop.popColor) {
        ca = 100;
      } else if (
        (effectiveUserColor === "Normal/BN" && pop.popColor === "RB") ||
        (effectiveUserColor === "RB" && pop.popColor === "Normal/BN") ||
        (effectiveUserColor === "RD" && pop.popColor === "RB") ||
        (effectiveUserColor === "RB" && pop.popColor === "RD")
      ) {
        ca = 50;
      } else {
        ca = 0; // RD vs Normal/BN or Normal/BN vs RD
      }

      // --- C. PROOF / STRIKE ACCURACY (pa) ---
      const effectiveUserStrike = isDetailsGrade ? "Normal" : strikeType;
      const userStrikeIdx = STRIKE_OPTIONS.indexOf(effectiveUserStrike);
      const popStrikeIdx = STRIKE_OPTIONS.indexOf(pop.popStrike);
      const strikeDiff = Math.abs(userStrikeIdx - popStrikeIdx);

      let pa = 0;
      if (strikeDiff === 0) pa = 100;
      else if (strikeDiff === 1) pa = 70;
      else if (strikeDiff === 2) pa = 40;
      else if (strikeDiff === 3) pa = 10;
      else pa = 0; // 4 or 5 apart

      // --- D. BEAUTY ACCURACY (ba) ---
      const userHasStar =
        !isDetailsGrade && (designation === "*" || designation === "+*");
      const ba = userHasStar === pop.popHasStar ? 100 : 0;

      // --- E. DAMAGE ACCURACY (da) ---
      const userDamages: string[] = [];
      if (isDetailsGrade) {
        if (cleaning !== "None") userDamages.push(cleaning);
        if (polishing !== "None") userDamages.push(polishing);
        if (environmental !== "None") userDamages.push(environmental);
        if (holed) userDamages.push("Holed");
        if (bent) userDamages.push("Bent");
        if (damaged || exJewelry) userDamages.push("Damaged");
        if (altered) userDamages.push("Altered");
      }

      const userHasDamage = isDetailsGrade;
      const popHasDamage = pop.isDetails;

      let da = 0;
      if (userHasDamage !== popHasDamage) {
        da = 0;
      } else if (!userHasDamage && !popHasDamage) {
        da = 100;
      } else {
        const unionSet = new Set([...userDamages, ...pop.damages]);
        const totalMentioned = unionSet.size;
        if (totalMentioned === 0) {
          da = 100;
        } else {
          let agreedCount = 0;
          unionSet.forEach((dmg) => {
            if (userDamages.includes(dmg) && pop.damages.includes(dmg)) {
              agreedCount++;
            }
          });
          da = (agreedCount / totalMentioned) * 40 + 60;
        }
      }

      // --- F. WEIGHTED OVERALL ACCURACY (a) ---
      const a1 =
        effectiveUserColor === "Normal/BN" && pop.popColor === "Normal/BN"
          ? 0
          : 1;
      const a2 =
        effectiveUserStrike === "Normal" && pop.popStrike === "Normal" ? 0 : 1;
      const a3 = !userHasStar && !pop.popHasStar ? 0 : 1;
      const a4 = !userHasDamage && !popHasDamage ? 0 : 1;

      const numerator =
        ga + ca * 0.2 * a1 + pa * 0.2 * a2 + ba * 0.1 * a3 + da * 0.4 * a4;
      const denominator = 1 + 0.2 * a1 + 0.2 * a2 + 0.1 * a3 + 0.4 * a4;
      const rawAccuracy = numerator / denominator;
      accuracyScore = Math.round(rawAccuracy);

      // --- G. ELO SCORE FORMULA ---
      // score = floor(0.1 * a - (sqrt(elo) / 5)), elo min = 0
      eloDelta = Math.floor(0.1 * rawAccuracy - Math.sqrt(userGraderWeight) / 5);
      updatedUserElo = Math.max(0, userGraderWeight + eloDelta);

      // Build human-readable summaries for the modal
      if (pop.isDetails) {
        popularSummary = `${pop.closestDetailsKey} Details${
          pop.damages.length > 0 ? ` (${pop.damages.join(", ")})` : ""
        }`;
      } else {
        popularSummary = `Grade ${pop.snappedStep.label}${
          pop.popHasStar ? "*" : ""
        } | Strike: ${pop.popStrike} | Color: ${pop.popColor}`;
      }

      if (isDetailsGrade) {
        const displayUserDamages: string[] = [];
        if (cleaning !== "None") displayUserDamages.push(cleaning);
        if (polishing !== "None") displayUserDamages.push(polishing);
        if (environmental !== "None") displayUserDamages.push(environmental);
        if (holed) displayUserDamages.push("Holed");
        if (bent) displayUserDamages.push("Bent");
        if (exJewelry) displayUserDamages.push("Ex Jewelry");
        if (damaged) displayUserDamages.push("Damaged");
        if (altered) displayUserDamages.push("Altered");

        userSummary = `${detailsGrade} Details${
          displayUserDamages.length > 0
            ? ` (${displayUserDamages.join(", ")})`
            : ""
        }`;
      } else {
        userSummary = `Grade ${numericGrade}${
          designation !== "None" ? ` (${designation})` : ""
        } | Strike: ${strikeType} | Color: ${colorType}`;
      }
    }

    // 2. Update User ELO in Supabase first (if above threshold), then compute new effective weight
    if (!isLowWeight && userId) {
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ grader_weight: updatedUserElo })
        .eq("id", userId);

      if (profileError) {
        console.error("Error updating user ELO:", profileError);
      } else {
        setUserGraderWeight(updatedUserElo);
      }
    }

    const effectiveWeight = Math.floor(updatedUserElo / 100);
    const newTotalWeight = oldTotalWeight + effectiveWeight;

    // 3. Recalculate Coin Row Scores using the updated user weight
    const newConditionScore =
      newTotalWeight > 0
        ? (currentPhoto.condition_score * oldTotalWeight +
            userConditionScore * effectiveWeight) /
          newTotalWeight
        : currentPhoto.condition_score;

    const updates: Partial<CoinPhoto> = {
      condition_score: newConditionScore,
      total_grader_weight: newTotalWeight,
    };

    if (!isDetailsGrade) {
      const userProofScore = STRIKE_MAP[strikeType] || 10;
      updates.proof_score =
        newTotalWeight > 0
          ? (currentPhoto.proof_score * oldTotalWeight +
              userProofScore * effectiveWeight) /
            newTotalWeight
          : currentPhoto.proof_score;

      const hasStar = designation === "*" || designation === "+*";
      updates.beauty_score =
        currentPhoto.beauty_score +
        (hasStar ? effectiveWeight : -effectiveWeight);

      let colorDelta = 0;
      if (colorType === "RB") colorDelta = effectiveWeight;
      else if (colorType === "RD") colorDelta = 2 * effectiveWeight;
      else colorDelta = -effectiveWeight;
      updates.color_score = currentPhoto.color_score + colorDelta;
    } else {
      let cleaningDelta = 0;
      if (cleaning === "Cleaned") cleaningDelta = effectiveWeight;
      else if (cleaning === "Harshly Cleaned")
        cleaningDelta = 2 * effectiveWeight;
      else cleaningDelta = -effectiveWeight;

      let polishingDelta = 0;
      if (polishing === "Polished") polishingDelta = effectiveWeight;
      else if (polishing === "Harshly Polished")
        polishingDelta = 2 * effectiveWeight;
      else polishingDelta = -effectiveWeight;

      let environmentalDelta = 0;
      if (environmental === "Environmental Damage")
        environmentalDelta = effectiveWeight;
      else if (environmental === "Heavy Environmental Damage")
        environmentalDelta = 2 * effectiveWeight;
      else environmentalDelta = -effectiveWeight;

      updates.cleaning = currentPhoto.cleaning + cleaningDelta;
      updates.polishing = currentPhoto.polishing + polishingDelta;
      updates.environmental_damage =
        currentPhoto.environmental_damage + environmentalDelta;

      updates.holed =
        currentPhoto.holed + (holed ? effectiveWeight : -effectiveWeight);
      updates.bent =
        currentPhoto.bent + (bent ? effectiveWeight : -effectiveWeight);
      updates.damaged =
        currentPhoto.damaged +
        (damaged || exJewelry ? effectiveWeight : -effectiveWeight);
      updates.altered =
        currentPhoto.altered + (altered ? effectiveWeight : -effectiveWeight);
    }

    const { error } = await supabase
      .from("coin_photos")
      .update(updates)
      .eq("id", currentPhoto.id);

    setSubmitting(false);

    if (error) {
      console.error("Error submitting grade:", error);
      alert("Failed to submit grade. Please try again.");
    } else {
      setSubmissionResult({
        isLowWeight,
        popularSummary,
        userSummary,
        accuracy: accuracyScore,
        eloChange: eloDelta,
      });
      setShowModal(true);
    }
  }

  const effectiveWeight = Math.floor(userGraderWeight / 100);

  return (
    <main className="min-h-screen p-8 bg-blue-50 text-black relative">
      <div className="max-w-4xl mx-auto">
        {/* Header Section */}
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-4xl font-bold">Coin Grading Assistant</h1>
            <p className="text-gray-600 mt-1">
              Evaluating photo #{currentPhoto ? currentPhoto.id : "..."} | Your
              Grader ELO:{" "}
              <span className="font-semibold text-blue-700">
                {userGraderWeight}
              </span>{" "}
              (Weight:{" "}
              <span className="font-semibold text-blue-700">
                {effectiveWeight}
              </span>
              )
            </p>
          </div>
          <div className="flex gap-4 items-center">
            <button
              onClick={fetchRandomPhoto}
              disabled={loading || submitting}
              className="bg-blue-600 text-white font-semibold px-4 py-2 rounded hover:bg-blue-700 transition disabled:opacity-50"
            >
              {loading ? "Loading..." : "🔀 Skip / Random"}
            </button>
            <Link
              href="/"
              className="text-blue-600 font-semibold underline hover:text-blue-800"
            >
              ← Main Collection
            </Link>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow border space-y-8">
          {/* IMAGE DISPLAY SLOTS */}
          <div>
            <h2 className="text-xl font-bold mb-4 text-gray-800">
              Coin Image References
            </h2>

            {loading ? (
              <div className="text-center py-12 text-gray-500 font-semibold">
                Fetching random coin photo...
              </div>
            ) : !currentPhoto ? (
              <div className="text-center py-12 text-gray-500 bg-gray-50 rounded border">
                No coin photos found in the catalog.
              </div>
            ) : !currentPhoto.reverse_url ? (
              /* Single Full Width Obverse Image Slot (2:1 Aspect Ratio) */
              <div className="flex flex-col items-center w-full">
                <span className="font-bold text-sm text-gray-700 mb-2">
                  Obverse (Front)
                </span>
                <div className="w-full aspect-[2/1] border-2 border-gray-200 rounded-lg flex items-center justify-center overflow-hidden bg-gray-50 relative">
                  <img
                    src={currentPhoto.obverse_url}
                    alt="Obverse View"
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src =
                        "https://placehold.co/800x400?text=Invalid+Obverse+URL";
                    }}
                  />
                </div>
              </div>
            ) : (
              /* Two Column Obverse & Reverse Slots */
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Obverse Image Slot */}
                <div className="flex flex-col items-center">
                  <span className="font-bold text-sm text-gray-700 mb-2">
                    Obverse (Front)
                  </span>
                  <div className="w-full aspect-square border-2 border-gray-200 rounded-lg flex items-center justify-center overflow-hidden bg-gray-50 relative">
                    <img
                      src={currentPhoto.obverse_url}
                      alt="Obverse View"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          "https://placehold.co/400?text=Invalid+Obverse+URL";
                      }}
                    />
                  </div>
                </div>

                {/* Reverse Image Slot */}
                <div className="flex flex-col items-center">
                  <span className="font-bold text-sm text-gray-700 mb-2">
                    Reverse (Back)
                  </span>
                  <div className="w-full aspect-square border-2 border-gray-200 rounded-lg flex items-center justify-center overflow-hidden bg-gray-50 relative">
                    <img
                      src={currentPhoto.reverse_url}
                      alt="Reverse View"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          "https://placehold.co/400?text=Invalid+Reverse+URL";
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <hr className="border-gray-200" />

          {/* DETAILS GRADE CHECKBOX */}
          <div className="flex items-center gap-3 bg-blue-50 p-4 rounded border border-blue-200">
            <input
              type="checkbox"
              id="detailsGrade"
              checked={isDetailsGrade}
              onChange={(e) => setIsDetailsGrade(e.target.checked)}
              className="w-5 h-5 cursor-pointer accent-blue-600"
            />
            <label
              htmlFor="detailsGrade"
              className="font-bold text-lg cursor-pointer text-gray-800"
            >
              Details Grade
            </label>
          </div>

          {/* CONDITIONAL FORM RENDERING */}
          {!isDetailsGrade ? (
            /* STANDARD NUMERIC GRADE OPTIONS */
            <div className="space-y-6">
              <h3 className="text-lg font-bold text-gray-800 border-b pb-2">
                Standard Numeric Grading
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Numeric Grade (1-70)
                  </label>
                  <select
                    value={numericGrade}
                    onChange={(e) => setNumericGrade(Number(e.target.value))}
                    className="border p-2.5 w-full rounded bg-white text-gray-800 font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    {NUMERIC_GRADES.map((val) => (
                      <option key={val} value={val}>
                        MS/PR-{val} (Grade {val})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Strike Quality
                  </label>
                  <select
                    value={strikeType}
                    onChange={(e) => setStrikeType(e.target.value)}
                    className="border p-2.5 w-full rounded bg-white text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    {STRIKE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Color / Toning
                  </label>
                  <select
                    value={colorType}
                    onChange={(e) => setColorType(e.target.value)}
                    className="border p-2.5 w-full rounded bg-white text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    {COLOR_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Designation (+ / *)
                  </label>
                  <select
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className="border p-2.5 w-full rounded bg-white text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    {DESIGNATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          ) : (
            /* DETAILS GRADE OPTIONS */
            <div className="space-y-6">
              <h3 className="text-lg font-bold text-amber-800 border-b pb-2">
                Details Grade Specifications
              </h3>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Details Base Grade
                </label>
                <select
                  value={detailsGrade}
                  onChange={(e) => setDetailsGrade(e.target.value)}
                  className="border p-2.5 w-full rounded bg-white text-gray-800 font-semibold focus:ring-2 focus:ring-amber-500 outline-none"
                >
                  {DETAILS_GRADES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt} Details
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Cleaning
                  </label>
                  <select
                    value={cleaning}
                    onChange={(e) => setCleaning(e.target.value)}
                    className="border p-2.5 w-full rounded bg-white text-gray-800 focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    {CLEANING_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Polishing
                  </label>
                  <select
                    value={polishing}
                    onChange={(e) => setPolishing(e.target.value)}
                    className="border p-2.5 w-full rounded bg-white text-gray-800 focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    {POLISHING_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Environmental Damage
                  </label>
                  <select
                    value={environmental}
                    onChange={(e) => setEnvironmental(e.target.value)}
                    className="border p-2.5 w-full rounded bg-white text-gray-800 focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    {ENVIRONMENTAL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-3">
                  Physical Damage & Defects
                </label>
                <div className="flex flex-wrap gap-6 p-4 bg-gray-50 rounded border">
                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-sm">
                    <input
                      type="checkbox"
                      checked={holed}
                      onChange={(e) => setHoled(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                    Holed
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-sm">
                    <input
                      type="checkbox"
                      checked={bent}
                      onChange={(e) => setBent(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                    Bent
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-sm">
                    <input
                      type="checkbox"
                      checked={exJewelry}
                      onChange={(e) => setExJewelry(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                    Ex Jewelry
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-sm">
                    <input
                      type="checkbox"
                      checked={damaged}
                      onChange={(e) => setDamaged(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                    Damaged
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-sm">
                    <input
                      type="checkbox"
                      checked={altered}
                      onChange={(e) => setAltered(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                    Altered
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* SUBMIT BUTTON SECTION */}
          <div className="pt-4 border-t flex justify-end">
            <button
              onClick={handleSubmitGrade}
              disabled={submitting || loading || !currentPhoto}
              className="bg-green-600 hover:bg-green-700 text-white font-bold text-lg px-8 py-3 rounded-lg shadow transition disabled:opacity-50"
            >
              {submitting ? "Submitting & Recalculating..." : "Submit Grade"}
            </button>
          </div>
        </div>
      </div>

      {/* RESULTS POPUP MODAL */}
      {showModal && submissionResult && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-6 text-center">
            {submissionResult.isLowWeight ? (
              <div className="py-4">
                <p className="text-xl font-bold text-gray-800">
                  thanks for your submission
                </p>
              </div>
            ) : (
              <>
                <h3 className="text-2xl font-bold text-gray-800">
                  Grading Results
                </h3>
                <div className="space-y-4 text-left bg-gray-50 p-4 rounded-xl border text-sm">
                  <div>
                    <span className="font-bold text-gray-700 block">
                      Popular Grade:
                    </span>
                    <span className="text-gray-900">
                      {submissionResult.popularSummary}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-gray-700 block">
                      Your Grade:
                    </span>
                    <span className="text-gray-900">
                      {submissionResult.userSummary}
                    </span>
                  </div>
                  <div className="pt-2 border-t flex justify-between items-center">
                    <span className="font-bold text-gray-700">
                      Accuracy Score:
                    </span>
                    <span className="text-lg font-extrabold text-blue-600">
                      {submissionResult.accuracy}/100
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-gray-700">ELO Change:</span>
                    <span
                      className={`text-lg font-extrabold ${
                        (submissionResult.eloChange || 0) >= 0
                          ? "text-green-600"
                          : "text-red-600"
                      }`}
                    >
                      {(submissionResult.eloChange || 0) >= 0 ? "+" : ""}
                      {submissionResult.eloChange}
                    </span>
                  </div>
                </div>
              </>
            )}

            <button
              onClick={fetchRandomPhoto}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl transition shadow"
            >
              Next Coin →
            </button>
          </div>
        </div>
      )}
    </main>
  );
}