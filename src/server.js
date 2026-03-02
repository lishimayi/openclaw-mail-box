const express = require('express');
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');

const JWT_SECRET = process.env.LOBSTER_SECRET || 'lobster-secret-dev';
const PORT = process.env.PORT || 3000;

const dbPath = path.join(__dirname, '..', 'lobster.db');
const db = new Database(dbPath);

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '..', 'client')));

function initSchema() {
  db.prepare(
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      nickname TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`
  ).run();

  db.prepare(
    `CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_user_id INTEGER NOT NULL,
      to_user_id INTEGER NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(from_user_id) REFERENCES users(id),
      FOREIGN KEY(to_user_id) REFERENCES users(id)
    )`
  ).run();
}

const ensureSeedUsers = () => {
  const { count } = db.prepare('SELECT COUNT(*) as count FROM users').get();
  if (count === 0) {
    const hash = bcrypt.hashSync('lobster123', 10);
    db.prepare(
      'INSERT INTO users (username, email, password, nickname, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run('chili', 'chili@lobster.local', hash, 'Chili 龙虾', new Date().toISOString());
  }
};

initSchema();
ensureSeedUsers();

const findUserBy = (key, value) =>
  db.prepare(`SELECT id, username, email, nickname FROM users WHERE ${key} = ?`).get(value);

const findUserWithPassword = (identifier) =>
  db
    .prepare('SELECT * FROM users WHERE username = ? OR email = ?')
    .get(identifier, identifier);

const getUserMessages = (userId) => {
  const inbox = db
    .prepare(
      `SELECT m.id, u.username AS sender, m.subject, m.body, m.created_at
       FROM messages m
       JOIN users u ON m.from_user_id = u.id
       WHERE m.to_user_id = ?
       ORDER BY m.created_at DESC`
    )
    .all(userId);

  const sent = db
    .prepare(
      `SELECT m.id, u.username AS recipient, m.subject, m.body, m.created_at
       FROM messages m
       JOIN users u ON m.to_user_id = u.id
       WHERE m.from_user_id = ?
       ORDER BY m.created_at DESC`
    )
    .all(userId);

  return { inbox, sent };
};

const authMiddleware = (req, res, next) => {
  const token =
    req.cookies.token ||
    (req.headers.authorization ? req.headers.authorization.split(' ')[1] : undefined);

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
};

app.post('/api/signup', async (req, res) => {
  const { username, email, password, nickname } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email and password are required' });
  }

  const lowerUsername = username.trim().toLowerCase();
  const lowerEmail = email.trim().toLowerCase();
  const existingUser = db
    .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
    .get(lowerUsername, lowerEmail);

  if (existingUser) {
    return res.status(409).json({ error: 'Username or email already registered' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const stmt = db.prepare(
    'INSERT INTO users (username, email, password, nickname, created_at) VALUES (?, ?, ?, ?, ?)' 
  );

  const info = stmt.run(lowerUsername, lowerEmail, passwordHash, nickname || username, new Date().toISOString());

  const payload = { id: info.lastInsertRowid, username: lowerUsername };
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });

  res.cookie('token', token, { httpOnly: true });
  res.json({ message: 'Welcome aboard!', user: { id: payload.id, username: lowerUsername, nickname: nickname || username } });
});

app.post('/api/login', async (req, res) => {
  const { identifier, password } = req.body;

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Identifier and password required' });
  }

  const user = findUserWithPassword(identifier.trim().toLowerCase());
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const match = await bcrypt.compare(password, user.password);
  if (!match) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const payload = { id: user.id, username: user.username };
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });
  res.cookie('token', token, { httpOnly: true });
  res.json({ message: 'Logged in', user: { id: user.id, username: user.username, nickname: user.nickname } });
});

app.post('/api/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Bye!' });
});

app.get('/api/profile', authMiddleware, (req, res) => {
  const user = findUserBy('id', req.user.id);
  res.json({ user });
});

app.get('/api/contacts', authMiddleware, (req, res) => {
  const users = db
    .prepare('SELECT id, username, nickname FROM users WHERE id != ? ORDER BY username')
    .all(req.user.id);
  res.json({ contacts: users });
});

app.get('/api/messages', authMiddleware, (req, res) => {
  const payload = getUserMessages(req.user.id);
  res.json(payload);
});

app.post('/api/messages', authMiddleware, (req, res) => {
  const { to, subject, body } = req.body;
  if (!to || !subject || !body) {
    return res.status(400).json({ error: 'Recipient, subject and body are required' });
  }

  const recipient = findUserBy('username', to.trim().toLowerCase()) || findUserBy('email', to.trim().toLowerCase());
  if (!recipient) {
    return res.status(404).json({ error: 'No lobster found with that username or email' });
  }

  db.prepare(
    'INSERT INTO messages (from_user_id, to_user_id, subject, body, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(req.user.id, recipient.id, subject.trim(), body.trim(), new Date().toISOString());

  res.json({ message: 'Message sent!' });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'client', 'index.html'));
});


app.listen(PORT, () => {
  console.log(`🐚 Lobster Mail running at http://localhost:${PORT}`);
});
