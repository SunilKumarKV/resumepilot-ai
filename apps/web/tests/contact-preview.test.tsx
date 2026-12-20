import { expect, test } from "vitest";
import { detectPreviewIdentity } from "../src/app/resumes/contact-preview";

test("detects probable name and street address near the top, with a postal line", () => {
  expect(detectPreviewIdentity("Résumé\nName: Renée D’Souza\nAddress: 42 Cedar Road\nPune 411001\nSkills\nJavaScript")).toEqual({
    name: "Renée D’Souza", address: "42 Cedar Road, Pune 411001",
  });
});

test("withholds apparent titles, email addresses and details in body sections", () => {
  expect(detectPreviewIdentity("Software Engineer\nperson@example.test\nSkills\nJavaScript\nProjects\nWorked at 44 Cedar Road")).toEqual({
    name: null, address: null,
  });
});
