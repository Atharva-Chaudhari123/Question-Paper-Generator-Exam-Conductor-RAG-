"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  ClipboardCheck,
  FileCheck2,
  Files,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Wand2,
  X,
} from "lucide-react";

const AUTH_ROUTES = ["/login", "/register", "/forgot-password", "/flow", "/exam"];

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/generator", label: "Question Paper Generator", icon: Wand2 },
  { href: "/papers", label: "My Question Papers", icon: FileCheck2 },
  { href: "/exams", label: "Examinations", icon: ClipboardCheck },
  { href: "/materials", label: "Study Materials", icon: BookOpen },
  { href: "/settings", label: "Profile & Settings", icon: Settings },
];

interface SidebarContentProps {
  pathname: string | null;
  teacherMeta: {
    name: string;
    institution: string;
  };
  signingOut: boolean;
  onSignOut: () => void;
  onNavigate: () => void;
}

function SidebarContent({
  pathname,
  teacherMeta,
  signingOut,
  onSignOut,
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
        <div className="flex flex-col items-center justify-center border-b border-slate-100 bg-white px-5 py-4">
          <Link href="/" onClick={onNavigate} className="block">
            <Image
              src="/logo-transparent.png"
              alt="PaperCraft AI"
              width={150}
              height={100}
              priority
              className="h-14 w-auto object-contain"
            />
          </Link>
          <p className="mt-1 text-[11px] font-semibold tracking-wide text-[#09245E]/70">
            Syllabus RAG Exam Suite
          </p>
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
                    ? "bg-[#1769F5]/10 text-[#09245E] font-semibold ring-1 ring-inset ring-[#1769F5]/25"
                    : "text-slate-600 hover:bg-slate-100 hover:text-[#09245E]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-[#1769F5]" : "text-slate-400"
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

      {/* Footer Teacher Card + Sign Out */}
      <div className="space-y-1.5 border-t border-slate-100 p-3.5">
        <Link
          href="/settings"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-lg p-2 transition-colors hover:bg-slate-100"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#09245E] text-xs font-semibold text-white">
            {teacherMeta.name
              .split(" ")
              .filter((p) => !p.endsWith("."))
              .slice(0, 2)
              .map((p) => p[0])
              .join("") || "FA"}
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

        <button
          type="button"
          onClick={onSignOut}
          disabled={signingOut}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
        </button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [teacherMeta, setTeacherMeta] = useState<{
    name: string;
    institution: string;
  }>({
    name: "Faculty Workspace",
    institution: "PaperCraft AI",
  });

  const isAuthPage = AUTH_ROUTES.some(
    (route) => pathname === route || pathname?.startsWith(route + "/")
  );

  useEffect(() => {
    if (isAuthPage) return;
    let active = true;
    fetch("/api/auth/me")
      .then(async (res) => {
        if (res.status === 401) {
          const target = pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
          router.replace(`/login${target}`);
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then((data) => {
        if (active && data?.teacher) {
          setTeacherMeta({
            name: data.teacher.name,
            institution: data.teacher.institution,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthPage, pathname, router]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setMobileOpen(false);
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  if (isAuthPage) {
    return <div className="min-h-screen bg-slate-50">{children}</div>;
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="fixed inset-y-0 left-0 z-30 w-64">
          <SidebarContent
            pathname={pathname}
            teacherMeta={teacherMeta}
            signingOut={signingOut}
            onSignOut={handleSignOut}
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
              signingOut={signingOut}
              onSignOut={handleSignOut}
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
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 lg:hidden">
          <Link href="/" className="flex items-center gap-2">
            <Image
              src="/logo-transparent.png"
              alt="PaperCraft AI"
              width={108}
              height={72}
              className="h-9 w-auto object-contain"
            />
          </Link>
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
