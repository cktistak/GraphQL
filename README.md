# Zone01 Profile

A vanilla JavaScript profile page for Zone01 Athens. After you sign in, seven
tabs show personal information, progress, audits, projects and exercises,
skills, recent results, and statistics. No dependencies or build step.

All data comes from one GraphQL query in `js/api.js`. It combines the three
required kinds: a normal query (`user`), queries with arguments (`level`,
`totalXp`, `transaction` and `result` with `where`, `order_by`, `limit` and the
`$userId` variable), and nested fields (each transaction's and result's
`object`). The headline XP total is an all-paths aggregate (`totalXp`), while
the XP chart, activity table and level use the main module, matching the intra
dashboard.

The Statistics tab has two SVG graphs: monthly XP and passed versus failed
attempts. The Audits tab has a third: the audit ratio, with a marker at 1.00.

## Live

https://cktistak.github.io/GraphQL/

## Run locally

From the project directory:

```sh
python3 -m http.server 8080
```

Open http://localhost:8080 and sign in with your Zone01 account. The page must
be served over HTTP; JavaScript modules don't load from a file opened directly.

| File | Responsibility |
| --- | --- |
| `index.html` | The login form and the profile tabs |
| `js/api.js` | Sign-in and the GraphQL query |
| `js/app.js` | Login, logout, tabs, and filling in each section |
| `js/charts.js` | The SVG graphs |
| `css/style.css` | Styles |
