"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Save,
  Shield,
  Sparkles,
  User,
} from "lucide-react";
import { TeacherProfile } from "@/lib/types";

export default function ProfileAndSettingsPage() {
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [aiMode, setAiMode] = useState("local-rag-fallback");
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/profile").then((r) => r.json()),
      fetch("/api/dashboard").then((r) => r.json()),
    ])
      .then(([prof, dash]) => {
        if (prof.teacher) setProfile(prof.teacher);
        if (dash.aiMode) setAiMode(dash.aiMode);
      })
      .catch(console.error);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setSavedBanner(false);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await res.json();
      if (data.teacher) {
        setProfile(data.teacher);
        setSavedBanner(true);
      }
    } finally {
      setSaving(false);
    }
  };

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
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Profile &amp; Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your faculty profile, default examination templates, and AI RAG
          configuration.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Teacher Profile */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <User className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              Teacher Profile Information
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Institution Name
              </label>
              <input
                type="text"
                value={profile.institution}
                onChange={(e) =>
                  setProfile({ ...profile, institution: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </section>

        {/* Application Preferences */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
            Default Paper &amp; Application Preferences
          </h2>

          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Default General Examination Instructions
              </label>
              <textarea
                rows={4}
                value={profile.defaultInstructions}
                onChange={(e) =>
                  setProfile({ ...profile, defaultInstructions: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-xs leading-relaxed text-slate-800"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Default Duration (minutes)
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
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2">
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
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Enable Bloom&apos;s Taxonomy alignment by default in Generator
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
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Generate suggested marking guidance for descriptive questions
              </label>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
            {savedBanner ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Settings saved to local
                SQLite database.
              </span>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Profile & Preferences"}
            </button>
          </div>
        </section>
      </form>

      {/* AI & Auth Architecture Status Cards */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Gemini RAG Integration
            </h3>
          </div>
          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
            {aiMode === "gemini" ? (
              <>
                <strong>Gemini API Connected.</strong> Document embeddings and
                question paper generation run live via Google Gemini.
              </>
            ) : (
              <>
                Currently running in <strong>Local RAG Demo Mode</strong>. Add{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
                  GEMINI_API_KEY
                </code>{" "}
                in <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">.env.local</code>{" "}
                and restart the server to activate Gemini embeddings and LLM
                generation.
              </>
            )}
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Account &amp; Password Management
            </h3>
          </div>
          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
            Authentication guards are deferred to the next milestone per workspace
            configuration. All SQLite tables already isolate data by{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
              teacher_id
            </code>{" "}
            and include password hash columns for seamless drop-in auth later.
          </p>
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
            <KeyRound className="h-3.5 w-3.5" />
            Auth endpoints ready to connect
          </div>
        </section>
      </div>
    </div>
  );
}
