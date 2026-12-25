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

module.exports = { attendanceCycle, lastFriday, fridaysBetween, markerDate, WEEKS_PER_CYCLE };
