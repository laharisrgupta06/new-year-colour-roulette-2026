const express = require("express");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

try { require("dotenv").config(); } catch (_) {}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));

const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;
const DATA_FILE = process.env.VERCEL ? "/tmp/state.json" : path.resolve(process.env.DATA_FILE || "./data/state.json");
const COOKIE_NAME = "nycr_admin";
const NAMES = [
  "Bhagyalakshmi", "Geeta", "Gopal", "Jayanthi", "Lakshmi", "Malathi",
  "Narasimha", "Nirmala", "Satyanarayana", "Sumitramma", "Venkatesh"
];
const COLOURS = ["RED", "BLUE", "GREEN", "YELLOW"];
// Eleven adults: three each in RED, BLUE and GREEN; two join the kids in YELLOW.
const TEAM_SIZES = { RED: 3, BLUE: 3, GREEN: 3, YELLOW: 2 };
const KIDS = ["Aryan", "Nani", "Sharanya"];
const sessions = new Map();

if (!ADMIN_PASSWORD || !SESSION_SECRET) {
  console.error("Missing ADMIN_PASSWORD or SESSION_SECRET. Set them as environment variables (or in a local .env file).");
  process.exit(1);
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function freshState() {
  // Randomly distribute all 11 adults across four colours: 3 RED, 3 BLUE, 3 GREEN and 2 YELLOW.
  const slots = COLOURS.flatMap(colour => Array(TEAM_SIZES[colour]).fill(colour));
  const allocation = {};
  const shuffledNames = shuffle(NAMES);
  const shuffledSlots = shuffle(slots);
  shuffledNames.forEach((name, i) => { allocation[name] = shuffledSlots[i]; });
  return { allocation, revealed: {}, updatedAt: new Date().toISOString() };
}

function ensureDataDir() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
}
function saveState() {
  ensureDataDir();
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, DATA_FILE);
}
function validState(value) {
  if (!value || !value.allocation || !value.revealed) return false;
  if (Object.keys(value.allocation).length !== NAMES.length) return false;
  if (!NAMES.every(n => COLOURS.includes(value.allocation[n]))) return false;
  if (!Object.entries(value.revealed).every(([name, colour]) =>
    NAMES.includes(name) && value.allocation[name] === colour)) return false;
  const counts = Object.fromEntries(COLOURS.map(c => [c, NAMES.filter(n => value.allocation[n] === c).length]));
  return COLOURS.every(colour => counts[colour] === TEAM_SIZES[colour]);
}
let state;
try {
  const loaded = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  if (validState(loaded)) state = loaded;
  else { state = freshState(); saveState(); }
} catch (_) {
  state = freshState();
  saveState();
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}
function sign(value) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("hex");
}
function setAdminCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure}`);
}
function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").map(v => v.trim()).filter(Boolean).map(v => {
    const i = v.indexOf("="); return [v.slice(0, i), decodeURIComponent(v.slice(i + 1))];
  }));
}
function requireAdmin(req, res, next) {
  const token = parseCookies(req)[COOKIE_NAME];
  const record = token && sessions.get(token);
  if (!record || record.expires < Date.now()) {
    if (token) sessions.delete(token);
    return res.status(401).json({ error: "Please sign in as admin." });
  }
  next();
}
function teamCounts() {
  return Object.fromEntries(COLOURS.map(c => [c, NAMES.filter(n => state.revealed[n] && state.revealed[n] === c).length]));
}
function publicSummary() {
  return {
    names: NAMES,
    assignedCount: Object.keys(state.revealed).length,
    remainingCount: NAMES.length - Object.keys(state.revealed).length,
    teamCounts: teamCounts(),
    complete: Object.keys(state.revealed).length === NAMES.length,
    kids: KIDS.map(name => ({ name, colour: "YELLOW" }))
  };
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/summary", (_req, res) => res.json(publicSummary()));
app.get("/api/participant/:name", (req, res) => {
  const name = req.params.name;
  if (!NAMES.includes(name)) return res.status(400).json({ error: "Please choose a valid participant." });
  const colour = state.revealed[name] || null;
  res.json({ name, alreadySpun: Boolean(colour), colour, summary: publicSummary() });
});

app.post("/api/spin", (req, res) => {
  const name = req.body && req.body.name;
  if (!NAMES.includes(name)) return res.status(400).json({ error: "Please choose a valid name." });
  if (state.revealed[name]) {
    return res.status(409).json({ error: "This name has already spun.", name, colour: state.revealed[name], summary: publicSummary() });
  }
  if (Object.keys(state.revealed).length >= NAMES.length) {
    return res.status(409).json({ error: "All teams are complete. Ask the admin to reset.", summary: publicSummary() });
  }
  const colour = state.allocation[name];
  const counts = teamCounts();
  if (counts[colour] >= TEAM_SIZES[colour]) return res.status(409).json({ error: "That team is full. Please contact the admin." });
  state.revealed[name] = colour;
  state.updatedAt = new Date().toISOString();
  saveState();
  res.json({ name, colour, summary: publicSummary() });
});

app.post("/api/admin/login", (req, res) => {
  const password = req.body && req.body.password;
  if (typeof password !== "string" || !safeEqual(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ error: "That password doesn't look right. Try again." });
  }
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, { expires: Date.now() + 8 * 60 * 60 * 1000 });
  setAdminCookie(res, token);
  res.json({ ok: true });
});
app.post("/api/admin/logout", requireAdmin, (req, res) => {
  const token = parseCookies(req)[COOKIE_NAME];
  sessions.delete(token);
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ ok: true });
});
app.get("/api/admin/state", requireAdmin, (_req, res) => {
  const teams = Object.fromEntries(COLOURS.map(c => [c, NAMES.filter(n => state.revealed[n] === c)]));
  res.json({
    teams: { ...teams, YELLOW: [...KIDS, ...teams.YELLOW] }, kids: KIDS, assigned: Object.keys(state.revealed).length,
    remaining: NAMES.length - Object.keys(state.revealed).length,
    total: NAMES.length, teamSizes: TEAM_SIZES, updatedAt: state.updatedAt,
    complete: Object.keys(state.revealed).length === NAMES.length
  });
});
app.post("/api/admin/reset", requireAdmin, (_req, res) => {
  state = freshState();
  saveState();
  res.json({ ok: true, message: "All assignments have been reset." });
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`Colour Roulette is running at http://localhost:${PORT}`));