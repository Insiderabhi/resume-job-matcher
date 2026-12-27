import { NextResponse } from "next/server";
import type { JobListing, WorkMode } from "@/lib/types";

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

const INDIA_LOCATIONS = [
  "india",
  "bengaluru",
  "bangalore",
  "mumbai",
  "hyderabad",
  "pune",
  "delhi",
  "gurgaon",
  "gurugram",
  "noida",
  "chennai",
  "kolkata",
  "ahmedabad",
];

function detectIsIndia(location: string): boolean {
  const lower = location.toLowerCase();
  return INDIA_LOCATIONS.some((city) => lower.includes(city));
}

function detectWorkMode(
  location: string,
  title: string,
  explicitRemote?: boolean,
  workplaceType?: string
): WorkMode {
  const combined = `${location} ${title} ${workplaceType ?? ""}`.toLowerCase();
  if (combined.includes("hybrid")) return "hybrid";
  if (explicitRemote === true || combined.includes("remote")) return "remote";
  return "onsite";
}

interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  updated_at: string;
  location?: { name?: string };
  content?: string;
  departments?: Array<{ name?: string }>;
}

interface AshbyJob {
  id: string;
  title: string;
  location?: string;
  isRemote?: boolean;
  workplaceType?: string;
  jobUrl: string;
  publishedAt?: string;
  descriptionPlain?: string;
  department?: string;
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

const GREENHOUSE_BOARDS: Array<{ slug: string; company: string }> = [
  { slug: "groww", company: "Groww" },
  { slug: "stripe", company: "Stripe" },
  { slug: "databricks", company: "Databricks" },
  { slug: "coinbase", company: "Coinbase" },
  { slug: "airbnb", company: "Airbnb" },
  { slug: "figma", company: "Figma" },
  { slug: "gitlab", company: "GitLab" },
];

const ASHBY_BOARDS: Array<{ slug: string; company: string }> = [
  { slug: "notion", company: "Notion" },
  { slug: "linear", company: "Linear" },
  { slug: "supabase", company: "Supabase" },
];

async function fetchGreenhouseBoard(
  slug: string,
  company: string
): Promise<JobListing[]> {
  const res = await fetch(
    `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`,
    { signal: AbortSignal.timeout(8000) }
  );
  if (!res.ok) throw new Error(`Greenhouse ${slug} HTTP ${res.status}`);
  const data = (await res.json()) as { jobs?: GreenhouseJob[] };
  const raw = data.jobs ?? [];

  const indiaJobs = raw.filter((j) => detectIsIndia(j.location?.name ?? ""));
  const otherJobs = raw
    .filter((j) => !detectIsIndia(j.location?.name ?? ""))
    .slice(0, 6);
  const selected = [...indiaJobs.slice(0, 12), ...otherJobs];

  return selected.map((job) => {
    const loc = job.location?.name || "Unspecified";
    const workMode = detectWorkMode(loc, job.title);
    const deptTags = (job.departments ?? [])
      .map((d) => d.name)
      .filter((n): n is string => Boolean(n));

    return {
      id: `gh-${slug}-${job.id}`,
      title: job.title,
      company,
      location: loc,
      remote: workMode === "remote",
      workMode,
      isIndia: detectIsIndia(loc),
      tags: deptTags,
      description: stripHtml(job.content ?? job.title).slice(0, 800),
      applyUrl: job.absolute_url,
      source: `${company} Careers`,
      postedAt: job.updated_at || new Date().toISOString(),
    };
  });
}

async function fetchAshbyBoard(
  slug: string,
  company: string
): Promise<JobListing[]> {
  const res = await fetch(
    `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
    { signal: AbortSignal.timeout(8000) }
  );
  if (!res.ok) throw new Error(`Ashby ${slug} HTTP ${res.status}`);
  const data = (await res.json()) as { jobs?: AshbyJob[] };
  const raw = data.jobs ?? [];

  const indiaJobs = raw.filter((j) => detectIsIndia(j.location ?? ""));
  const otherJobs = raw
    .filter((j) => !detectIsIndia(j.location ?? ""))
    .slice(0, 5);
  const selected = [...indiaJobs.slice(0, 10), ...otherJobs];

  return selected.map((job) => {
    const loc = job.location || (job.isRemote ? "Remote" : "Unspecified");
    const workMode = detectWorkMode(
      loc,
      job.title,
      job.isRemote,
      job.workplaceType
    );

    return {
      id: `ashby-${slug}-${job.id}`,
      title: job.title,
      company,
      location: loc,
      remote: workMode === "remote",
      workMode,
      isIndia: detectIsIndia(loc),
      tags: job.department ? [job.department] : [],
      description: (job.descriptionPlain ?? job.title).slice(0, 800),
      applyUrl: job.jobUrl,
      source: `${company} Careers`,
      postedAt: job.publishedAt || new Date().toISOString(),
    };
  });
}

async function fetchArbeitnow(): Promise<JobListing[]> {
  const res = await fetch("https://www.arbeitnow.com/api/job-board-api", {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Arbeitnow HTTP ${res.status}`);
  const data = (await res.json()) as { data?: ArbeitnowJob[] };
  return (data.data ?? []).slice(0, 12).map((job) => {
    const loc = job.location || (job.remote ? "Remote" : "Unspecified");
    const workMode = detectWorkMode(loc, job.title, job.remote);
    return {
      id: `arbeitnow-${job.slug}`,
      title: job.title,
      company: job.company_name,
      location: loc,
      remote: workMode === "remote",
      workMode,
      isIndia: detectIsIndia(loc),
      tags: job.tags ?? [],
      description: stripHtml(job.description).slice(0, 800),
      applyUrl: job.url,
      source: "Arbeitnow",
      postedAt: new Date(job.created_at * 1000).toISOString(),
    };
  });
}

async function fetchRemotive(): Promise<JobListing[]> {
  const res = await fetch("https://remotive.com/api/remote-jobs?limit=12", {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
  const data = (await res.json()) as { jobs?: RemotiveJob[] };
  return (data.jobs ?? []).slice(0, 12).map((job) => {
    const loc = job.candidate_required_location || "Remote";
    return {
      id: `remotive-${job.id}`,
      title: job.title,
      company: job.company_name,
      location: loc,
      remote: true,
      workMode: "remote",
      isIndia: detectIsIndia(loc) || loc.toLowerCase().includes("worldwide"),
      tags: job.tags?.length ? job.tags : [job.category].filter(Boolean),
      description: stripHtml(job.description).slice(0, 800),
      applyUrl: job.url,
      source: "Remotive",
      postedAt: job.publication_date,
    };
  });
}

export async function GET() {
  const tasks = [
    ...GREENHOUSE_BOARDS.map((b) => fetchGreenhouseBoard(b.slug, b.company)),
    ...ASHBY_BOARDS.map((b) => fetchAshbyBoard(b.slug, b.company)),
    fetchArbeitnow(),
    fetchRemotive(),
  ];

  const results = await Promise.allSettled(tasks);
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
