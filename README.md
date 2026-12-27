# slept365

**Every night and every workout of your Garmin year, in one picture.** Free, open source, and nothing leaves your browser.

**[Open slept365](https://shahid378.github.io/slept365/)** (it starts with a made-up year, so you can look before you have your files)

![Every night of a sample year drawn as a bar from bedtime to wake-up, blue for good and red for rough, with training below](docs/preview.png)

Most year recaps count kilometres. This one starts with sleep: each night is a bar from bedtime to wake-up, coloured by your sleep score, with that day's training under it.

## What you get

- Good nights and rough nights, your best and worst, and the longest run of each
- Whether you slept better after training days or rest days
- Hours, distance and reps by sport, training streaks, steps and lowest resting heart rate
- A chart for every other report you drop in: HRV, resting heart rate, Body Battery, stress, VO₂ max, weight, calories, running form and more, even ones it has never seen
- A share image for posts (1080×1350) or stories (1080×1920)

## Getting your files

| | Reports | Full export |
|---|---|---|
| **Wait** | None | Often about two days, up to 30 |
| **Where** | Garmin Connect on the web: Activities, then Export CSV. Reports, then sleep at **4 weeks**, then export, once per period. Add any other report you like | [Data management](https://www.garmin.com/account/datamanagement/), then Export Your Data |
| **Drop in** | All the CSV files together | The ZIP as it is, or its unzipped folder |

You can mix both. Days that appear twice are counted once, and the 1 year sleep report fills in weeks without single nights.

## Privacy

Your files are read in the tab and never uploaded. There are no accounts, cookies, trackers or outside services, and the page's Content Security Policy (`connect-src 'self'`) stops it from contacting any other site.

The site counts two things, visits and recaps made, as [two running totals](server/worker.js). A request to the counter carries only the word `visits` or `recaps`. No addresses, browser details, times or stats are stored.

From a full export it opens only the workout, sleep and daily summary files, never your profile, emails or GPS tracks.

## How it counts

- **Good night:** a Garmin sleep score of 80 or more. Nights without a score need 7 hours of sleep.
- **Training:** everything you recorded except driving, motorbikes, boats and flying.
- **Dates:** a night belongs to the day you woke up, as in Garmin Connect.
- **After training:** compares sleep scores after days with and without a workout, if there are at least 10 nights of each. It shows a pattern, not a cause.

## Known limits

- CSV reports must be exported in English.
- The full export format is undocumented. The reader follows [public](https://github.com/Wewoc/Garmin_Local_Archive/blob/main/src/docs/REFERENCE_GARMIN_EXPORT.md) [descriptions](https://github.com/AstralunaProject/nokudos) of it and is tested on synthetic files, so please [open an issue](https://github.com/shahid378/slept365/issues) if yours doesn't load. Describe the file, but **don't attach your data**.
- Activities.csv doesn't say whether distances are in km or miles. Tick the box if yours are in miles.

## Development

Plain ES modules, no dependencies, no build step. The page works on any static host; `server/` is only the counter, and without it the page simply shows no count. Tests need Node 20 or later.

```sh
npm start   # http://localhost:8000
npm test
```

| File | Job |
|---|---|
| `src/zip.js`, `csv.js`, `dates.js` | Reading formats |
| `src/reports.js`, `account.js`, `load.js` | Workouts, sleep and steps from CSV reports or the account export, and merging them |
| `src/series.js`, `trend-card.js` | Every other report, read by its structure, and its chart |
| `src/stats.js` | Every number on the page |
| `src/nights.js`, `card.js` | The picture and the share image |
| `src/app.js`, `demo.js` | The page and its sample year |
| `src/counter.js`, `server/worker.js` | The two public totals |

Good first contributions: CSV headers in other languages, and more sports in `src/sports.js`.

## Hosting your own

It runs on Cloudflare's free plan: import the repository under Workers & Pages and deploy, or run `npx wrangler deploy`. The counter creates its own storage.

## Licence

[MIT](LICENSE). The font is [Familjen Grotesk](https://github.com/Familjen-Sthlm/Familjen-Grotesk) under the [OFL](fonts/OFL.txt). Not affiliated with Garmin.
