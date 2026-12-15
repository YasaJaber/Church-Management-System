const jwt = require('jsonwebtoken');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const slowDown = require('express-slow-down');

const WINDOW = 15 * 60 * 1000;

// Autosave sends a request for each selection, often from a shared church Wi-Fi network.
const isAttendanceBatch = req => req.method === 'POST' &&
  req.originalUrl.split('?')[0] === '/api/attendance/batch';

// Servants share the church's Wi-Fi, so an IP-wide budget runs out for everyone at once.
// Signed-in requests are counted per user; anonymous ones per IP.
const userId = req => {
  if (req.rateLimitUser !== undefined) return req.rateLimitUser;
  const header = req.headers.authorization || '';
  let id = null;
  if (header.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
      id = decoded.userId || decoded.id || null;
    } catch { /* invalid or expired token: fall back to the IP */ }
  }
  return (req.rateLimitUser = id);
};
const clientKey = req => {
  const id = userId(req);
  return id ? 'user:' + id : ipKeyGenerator(req.ip);
};
const perClient = (signedIn, anonymous) => req => userId(req) ? signedIn : anonymous;

const attendanceLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'طلبات حضور كثيرة. ستتم إعادة المحاولة تلقائياً.' },
});

// General limiter: 1000 requests per user (100 per anonymous IP) every 15 minutes.
const generalLimiter = rateLimit({
  skip: isAttendanceBatch,
  windowMs: WINDOW,
  max: perClient(1000, 100),
  keyGenerator: clientKey,
  message: {
    success: false,
    error: 'طلبات كثيرة جداً، حاول مرة أخرى بعد قليل.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Strict rate limiter for authentication endpoints - 5 failed attempts per 15 minutes
const authLimiter = rateLimit({
  windowMs: WINDOW,
  max: 5,
  message: {
    success: false,
    error: 'Too many login attempts from this IP, please try again after 15 minutes.'
  },
  standardHeaders: true,
  legacyHeaders: false,
  // Don't count successful requests
  skipSuccessfulRequests: true,
});

// API limiter: 2000 requests per user (200 per anonymous IP) every 15 minutes.
const apiLimiter = rateLimit({
  skip: isAttendanceBatch,
  windowMs: WINDOW,
  max: perClient(2000, 200),
  keyGenerator: clientKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many API requests, please slow down.'
  },
});

// Speed limiter: slow a client down gradually once it goes past normal usage.
const speedLimiter = slowDown({
  skip: isAttendanceBatch,
  windowMs: WINDOW,
  delayAfter: perClient(500, 50),
  keyGenerator: clientKey,
  delayMs: () => 500,
  maxDelayMs: 20000,
});

module.exports = {
  attendanceLimiter,
  generalLimiter,
  authLimiter,
  apiLimiter,
  speedLimiter,
};
