const { cairoDate, dayOffset } = require('./dates');

const FRIDAY = 5;
const WEEKS_PER_CYCLE = 4;
// A marker far in the past must not make the scan unbounded.
const MAX_FRIDAYS = 60;

const weekday = date => new Date(date).getUTCDay();

// The most recent Friday on or before `date` (a YYYY-MM-DD string).
function lastFriday(date) {
  return dayOffset(date, -((weekday(date) - FRIDAY + 7) % 7));
}

// Every Friday after `from` and no later than `to`, oldest first.
function fridaysBetween(from, to) {
  let day = dayOffset(from, 1);
  while (weekday(day) !== FRIDAY) day = dayOffset(day, 1);
  const fridays = [];
  while (day <= to && fridays.length < MAX_FRIDAYS) {
    fridays.push(day);
    day = dayOffset(day, 7);
  }
  return fridays;
}

// The last `count` Fridays up to and including `to`, oldest first.
function lastFridays(to, count) {
  const fridays = [];
  let day = lastFriday(to);
  for (let i = 0; i < count; i++) {
    fridays.unshift(day);
    day = dayOffset(day, -7);
  }
  return fridays;
}

// The child's latest gift or reset marker, which closes a cycle.
function markerDate(marker) {
  return marker ? cairoDate(marker.deliveryDate) : null;
}

/**
 * One attendance cycle as the church counts it: four consecutive Fridays, measured from
 * the child's last reset marker instead of from the calendar month.
 *
 * `records` are attendance rows ({ date, status }), `resetDate` is the latest reset/gift
 * marker and `previousResetDate` the one before it. A marker is dated the Friday that
 * closed the previous cycle, so the cycle's Fridays are the ones strictly after it.
 */
function attendanceCycle({
  records = [],
  resetDate = null,
  previousResetDate = null,
  today = cairoDate(),
  weeks = WEEKS_PER_CYCLE,
  giftDelivered = false,
}) {
  const statuses = new Map(records.map(record => [record.date, record.status]));
  const newestFriday = lastFriday(today);
  // Without a marker the card falls back to the plain last-four-Fridays window.
  const counted = resetDate ? fridaysBetween(resetDate, newestFriday) : lastFridays(newestFriday, weeks);

  // Today's attendance may not be recorded yet. An unrecorded Friday only breaks the
  // streak once the day itself has passed.
  const pendingToday = newestFriday === today && !statuses.has(today);
  const settled = pendingToday ? counted.slice(0, -1) : counted;

  let streak = 0;
  for (let i = settled.length - 1; i >= 0; i--) {
    if (statuses.get(settled[i]) === 'present') streak++;
    else break;
  }
  const attended = counted.filter(day => statuses.get(day) === 'present').length;
  const complete = streak >= weeks;
  // The Friday the run reached four, or the one it would reach it on from here.
  const completionDate = complete
    ? settled[settled.length - 1 - (streak - weeks)]
    : dayOffset(newestFriday, 7 * (weeks - streak));

  // The four Fridays of this cycle: the ones already settled, then the ones still to come.
  const elapsed = counted.slice(-weeks);
  const base = elapsed.length ? elapsed[elapsed.length - 1] : newestFriday;
  const fridays = [];
  for (let i = 0; i < weeks; i++) {
    const date = elapsed[i] || dayOffset(base, 7 * (i - elapsed.length + 1));
    fridays.push({
      date,
      status: statuses.get(date) || null,
      elapsed: date <= newestFriday,
      pending: pendingToday && date === today,
    });
  }

  let previous = null;
  if (resetDate && previousResetDate) {
    const window = fridaysBetween(previousResetDate, resetDate);
    let previousStreak = 0;
    for (let i = window.length - 1; i >= 0; i--) {
      if (statuses.get(window[i]) === 'present') previousStreak++;
      else break;
    }
    previous = {
      resetDate: previousResetDate,
      firstFriday: window[0] || null,
      lastFriday: window[window.length - 1] || null,
      fridays: window.map(date => ({ date, status: statuses.get(date) || null })),
      attended: window.filter(date => statuses.get(date) === 'present').length,
      complete: previousStreak >= weeks,
      giftDelivered: giftDelivered && previousStreak >= weeks,
    };
  }

  return {
    weeksPerCycle: weeks,
    resetDate,
    firstFriday: counted[0] || null,
    lastFriday: newestFriday,
    today,
    fridays,
    attended,
    streak,
    complete,
    remaining: Math.max(0, weeks - streak),
    completionDate,
    giftDate: dayOffset(completionDate, 7),
    previous,
  };
}

