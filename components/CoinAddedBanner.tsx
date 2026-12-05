"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { achievements, CatalogTotals, Coin } from "../lib/achievements";

export interface AchievementChange {
  id: number | string;
  name: string;
  category: string;
  from: number;
  to: number;
  target: number;
  points?: number;
}

export interface CoinAddedPayload {
  rarityLabel: string;
  coinName: string;
  username: string;
  completed: AchievementChange[];
  progressed: AchievementChange[];
}

type BannerStage =
  | { kind: "added"; rarityLabel: string; coinName: string; username: string }
  | { kind: "completed"; item: AchievementChange; transitioned: boolean }
  | { kind: "progressed"; item: AchievementChange; transitioned: boolean };

export function getRarityLabel(rarity: number): string {
  if (rarity >= 70) return "Unique";
  if (rarity >= 60) return "Mythic";
  if (rarity >= 50) return "Legendary";
  if (rarity >= 40) return "Epic";
  if (rarity >= 30) return "Rare";
  if (rarity >= 20) return "Uncommon";
  if (rarity >= 10) return "Common";
  return "Basic";
}

// Compute which achievements completed and which gained progress from adding a coin
export function computeAchievementChanges(
  beforeCoins: Coin[],
  afterCoins: Coin[],
  catalogTotals: CatalogTotals
): { completed: AchievementChange[]; progressed: AchievementChange[] } {
  const completed: AchievementChange[] = [];
  const progressed: AchievementChange[] = [];

  for (const achievement of achievements) {
    const afterProg = achievement.getProgress(afterCoins, catalogTotals);
    if (afterProg.target <= 0) continue;

    const beforeProg = achievement.getProgress(beforeCoins, catalogTotals);
    const wasCompleted = achievement.check(beforeCoins, catalogTotals);
    const isCompleted = achievement.check(afterCoins, catalogTotals);

    if (!wasCompleted && isCompleted) {
      const pts = achievement.getDynamicPoints
        ? achievement.getDynamicPoints(catalogTotals)
        : achievement.points;

      completed.push({
        id: achievement.id,
        name: achievement.name,
        category: achievement.category,
        from: beforeProg.current,
        to: afterProg.current,
        target: afterProg.target,
        points: pts,
      });
    } else if (!isCompleted && afterProg.current > beforeProg.current) {
      progressed.push({
        id: achievement.id,
        name: achievement.name,
        category: achievement.category,
        from: beforeProg.current,
        to: afterProg.current,
        target: afterProg.target,
      });
    }
  }

  return { completed, progressed };
}

export function useCoinAddedBanner() {
  const [stage, setStage] = useState<BannerStage | null>(null);
  const runIdRef = useRef(0);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
  }, []);

  const cancelBanner = useCallback(() => {
    runIdRef.current += 1;
    clearAllTimers();
    setStage(null);
  }, [clearAllTimers]);

  const startBanner = useCallback(
    (payload: CoinAddedPayload) => {
      runIdRef.current += 1;
      const myRunId = runIdRef.current;
      clearAllTimers();

      const schedule = (fn: () => void, delayMs: number) => {
        const id = setTimeout(() => {
          if (runIdRef.current !== myRunId) return;
          fn();
        }, delayMs);
        timersRef.current.push(id);
      };

      // Phase 1: Coin added banner (2s)
      setStage({
        kind: "added",
        rarityLabel: payload.rarityLabel,
        coinName: payload.coinName,
        username: payload.username,
      });

      let cursorMs = 3000;

      // Phase 2: Completed achievements (max 2s each, max 6s total)
      if (payload.completed.length > 0) {
        const perCompletedMs = Math.min(
          4000,
          Math.floor(10000 / payload.completed.length)
        );
        const flipOffsetMs = Math.max(120, Math.floor(perCompletedMs * 0.35));

        payload.completed.forEach((item) => {
          const itemStart = cursorMs;
          schedule(() => {
            setStage({ kind: "completed", item, transitioned: false });
          }, itemStart);

          schedule(() => {
            setStage({ kind: "completed", item, transitioned: true });
          }, itemStart + flipOffsetMs);

          cursorMs += perCompletedMs;
        });
      }

      // Phase 3: Progressed achievements (max 1s each, max 4s total)
      if (payload.progressed.length > 0) {
        const perProgressMs = Math.min(
          2000,
          Math.floor(14000 / payload.progressed.length)
        );
        const flipOffsetMs = Math.max(80, Math.floor(perProgressMs * 0.35));

        payload.progressed.forEach((item) => {
          const itemStart = cursorMs;
          schedule(() => {
            setStage({ kind: "progressed", item, transitioned: false });
          }, itemStart);

          schedule(() => {
            setStage({ kind: "progressed", item, transitioned: true });
          }, itemStart + flipOffsetMs);

          cursorMs += perProgressMs;
        });
      }

      // Hide banner when all phases finish
      schedule(() => {
        setStage(null);
      }, cursorMs);
    },
    [clearAllTimers]
  );

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      clearAllTimers();
    };
  }, [clearAllTimers]);

  return { stage, startBanner, cancelBanner };
}

export function CoinAddedBanner({ stage }: { stage: BannerStage | null }) {
  if (!stage) return null;

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-xl pointer-events-none">
      {stage.kind === "added" && (
        <div className="bg-blue-900 text-white border-2 border-blue-400 rounded-xl shadow-2xl px-5 py-4 text-center">
          <p className="text-base sm:text-lg font-bold">
            A {stage.rarityLabel} {stage.coinName} was added to {stage.username}&apos;s collection
          </p>
        </div>
      )}

      {stage.kind === "completed" && (
        <div
          className={`rounded-xl shadow-2xl border-2 px-5 py-4 transition-colors duration-300 ${
            stage.transitioned
              ? "bg-green-600 border-green-300 text-white"
              : "bg-gray-200 border-gray-400 text-gray-800"
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wide opacity-80">
                {stage.transitioned ? "✅ Achievement Unlocked!" : "Achievement Completed"}
              </p>
              <p className="text-lg font-bold capitalize truncate">{stage.item.name}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-mono text-xl font-extrabold">
                {stage.transitioned ? stage.item.to : stage.item.from} / {stage.item.target}
              </p>
              {stage.item.points ? (
                <p className="text-xs font-bold">+{stage.item.points} pts</p>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {stage.kind === "progressed" && (
        <div className="bg-gray-100 border-2 border-gray-300 text-gray-800 rounded-xl shadow-xl px-5 py-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-500">
                Achievement Progress
              </p>
              <p className="text-base font-bold capitalize truncate">{stage.item.name}</p>
            </div>
            <p
              className={`font-mono text-lg font-extrabold shrink-0 transition-colors duration-200 ${
                stage.transitioned ? "text-blue-600" : "text-gray-600"
              }`}
            >
              {stage.transitioned ? stage.item.to : stage.item.from} / {stage.item.target}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}