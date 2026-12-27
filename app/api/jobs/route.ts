import { NextResponse } from "next/server";
import type { JobListing } from "@/lib/types";

export const revalidate = 300;

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

interface ArbeitnowJob {
  slug: string;
  company_name: string;
  title: string;
  description: string;
  remote: boolean;
  url: string;
  tags: string[];
  location: string;
  created_at: number;
}

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  category: string;
  tags: string[];
  candidate_required_location: string;
  publication_date: string;
  description: string;
}

async function fetchArbeitnow(): Promise<JobListing[]> {
  const res = await fetch("https://www.arbeitnow.com/api/job-board-api", {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Arbeitnow HTTP ${res.status}`);
  const data = (await res.json()) as { data?: ArbeitnowJob[] };
  return (data.data ?? []).slice(0, 25).map((job) => ({
    id: `arbeitnow-${job.slug}`,
    title: job.title,
    company: job.company_name,
    location: job.location || (job.remote ? "Remote" : "Unspecified"),
    remote: Boolean(job.remote),
    tags: job.tags ?? [],
    description: stripHtml(job.description).slice(0, 900),
    applyUrl: job.url,
    source: "Arbeitnow",
    postedAt: new Date(job.created_at * 1000).toISOString(),
  }));
}

async function fetchRemotive(): Promise<JobListing[]> {
  const res = await fetch("https://remotive.com/api/remote-jobs?limit=25", {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
  const data = (await res.json()) as { jobs?: RemotiveJob[] };
  return (data.jobs ?? []).slice(0, 25).map((job) => ({
    id: `remotive-${job.id}`,
    title: job.title,
    company: job.company_name,
    location: job.candidate_required_location || "Remote",
    remote: true,
    tags: job.tags?.length ? job.tags : [job.category].filter(Boolean),
    description: stripHtml(job.description).slice(0, 900),
    applyUrl: job.url,
    source: "Remotive",
    postedAt: job.publication_date,
  }));
}

export async function GET() {
  const results = await Promise.allSettled([fetchArbeitnow(), fetchRemotive()]);

  const jobs: JobListing[] = [];
  const errors: string[] = [];

  for (const result of results) {
    if (result.status === "fulfilled") {
      jobs.push(...result.value);
    } else {
      errors.push(
        result.reason instanceof Error ? result.reason.message : "Feed error"
      );
    }
  }

  jobs.sort(
    (a, b) => new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime()
  );

  return NextResponse.json({
    jobs,
    count: jobs.length,
    errors: errors.length > 0 ? errors : undefined,
  });
}
