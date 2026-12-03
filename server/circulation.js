// Tarbevee tsirkulatsioonipumba (Luxtronik ZIP) seaded.
// 3003 parameetrite indeksid on kogukonna dokumentatsioonist (python-luxtronik):
//   85  ID_Einst_BWZIP_akt     – 0 = ZIP (tsirkulatsioonipump), 1 = BLP (tarbevee laadimispump)
//   506 ID_Einst_SuZIP_akt     – ajakava tüüp: 0 = week, 1 = 5+2, 2 = days
//   697 ID_Einst_Zirk_Ein_akt  – tööaeg tsüklis, minutid
//   698 ID_Einst_Zirk_Aus_akt  – paus tsüklis, minutid (0 = pidev töö)
//   507..516  week: 5 akent × (algus, lõpp)
//   517..536  5+2: 5 tööpäeva akent + 5 nädalavahetuse akent
//   537..606  days: 5 akent × 7 päeva × (algus, lõpp), päevad pühapäevast
export const CIRC = Object.freeze({ zip: 85, program: 506, on: 697, off: 698, week: 507, five2: 517, days: 537 });
export const PROGRAM_NAMES = ['week', '5+2', 'days'];
export const DAY_NAMES = ['Pühapäev', 'Esmaspäev', 'Teisipäev', 'Kolmapäev', 'Neljapäev', 'Reede', 'Laupäev'];
const MAX_WINDOWS = 5;

