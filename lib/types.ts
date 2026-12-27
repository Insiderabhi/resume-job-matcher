export interface ParsedResume {
  fileName: string;
  fileType: "pdf" | "text" | "image";
  rawText: string;
  skills: string[];
  name: string | null;
  email: string | null;
  phone: string | null;
  suggestedTitle: string | null;
}

export type WorkMode = "remote" | "onsite" | "hybrid";

export interface JobListing {
  id: string;
  title: string;
  company: string;
  location: string;
  remote: boolean;
  workMode: WorkMode;
  isIndia: boolean;
  tags: string[];
  description: string;
  applyUrl: string;
  source: string;
  postedAt: string;
}

export interface MatchedJob extends JobListing {
  score: number; // 0 to 100
  matchedSkills: string[];
}

export interface ApplicationRecord {
  jobId: string;
  title: string;
  company: string;
  applyUrl: string;
  coverLetter: string;
  appliedAt: string;
}
