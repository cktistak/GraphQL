# Zone01 Profile

A vanilla JavaScript dashboard for Zone01 Athens. Seven tabs show personal
information, progress, audits, projects and exercises, skills, recent results,
and statistics. No dependencies or build step are required.

All data comes from one GraphQL query. XP and level count the main module only,
matching the intra dashboard.

The Statistics tab contains two SVG graphs: monthly XP and passed versus failed
attempts. The Audits tab shows audit XP totals and a ratio indicator with a
balanced marker at 1.00.

## Run locally

From the project directory:

```sh
python3 -m http.server 8080
```

Open http://localhost:8080 and sign in with your Zone01 account.

Serve the files over HTTP; opening the HTML directly does not support these modules.

| File | Responsibility |
| --- | --- |
| `index.html`, `profile.html` | Page structure, labels, and accessible tabs |
| `js/app.js` | Login/logout, loading and retry, and tab events |
| `js/api.js` | Authentication requests, JWT claim validation, and the GraphQL query |
| `js/profile.js` | Section calculations, formatting, and DOM rendering |
| `js/charts.js` | SVG charts and shared container/empty-state handling |
| `css/style.css` | Styles |

Keep these folders shallow while the project is small. Split modules further
only when there is a concrete need.