const minute = value => Number.isInteger(value) && value >= 0 && value <= 120 ? value : null;
const time = seconds => {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 86399) return null;
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}`;
};

export function parseTime(value) {
  if (Number.isInteger(value) && value >= 0 && value <= 86399) return value;
  if (typeof value !== 'string' || !/^\d{1,2}:\d{2}$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  if (hours > 23 || minutes > 59) return null;
  return hours * 3600 + minutes * 60;
}

export function allowedCycleMinutes(kind) {
  const values = [];
  for (let value = kind === 'off' ? 0 : 1; value <= 10; value++) values.push(value);
  for (let value = 15; value <= 120; value += 5) values.push(value);
  return values;
}

export function validateCycles({ onMinutes, offMinutes }) {
  const on = Number(onMinutes), off = Number(offMinutes);
  if (!Number.isInteger(on) || !allowedCycleMinutes('on').includes(on)) throw new Error('Tööaeg peab olema 1–10 või 15–120 minutit (5 min sammuga).');
  if (!Number.isInteger(off) || !allowedCycleMinutes('off').includes(off)) throw new Error('Paus peab olema 0–10 või 15–120 minutit (5 min sammuga).');
  return { on, off };
}

function validateWindowList(list) {
  if (!Array.isArray(list)) throw new Error('Ajakava aknad peavad olema loend.');
  if (list.length > MAX_WINDOWS) throw new Error(`Ühe päeva kohta saab olla kuni ${MAX_WINDOWS} akent.`);
  const windows = [];
  for (const raw of list) {
    const startRaw = raw?.start ?? raw?.startSec;
    const endRaw = raw?.end ?? raw?.endSec;
    const hasStart = startRaw != null && startRaw !== '';
    const hasEnd = endRaw != null && endRaw !== '';
    if (!hasStart && !hasEnd) continue;
    if (!hasStart || !hasEnd) throw new Error('Aken peab olema terviklik: mõlemad ajad või mõlemad tühjad.');
    const startSec = parseTime(startRaw), endSec = parseTime(endRaw);
    if (startSec == null || endSec == null) throw new Error('Aeg peab olema kujul HH:MM (00:00–23:59).');
    // 00:00–00:00 tähendab kontrolleris väljas akent.
    if (startSec === 0 && endSec === 0) continue;
    if (startSec === endSec) throw new Error('Akna algus ja lõpp ei saa olla sama aeg.');
    windows.push({ startSec, endSec, start: time(startSec), end: time(endSec) });
  }
  return windows;
}

export function validateSchedule(program, schedule) {
  const value = Number(program);
  if (![0, 1, 2].includes(value)) throw new Error('Tundmatu ajakava programm.');
  if (value === 0) return { week: validateWindowList(schedule?.week ?? []) };
  if (value === 1) return { weekdays: validateWindowList(schedule?.weekdays ?? []), weekend: validateWindowList(schedule?.weekend ?? []) };
  const source = new Map();
  for (const item of schedule?.days ?? []) {
    const day = Number(item?.day);
    if (!Number.isInteger(day) || day < 0 || day > 6) throw new Error('Vigane nädalapäev.');
    source.set(day, item?.windows ?? item);
  }
  return { days: Array.from({ length: 7 }, (_, day) => ({ day, windows: validateWindowList(source.get(day) ?? []) })) };
}

export function formatWindows(params, start, rows = 5) {
  const windows = [];
  for (let row = 0; row < rows; row++) {
    const startSec = params[start + row * 2], endSec = params[start + row * 2 + 1];
    if (!Number.isInteger(startSec) || !Number.isInteger(endSec) || (!startSec && !endSec)) continue;
    windows.push({ startSec, endSec, start: time(startSec), end: time(endSec) });
  }
  return windows;
}

function formatDays(params) {
  return Array.from({ length: 7 }, (_, day) => {
    const windows = [];
    for (let row = 0; row < 5; row++) {
      const startSec = params[CIRC.days + row * 14 + day * 2];
      const endSec = params[CIRC.days + row * 14 + day * 2 + 1];
      if (!Number.isInteger(startSec) || !Number.isInteger(endSec) || (!startSec && !endSec)) continue;
      windows.push({ startSec, endSec, start: time(startSec), end: time(endSec) });
    }
    return { day, name: DAY_NAMES[day], windows };
  });
}

export function scheduleForProgram(view, program) {
  const value = Number(program);
  if (value === 0) return { week: view.schedules?.week ?? [] };
  if (value === 1) return { weekdays: view.schedules?.['5+2']?.weekdays ?? [], weekend: view.schedules?.['5+2']?.weekend ?? [] };
  return { days: (view.schedules?.days ?? []).map(day => ({ day: day.day, windows: day.windows })) };
}

export function parseCirculation(params) {
  const program = params[CIRC.program];
  const mode = PROGRAM_NAMES[program] || null;
  const week = formatWindows(params, CIRC.week);
  const weekdays = formatWindows(params, CIRC.five2);
  const weekend = formatWindows(params, CIRC.five2 + 10);
  const days = formatDays(params);
  const schedules = { week, '5+2': { weekdays, weekend }, days };
  const schedule = mode === 'week' ? { week } : mode === '5+2' ? { weekdays, weekend } : mode === 'days' ? { days } : null;
  return {
    zip: params[CIRC.zip] !== 1,
    zipRaw: params[CIRC.zip],
    program: program ?? null,
    mode,
    onMinutes: minute(params[CIRC.on]),
    offMinutes: minute(params[CIRC.off]),
    schedule,
    schedules
  };
}

function scheduleParams(program, schedule) {
  const values = [];
  const put = (index, window) => {
    values.push([index, window?.startSec ?? 0], [index + 1, window?.endSec ?? 0]);
  };
  if (program === 0) {
    for (let row = 0; row < 5; row++) put(CIRC.week + row * 2, schedule.week[row]);
  } else if (program === 1) {
    for (let row = 0; row < 5; row++) put(CIRC.five2 + row * 2, schedule.weekdays[row]);
    for (let row = 0; row < 5; row++) put(CIRC.five2 + 10 + row * 2, schedule.weekend[row]);
  } else {
    for (let day = 0; day < 7; day++) {
      const windows = schedule.days.find(item => item.day === day)?.windows ?? [];
      for (let row = 0; row < 5; row++) put(CIRC.days + row * 14 + day * 2, windows[row]);
    }
  }
  return values;
}

export function planCirculation(params, input) {
  const program = Number(input?.program);
  if (![0, 1, 2].includes(program)) throw new Error('Tundmatu ajakava programm.');
  const cycles = validateCycles(input ?? {});
  const schedule = validateSchedule(program, input?.schedule);
  const values = [[CIRC.program, program], [CIRC.on, cycles.on], [CIRC.off, cycles.off], ...scheduleParams(program, schedule)];
  const writes = values.filter(([index, value]) => params[index] !== value).map(([index, value]) => ({ index, value, before: params[index] ?? 0 }));
  return { program, on: cycles.on, off: cycles.off, schedule, writes };
}

// Kirjutab ainult muutunud parameetrid ja kontrollib lugemisega üle. I/O on süstitav,
// et test saaks kasutada lokaalset valepumpa ilma päris seadmeta.
export async function writeCirculationSettings({ host, input, read, write }) {
  const beforeParams = await read({ host });
  const before = parseCirculation(beforeParams);
  if (!before.zip) throw new Error('Luxtroniku OUT2 on BLP (tarbevee laadimispump), mitte tsirkulatsioonipump.');
  const plan = planCirculation(beforeParams, input);
  if (!plan.writes.length) return { changed: false, before, after: before, target: plan };
  const written = [];
  try {
    for (const item of plan.writes) {
      await write({ host, index: item.index, value: item.value });
      written.push(item);
    }
    const afterParams = await read({ host });
    for (const item of plan.writes) {
      if (afterParams[item.index] !== item.value) throw new Error(`Pump ei kinnitanud parameetrit ${item.index} (loetud ${afterParams[item.index]}).`);
    }
    return { changed: true, before, after: parseCirculation(afterParams), target: plan };
  } catch (error) {
    // Parim pingutus: kirjuta juba muudetud parameetrid tagasi algseisu.
    for (const item of written.reverse()) {
      try { await write({ host, index: item.index, value: item.before }); } catch { /* viga näidatakse kasutajale */ }
    }
    throw error;
  }
}

// Ühilduvus vanema tsükliainult API-ga (kasutusel testides).
export async function writeCirculation({ host, onMinutes, offMinutes, read, write }) {
  const before = parseCirculation(await read({ host }));
  return writeCirculationSettings({ host, input: { program: before.program, onMinutes, offMinutes, schedule: scheduleForProgram(before, before.program) }, read, write });
}
