# CGantt

Gantt charts for EU research and innovation proposals (Horizon Europe and similar).
A static web page: no build step, no dependencies, no server. Project data stays in the browser.

## Features

- Time axis in project months (M1…Mn), with optional calendar years and reporting periods
- Work packages, tasks (including interrupted ones, e.g. `1-6, 13-18`), deliverables and milestones, numbered automatically
- Partners, lead participants and person-months per work package
- Chart sized for A4 portrait, A4 landscape or A3 landscape; the font size chosen is the printed size
- Themes (Classic, European blue, Colour-blind safe, Soft pastel, Bold, Minimal, Black & white), with adjustable colours, bar and marker shapes, grid, header and font, or one colour for all work packages; saved with the project
- Export: copy image, PNG (300 dpi), SVG, print / save as PDF
- Tables for Part B section 3.1 (work packages, deliverables, milestones, staff effort) and a task list; copy into Word or download as CSV
- Checks for tasks or deliverables outside the project, missing leads, months or effort, and similar mistakes
- Autosave in the browser, plus JSON save/open for sharing with partners; undo and redo

## Publish with GitHub Pages

1. Create a repository and push the contents of this folder to its `main` branch.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`.

The page appears at `https://<user>.github.io/<repository>/`.

## Run locally

Open `index.html` in a browser, or serve the folder:

    python -m http.server 8000

## Tests

    node --test tests/test.js

## Before submitting

Table numbering and columns follow the common Horizon Europe Part B layout. Templates and
formatting rules differ between programmes and calls, so check them against your own call.
The example project is fictional.
