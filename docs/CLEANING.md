# Cleaning rules

Goal: a student's AI can read a whole chapter or exam and solve exercises from it, in the professor's own wording and notation.

## Inputs
- `work/jobs.json`: every source file, its owner (`claude` or `opencode`), its draft and page images.
- `work/draft/...md`: automatic text extraction. A starting point only; formulas, tables, columns and reading order are often broken.
- `work/pages/.../pNNN.png`: the real page. It wins over the draft whenever they differ.

## Output
One Markdown file per source document (solution photos of one exam, `_p1.jpg`, `_p2.jpg`, make one file):
`data/year4/<subject>/<type>-<short-name>.md`, lowercase, hyphens, no accents. Add `-solved` or `-unsolved` for `td`, `tp`, `exam`.

```
---
id: year4/data-analysis/td-02-unsolved
title: "TD 2: Estimation"
year: 4
semester: 1
subject: data-analysis
type: td            # lecture | td | tp | exam | correction | summary | project | syllabus
solved: false       # true or false for td, tp, exam, correction; null otherwise
exam_year: null     # "2024-2025" when known
language: fr        # fr | en | ar | mixed
source:
  - "Data Analysis/TDN°2_AD.pdf"    # path exactly as in jobs.json
---
<!-- p. 1 -->
# TD 2: Estimation
...
```

Subjects: `cloud-computing`, `data-analysis`, `data-science`, `problem-complexity`, `project-management`, `software-engineering`, `technical-english`, `advanced-databases`.

## Audio and video
Write the full transcript word for word, plus any text shown on screen, as one `lecture` file with `<!-- p. 1 -->` at the top. Never invent what you cannot hear.

## Rules
1. **Never summarise, shorten, translate, correct or add.** Keep the original language and wording, including the professor's mistakes.
2. Put `<!-- p. N -->` before the content of every source page, also for near-empty pages. For several images, number them in order.
3. Math in LaTeX: `$...$` and `$$...$$`. Keep the professor's notation and symbols.
4. Code, pseudocode, SQL and commands in fenced blocks with a language. Keep indentation.
5. Tables as Markdown tables. Keep every value.
6. A diagram, graph, tree or screenshot becomes a block that keeps all labels, nodes, edges and values: `> **Figure:** ...`. Mermaid is fine when exact.
7. Handwriting you cannot read for certain: write `[illisible]`. Never guess a number or a symbol.
8. Remove only junk: repeated headers and footers, page and slide numbers, watermarks, logos. Join broken lines and hyphenated words.
9. Headings follow the document: `#` title, `##` sections, `###` subsections. Each exercise gets `## Exercice N` (or `## Exercise N`), each question keeps its number.

## Check
`python -I scripts/check.py` must report no error for your files. A "low word match" warning means compare that document with the source again.
