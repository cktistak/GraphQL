# Zone01 Profile

A vanilla JavaScript dashboard for Zone01 Athens. Seven tabs show personal
information, progress, audits, projects and exercises, skills, recent results, and statistics.
No dependencies or build step are required.

The Statistics tab contains three SVG graphs: monthly XP, passed versus failed
attempts, and audit XP done versus received. Graphs render on the first visit and
reuse the loaded profile data.
The Audits tab also shows a ratio indicator with a balanced marker at 1.00.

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
| `js/app.js` | Login/logout, loading and retry, tab events, and render caching |
| `js/api.js` | Authentication requests, JWT claim validation, GraphQL, and pagination |
| `js/profile.js` | Section calculations, formatting, and DOM rendering |
| `js/charts.js` | SVG charts and shared container/empty-state handling |
| `css/style.css`, `assets/` | Styles and local fonts |

Keep these folders shallow while the project is small. Each JavaScript module
has one main responsibility; split further when there is a concrete need.
