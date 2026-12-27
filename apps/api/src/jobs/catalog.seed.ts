import { showPracticeJobs } from "./job-source-kind.js";
import { isDeepStrictEqual } from "node:util";
import type { PrismaClient } from "../generated/prisma/client.js";
import { jobInput } from "./job-input.js";

const samples = [
  {
    id: "a29ce100-7bac-40e8-8e02-69007d10d001",
    title: "Junior Developer",
    company: "Sample company · Lantern Labs",
    location: "Bengaluru · Hybrid",
    description: "Build and maintain a small web dashboard with a mentor. Implement accessible UI changes, review pull requests, and write regression tests. JavaScript and Git are required. React and basic SQL are helpful. This entry-level position requires zero years of professional experience.",
    requiredSkills: ["JavaScript", "Git"],
    preferredSkills: ["React", "SQL"],
    minimumExperienceYears: 0,
    experienceNote: "Coursework and personal projects are welcome.",
  },
  {
    id: "a29ce100-7bac-40e8-8e02-69007d10d002",
    title: "QA Trainee",
    company: "Sample company · Cypress Grove",
    location: "Chennai · On-site",
    description: "Write basic test cases, check bug fixes, and record clear steps to reproduce issues. Manual testing and clear bug reports are required. Familiarity with Postman or browser developer tools is preferred.",
    requiredSkills: ["Manual testing", "Bug reporting"],
    preferredSkills: ["Postman", "Browser developer tools"],
  },
  {
    id: "a29ce100-7bac-40e8-8e02-69007d10d003",
    title: "IT Support Associate",
    company: "Sample company · Northbridge Desk",
    location: "Hyderabad · On-site",
    description: "Respond to support tickets, help colleagues set up devices, and document recurring issues. Windows troubleshooting and customer communication are required. Help desk ticketing experience is helpful. Six months of support experience is required, including internships or campus IT work.",
    requiredSkills: ["Windows troubleshooting", "Customer communication"],
    preferredSkills: ["Help desk ticketing"],
    minimumExperienceYears: 0.5,
    experienceNote: "Internships and campus IT work count.",
  },
  {
    id: "a29ce100-7bac-40e8-8e02-69007d10d004",
    title: "Data Analyst Intern",
    company: "Sample company · Sundial Insights",
    location: "Remote",
    description: "Help clean small datasets, check weekly reports, and summarize findings for an internal team. Spreadsheet skills are required. Basic Python and data visualization are preferred. Coursework or a personal data project is welcome.",
    requiredSkills: ["Spreadsheets"],
    preferredSkills: ["Python", "Data visualization"],
    experienceNote: "Coursework or a personal data project is welcome.",
  },
];

export async function seedJobCatalog(database: PrismaClient): Promise<void> {
  if (!showPracticeJobs()) return;
  await database.$transaction(async (transaction) => {
    const existing = await transaction.catalogJob.findMany({
      where: { id: { in: samples.map(({ id }) => id) } },
    });
    const byId = new Map(existing.map((job) => [job.id, job]));
    for (const { id, ...sample } of samples) {
      const fields = jobInput.parse(sample);
      const saved = byId.get(id);
      if (saved && Object.entries(fields).every(([key, value]) =>
        isDeepStrictEqual(saved[key as keyof typeof fields], value))) continue;

      await transaction.catalogJob.upsert({ where: { id }, create: { id, ...fields }, update: fields });
    }
  });
}
