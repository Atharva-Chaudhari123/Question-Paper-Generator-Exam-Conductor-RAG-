"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  FileCheck2,
  Files,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Settings,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/generator", label: "Question Paper Generator", icon: Wand2 },
  { href: "/papers", label: "My Question Papers", icon: FileCheck2 },
  { href: "/materials", label: "Study Materials", icon: BookOpen },
  { href: "/settings", label: "Profile & Settings", icon: Settings },
];

interface SidebarContentProps {
  pathname: string | null;
  teacherMeta: {
    name: string;
    institution: string;
    aiMode: string;
  };
  onNavigate: () => void;
}

function SidebarContent({
  pathname,
  teacherMeta,
  onNavigate,
}: SidebarContentProps) {
  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname?.startsWith(href + "/");
  };

  return (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200">
      <div>
        {/* Brand */}
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-slate-900">
              PaperCraft AI
            </p>
            <p className="truncate text-[11px] font-medium text-slate-500">
              Syllabus RAG Exam Suite
            </p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="space-y-1 px-3 py-4" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/15"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-blue-600" : "text-slate-400"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Quick Workflow Pill */}
        <div className="mx-3 mt-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Files className="h-3.5 w-3.5 text-blue-600" />
            <span>Authoring Workflow</span>
          </div>
          <ol className="mt-2 space-y-1 text-[11px] text-slate-500">
            <li>1. Upload Syllabus & Notes</li>
            <li>2. Configure Blueprint</li>
            <li>3. Co-Author in AI Workspace</li>
            <li>4. Validate, Approve & Export</li>
          </ol>
        </div>
      </div>

      {/* Footer AI Mode & Teacher Card */}
      <div className="space-y-3 border-t border-slate-100 p-3.5">
        <div
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
            teacherMeta.aiMode === "gemini"
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-indigo-50 text-indigo-700 border border-indigo-200"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {teacherMeta.aiMode === "gemini"
              ? "Gemini RAG Active"
              : "Local RAG Demo Mode"}
          </span>
        </div>

        <Link
          href="/settings"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-lg p-2 hover:bg-slate-100 transition-colors"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            {teacherMeta.name
              .split(" ")
              .filter((p) => !p.endsWith("."))
              .slice(0, 2)
              .map((p) => p[0])
              .join("") || "AS"}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900">
              {teacherMeta.name}
            </p>
            <p className="truncate text-[11px] text-slate-500">
              {teacherMeta.institution}
            </p>
          </div>
        </Link>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [teacherMeta, setTeacherMeta] = useState<{
    name: string;
    institution: string;
    aiMode: string;
  }>({
    name: "Dr. Ananya Sharma",
    institution: "National Institute of Technology",
    aiMode: "local-rag-fallback",
  });

  useEffect(() => {
    fetch("/api/dashboard")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.teacher) {
          setTeacherMeta({
            name: data.teacher.name,
            institution: data.teacher.institution,
            aiMode: data.aiMode || "local-rag-fallback",
          });
        }
      })
      .catch(() => {});
  }, [pathname]);

  const isWorkspaceRoute = pathname?.includes("/workspace");

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 lg:block ${
          isWorkspaceRoute ? "w-56" : "w-64"
        }`}
      >
        <div
          className={`fixed inset-y-0 left-0 z-30 ${
            isWorkspaceRoute ? "w-56" : "w-64"
          }`}
        >
          <SidebarContent
            pathname={pathname}
            teacherMeta={teacherMeta}
            onNavigate={() => setMobileOpen(false)}
          />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw]">
            <SidebarContent
              pathname={pathname}
              teacherMeta={teacherMeta}
              onNavigate={() => setMobileOpen(false)}
            />
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <GraduationCap className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold text-slate-900">
              AI Question Paper Generator
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
        </header>

        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
