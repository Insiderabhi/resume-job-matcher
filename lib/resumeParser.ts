import type { ParsedResume } from "./types";

const KNOWN_SKILLS = [
  "JavaScript",
  "TypeScript",
  "React",
  "Next.js",
  "Vue",
  "Angular",
  "Node.js",
  "Python",
  "Django",
  "FastAPI",
  "Java",
  "Spring",
  "Go",
  "Rust",
  "C++",
  "C#",
  ".NET",
  "SQL",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Redis",
  "GraphQL",
  "REST",
  "Docker",
  "Kubernetes",
  "AWS",
  "GCP",
  "Azure",
  "Terraform",
  "CI/CD",
  "Git",
  "Tailwind",
  "CSS",
  "HTML",
  "Figma",
  "UI/UX",
  "Product Management",
  "Agile",
  "Scrum",
  "Machine Learning",
  "AI",
  "LLM",
  "PyTorch",
  "TensorFlow",
  "Data Analysis",
  "Pandas",
  "Excel",
  "Marketing",
  "SEO",
  "Sales",
  "DevOps",
  "Linux",
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function extractResumeProfile(
  rawText: string,
  fileName: string,
  fileType: ParsedResume["fileType"]
): ParsedResume {
  const emailMatch = rawText.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
  );

  const phoneMatch = rawText.match(
    /(?:\+?\d{1,3}[\s-]?)?\(?\d{3,5}\)?[\s.-]?\d{3,5}[\s.-]?\d{3,5}/
  );

  const firstLine = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length >= 2 && l.length <= 50 && !l.includes("@") && !/\d{4}/.test(l));

  const skills = KNOWN_SKILLS.filter((skill) => {
    const pattern = new RegExp(`(^|[^a-zA-Z0-9])${escapeRegex(skill)}([^a-zA-Z0-9]|$)`, "i");
    return pattern.test(rawText);
  });

  const lower = rawText.toLowerCase();
  let suggestedTitle: string | null = null;
  if (lower.includes("full stack") || lower.includes("fullstack")) {
    suggestedTitle = "Full Stack Developer";
  } else if (lower.includes("frontend") || lower.includes("react")) {
    suggestedTitle = "Frontend Engineer";
  } else if (lower.includes("backend") || lower.includes("node") || lower.includes("fastapi")) {
    suggestedTitle = "Backend Engineer";
  } else if (lower.includes("machine learning") || lower.includes("ai")) {
    suggestedTitle = "AI / ML Engineer";
  } else if (lower.includes("product manager")) {
    suggestedTitle = "Product Manager";
  } else if (lower.includes("designer") || lower.includes("figma")) {
    suggestedTitle = "Product Designer";
  }

  return {
    fileName,
    fileType,
    rawText: rawText.trim(),
    skills,
    name: firstLine ?? null,
    email: emailMatch ? emailMatch[0] : null,
    phone: phoneMatch ? phoneMatch[0].trim() : null,
    suggestedTitle,
  };
}

export async function parseResumeFile(
  file: File,
  onProgress?: (status: string, progress: number) => void
): Promise<ParsedResume> {
  const name = file.name.toLowerCase();

  if (file.type === "text/plain" || name.endsWith(".txt") || name.endsWith(".md")) {
    onProgress?.("Reading text file...", 60);
    const text = await file.text();
    onProgress?.("Extracting profile...", 100);
    return extractResumeProfile(text, file.name, "text");
  }

  if (file.type === "application/pdf" || name.endsWith(".pdf")) {
    onProgress?.("Loading PDF parser...", 20);
    const pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages: string[] = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.(`Extracting PDF page ${i} of ${pdf.numPages}...`, 20 + Math.round((i / pdf.numPages) * 70));
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      pages.push(pageText);
    }

    onProgress?.("Extracting profile...", 100);
    return extractResumeProfile(pages.join("\n"), file.name, "pdf");
  }

  if (
    file.type.startsWith("image/") ||
    /\.(png|jpe?g|webp|bmp)$/i.test(name)
  ) {
    onProgress?.("Initializing in-browser OCR...", 10);
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng", 1, {
      logger: (m) => {
        if (m.status === "recognizing text" && typeof m.progress === "number") {
          onProgress?.("Reading resume photo (OCR)...", 20 + Math.round(m.progress * 75));
        }
      },
    });

    try {
      const {
        data: { text },
      } = await worker.recognize(file);
      onProgress?.("Extracting profile...", 100);
      return extractResumeProfile(text, file.name, "image");
    } finally {
      await worker.terminate();
    }
  }

  throw new Error(
    "Unsupported file format. Please upload a PDF, TXT, or image (PNG/JPG/WEBP)."
  );
}
