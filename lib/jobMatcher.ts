import type { JobListing, MatchedJob, ParsedResume } from "./types";

type Extractor = (
  text: string | string[],
  options?: { pooling: "mean"; normalize: boolean }
) => Promise<{ tolist: () => number[][] }>;

let extractorPromise: Promise<Extractor> | null = null;

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 30));
}

async function getEmbeddingExtractor(): Promise<Extractor> {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.allowLocalModels = false;
      if (env.backends?.onnx?.wasm) {
        env.backends.onnx.wasm.numThreads = 1;
      }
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

export function keywordMatchJobs(
  resume: ParsedResume,
  jobs: JobListing[]
): MatchedJob[] {
  const resumeWords = new Set(
    resume.rawText
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 3)
  );

  const matched = jobs.map((job) => {
    const matchedSkills = findMatchedSkills(resume, job);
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
      ? Math.min(1, overlap / Math.min(14, uniqueJobWords.size))
      : 0;
    const skillBoost = Math.min(1, matchedSkills.length / 2);
    const titleBoost =
      resume.suggestedTitle &&
      job.title.toLowerCase().includes(resume.suggestedTitle.split(" ")[0].toLowerCase())
        ? 0.15
        : 0;
    const rawScore = wordScore * 0.4 + skillBoost * 0.5 + titleBoost;
    const score = Math.round(Math.min(0.98, rawScore) * 100);

    return {
      ...job,
      score: Math.max(20, Math.min(98, score)),
      matchedSkills,
    };
  });

  matched.sort((a, b) => b.score - a.score);
  return matched;
}

export async function refineTopMatchesWithAI(
  resume: ParsedResume,
  initialMatched: MatchedJob[],
  onStatus?: (msg: string) => void
): Promise<{ matched: MatchedJob[]; mode: "semantic-ai" | "keyword-fallback" }> {
  if (!initialMatched.length) {
    return { matched: [], mode: "keyword-fallback" };
  }

  try {
    onStatus?.("Loading open-source AI model (all-MiniLM-L6-v2)...");
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Model load timeout")), 15000)
    );
    const extractor = await Promise.race([
      getEmbeddingExtractor(),
      timeoutPromise,
    ]);

    await yieldToMain();
    const resumeSnippet = resume.rawText.slice(0, 1200);
    const resumeVecList = await extractor(resumeSnippet, {
      pooling: "mean",
      normalize: true,
    }).then((r) => r.tolist());
    const resumeVec = resumeVecList[0];

    // Re-rank top 24 candidates in small batches so the browser never freezes
    const topCount = Math.min(24, initialMatched.length);
    const topJobs = initialMatched.slice(0, topCount);
    const restJobs = initialMatched.slice(topCount);
    const batchSize = 4;
    const refinedTop: MatchedJob[] = [];

    for (let i = 0; i < topJobs.length; i += batchSize) {
      onStatus?.(
        `AI-scoring top matches (${Math.min(i + batchSize, topCount)}/${topCount})...`
      );
      await yieldToMain();
      const batch = topJobs.slice(i, i + batchSize);
      const snippets = batch.map(
        (j) =>
          `${j.title} at ${j.company}. Skills: ${j.tags.join(", ")}. ${j.description.slice(0, 350)}`
      );
      const vecs = await extractor(snippets, {
        pooling: "mean",
        normalize: true,
      }).then((r) => r.tolist());

      for (let k = 0; k < batch.length; k++) {
        const job = batch[k];
        const sim = cosineSimilarity(resumeVec, vecs[k]);
        // all-MiniLM-L6-v2 cosine similarity for strong resume-job matches typically ranges 0.30 - 0.55
        const normalizedSim = Math.max(0, Math.min(1, (sim - 0.12) / 0.38));
        const skillScore = resume.skills.length
          ? Math.min(
              1,
              job.matchedSkills.length / Math.min(3, resume.skills.length)
            )
          : 0.4;
        const score = Math.round((normalizedSim * 0.65 + skillScore * 0.35) * 100);
        refinedTop.push({
          ...job,
          score: Math.max(20, Math.min(98, score)),
        });
      }
    }

    const combined = [...refinedTop, ...restJobs];
    combined.sort((a, b) => b.score - a.score);
    return { matched: combined, mode: "semantic-ai" };
  } catch {
    return { matched: initialMatched, mode: "keyword-fallback" };
  }
}