// Splits a child's attendance history into the church's cycles: the Fridays between one
// reset marker and the next, the cycle still running, and anything older than the first
// marker (kept per month, since no cycle boundary is recorded there).
function historyGroups({ records = [], markers = [], weeks = WEEKS_PER_CYCLE }) {
  const markerList = markers
    .map(marker => ({ date: cairoDate(marker.deliveryDate), weeks: marker.consecutiveWeeksEarned || 0 }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const resetDates = [...new Set(markerList.map(marker => marker.date))];
  const gifted = markerList.filter(marker => marker.weeks > 0).map(marker => marker.date);
  const newestReset = resetDates[resetDates.length - 1] || null;

  // A gift recorded after a reset date is the gift for the cycle that reset closed.
  const giftFor = resetDate => {
    const next = resetDates[resetDates.indexOf(resetDate) + 1] || '9999-12-31';
    return gifted.some(date => date > resetDate && date <= next);
  };

  const buckets = new Map();
  for (const record of records) {
    // The marker that closed the cycle this record belongs to.
    const closing = resetDates.find(date => record.date <= date);
    const key = !closing ? 'current'
      : closing === resetDates[0] ? 'before:' + record.date.slice(0, 7)
      : 'cycle:' + closing;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(record);
  }

  const groups = [];
  for (const [key, items] of buckets) {
    const sorted = items.slice().sort((a, b) => b.date.localeCompare(a.date));
    const attended = sorted.filter(record => record.status === 'present').length;
    let streak = 0;
    for (const record of sorted) {
      if (record.status === 'present') streak++;
      else break;
    }
    const closing = key.startsWith('cycle:') ? key.slice(6) : null;
    const kind = key === 'current' ? 'current' : closing ? 'cycle' : 'before';
    groups.push({
      key,
      kind,
      resetDate: kind === 'current' ? newestReset : closing,
      previousResetDate: closing ? resetDates[resetDates.indexOf(closing) - 1] || null : null,
      month: kind === 'before' ? key.slice(7) : null,
      firstDate: sorted[sorted.length - 1].date,
      lastDate: sorted[0].date,
      records: sorted.map(record => ({ date: record.date, status: record.status, notes: record.notes || '' })),
      attended,
      total: sorted.length,
      complete: streak >= weeks,
      giftDelivered: closing ? giftFor(closing) : false,
    });
  }

  const rank = group => group.kind === 'current' ? '9999-12-31' : group.lastDate;
  return groups.sort((a, b) => rank(b).localeCompare(rank(a)));
}

// Where one class stands in the cycle: the four Fridays, how many are recorded,
// and what is left before the gift. Used by the class view (المواظبون في فصلي).
function classCycle({ children = [], resetDate = null, previousResetDate = null, today = cairoDate(), weeks = WEEKS_PER_CYCLE }) {
  const newestFriday = lastFriday(today);
  const counted = resetDate ? fridaysBetween(resetDate, newestFriday) : lastFridays(newestFriday, weeks);
  const maps = children.map(child => new Map((child.records || []).map(record => [record.date, record.status])));

  const tally = date => {
    let present = 0, absent = 0, recorded = 0;
    for (const map of maps) {
      const status = map.get(date);
      if (!status) continue;
      recorded++;
      if (status === 'present') present++;
      else if (status === 'absent') absent++;
    }
    return { present, absent, recorded };
  };

  // A Friday nobody has recorded yet only counts as missing once the day has passed.
  const pendingToday = newestFriday === today && tally(today).recorded === 0;
  const settled = pendingToday ? counted.slice(0, -1) : counted;
  const done = settled.filter(date => tally(date).recorded > 0).length;
  const complete = done >= weeks;
  const completionDate = complete ? settled[settled.length - 1] : dayOffset(newestFriday, 7 * (weeks - done));

  const elapsed = counted.slice(-weeks);
  const base = elapsed.length ? elapsed[elapsed.length - 1] : newestFriday;
  const fridays = [];
  for (let i = 0; i < weeks; i++) {
    const date = elapsed[i] || dayOffset(base, 7 * (i - elapsed.length + 1));
    fridays.push({
      date,
      ...tally(date),
      total: children.length,
      elapsed: date <= newestFriday,
      pending: pendingToday && date === today,
    });
  }

  let previous = null;
  if (resetDate && previousResetDate) {
    const window = fridaysBetween(previousResetDate, resetDate);
    const completeIn = map => {
      let streak = 0;
      for (let i = window.length - 1; i >= 0; i--) {
        if (map.get(window[i]) === 'present') streak++;
        else break;
      }
      return streak >= weeks;
    };
    previous = {
      resetDate: previousResetDate,
      firstFriday: window[0] || null,
      lastFriday: window[window.length - 1] || null,
      fridaysRecorded: window.filter(date => tally(date).recorded > 0).length,
      childrenComplete: maps.filter(completeIn).length,
      totalChildren: children.length,
    };
  }

  return { weeksPerCycle: weeks, resetDate, firstFriday: counted[0] || null, lastFriday: newestFriday,
    today, fridays, done, remaining: Math.max(0, weeks - done), complete, completionDate, previous };
}

module.exports = { attendanceCycle, historyGroups, classCycle, lastFriday, fridaysBetween, markerDate, WEEKS_PER_CYCLE };
