"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Briefcase,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type {
  ApplicationRecord,
  JobListing,
  MatchedJob,
  ParsedResume,
  WorkMode,
} from "@/lib/types";
import { extractResumeProfile, parseResumeFile } from "@/lib/resumeParser";
import { keywordMatchJobs, refineTopMatchesWithAI } from "@/lib/jobMatcher";
import { generateCoverLetter } from "@/lib/coverLetter";
import { generateAutofillBookmarklet } from "@/lib/bookmarklet";

const STORAGE_KEY = "resumematch_applied_jobs_v1";

export default function HomePage() {
  const [resume, setResume] = useState<ParsedResume | null>(null);
  const [editableText, setEditableText] = useState("");
  const [candidateName, setCandidateName] = useState("");
  const [candidateEmail, setCandidateEmail] = useState("");
  const [candidatePhone, setCandidatePhone] = useState("");
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [matchedJobs, setMatchedJobs] = useState<MatchedJob[]>([]);
  const [matchMode, setMatchMode] = useState<
    "semantic-ai" | "keyword-fallback" | null
  >(null);

  const [isParsing, setIsParsing] = useState(false);
  const [parseStatus, setParseStatus] = useState("");
  const [parseProgress, setParseProgress] = useState(0);
  const [isMatching, setIsMatching] = useState(false);
  const [matchStatus, setMatchStatus] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [regionFilter, setRegionFilter] = useState<"all" | "india" | "global">(
    "all"
  );
  const [workModeFilter, setWorkModeFilter] = useState<"all" | WorkMode>("all");
  const [minMatch, setMinMatch] = useState<number>(0);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [appliedMap, setAppliedMap] = useState<
    Record<string, ApplicationRecord>
  >({});
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [draftLetters, setDraftLetters] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setAppliedMap(JSON.parse(saved));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const saveApplied = (next: Record<string, ApplicationRecord>) => {
    setAppliedMap(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const loadJobs = useCallback(async (): Promise<JobListing[]> => {
    const res = await fetch("/api/jobs");
    if (!res.ok) throw new Error("Failed to fetch live job listings.");
    const data = (await res.json()) as { jobs: JobListing[] };
    setJobs(data.jobs);
    return data.jobs;
  }, []);

  useEffect(() => {
    loadJobs().catch((err) => {
      setError(err instanceof Error ? err.message : "Could not load jobs.");
    });
  }, [loadJobs]);

  const runMatching = useCallback(
    async (parsed: ParsedResume, availableJobs: JobListing[]) => {
      setIsMatching(true);
      setMatchStatus("Ranking jobs...");
      try {
        const currentJobs =
          availableJobs.length > 0 ? availableJobs : await loadJobs();
        const instant = keywordMatchJobs(parsed, currentJobs);
        setMatchedJobs(instant);
        setMatchMode("keyword-fallback");
        setSelectedIds(new Set());

        const { matched, mode } = await refineTopMatchesWithAI(
          parsed,
          instant,
          (msg) => setMatchStatus(msg)
        );
        setMatchedJobs(matched);
        setMatchMode(mode);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Matching failed.");
      } finally {
        setIsMatching(false);
        setMatchStatus("");
      }
    },
    [loadJobs]
  );

  const handleFile = async (file: File) => {
    setError(null);
    setIsParsing(true);
    setParseProgress(5);
    setParseStatus("Starting file analysis...");

    try {
      const parsed = await parseResumeFile(file, (status, progress) => {
        setParseStatus(status);
        setParseProgress(progress);
      });
      if (!parsed.rawText) {
        throw new Error(
          "No readable text found in this file. Try a clearer photo or PDF."
        );
      }
      setResume(parsed);
      setEditableText(parsed.rawText);
      setCandidateName(parsed.name ?? "");
      setCandidateEmail(parsed.email ?? "");
      setCandidatePhone(parsed.phone ?? "");
      setIsParsing(false);
      await runMatching(parsed, jobs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse resume.");
      setIsParsing(false);
    }
  };

  const handleRematchEdited = async () => {
    if (!resume || !editableText.trim()) return;
    const updated = extractResumeProfile(
      editableText,
      resume.fileName,
      resume.fileType
    );
    setResume(updated);
    await runMatching(updated, jobs);
  };

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matchedJobs.filter((j) => {
      if (regionFilter === "india" && !j.isIndia) return false;
      if (regionFilter === "global" && j.isIndia) return false;
      if (workModeFilter !== "all" && j.workMode !== workModeFilter) {
        return false;
      }
      if (j.score < minMatch) return false;
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.company.toLowerCase().includes(q) ||
        j.tags.some((t) => t.toLowerCase().includes(q)) ||
        j.location.toLowerCase().includes(q)
      );
    });
  }, [matchedJobs, searchQuery, regionFilter, workModeFilter, minMatch]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectTopThree = () => {
    const top = filteredJobs.slice(0, 3).map((j) => j.id);
    setSelectedIds(new Set(top));
  };

  const openApplyAssistant = () => {
    if (!resume || selectedIds.size === 0) return;
    const nextDrafts: Record<string, string> = {};
    for (const job of matchedJobs) {
      if (selectedIds.has(job.id)) {
        nextDrafts[job.id] =
          draftLetters[job.id] ?? generateCoverLetter(resume, job);
      }
    }
    setDraftLetters(nextDrafts);
    setShowApplyModal(true);
  };

  const markJobApplied = (job: MatchedJob) => {
    const record: ApplicationRecord = {
      jobId: job.id,
      title: job.title,
      company: job.company,
      applyUrl: job.applyUrl,
      coverLetter: draftLetters[job.id] ?? "",
      appliedAt: new Date().toISOString(),
    };
    saveApplied({ ...appliedMap, [job.id]: record });
  };

  const copyLetter = async (jobId: string) => {
    const text = draftLetters[jobId] ?? "";
    await navigator.clipboard.writeText(text);
    setCopiedId(jobId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const selectedJobObjects = matchedJobs.filter((j) => selectedIds.has(j.id));
  const indiaCount = jobs.filter((j) => j.isIndia).length;

  const activeCoverLetter =
    selectedJobObjects.length > 0
      ? draftLetters[selectedJobObjects[0].id] ?? ""
      : "";

  const bookmarkletUrl = useMemo(
    () =>
      generateAutofillBookmarklet({
        name: candidateName,
        email: candidateEmail,
        phone: candidatePhone,
        coverLetter: activeCoverLetter,
      }),
    [candidateName, candidateEmail, candidatePhone, activeCoverLetter]
  );

  const copyBookmarklet = async () => {
    await navigator.clipboard.writeText(bookmarkletUrl);
    setCopiedBookmarklet(true);
    setTimeout(() => setCopiedBookmarklet(false), 2000);
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            100% Free &amp; Open-Source In-Browser AI
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            ResumeMatch AI
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload your resume (PDF, TXT, or Photo), filter by India / Remote /
            Onsite, and apply directly on official company portals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700">
            Live Jobs: {jobs.length} ({indiaCount} India)
          </span>
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-emerald-700">
            Applied: {Object.keys(appliedMap).length}
          </span>
        </div>
      </header>

      {error && (
        <div className="mb-6 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            className="p-1 hover:opacity-70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left Column: Upload & Extracted Resume */}
        <section className="space-y-6 lg:col-span-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFile(file);
            }}
            className={`rounded-2xl border-2 border-dashed p-6 text-center transition ${
              isDragging
                ? "border-indigo-500 bg-indigo-50/70"
                : "border-slate-300 bg-white hover:border-indigo-400"
            }`}
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
              <Upload className="h-6 w-6" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              Upload Your Resume
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Supports PDF, TXT/MD, or Photo (PNG, JPG, WEBP)
            </p>
            <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-700">
              <span>Choose File</span>
              <input
                type="file"
                accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                }}
              />
            </label>

            {isParsing && (
              <div className="mt-5 text-left">
                <div className="mb-1 flex justify-between text-xs font-medium text-slate-600">
                  <span>{parseStatus}</span>
                  <span>{parseProgress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-indigo-600 transition-all"
                    style={{ width: `${parseProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {resume && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {resume.fileType === "image" ? (
                    <ImageIcon className="h-4 w-4 text-indigo-600" />
                  ) : (
                    <FileText className="h-4 w-4 text-indigo-600" />
                  )}
                  <h3 className="text-sm font-semibold text-slate-900">
                    {resume.fileName}
                  </h3>
                </div>
                {resume.suggestedTitle && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {resume.suggestedTitle}
                  </span>
                )}
              </div>

              {resume.skills.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">
                    Detected Skills ({resume.skills.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {resume.skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={candidateName}
                  onChange={(e) => setCandidateName(e.target.value)}
                  placeholder="Full Name"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                <input
                  type="email"
                  value={candidateEmail}
                  onChange={(e) => setCandidateEmail(e.target.value)}
                  placeholder="Email"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                <input
                  type="text"
                  value={candidatePhone}
                  onChange={(e) => setCandidatePhone(e.target.value)}
                  placeholder="Phone"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Extracted Text (Editable)
                  </label>
                  <button
                    onClick={handleRematchEdited}
                    disabled={isMatching}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Re-match Jobs
                  </button>
                </div>
                <textarea
                  value={editableText}
                  onChange={(e) => setEditableText(e.target.value)}
                  rows={8}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Matched Jobs & Multi-Select Apply */}
        <section className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Official Portal &amp; Live Job Matches
                </h2>
                <p className="text-xs text-slate-500">
                  {matchMode === "semantic-ai"
                    ? "Ranked by open-source AI embeddings (all-MiniLM-L6-v2)"
                    : matchMode === "keyword-fallback"
                    ? "Ranked by skill & keyword overlap"
                    : "Upload your resume to rank jobs from official company portals"}
                </p>
              </div>
              {matchedJobs.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={selectTopThree}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Select Top 3
                  </button>
                  <button
                    onClick={openApplyAssistant}
                    disabled={selectedIds.size === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Apply Selected ({selectedIds.size})
                  </button>
                </div>
              )}
            </div>

            {matchedJobs.length > 0 && (
              <div className="mt-4 space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by title, company, skill, or city (e.g. Bengaluru)..."
                    className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Location & Work Mode Filters */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs font-medium text-slate-400">
                      Region:
                    </span>
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "india", label: "India" },
                        { id: "global", label: "Outside India" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => setRegionFilter(opt.id)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          regionFilter === opt.id
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs font-medium text-slate-400">
                      Work Mode:
                    </span>
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "remote", label: "Remote" },
                        { id: "onsite", label: "Onsite" },
                        { id: "hybrid", label: "Hybrid" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => setWorkModeFilter(opt.id)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          workModeFilter === opt.id
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs font-medium text-slate-400">
                      Min Match:
                    </span>
                    {[
                      { value: 0, label: "All" },
                      { value: 75, label: "75%+" },
                      { value: 90, label: "90%+" },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => setMinMatch(opt.value)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          minMatch === opt.value
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {isMatching && (
              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2 text-xs font-medium text-indigo-700">
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                <span>{matchStatus || "Refining top matches with AI..."}</span>
              </div>
            )}

            {matchedJobs.length === 0 && !isMatching ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400">
                <Briefcase className="h-10 w-10 text-slate-300" />
                <p className="mt-3 text-sm font-medium text-slate-600">
                  No resume analyzed yet
                </p>
                <p className="mt-1 max-w-sm text-xs">
                  Upload a PDF, text file, or photo of your resume on the left
                  to see ranked job matches from India &amp; global company
                  portals.
                </p>
              </div>
            ) : filteredJobs.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No jobs match the selected Region / Work Mode filters.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {filteredJobs.map((job) => {
                  const isSelected = selectedIds.has(job.id);
                  const isApplied = Boolean(appliedMap[job.id]);
                  return (
                    <div
                      key={job.id}
                      onClick={() => toggleSelect(job.id)}
                      className={`cursor-pointer rounded-xl border p-4 transition ${
                        isSelected
                          ? "border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500"
                          : "border-slate-200 hover:border-slate-300 hover:bg-slate-50/60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-semibold text-slate-900">
                                {job.title}
                              </h3>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                                  job.workMode === "remote"
                                    ? "bg-sky-50 text-sky-700"
                                    : job.workMode === "hybrid"
                                    ? "bg-purple-50 text-purple-700"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {job.workMode === "remote" ? (
                                  <Globe className="h-3 w-3" />
                                ) : (
                                  <Building2 className="h-3 w-3" />
                                )}
                                {job.workMode}
                              </span>
                              {job.isIndia && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-700">
                                  <MapPin className="h-3 w-3" />
                                  India
                                </span>
                              )}
                              {isApplied && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Applied
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-600">
                              {job.company} · {job.location} ·{" "}
                              <span className="text-slate-400">
                                {job.source}
                              </span>
                            </p>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                            job.score >= 70
                              ? "bg-emerald-50 text-emerald-700"
                              : job.score >= 45
                              ? "bg-amber-50 text-amber-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {job.score}% Match
                        </span>
                      </div>

                      {job.matchedSkills.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5 pl-7">
                          {job.matchedSkills.map((skill) => (
                            <span
                              key={skill}
                              className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Apply Assistant Modal */}
      {showApplyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Apply to Selected Positions ({selectedJobObjects.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Copy your tailored pitch, open the official company career
                  portal to submit, and track your status.
                </p>
              </div>
              <button
                onClick={() => setShowApplyModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-900">
                    <Bookmark className="h-3.5 w-3.5" />
                    1-Click Autofill Bookmarklet
                  </h3>
                  <p className="mt-0.5 text-xs text-indigo-800/80">
                    Drag the button to your browser&apos;s Bookmarks Bar, then
                    click it on any company career page to autofill your Name,
                    Email, Phone &amp; Cover Letter.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    ref={(el) => {
                      if (el) el.setAttribute("href", bookmarkletUrl);
                    }}
                    onClick={(e) => e.preventDefault()}
                    draggable
                    className="cursor-grab rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 active:cursor-grabbing"
                  >
                    ⚡ ResumeMatch Autofill
                  </a>
                  <button
                    onClick={copyBookmarklet}
                    className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                  >
                    {copiedBookmarklet ? "Copied!" : "Copy Code"}
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-6">
              {selectedJobObjects.map((job) => {
                const isApplied = Boolean(appliedMap[job.id]);
                return (
                  <div
                    key={job.id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          {job.title} — {job.company}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {job.location} ·{" "}
                          <span className="capitalize">{job.workMode}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <a
                          href={job.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => markJobApplied(job)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          Open Official Portal &amp; Apply
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          onClick={() => markJobApplied(job)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                            isApplied
                              ? "bg-emerald-50 text-emerald-700"
                              : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {isApplied ? "Applied ✓" : "Mark Applied"}
                        </button>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-500">
                          Tailored Cover Letter / Pitch
                        </span>
                        <button
                          onClick={() => copyLetter(job.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                        >
                          <Copy className="h-3 w-3" />
                          {copiedId === job.id ? "Copied!" : "Copy"}
                        </button>
                      </div>
                      <textarea
                        rows={6}
                        value={draftLetters[job.id] ?? ""}
                        onChange={(e) =>
                          setDraftLetters((prev) => ({
                            ...prev,
                            [job.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
