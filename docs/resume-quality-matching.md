# Resume Quality and reviewed match evidence

## Resume Quality rubric 1.0.0

Resume Details reports content signals separately from ATS Readiness and Job Match. No AI model sets the quality score.

| Check | Weight | Assessment |
| --- | ---: | --- |
| Section completeness | 30 | 10 points each for education, skills, and projects, internships or work experience. A reviewed entry or a recognizable standalone heading supplies evidence. Assessable with at least 20 extracted words, or reviewed activity plus reviewed skills or education. |
| Clear contribution bullets | 40 | Proportional to activity statements starting with a recognized action verb and containing at least four words. Approved project bullets take precedence over project details. A reviewed entry without a statement earns no credit if other activity statements are present. |
| Concrete contribution evidence | 30 | Proportional to clear statements that also supply a context cue, such as a tool, purpose, audience, approach or stated measurement. This heuristic does not verify outcomes. |

Coverage is the sum of assessable weights. A numeric result requires at least 60 assessable points. Divide earned points by coverage, multiply by 100, and round once to the nearest integer. For example, 30 section points, one of two clear bullets (20 points), and one of two with context (15 points) produce **65/100** with 100% coverage. A resume with headings and no reviewed activity statements can still see section feedback and suggestions for what to add.

Optional editorial feedback ranks small, server-generated edits based on supplied excerpts. The provider selects suggestions by ID and receives no full resume. A candidate can review and save an applicable edit in the existing profile editor. Summary feedback is advisory. For missing measurements the feedback asks for an outcome the candidate can verify. AI can be disabled while the rubric and manual editing remain available.

## Job Match policy 1.0.0

The numeric components remain required skills (70), preferred skills (20) and applicable experience (10). Components with no applicable requirement are omitted from the denominator. Three of four required skills and one of two preferred skills, without a positive experience minimum, give **(52.5 + 10) / 90 × 100 = 69%** after rounding. Compare, Recommendations, job shortlists and resume rankings keep this same scorer.

Education evidence checks the reviewed credential and any explicit subject. A stated numeric relevant-experience alternative uses the existing dated experience rules, including overlap handling. For a degree or unspecified equivalent experience, a supported degree is enough. When the degree is absent and equivalence is unspecified, ResumePilot asks for review. Compound or unsupported credentials may also require review.

Keywords come from the candidate's reviewed job notes. Commas, semicolons and line breaks separate terms. Matching is case-insensitive with the same aliases used for skills, such as JS and JavaScript. The breakdown shows matching excerpts and unevidenced terms. Education and keywords add zero points. A keyword contributes through scoring only when the job separately lists it as a scored requirement. Older jobs without review notes have no additional breakdown.

Saved reports retain their original score and evidence snapshot. New comparisons can show the extra evidence. Previously saved report PDFs still render from their original snapshots.
