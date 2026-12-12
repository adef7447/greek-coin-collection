"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";

interface BuyerSettingsState {
  buyer_local_pickup: boolean;
  buyer_local_pickup_location: string;
  buyer_receive_mail: boolean;
  buyer_pay_eurc_sol: boolean;
  buyer_sol_address: string;
  buyer_pay_eurc_eth: boolean;
  buyer_eth_address: string;
  buyer_pay_cash: boolean;
  buyer_pay_iban: boolean;
  buyer_iban_banks: string;
  buyer_pay_iris: boolean;
  buyer_pay_direct_crypto: boolean;
  buyer_pay_card_in_store: boolean;
}

interface SellerSettingsState {
  seller_ship_mail: boolean;
  seller_ship_local_meetup: boolean;
  seller_local_meetup_location: string;
  seller_ship_store_pickup: boolean;
  seller_store_address: string;
  seller_accept_credit: boolean;
  seller_accept_eurc_sol: boolean;
  seller_sol_address: string;
  seller_accept_eurc_eth: boolean;
  seller_eth_address: string;
  seller_accept_cash: boolean;
  seller_accept_iban: boolean;
  seller_iban_banks: string;
  seller_accept_iris: boolean;
  seller_accept_card_in_store: boolean;
  seller_handling_fee: string;
  seller_min_order: string;
  seller_min_order_no_handling: string;
  seller_covers_shipping: boolean;
}

const DEFAULT_BUYER_SETTINGS: BuyerSettingsState = {
  buyer_local_pickup: false,
  buyer_local_pickup_location: "",
  buyer_receive_mail: false,
  buyer_pay_eurc_sol: false,
  buyer_sol_address: "",
  buyer_pay_eurc_eth: false,
  buyer_eth_address: "",
  buyer_pay_cash: false,
  buyer_pay_iban: false,
  buyer_iban_banks: "",
  buyer_pay_iris: false,
  buyer_pay_direct_crypto: false,
  buyer_pay_card_in_store: false,
};

const DEFAULT_SELLER_SETTINGS: SellerSettingsState = {
  seller_ship_mail: false,
  seller_ship_local_meetup: false,
  seller_local_meetup_location: "",
  seller_ship_store_pickup: false,
  seller_store_address: "",
  seller_accept_credit: false,
  seller_accept_eurc_sol: false,
  seller_sol_address: "",
  seller_accept_eurc_eth: false,
  seller_eth_address: "",
  seller_accept_cash: false,
  seller_accept_iban: false,
  seller_iban_banks: "",
  seller_accept_iris: false,
  seller_accept_card_in_store: false,
  seller_handling_fee: "0.00",
  seller_min_order: "1.00",
  seller_min_order_no_handling: "0.00",
  seller_covers_shipping: false,
};

