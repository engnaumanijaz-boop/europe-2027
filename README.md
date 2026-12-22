# N&N Europe: Honeymoon Companion

A phone app (an installable web app, or PWA) for 27 Jan to 12 Feb 2027: Rome, Florence, Venice, Milan, Grindelwald, Interlaken, Zurich and Paris.
It knows which city you're in (by GPS, or by date and train times), and has six tabs:

- **Today**: before the trip, the days to go and what's due. During it: the journey under way (with "change here" on multi-train days), the next prayer, where you're staying and where you sleep tonight (with a full-screen "show the taxi driver" card). Always: the plan for any day of the trip, with golden hour and the food budget in PKR.
- **Sights**: the must-see list for the city, with ticks, nearest first (to you, or to the hotel when you're elsewhere). "Everything" shows every saved place.
- **Near**: saved places within a 10/20/30-minute walk of you or of the hotel, as a list or a map.
- **Eat**: halal places first, then veg and seafood options, a live search (Google Maps or OpenStreetMap), and phrases to show the waiter in Italian, German or French.
- **Pray**: prayer times as a departure board, qibla compass, mosques, and how to ask for the mosque in the local language.
- **Trip**: emergency numbers and the Pakistan embassies, the route, a euro/franc to rupee converter (with your own rate if you like), what's still to book, every ticket, and the hotels.

The phone's back button closes what's open, then goes to Today, then leaves the app. On a wide screen (the unfolded Fold) the pages use two columns.

There's no build step and no server code. It's plain HTML/CSS/JS plus JSON data files you can edit by hand. The look is described in `DESIGN.md`.

---

## 1. The data files

| File | What's in it |
|---|---|
| `data/itinerary.json` | Stops and hotels, trains and flights, the plan for each day, food budget, bookings, to-dos, Jummah notes, PKR rates. Built from the trip sheet; `updated` is the day the two were last compared. |
| `data/places/*.json` | One file per city: sights, food, mosques. |
| `data/help.json` | Emergency numbers, Pakistan embassies (each with its official source and the date it was checked), and the phrasebook. |

After editing, check your work:

```powershell
powershell -ExecutionPolicy Bypass -File tools\validate.ps1
```

It reports broken JSON, duplicate ids, places outside their city, unknown statuses, bad times, numbers without a source, trains or hotels whose details differ between the lists, and app files missing from the offline list in `sw.js`.

### Hotels, trains and bookings (`itinerary.json`)

- Hotel `status`: `booked`, `to_book`, `day_stop` (Florence and Interlaken, where the "hotel" is the station) or `placeholder`.
- Transfer and booking `status`: `booked`, `paid`, `to_book`, `on_the_day` or `no_booking`.
- Times are `HH:MM` (for example `08:09`). A transfer's `legs` list each train with `dep`, `from`, `arr`, `to` and `train`; the app uses them for "on board", "change here" and the city switch.
- A train is written in three places: `transfers`, `bookings` and the plan in `days`. Change all three; the checker tells you if they disagree. A transfer's `booking` is the `id` of its line in `bookings`, so ticking that line marks the ticket as booked.
- Bookings with status `to_book` are ticked off in the app like to-dos, so each needs an `id`. Optional `opens` is the date tickets go on sale: the app shows "On sale from ..." until then.
- Optional per stop: `sun_note` replaces the golden-hour tip (Grindelwald has one, because the mountains hide the sun early).
- To-dos (`todo`) are ticked off in the app, on each phone separately. Give each one an `id` so its tick survives if you reword it; delete the item here to remove it from both phones.
- Optional per hotel: `maps_query` (a better Google Maps search when the pin is approximate) and `pin_note`.

### Places (`data/places/*.json`)

```json
{
  "id": "rome-giolitti", "name": "Giolitti", "category": "food", "cant_miss": true, "pick": true,
  "reason": "Why it's worth going",
  "price": "€", "cost": "~€4-5 a cone", "best_time": "Late evening",
  "opening": "Hours caveat",
  "halal": { "status": "safe_backup", "note": "What to order or avoid" },
  "address": "Via ..., Roma", "lat": 41.901057, "lng": 12.477248,
  "maps_query": "optional better Google Maps search text",
  "source": "https://where this came from", "last_verified": "2026-12-03"
}
```

- `category` is one of `food`, `sight`, `photo`, `romantic` or `mosque`.
- `cant_miss: true` puts it on the must-see list. `pick: true` adds the "Our pick" tag.
- `id` must be unique. Ticks are saved against it, so don't rename ids mid-trip.
- `halal.status` is one of:
  - `fully_halal`: the place says it's halal (certificate, halal guide, or its own site).
  - `halal_options`: some halal meat on the menu.
  - `safe_backup`: not halal-certified, but veg or seafood options work for you.
  - `unverified`: we couldn't confirm. The Eat tab can hide these.
  - `ask`: probably halal (kebab, Turkish, Pakistani...), but confirm before ordering.
  - `not_applicable`: not a place to eat.

  Never upgrade a status without a real source. If unsure, use `unverified`.
- `last_verified` is the date someone last checked the details. Winter opening hours change, so check again on the day.

### Phrases and emergency numbers (`help.json`)

- Phrases have English (`en`) plus `it`, `de` and `fr`. A phrase without a language is skipped in that country (the fondue one is German only).
- Only add a phone number you've read on an official page, with that page as `source` and the date as `checked`.

Keep the JSON valid: commas between items, straight double quotes. If a file on the website has a mistake, phones that already have the app keep showing the last good copy and say so in Settings.

## 2. Putting it online (GitHub Pages, no git needed)

1. Create a free GitHub account, then a **New repository** (for example `europe-2027`). Make it **Public**, because Pages on a free plan needs public. That means anyone with the link can see your first names, hotel names and exact travel dates (the repo name is also guessable from your GitHub username). Decide if you're OK with that; if not, use a neutral repo name. Never put booking references, your own phone numbers, card or passport details in the JSON.
2. On the repo page: **Add file → Upload files**. Drag in **everything inside** the `honeymoon-app` folder (index.html, sw.js, manifest.webmanifest, DESIGN.md, and the css, js, data, icons, vendor and tools folders). Commit.
3. **Settings → Pages → Source: Deploy from a branch → main / root → Save.**
4. After a minute the site is at `https://<username>.github.io/europe-2027/`.

**After changing code (JS/CSS/HTML), open `sw.js` and bump `VERSION`** (for example `v2.3.0` to `v2.3.1`). It's the only place the version is written. Then phones fetch the new version and show "App updated". A new JS or CSS file must also go in `SHELL_FILES` there. Upload `sw.js` last.

Data-only edits (JSON) don't need a bump. The app opens from the copy saved on the phone, then looks for newer files in the background: when it opens, when you come back to it after 10 minutes, and when signal returns. New details appear a moment later with "Trip details updated". **Settings → Check for updates** looks at once.

The page asks search engines not to list it (`noindex`), but anyone with the link can still open it.

## 3. Installing on the phones

**iPhone (Noor):** open the URL in **Safari** (not Chrome), tap **Share → Add to Home Screen**. Open it once from the home screen while online so it caches everything. When it asks for location, allow it. For the qibla compass, tap "Start the compass" and allow motion access.

**Android (Nauman):**

- Easiest: open the URL in Chrome, then **⋮ → Add to Home screen / Install app**.
- For a real .apk: go to **pwabuilder.com**, paste the live URL, choose **Android → Generate package**, download the zip, and install the `.apk` from it. You'll need to allow "Install unknown apps" for your file manager. Keep the signing key file from the zip if you ever want to update it.

## 4. Offline: what works and what doesn't

- Works offline after the first open: everything except live searches and map tiles you haven't seen. That covers the plan, tickets, hotels, all places, phrases, emergency numbers, prayer times, golden hour and qibla (calculated on the phone), the converter, and ticks.
- **Map tiles** are cached only as you view them. OpenStreetMap's rules forbid bulk downloading, so the app can't pre-download maps. Before the Alps, open the Near map in Grindelwald on hotel Wi-Fi and zoom around. Better still, install **Organic Maps** (free) and download Switzerland for proper offline maps.
- **Live halal and mosque search** needs signal. The Google Maps button is the quick way. The OpenStreetMap search uses free public servers that are often overloaded; it tries three of them, twice, for up to 30 seconds, and sends only a location rounded to about 100 m. The last 12 searches are kept, so one done at the hotel still shows later offline.

## 5. Prayer times

- **Method:** Karachi (University of Islamic Sciences, 18°/18°). **Asr:** Hanafi. Change both in Settings (MWL, ISNA, Egypt, UOIF; Standard Asr).
- Times use your GPS position inside the city, otherwise the hotel. They were checked against published sunrise and sunset for Rome, within 2 minutes.
- If anything looks odd, compare with a local mosque timetable and trust the mosque. For Jummah, follow the mosque's own time.
- The compass depends on the phone's sensor. Hold the phone flat and away from metal, and move it in a figure-of-8 to calibrate. On iPhone, compass access must be granted with a tap each session.

## 6. Testing before the trip

Add these to the URL to pretend you're somewhere else:

```
?date=2027-02-02&time=10:30               on the train, changing at Brig
?date=2027-01-29&lat=41.8953&lng=12.4764  Rome hotel on Jummah day
?sim=off                                  back to real time and GPS
```

You can also do this in **Settings → Test the trip**, or tap the station sign to choose a city by hand.

To run it on this PC:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\serve.ps1 -Port 8765
```

Then open http://localhost:8765. (`.claude/launch.json` has the same command for Claude's preview.) The service worker caches the app, so after changing code either bump `VERSION` or clear the site data before reloading.

## 7. How the code is laid out

- `js/app.js`: start-up, GPS, header, tabs, settings, updates. `js/state.js`: what the app knows right now, shared by all tabs.
- `js/views/`: one file per tab. `js/ui.js`: rows, tickets, tick lists, sheets.
- `js/data.js`: loads, checks and saves the trip files. `js/back.js`: the back button.
- `js/trip.js`: dates, which city, which train. `js/prayer.js` and `js/geo.js`: the sums. `js/overpass.js` and `js/live.js`: the OpenStreetMap search.
- `vendor/`: Leaflet, the map library, loaded only when you open the map.
- `sw.js`: keeps the app and the map tiles you've seen on the phone.

## 8. Tools folder

- `tools/validate.ps1`: checks the data files (see section 1).
- `tools/serve.ps1`: a tiny local web server for testing.
- `tools/geocode.ps1`: looks up lat/lng for a list of addresses through OpenStreetMap Nominatim, one per second.
- `tools/make-icons.ps1`: redraws the app icons (cobalt sign, "N&N", yellow bar).

## 9. Sources

- Itinerary, hotels, trains, bookings and budget: your trip sheet, as of 7 Dec 2026.
- Hotel addresses and phones: hotel and booking sites (nh-hotels.com, hotels.com, momondo, hotelscombined), myswitzerland.com and zuerich.com. Coordinates from OpenStreetMap.
- Places: official sites (turismoroma.it, the museums' and monuments' own sites, louvre.fr, chateauversailles.fr, visitmuve.it, zuerich.com, jungfrau.ch, paris.fr) and travel forums and guides (Rick Steves Community, Time Out, MySwissAlps, Afar, Wanderlog, Eating Europe).
- Halal information: Zabihah, HalalSpy, Mawaqit and the restaurants' own sites. Every place has its own `source` link.
- Emergency numbers and embassies: ch.ch (Swiss federal portal), rega.ch, service-public.gouv.fr, the European Commission's 112 page, and the Pakistan Ministry of Foreign Affairs pages for the Rome, Bern and Paris embassies. All checked 8 Dec 2026.
