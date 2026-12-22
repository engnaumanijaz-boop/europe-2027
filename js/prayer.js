// Prayer time calculation, fully offline. Follows the standard PrayTimes.org
// algorithm (solar position -> sun-angle times). Times are estimates: for
// Jummah, follow the mosque's own timetable.

export const METHODS = {
  Karachi: { name: 'Univ. of Islamic Sciences, Karachi', fajr: 18, isha: 18 },
  MWL: { name: 'Muslim World League', fajr: 18, isha: 17 },
  ISNA: { name: 'ISNA (North America)', fajr: 15, isha: 15 },
  Egypt: { name: 'Egyptian General Authority', fajr: 19.5, isha: 17.5 },
  UOIF: { name: 'UOIF (France, 12°)', fajr: 12, isha: 12 },
};
export const ASR = { Hanafi: 2, Standard: 1 };
export const NAMES = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const LABELS = { fajr: 'Fajr', sunrise: 'Sunrise', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };

const D = Math.PI / 180;
const sin = d => Math.sin(d * D), cos = d => Math.cos(d * D), tan = d => Math.tan(d * D);
const asin = x => Math.asin(x) / D, acos = x => Math.acos(x) / D, atan2 = (y, x) => Math.atan2(y, x) / D;
const acot = x => Math.atan(1 / x) / D;
const fixA = a => a - 360 * Math.floor(a / 360);
const fixH = h => h - 24 * Math.floor(h / 24);

function julian(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

function sunPosition(jd) {
  const n = jd - 2451545.0;
  const g = fixA(357.529 + 0.98560028 * n);
  const q = fixA(280.459 + 0.98564736 * n);
  const L = fixA(q + 1.915 * sin(g) + 0.020 * sin(2 * g));
  const e = 23.439 - 0.00000036 * n;
  const RA = atan2(cos(e) * sin(L), cos(L)) / 15;
  return { decl: asin(sin(e) * sin(L)), eqt: q / 15 - fixH(RA) };
}

/** UTC offset in hours of an IANA timezone on a given calendar date (noon). */
function tzOffset(tz, y, m, d) {
  const t = Date.UTC(y, m - 1, d, 12);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return (Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t) / 3600000;
}

/**
 * @param {string} dateStr YYYY-MM-DD (local date at the place)
 * @param {{lat:number,lng:number}} pos
 * @param {string} tz IANA timezone of the place
 * @returns {{[name:string]: number}} hours after local midnight (e.g. 12.5 = 12:30)
 */
export function prayerTimes(dateStr, pos, tz, { method = 'Karachi', asr = 'Hanafi' } = {}) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const M = METHODS[method] || METHODS.Karachi;
  const asrFactor = ASR[asr] || 2;
  const { lat, lng } = pos;
  const jDate = julian(y, m, d) - lng / (15 * 24);

  const midDay = t => fixH(12 - sunPosition(jDate + t).eqt);
  const angleTime = (angle, t, ccw) => {
    const decl = sunPosition(jDate + t).decl;
    const noon = midDay(t);
    const T = acos((-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat))) / 15;
    return noon + (ccw ? -T : T);
  };
  const asrTime = t => {
    const decl = sunPosition(jDate + t).decl;
    return angleTime(-acot(asrFactor + tan(Math.abs(lat - decl))), t);
  };

  let t = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
  for (let i = 0; i < 2; i++) {
    const f = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / 24]));
    t = {
      fajr: angleTime(M.fajr, f.fajr, true),
      sunrise: angleTime(0.833, f.sunrise, true),
      dhuhr: midDay(f.dhuhr),
      asr: asrTime(f.asr),
      sunset: angleTime(0.833, f.sunset),
      isha: angleTime(M.isha, f.isha),
    };
  }

  // High-latitude safety net ("angle-based"): cap Fajr/Isha at a portion of the night.
  const night = 24 - (t.sunset - t.sunrise);
  const capF = (M.fajr / 60) * night, capI = (M.isha / 60) * night;
  if (isNaN(t.fajr) || t.sunrise - t.fajr > capF) t.fajr = t.sunrise - capF;
  if (isNaN(t.isha) || t.isha - t.sunset > capI) t.isha = t.sunset + capI;

  const shift = tzOffset(tz, y, m, d) - lng / 15;
  const out = {};
  out.fajr = t.fajr + shift;
  out.sunrise = t.sunrise + shift;
  out.dhuhr = t.dhuhr + shift + 1 / 60; // 1 min after zenith, as most timetables do
  out.asr = t.asr + shift;
  out.maghrib = t.sunset + shift + 1 / 60;
  out.isha = t.isha + shift;
  return out;
}

/**
 * Local hours when the sun sinks to `alt` degrees above the horizon (negative = below) in the evening.
 * Same solar model as prayerTimes. NaN if the sun never gets that high or low that day.
 */
function sunAt(dateStr, pos, tz, alt) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const jDate = julian(y, m, d) - pos.lng / (15 * 24);
  let h = 17;
  for (let i = 0; i < 2; i++) {
    const { decl, eqt } = sunPosition(jDate + h / 24);
    h = fixH(12 - eqt) + acos((sin(alt) - sin(decl) * sin(pos.lat)) / (cos(decl) * cos(pos.lat))) / 15;
  }
  return h + tzOffset(tz, y, m, d) - pos.lng / 15;
}

/**
 * Sunset and the evening golden hour: sun from 6° above the horizon down to sunset
 * (the usual photographers' definition; the glow lasts a little past sunset).
 */
export const sunTimes = (dateStr, pos, tz) => ({ golden: sunAt(dateStr, pos, tz, 6), sunset: sunAt(dateStr, pos, tz, -0.833) });

/** The next prayer still to come today, or undefined after Isha. */
export const nextPrayer = (times, hours) => NAMES.find(n => n !== 'sunrise' && times[n] > hours);

/** "in 24 min" or "in 2 h 5 min". */
export function inTime(hours) {
  const min = Math.round(hours * 60);
  return min < 60 ? `in ${min} min` : `in ${Math.floor(min / 60)} h ${min % 60} min`;
}

export function fmtHours(h) {
  const total = Math.round(fixH(h) * 60);
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
