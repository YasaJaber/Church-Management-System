// Date helpers shared by the attendance code. Plain YYYY-MM-DD strings, no dependencies.

function cairoDate(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' }).format(now);
}

function dayOffset(date, days) {
  return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
}

function validDate(date) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && dayOffset(date, 0) === date;
}

module.exports = { cairoDate, dayOffset, validDate };
