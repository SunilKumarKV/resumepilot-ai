# ATS Readiness rubric 1.0.0

ATS Readiness is ResumePilot's PDF readability diagnostic. It uses stored parser text for old and new uploads. The score estimates what this parser can detect. Job Match Score and recommendations use separate scoring logic.

| Check | Points | Signal |
| --- | ---: | --- |
| Extracted text | 30 | At least 12 letter or number tokens and fewer than two Unicode replacement characters. Repeated replacement characters trigger review even when little text is usable. |
| Education heading | 15 | Standalone Education, Academic Background, or Academic Qualifications. |
| Skills heading | 15 | Standalone Skills, Technical Skills, or Core Skills. |
| Projects heading | 15 | Standalone Projects, Academic Projects, or Personal Projects. |
| Email address | 10 | Recognizable email format in parser text. |
| Phone number | 5 | Recognizable common phone format in parser text. |
| Readable dates | 5 | Recognizable named month and year, ISO-style date, graduation year, or four-digit year range. Ambiguous numeric or malformed patterns trigger review where detected. |
| PDF reading order | 5 | Unable to assess. The app stores text without layout metadata to verify reading order. |

Heading matching ignores case, surrounding whitespace, and a trailing colon. Experience and internships are informational and carry zero weight, so fresher resumes can receive full credit. Dates without a recognizable date-like signal are unassessed. Date checks recognize formatting heuristics and cannot verify that a date is true or complete.

**Detected** earns the full points for an assessed check. **Review needed** earns zero and includes a next step. **Unable to assess** removes that weight from the denominator. Findings never return contact values. The authorized parsed-text preview remains available for manual inspection.

Divide earned points by assessable points and multiply by 100. Round once to the nearest whole percent using JavaScript's `Math.round`. Coverage is assessable points out of 100. Below 60 points of coverage, display **Insufficient data**.

The synthetic readability fixture starts at 55/90, or **61%**. Replacing Build Log with a standalone Projects heading raises it to 70/90, or **78%**. Both have 90% coverage because dates and reading order are unassessed. Version comparison shows a score change only when both uploads have a numeric score and exactly the same assessable checks.

For image-only PDFs, export a PDF from the original document and verify that the text can be selected. Use the parsed-text preview to spot missing words or columns read in an unexpected order.
