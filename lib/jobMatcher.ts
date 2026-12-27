import type { JobListing, MatchedJob, ParsedResume } from "./types";

type Extractor = (
  text: string | string[],
  options?: { pooling: "mean"; normalize: boolean }
) => Promise<{ tolist: () => number[][] }>;

let extractorPromise: Promise<Extractor> | null = null;

async function getEmbeddingExtractor(): Promise<Extractor> {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.allowLocalModels = false;
      const pipe = await pipeline(
        "feature-extraction",
        "Xenova/all-MiniLM-L6-v2"
      );
      return pipe as unknown as Extractor;
    })();
  }
  return extractorPromise;
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function findMatchedSkills(resume: ParsedResume, job: JobListing): string[] {
  const jobText = `${job.title} ${job.tags.join(" ")} ${job.description}`.toLowerCase();
  return resume.skills.filter((skill) => jobText.includes(skill.toLowerCase()));
}

function keywordMatchScore(resume: ParsedResume, job: JobListing): MatchedJob {
  const matchedSkills = findMatchedSkills(resume, job);
  const resumeWords = new Set(
    resume.rawText
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 3)
  );
  const jobWords = `${job.title} ${job.tags.join(" ")} ${job.description}`
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 3);

  const uniqueJobWords = new Set(jobWords);
  let overlap = 0;
  for (const w of uniqueJobWords) {
    if (resumeWords.has(w)) overlap++;
  }

  const wordScore = uniqueJobWords.size
    ? Math.min(1, overlap / Math.min(25, uniqueJobWords.size))
    : 0;
  const skillBoost = Math.min(1, matchedSkills.length / 4);
  const score = Math.round((wordScore * 0.55 + skillBoost * 0.45) * 100);

  return { ...job, score: Math.max(15, Math.min(98, score)), matchedSkills };
}

export async function matchJobsWithResume(
  resume: ParsedResume,
  jobs: JobListing[],
  onStatus?: (msg: string) => void
): Promise<{ matched: MatchedJob[]; mode: "semantic-ai" | "keyword-fallback" }> {
  if (!jobs.length) return { matched: [], mode: "keyword-fallback" };

  try {
    onStatus?.("Loading open-source AI embedding model (all-MiniLM-L6-v2)...");
    const extractor = await getEmbeddingExtractor();

    onStatus?.("Computing semantic resume-to-job similarity...");
    const resumeSnippet = resume.rawText.slice(0, 1500);
    const jobSnippets = jobs.map(
      (j) => `${j.title} at ${j.company}. Skills: ${j.tags.join(", ")}. ${j.description.slice(0, 400)}`
    );

    const [resumeVecList, jobVecList] = await Promise.all([
      extractor(resumeSnippet, { pooling: "mean", normalize: true }).then((r) => r.tolist()),
      extractor(jobSnippets, { pooling: "mean", normalize: true }).then((r) => r.tolist()),
    ]);

    const resumeVec = resumeVecList[0];

    const matched: MatchedJob[] = jobs.map((job, idx) => {
      const sim = cosineSimilarity(resumeVec, jobVecList[idx]);
      // MiniLM cosine similarity for relevant matches usually falls in [0.15, 0.75]
      const normalizedSim = Math.max(0, Math.min(1, (sim - 0.1) / 0.6));
      const matchedSkills = findMatchedSkills(resume, job);
      const skillScore = resume.skills.length
        ? Math.min(1, matchedSkills.length / Math.min(5, resume.skills.length))
        : 0.3;

      const score = Math.round((normalizedSim * 0.7 + skillScore * 0.3) * 100);
      return {
        ...job,
        score: Math.max(10, Math.min(99, score)),
        matchedSkills,
      };
    });

    matched.sort((a, b) => b.score - a.score);
    return { matched, mode: "semantic-ai" };
  } catch {
    onStatus?.("Using fast keyword matching fallback...");
    const matched = jobs.map((j) => keywordMatchScore(resume, j));
    matched.sort((a, b) => b.score - a.score);
    return { matched, mode: "keyword-fallback" };
  }
}
