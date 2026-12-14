"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Save,
  Shield,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { TeacherProfile } from "@/lib/types";

export default function ProfileAndSettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Password management state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  // User's own Gemini API key state
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyMessage, setKeyMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/profile")
      .then(async (r) => {
        const prof = await r.json().catch(() => null);
        if (!r.ok || !prof?.teacher) {
          throw new Error(prof?.error || "Failed to load teacher profile.");
        }
        return prof.teacher as TeacherProfile;
      })
      .then((teacher) => {
        if (active) {
          setProfile(teacher);
          setLoadError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Failed to load teacher profile."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const handleRetryLoad = () => {
    setLoadError(null);
    setReloadTick((t) => t + 1);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setSavedBanner(false);
    setProfileError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProfileError(data.error || "Failed to update profile.");
        return;
      }
      if (data.teacher) {
        setProfile(data.teacher);
        setSavedBanner(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);

    if (newPassword.length < 8) {
      setPasswordMessage({
        type: "error",
        text: "New password must be at least 8 characters long.",
      });
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordMessage({
        type: "error",
        text: "New passwords do not match.",
      });
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPasswordMessage({
          type: "error",
          text: data.error || "Failed to update password.",
        });
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordMessage({
        type: "success",
        text: "Your password has been updated.",
      });
    } catch {
      setPasswordMessage({
        type: "error",
        text: "Network error while updating password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;
    setSavingKey(true);
    setKeyMessage(null);
    try {
      const res = await fetch("/api/profile/api-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: apiKeyInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setKeyMessage({
          type: "error",
          text: data.error || "Failed to verify Gemini API key.",
        });
      } else {
        if (data.teacher) setProfile(data.teacher);
        setApiKeyInput("");
        setKeyMessage({
          type: "success",
          text: "Gemini API key verified and saved! Vector RAG and AI question generation will now use your key.",
        });
      }
    } catch {
      setKeyMessage({
        type: "error",
        text: "Network error while verifying Gemini API key.",
      });
    } finally {
      setSavingKey(false);
    }
  };

  const handleRemoveApiKey = async () => {
    if (!confirm("Remove your saved Gemini API key from this workspace?")) return;
    setSavingKey(true);
    setKeyMessage(null);
    try {
      const res = await fetch("/api/profile/api-key", { method: "DELETE" });
      const data = await res.json();
      if (data.teacher) setProfile(data.teacher);
      setKeyMessage({
        type: "success",
        text: "Removed your saved Gemini API key.",
      });
    } finally {
      setSavingKey(false);
    }
  };

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">Could not load teacher settings</p>
          <p className="mt-1">{loadError}</p>
          <button
            type="button"
            onClick={handleRetryLoad}
            className="mt-3 rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-10 text-sm text-slate-500">
        Loading teacher profile &amp; settings...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#09245E]">
          Profile &amp; Settings
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          Gemini API key, faculty profile, defaults &amp; password
        </p>
      </div>

      {/* Personal Gemini API Key Section */}
      <section className="rounded-3xl border border-[#1769F5]/25 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-300 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#1769F5]/10 text-[#1769F5]">
              <Sparkles className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-[#09245E]">
              Gemini API Key
            </h2>
          </div>

          {profile.hasCustomGeminiKey ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Connected ({profile.maskedGeminiKey})
            </span>
          ) : profile.activeAiSource === "server-env" ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#1769F5] ring-1 ring-blue-200">
              Server Default Active
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
              <AlertCircle className="h-3.5 w-3.5" />
              Not Configured
            </span>
          )}
        </div>

        <form onSubmit={handleSaveApiKey} className="mt-4 space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <input
                type={showKey ? "text" : "password"}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  profile.hasCustomGeminiKey
                    ? `Current key: ${profile.maskedGeminiKey} — paste new key to replace`
                    : "Paste your Gemini API key (AIzaSy...)"
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pl-3.5 pr-10 text-sm text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                aria-label={showKey ? "Hide API key" : "Show API key"}
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            <button
              type="submit"
              disabled={savingKey || !apiKeyInput.trim()}
              className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#1769F5] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
            >
              {savingKey ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  Verify &amp; Save
                </>
              )}
            </button>

            {profile.hasCustomGeminiKey && (
              <button
                type="button"
                onClick={handleRemoveApiKey}
                disabled={savingKey}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>

          <div className="flex justify-end">
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1769F5] hover:underline"
            >
              Get Gemini API key <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {keyMessage && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                keyMessage.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {keyMessage.text}
            </div>
          )}
        </form>
      </section>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Teacher Profile */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-300 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#09245E] text-white">
              <User className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-base font-bold text-[#09245E]">
              Faculty Profile
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <input
                type="text"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Academic Email
              </label>
              <input
                type="email"
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Institution
              </label>
              <input
                type="text"
                value={profile.institution}
                onChange={(e) =>
                  setProfile({ ...profile, institution: e.target.value })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Department
              </label>
              <input
                type="text"
                value={profile.department}
                onChange={(e) =>
                  setProfile({ ...profile, department: e.target.value })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Designation
              </label>
              <input
                type="text"
                value={profile.designation}
                onChange={(e) =>
                  setProfile({ ...profile, designation: e.target.value })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>
          </div>
        </section>

        {/* Exam Defaults */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-300 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]">
          <h2 className="border-b border-slate-100 pb-3 text-base font-bold text-[#09245E]">
            Default Exam Preferences
          </h2>

          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Default General Instructions
              </label>
              <textarea
                rows={3}
                value={profile.defaultInstructions}
                onChange={(e) =>
                  setProfile({ ...profile, defaultInstructions: e.target.value })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-800 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Default Duration (mins)
                </label>
                <input
                  type="number"
                  value={profile.preferences.defaultDurationMinutes}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      preferences: {
                        ...profile.preferences,
                        defaultDurationMinutes: Number(e.target.value),
                      },
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Default Total Marks
                </label>
                <input
                  type="number"
                  value={profile.preferences.defaultTotalMarks}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      preferences: {
                        ...profile.preferences,
                        defaultTotalMarks: Number(e.target.value),
                      },
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={profile.preferences.includeBloomByDefault}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      preferences: {
                        ...profile.preferences,
                        includeBloomByDefault: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 accent-[#1769F5]"
                />
                Enable Bloom&apos;s Taxonomy by default
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={profile.preferences.includeMarkingSchemeByDefault}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      preferences: {
                        ...profile.preferences,
                        includeMarkingSchemeByDefault: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 accent-[#1769F5]"
                />
                Generate suggested marking guidance
              </label>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            {profileError ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4" /> {profileError}
              </span>
            ) : savedBanner ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Settings saved.
              </span>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#1769F5] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Preferences"}
            </button>
          </div>
        </section>
      </form>

      {/* Account Security & Password Management */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#09245E] text-white">
              <Shield className="h-3.5 w-3.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-[#09245E]">
                Account &amp; Password
              </h3>
              <p className="text-xs text-slate-500">
                Signed in as <span className="font-semibold text-slate-700">{profile.email}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {signingOut ? "Signing out..." : "Sign Out"}
          </button>
        </div>

        <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                New Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Confirm Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Repeat password"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>
          </div>

          {passwordMessage && (
            <div
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                passwordMessage.type === "success"
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              {passwordMessage.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span>{passwordMessage.text}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#09245E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1769F5] disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              {savingPassword ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