function parseTwoDecimalFloat(value: string, fallback: number): number {
  const n = parseFloat(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n * 100) / 100;
}

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  // Profile summary stats
  const [displayName, setDisplayName] = useState("Collector");
  const [score, setScore] = useState(0);
  const [achievementsCount, setAchievementsCount] = useState(0);
  const [graderElo, setGraderElo] = useState<number>(0);
  const [memberSince, setMemberSince] = useState<string>("");
  const [perms, setPerms] = useState<number>(1);
  const [credit, setCredit] = useState<number>(0);

  // Account security (Email & Password)
  const [currentEmail, setCurrentEmail] = useState<string>("");
  const [emailInput, setEmailInput] = useState<string>("");
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [savingEmail, setSavingEmail] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  // Collapsible dropdowns
  const [buyerOpen, setBuyerOpen] = useState(false);
  const [sellerOpen, setSellerOpen] = useState(false);

  // Buyer & Seller settings state
  const [buyerSettings, setBuyerSettings] = useState<BuyerSettingsState>(
    DEFAULT_BUYER_SETTINGS
  );
  const [sellerSettings, setSellerSettings] = useState<SellerSettingsState>(
    DEFAULT_SELLER_SETTINGS
  );
  const [savingBuyer, setSavingBuyer] = useState(false);
  const [buyerSavedMsg, setBuyerSavedMsg] = useState<string | null>(null);
  const [savingSeller, setSavingSeller] = useState(false);
  const [sellerSavedMsg, setSellerSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    async function loadProfile() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      setUserId(user.id);

      const [profileRes, achievementsRes] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).single(),
        supabase
          .from("user_achievements")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id),
      ]);

      const profile = profileRes.data;
      if (profile) {
        setDisplayName(profile.display_name || "Collector");
        setScore(Number(profile.score ?? 0));
        setGraderElo(Number(profile.grader_weight ?? 0));
        setPerms(Number(profile.perms ?? 1));
        setCredit(Number(profile.credit ?? 0));

        const savedEmail = profile.email || user.email || "";
        setCurrentEmail(savedEmail);
        setEmailInput(profile.email || "");

        setBuyerSettings({
          buyer_local_pickup: Boolean(profile.buyer_local_pickup),
          buyer_local_pickup_location: profile.buyer_local_pickup_location || "",
          buyer_receive_mail: Boolean(profile.buyer_receive_mail),
          buyer_pay_eurc_sol: Boolean(profile.buyer_pay_eurc_sol),
          buyer_sol_address: profile.buyer_sol_address || "",
          buyer_pay_eurc_eth: Boolean(profile.buyer_pay_eurc_eth),
          buyer_eth_address: profile.buyer_eth_address || "",
          buyer_pay_cash: Boolean(profile.buyer_pay_cash),
          buyer_pay_iban: Boolean(profile.buyer_pay_iban),
          buyer_iban_banks: profile.buyer_iban_banks || "",
          buyer_pay_iris: Boolean(profile.buyer_pay_iris),
          buyer_pay_direct_crypto: Boolean(profile.buyer_pay_direct_crypto),
          buyer_pay_card_in_store: Boolean(profile.buyer_pay_card_in_store),
        });

        setSellerSettings({
          seller_ship_mail: Boolean(profile.seller_ship_mail),
          seller_ship_local_meetup: Boolean(profile.seller_ship_local_meetup),
          seller_local_meetup_location:
            profile.seller_local_meetup_location || "",
          seller_ship_store_pickup: Boolean(profile.seller_ship_store_pickup),
          seller_store_address: profile.seller_store_address || "",
          seller_accept_credit: Boolean(profile.seller_accept_credit),
          seller_accept_eurc_sol: Boolean(profile.seller_accept_eurc_sol),
          seller_sol_address: profile.seller_sol_address || "",
          seller_accept_eurc_eth: Boolean(profile.seller_accept_eurc_eth),
          seller_eth_address: profile.seller_eth_address || "",
          seller_accept_cash: Boolean(profile.seller_accept_cash),
          seller_accept_iban: Boolean(profile.seller_accept_iban),
          seller_iban_banks: profile.seller_iban_banks || "",
          seller_accept_iris: Boolean(profile.seller_accept_iris),
          seller_accept_card_in_store: Boolean(
            profile.seller_accept_card_in_store
          ),
          seller_handling_fee: Number(profile.seller_handling_fee ?? 0).toFixed(
            2
          ),
          seller_min_order: Number(profile.seller_min_order ?? 1).toFixed(2),
          seller_min_order_no_handling: Number(
            profile.seller_min_order_no_handling ?? 0
          ).toFixed(2),
          seller_covers_shipping: Boolean(profile.seller_covers_shipping),
        });
      }

      setAchievementsCount(achievementsRes.count ?? 0);

      const signupDate = user.created_at || profile?.created_at;
      if (signupDate) {
        setMemberSince(
          new Date(signupDate).toLocaleDateString(undefined, {
            year: "numeric",
            month: "long",
            day: "numeric",
          })
        );
      } else {
        setMemberSince("Unknown");
      }

      setLoading(false);
    }

    loadProfile();
  }, [router]);

  async function handleUpdateEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;

    const trimmed = emailInput.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setEmailStatus("Please enter a valid email address.");
      return;
    }

    setSavingEmail(true);
    setEmailStatus(null);

    const { error: authError } = await supabase.auth.updateUser({
      email: trimmed,
    });

    if (authError) {
      setEmailStatus(`Error updating email: ${authError.message}`);
      setSavingEmail(false);
      return;
    }

    const { error: profileError } = await supabase
      .from("profiles")
      .update({ email: trimmed })
      .eq("id", userId);

    if (profileError) {
      setEmailStatus(
        `Auth updated, but profile save failed: ${profileError.message}`
      );
    } else {
      setCurrentEmail(trimmed);
      setEmailStatus(
        "Email saved! Check your inbox if a confirmation link is required."
      );
    }

    setSavingEmail(false);
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordStatus(null);

    if (newPassword.length < 6) {
      setPasswordStatus("Password must be at least 6 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus("Passwords do not match.");
      return;
    }

    setSavingPassword(true);
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      setPasswordStatus(`Error changing password: ${error.message}`);
    } else {
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStatus("Password updated successfully!");
    }
    setSavingPassword(false);
  }

  async function handleSaveBuyerSettings() {
    if (!userId) return;
    setSavingBuyer(true);
    setBuyerSavedMsg(null);

    const { error } = await supabase
      .from("profiles")
      .update({
        buyer_local_pickup: buyerSettings.buyer_local_pickup,
        buyer_local_pickup_location:
          buyerSettings.buyer_local_pickup_location.trim(),
        buyer_receive_mail: buyerSettings.buyer_receive_mail,
        buyer_pay_eurc_sol: buyerSettings.buyer_pay_eurc_sol,
        buyer_sol_address: buyerSettings.buyer_sol_address.trim(),
        buyer_pay_eurc_eth: buyerSettings.buyer_pay_eurc_eth,
        buyer_eth_address: buyerSettings.buyer_eth_address.trim(),
        buyer_pay_cash: buyerSettings.buyer_pay_cash,
        buyer_pay_iban: buyerSettings.buyer_pay_iban,
        buyer_iban_banks: buyerSettings.buyer_iban_banks.trim(),
        buyer_pay_iris: buyerSettings.buyer_pay_iris,
        buyer_pay_direct_crypto: buyerSettings.buyer_pay_direct_crypto,
        buyer_pay_card_in_store: buyerSettings.buyer_pay_card_in_store,
      })
      .eq("id", userId);

    setSavingBuyer(false);
    if (error) {
      setBuyerSavedMsg(`Error saving buyer settings: ${error.message}`);
    } else {
      setBuyerSavedMsg("Buyer settings saved!");
    }
  }

  async function handleSaveSellerSettings() {
    if (!userId) return;
    setSavingSeller(true);
    setSellerSavedMsg(null);

    const handlingFee = parseTwoDecimalFloat(
      sellerSettings.seller_handling_fee,
      0
    );
    const minOrder = parseTwoDecimalFloat(sellerSettings.seller_min_order, 1);
    const minOrderNoHandling = parseTwoDecimalFloat(
      sellerSettings.seller_min_order_no_handling,
      0
    );

    const { error } = await supabase
      .from("profiles")
      .update({
        seller_ship_mail: sellerSettings.seller_ship_mail,
        seller_ship_local_meetup: sellerSettings.seller_ship_local_meetup,
        seller_local_meetup_location:
          sellerSettings.seller_local_meetup_location.trim(),
        seller_ship_store_pickup: sellerSettings.seller_ship_store_pickup,
        seller_store_address: sellerSettings.seller_store_address.trim(),
        seller_accept_credit: sellerSettings.seller_accept_credit,
        seller_accept_eurc_sol: sellerSettings.seller_accept_eurc_sol,
        seller_sol_address: sellerSettings.seller_sol_address.trim(),
        seller_accept_eurc_eth: sellerSettings.seller_accept_eurc_eth,
        seller_eth_address: sellerSettings.seller_eth_address.trim(),
        seller_accept_cash: sellerSettings.seller_accept_cash,
        seller_accept_iban: sellerSettings.seller_accept_iban,
        seller_iban_banks: sellerSettings.seller_iban_banks.trim(),
        seller_accept_iris: sellerSettings.seller_accept_iris,
        seller_accept_card_in_store: sellerSettings.seller_accept_card_in_store,
        seller_handling_fee: handlingFee,
        seller_min_order: minOrder,
        seller_min_order_no_handling: minOrderNoHandling,
        seller_covers_shipping: sellerSettings.seller_covers_shipping,
      })
      .eq("id", userId);

    setSavingSeller(false);
    if (error) {
      setSellerSavedMsg(`Error saving seller settings: ${error.message}`);
    } else {
      setSellerSettings((prev) => ({
        ...prev,
        seller_handling_fee: handlingFee.toFixed(2),
        seller_min_order: minOrder.toFixed(2),
        seller_min_order_no_handling: minOrderNoHandling.toFixed(2),
      }));
      setSellerSavedMsg("Seller settings saved!");
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-blue-50 text-black">
        <p className="text-xl font-semibold">Loading profile...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen p-8 bg-blue-50 text-black">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-4xl font-bold">{displayName}'s Profile</h1>
            <p className="text-sm text-gray-600 mt-1">
              Member since <span className="font-semibold">{memberSince}</span>
            </p>
          </div>
          <Link
            href="/"
            className="text-blue-600 font-semibold underline hover:text-blue-800 transition"
          >
            ← Main Page
          </Link>
        </div>

        {/* Profile Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-lg shadow border">
            <p className="text-xs font-bold uppercase text-gray-400">Name</p>
            <p className="text-xl font-bold text-gray-900 mt-1">{displayName}</p>
          </div>
          <div className="bg-white p-4 rounded-lg shadow border">
            <p className="text-xs font-bold uppercase text-gray-400">Score</p>
            <p className="text-xl font-bold text-blue-700 mt-1">
              {score.toLocaleString()}
            </p>
          </div>
          <div className="bg-white p-4 rounded-lg shadow border">
            <p className="text-xs font-bold uppercase text-gray-400">
              Achievements Completed
            </p>
            <p className="text-xl font-bold text-green-700 mt-1">
              {achievementsCount}
            </p>
          </div>
          <div className="bg-white p-4 rounded-lg shadow border">
            <p className="text-xs font-bold uppercase text-gray-400">
              Grader ELO
            </p>
            <p className="text-xl font-bold text-purple-700 mt-1">{graderElo}</p>
          </div>
          <div className="bg-white p-4 rounded-lg shadow border">
            <p className="text-xs font-bold uppercase text-gray-400">
              Permission Level
            </p>
            <p className="text-xl font-bold text-gray-900 mt-1">{perms}</p>
          </div>
          <div className="bg-white p-4 rounded-lg shadow border">
            <p className="text-xs font-bold uppercase text-gray-400">Credit</p>
            <p className="text-xl font-bold text-emerald-700 mt-1">
              €{credit.toFixed(2)}
            </p>
          </div>
        </div>

        {/* Account Security: Email & Change Password */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Add / Update Email */}
          <form
            onSubmit={handleUpdateEmail}
            className="bg-white p-6 rounded-lg shadow border space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Email Address
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Add a real email address so you can recover your account and
                change your password later.
              </p>
              {currentEmail && (
                <p className="text-xs text-gray-600 mt-1">
                  Current: <span className="font-semibold">{currentEmail}</span>
                </p>
              )}
            </div>

            <input
              type="email"
              placeholder="you@example.com"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              className="w-full border p-2.5 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
              required
            />

            <button
              type="submit"
              disabled={savingEmail}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 px-4 rounded transition disabled:opacity-50"
            >
              {savingEmail ? "Saving Email..." : "Save Email"}
            </button>

            {emailStatus && (
              <p className="text-xs font-semibold text-blue-800">{emailStatus}</p>
            )}
          </form>

          {/* Change Password */}
          <form
            onSubmit={handleChangePassword}
            className="bg-white p-6 rounded-lg shadow border space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Change Password
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Choose a new password (minimum 6 characters).
              </p>
            </div>

            <div className="space-y-2.5">
              <input
                type="password"
                placeholder="New password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full border p-2.5 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
              <input
                type="password"
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full border p-2.5 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 px-4 rounded transition disabled:opacity-50"
            >
              {savingPassword ? "Updating Password..." : "Change Password"}
            </button>

            {passwordStatus && (
              <p className="text-xs font-semibold text-blue-800">
                {passwordStatus}
              </p>
            )}
          </form>
        </div>

        {/* DROPDOWN 1: Change Buyer Settings */}
        <div className="bg-white rounded-lg shadow border overflow-hidden">
          <button
            type="button"
            onClick={() => setBuyerOpen((prev) => !prev)}
            className="w-full flex justify-between items-center px-6 py-4 text-left font-bold text-lg text-gray-900 hover:bg-gray-50 transition"
          >
            <span>Change Buyer Settings</span>
            <span className="text-sm text-gray-500">
              {buyerOpen ? "▲" : "▼"}
            </span>
          </button>

          {buyerOpen && (
            <div className="px-6 pb-6 pt-2 border-t space-y-6">
              {/* Delivery / Receiving Options */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500">
                  Receiving Methods
                </h3>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={buyerSettings.buyer_local_pickup}
                      onChange={(e) =>
                        setBuyerSettings((p) => ({
                          ...p,
                          buyer_local_pickup: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-blue-600"
                    />
                    1. Local pickup
                  </label>
                  <div className="pl-6">
                    <label className="block text-xs text-gray-600 mb-1">
                      Where are you able to do local pickup (be as vague or
                      specific as you want)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Athens center, Glyfada, Thessaloniki..."
                      value={buyerSettings.buyer_local_pickup_location}
                      onChange={(e) =>
                        setBuyerSettings((p) => ({
                          ...p,
                          buyer_local_pickup_location: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={buyerSettings.buyer_receive_mail}
                    onChange={(e) =>
                      setBuyerSettings((p) => ({
                        ...p,
                        buyer_receive_mail: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  2. Receive by mail (any kind or company like ΕΛΤΑ, Box Now,
                  etc.)
                </label>
              </div>

              {/* Payment Options */}
              <div className="space-y-3 border-t pt-4">
                <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500">
                  Payment Options
                </h3>

                {/* 1. EURC Solana */}
                <div className="space-y-2 p-3 rounded bg-green-50/60 border border-green-200">
                  <label className="flex items-center gap-2 text-sm font-semibold text-green-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={buyerSettings.buyer_pay_eurc_sol}
                      onChange={(e) =>
                        setBuyerSettings((p) => ({
                          ...p,
                          buyer_pay_eurc_sol: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-green-600"
                    />
                    1. Insured by us EURC (Solana) (0 fees and recommended for
                    safety)
                  </label>
                  <div className="pl-6">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      SOL address
                    </label>
                    <input
                      type="text"
                      placeholder="Your Solana wallet address"
                      value={buyerSettings.buyer_sol_address}
                      onChange={(e) =>
                        setBuyerSettings((p) => ({
                          ...p,
                          buyer_sol_address: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-white outline-none focus:ring-2 focus:ring-green-500"
                    />
                  </div>
                </div>

                {/* 2. EURC Ethereum */}
                <div className="space-y-2 p-3 rounded bg-green-50/60 border border-green-200">
                  <label className="flex items-center gap-2 text-sm font-semibold text-green-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={buyerSettings.buyer_pay_eurc_eth}
                      onChange={(e) =>
                        setBuyerSettings((p) => ({
                          ...p,
                          buyer_pay_eurc_eth: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-green-600"
                    />
                    2. Insured by us EURC (Ethereum) (1% + 1€ fees and
                    recommended for safety)
                  </label>
                  <div className="pl-6">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      ETH address
                    </label>
                    <input
                      type="text"
                      placeholder="0x..."
                      value={buyerSettings.buyer_eth_address}
                      onChange={(e) =>
                        setBuyerSettings((p) => ({
                          ...p,
                          buyer_eth_address: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-white outline-none focus:ring-2 focus:ring-green-500"
                    />
                  </div>
                </div>

                {/* Disclaimer */}
                <div className="p-3 rounded bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-900">
                  ⚠️ Disclaimer: The options below are subject to the seller and
                  are not controlled by us, so only pay sellers you trust.
                </div>

                {/* 3. Cash */}
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={buyerSettings.buyer_pay_cash}
                    onChange={(e) =>
                      setBuyerSettings((p) => ({
                        ...p,
                        buyer_pay_cash: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  3. Cash hand by hand
                </label>

                {/* 4. IBAN */}
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={buyerSettings.buyer_pay_iban}
                      onChange={(e) =>
                        setBuyerSettings((p) => ({
                          ...p,
                          buyer_pay_iban: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-blue-600"
                    />
                    4. IBAN
                  </label>
                  <div className="pl-6">
                    <label className="block text-xs text-gray-600 mb-1">
                      Which banks do you accept to send money to (ex. Revolut,
                      Piraeus, etc.)
                    </label>
                    <input
                      type="text"
                      placeholder="Revolut, Piraeus, Eurobank, NBG, Alpha..."
                      value={buyerSettings.buyer_iban_banks}
                      onChange={(e) =>
                        setBuyerSettings((p) => ({
                          ...p,
                          buyer_iban_banks: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* 5. IRIS */}
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={buyerSettings.buyer_pay_iris}
                    onChange={(e) =>
                      setBuyerSettings((p) => ({
                        ...p,
                        buyer_pay_iris: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  5. IRIS
                </label>

                {/* 6. Direct Crypto */}
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={buyerSettings.buyer_pay_direct_crypto}
                    onChange={(e) =>
                      setBuyerSettings((p) => ({
                        ...p,
                        buyer_pay_direct_crypto: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  6. By crypto directly to seller (not recommended to avoid
                  scams)
                </label>

                {/* 7. Card in shop */}
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={buyerSettings.buyer_pay_card_in_store}
                    onChange={(e) =>
                      setBuyerSettings((p) => ({
                        ...p,
                        buyer_pay_card_in_store: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  7. By card in shop location (only for sellers with physical
                  store location)
                </label>
              </div>

              <div className="flex items-center gap-4 pt-2 border-t">
                <button
                  type="button"
                  disabled={savingBuyer}
                  onClick={handleSaveBuyerSettings}
                  className="bg-green-600 hover:bg-green-700 text-white font-bold py-2.5 px-6 rounded shadow transition disabled:opacity-50"
                >
                  {savingBuyer ? "Saving..." : "Save Buyer Settings"}
                </button>
                {buyerSavedMsg && (
                  <span className="text-sm font-semibold text-green-700">
                    {buyerSavedMsg}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* DROPDOWN 2: Change Seller Settings */}
        <div className="bg-white rounded-lg shadow border overflow-hidden">
          <button
            type="button"
            onClick={() => setSellerOpen((prev) => !prev)}
            className="w-full flex justify-between items-center px-6 py-4 text-left font-bold text-lg text-gray-900 hover:bg-gray-50 transition"
          >
            <span>Change Seller Settings</span>
            <span className="text-sm text-gray-500">
              {sellerOpen ? "▲" : "▼"}
            </span>
          </button>

          {sellerOpen && (
            <div className="px-6 pb-6 pt-2 border-t space-y-6">
              {perms < 10 && (
                <div className="p-3 rounded bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900">
                  Note: You can preview and save your seller preferences here,
                  but creating marketplace listings requires Permission Level 10
                  or higher (your current level: {perms}).
                </div>
              )}

              {/* How will you send the items */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500">
                  How will you send the items?
                </h3>

                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sellerSettings.seller_ship_mail}
                    onChange={(e) =>
                      setSellerSettings((p) => ({
                        ...p,
                        seller_ship_mail: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  1. Mail (any kind)
                </label>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sellerSettings.seller_ship_local_meetup}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_ship_local_meetup: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-blue-600"
                    />
                    2. Local meetup
                  </label>
                  <div className="pl-6">
                    <label className="block text-xs text-gray-600 mb-1">
                      Where are you able to do local meetups (be as vague or
                      specific as you want)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Athens center, Kallithea, Thessaloniki..."
                      value={sellerSettings.seller_local_meetup_location}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_local_meetup_location: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sellerSettings.seller_ship_store_pickup}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_ship_store_pickup: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-blue-600"
                    />
                    3. Pickup from my store
                  </label>
                  <div className="pl-6">
                    <label className="block text-xs text-gray-600 mb-1">
                      Store address
                    </label>
                    <input
                      type="text"
                      placeholder="Full physical store address"
                      value={sellerSettings.seller_store_address}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_store_address: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Accepted Payment Methods */}
              <div className="space-y-3 border-t pt-4">
                <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500">
                  In which way will you be accepting money from buyers?
                </h3>

                {/* 1. Credit */}
                <div className="p-3 rounded bg-green-50/60 border border-green-200">
                  <label className="flex items-center gap-2 text-sm font-semibold text-green-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sellerSettings.seller_accept_credit}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_accept_credit: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-green-600"
                    />
                    1. Credit (fee 0.50€) (Recommended)
                  </label>
                </div>

                {/* 2. EURC Solana */}
                <div className="space-y-2 p-3 rounded bg-green-50/60 border border-green-200">
                  <label className="flex items-center gap-2 text-sm font-semibold text-green-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sellerSettings.seller_accept_eurc_sol}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_accept_eurc_sol: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-green-600"
                    />
                    2. Insured EURC (Solana) (Recommended) — 1€ flat fee (you
                    will receive the money after the order is completed)
                  </label>
                  <div className="pl-6">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      SOL address
                    </label>
                    <input
                      type="text"
                      placeholder="Your Solana wallet address"
                      value={sellerSettings.seller_sol_address}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_sol_address: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-white outline-none focus:ring-2 focus:ring-green-500"
                    />
                  </div>
                </div>

                {/* 3. EURC Ethereum */}
                <div className="space-y-2 p-3 rounded bg-green-50/60 border border-green-200">
                  <label className="flex items-center gap-2 text-sm font-semibold text-green-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sellerSettings.seller_accept_eurc_eth}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_accept_eurc_eth: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-green-600"
                    />
                    3. Insured EURC (Ethereum) (Recommended) — 2€ + 2% fee (you
                    will receive the money after the order is completed)
                  </label>
                  <div className="pl-6">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      ETH address
                    </label>
                    <input
                      type="text"
                      placeholder="0x..."
                      value={sellerSettings.seller_eth_address}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_eth_address: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-white outline-none focus:ring-2 focus:ring-green-500"
                    />
                  </div>
                </div>

                {/* 4. Cash */}
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sellerSettings.seller_accept_cash}
                    onChange={(e) =>
                      setSellerSettings((p) => ({
                        ...p,
                        seller_accept_cash: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  4. Cash
                </label>

                {/* 5. IBAN */}
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sellerSettings.seller_accept_iban}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_accept_iban: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-blue-600"
                    />
                    5. IBAN
                  </label>
                  <div className="pl-6">
                    <label className="block text-xs text-gray-600 mb-1">
                      Which banks do you accept money to (ex. Revolut, Piraeus,
                      etc.)
                    </label>
                    <input
                      type="text"
                      placeholder="Revolut, Piraeus, Eurobank, NBG, Alpha..."
                      value={sellerSettings.seller_iban_banks}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_iban_banks: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* 6. IRIS */}
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sellerSettings.seller_accept_iris}
                    onChange={(e) =>
                      setSellerSettings((p) => ({
                        ...p,
                        seller_accept_iris: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  6. IRIS
                </label>

                {/* 7. Card in store */}
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sellerSettings.seller_accept_card_in_store}
                    onChange={(e) =>
                      setSellerSettings((p) => ({
                        ...p,
                        seller_accept_card_in_store: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  7. With card in my store
                </label>
              </div>

              {/* Order Fees & Shipping Policy */}
              <div className="space-y-4 border-t pt-4">
                <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500">
                  Order Fees & Shipping
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Handling Fees (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={sellerSettings.seller_handling_fee}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_handling_fee: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Minimum Order (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={sellerSettings.seller_min_order}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_min_order: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Min Order Without Handling Fees (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={sellerSettings.seller_min_order_no_handling}
                      onChange={(e) =>
                        setSellerSettings((p) => ({
                          ...p,
                          seller_min_order_no_handling: e.target.value,
                        }))
                      }
                      className="w-full border p-2 rounded text-sm bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sellerSettings.seller_covers_shipping}
                    onChange={(e) =>
                      setSellerSettings((p) => ({
                        ...p,
                        seller_covers_shipping: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  I as a seller will cover shipping
                </label>
              </div>

              <div className="flex items-center gap-4 pt-2 border-t">
                <button
                  type="button"
                  disabled={savingSeller}
                  onClick={handleSaveSellerSettings}
                  className="bg-green-600 hover:bg-green-700 text-white font-bold py-2.5 px-6 rounded shadow transition disabled:opacity-50"
                >
                  {savingSeller ? "Saving..." : "Save Seller Settings"}
                </button>
                {sellerSavedMsg && (
                  <span className="text-sm font-semibold text-green-700">
                    {sellerSavedMsg}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Disclaimers (Outside Seller Settings) */}
        <div className="space-y-3">
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-300 text-sm text-amber-950">
            <strong>Tax & Legal Notice:</strong> It is the responsibility of
            the buyer and seller to collect the appropriate VAT and file the
            appropriate receipts and documents. Our site is just to help the
            buyer and the seller find one another.
          </div>

          <div className="p-4 rounded-lg bg-blue-100/70 border border-blue-300 text-sm text-blue-950">
            <strong>Credit Withdrawal Fees:</strong> Withdrawing your credit
            will have the same small fee as the seller charge (1€ for EURC (SOL)
            and 2€ + 2% for EURC (ETH)).
          </div>
        </div>

        {/* Support Footer */}
        <footer className="text-center text-sm text-gray-700 pt-4 border-t border-blue-200">
          For any problem and support, email me at{" "}
          <a
            href="mailto:adefcoins@gmail.com"
            className="text-blue-700 font-semibold underline hover:text-blue-900"
          >
            adefcoins@gmail.com
          </a>{" "}
          or{" "}
          <a
            href="https://discord.gg/GxA8eyWkuF"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-700 font-semibold underline hover:text-indigo-900"
          >
            join our Discord server
          </a>
          .
        </footer>
      </div>
    </main>
  );
}