import type { MatchedJob, ParsedResume } from "./types";

export function generateCoverLetter(
  resume: ParsedResume,
  job: MatchedJob
): string {
  const skillsToHighlight =
    job.matchedSkills.length > 0
      ? job.matchedSkills.slice(0, 5).join(", ")
      : resume.skills.slice(0, 5).join(", ") || "relevant technical and problem-solving skills";

  const roleSummary = resume.suggestedTitle
    ? `As a ${resume.suggestedTitle}, I`
    : "I";

  return `Dear ${job.company} Hiring Team,

I am excited to apply for the ${job.title} position at ${job.company}. ${roleSummary} bring hands-on experience with ${skillsToHighlight}, which aligns closely with the requirements for this role.

Based on my background, I am confident I can contribute quickly to your team—delivering clean, reliable work and collaborating effectively across projects.

Thank you for your time and consideration. I look forward to the opportunity to discuss how my skills can support ${job.company}.

Best regards,
Candidate${resume.email ? `\n${resume.email}` : ""}`;
}
