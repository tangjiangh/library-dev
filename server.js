/**
 * 校园图书借阅管理系统 - 后端服务
 * 软件过程与项目管理 实验二
 * 学号: 2024214383  姓名: tangjianghua
 *
 * 纯 Node.js 实现，零运行时依赖，使用 JSON 文件做数据持久化。
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

/* ---------------- 数据持久化层 ---------------- */
function defaultDB() {
  const now = new Date().toISOString();
  return {
    meta: { version: 1, createdAt: now, author: 'tangjianghua', studentId: '2024214383' },
    users: [
      {
        id: 'u-admin',
        username: 'admin',
        name: '图书馆管理员',
        role: 'admin',
        salt: 'seededadmin',
        passwordHash: hashPassword('admin123', 'seededadmin'),
        createdAt: now
      }
    ],
    books: [
      { id: 'b1', title: '软件工程', author: '张海藩', isbn: '9787115216878', category: '计算机', total: 5, available: 5, createdAt: now },
      { id: 'b2', title: '西游记', author: '吴承恩', isbn: '9787020008735', category: '文学', total: 3, available: 3, createdAt: now },
      { id: 'b3', title: '数据结构与算法', author: '严蔚敏', isbn: '9787112112500', category: '计算机', total: 4, available: 4, createdAt: now },
      { id: 'b4', title: '论语', author: '孔子', isbn: '9787101001410', category: '哲学', total: 2, available: 2, createdAt: now },
      { id: 'b5', title: '平凡的世界', author: '路遥', isbn: '9787530214780', category: '文学', total: 3, available: 3, createdAt: now },
      { id: 'b6', title: '计算机网络', author: '谢希仁', isbn: '9787115461012', category: '计算机', total: 4, available: 4, createdAt: now }
    ],
    records: []
  };
}

function loadDB() {
  try {
    if (!fs.existsSync(DB_FILE)) {
      const db = defaultDB();
      saveDB(db);
      return db;
    }
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    console.error('loadDB failed, resetting:', e.message);
    const db = defaultDB();
    saveDB(db);
    return db;
  }
}

let writeQueue = Promise.resolve();
function saveDB(db) {
  const payload = JSON.stringify(db, null, 2);
  writeQueue = writeQueue.then(() => {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, payload, 'utf8');
  }).catch(e => console.error('saveDB failed:', e.message));
  return writeQueue;
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}
function verifyPassword(password, salt, hash) {
  return hashPassword(password, salt) === hash;
}
function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
}

/* ---------------- 会话管理 ---------------- */
const sessions = new Map(); // token -> { userId, expires }
function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { userId, expires: Date.now() + 7 * 24 * 3600 * 1000 });
  return token;
}
function getSession(token) {
  const s = sessions.get(token);
  if (!s) return null;
  if (s.expires < Date.now()) { sessions.delete(token); return null; }
  return s;
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function currentUser(req, db) {
  const token = parseCookies(req).sid;
  const s = token && getSession(token);
  if (!s) return null;
  return db.users.find(u => u.id === s.userId) || null;
}

/* ---------------- HTTP 工具 ---------------- */
function json(res, status, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }, extraHeaders));
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let buf = '';
    req.on('data', c => {
      buf += c;
      if (buf.length > 1024 * 1024) { reject(new Error('body too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(buf ? JSON.parse(buf) : {}); }
      catch (e) { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};
function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  rel = rel.replace(/\.\./g, '');
  const file = path.join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404 Not Found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

/* ---------------- 路由 ---------------- */
function handleApi(req, res, url, db) {
  const p = url.pathname;
  const method = req.method;

  // 健康检查
  if (p === '/api/health' && method === 'GET') {
    return json(res, 200, { ok: true, service: 'campus-library', studentId: '2024214383', author: 'tangjianghua', uptime: process.uptime() });
  }

  // 注册
  if (p === '/api/register' && method === 'POST') {
    return readBody(req).then(body => {
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const name = String(body.name || '').trim();
      if (!username || !password || !name) return json(res, 400, { error: '用户名、密码、姓名均不能为空' });
      if (username.length < 3 || password.length < 6) return json(res, 400, { error: '用户名至少3位，密码至少6位' });
      if (db.users.some(u => u.username === username)) return json(res, 409, { error: '用户名已存在' });
      const salt = crypto.randomBytes(8).toString('hex');
      const user = { id: uid('u'), username, name, role: 'reader', salt, passwordHash: hashPassword(password, salt), createdAt: new Date().toISOString() };
      db.users.push(user);
      saveDB(db);
      const token = createSession(user.id);
      json(res, 201, { message: '注册成功', user: publicUser(user) }, { 'Set-Cookie': `sid=${token}; Path=/; HttpOnly; SameSite=Lax` });
    }).catch(e => json(res, 400, { error: e.message }));
  }

  // 登录
  if (p === '/api/login' && method === 'POST') {
    return readBody(req).then(body => {
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const user = db.users.find(u => u.username === username);
      if (!user || !verifyPassword(password, user.salt, user.passwordHash)) return json(res, 401, { error: '用户名或密码错误' });
      const token = createSession(user.id);
      json(res, 200, { message: '登录成功', user: publicUser(user) }, { 'Set-Cookie': `sid=${token}; Path=/; HttpOnly; SameSite=Lax` });
    }).catch(e => json(res, 400, { error: e.message }));
  }

  // 退出
  if (p === '/api/logout' && method === 'POST') {
    const token = parseCookies(req).sid;
    if (token) sessions.delete(token);
    return json(res, 200, { message: '已退出' }, { 'Set-Cookie': 'sid=; Path=/; HttpOnly; Max-Age=0' });
  }

  // 当前用户
  if (p === '/api/me' && method === 'GET') {
    const u = currentUser(req, db);
    return json(res, 200, { user: u ? publicUser(u) : null });
  }

  // 图书列表 / 搜索
  if (p === '/api/books' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const category = (url.searchParams.get('category') || '').trim();
    let books = db.books.slice();
    if (q) books = books.filter(b => (b.title + b.author + b.isbn).toLowerCase().includes(q));
    if (category) books = books.filter(b => b.category === category);
    return json(res, 200, { books, total: books.length });
  }

  // 分类列表
  if (p === '/api/categories' && method === 'GET') {
    const cats = [...new Set(db.books.map(b => b.category))];
    return json(res, 200, { categories: cats });
  }

  // 新增图书（管理员）
  if (p === '/api/books' && method === 'POST') {
    const u = currentUser(req, db);
    if (!u) return json(res, 401, { error: '请先登录' });
    if (u.role !== 'admin') return json(res, 403, { error: '仅管理员可添加图书' });
    return readBody(req).then(body => {
      const title = String(body.title || '').trim();
      const author = String(body.author || '').trim();
      const total = parseInt(body.total, 10);
      if (!title || !author || !(total > 0)) return json(res, 400, { error: '书名、作者必填，数量须为正整数' });
      const book = {
        id: uid('b'), title, author,
        isbn: String(body.isbn || '').trim(),
        category: String(body.category || '未分类').trim(),
        total, available: total, createdAt: new Date().toISOString()
      };
      db.books.push(book);
      saveDB(db);
      json(res, 201, { message: '图书添加成功', book });
    }).catch(e => json(res, 400, { error: e.message }));
  }

  // 删除图书（管理员）
  const bookDelete = p.match(/^\/api\/books\/([^/]+)$/);
  if (bookDelete && method === 'DELETE') {
    const u = currentUser(req, db);
    if (!u) return json(res, 401, { error: '请先登录' });
    if (u.role !== 'admin') return json(res, 403, { error: '仅管理员可删除图书' });
    const id = bookDelete[1];
    const idx = db.books.findIndex(b => b.id === id);
    if (idx < 0) return json(res, 404, { error: '图书不存在' });
    if (db.records.some(r => r.bookId === id && r.status === 'borrowed')) return json(res, 409, { error: '该书尚有未归还记录，不能删除' });
    db.books.splice(idx, 1);
    saveDB(db);
    return json(res, 200, { message: '图书已删除' });
  }

  // 借阅图书
  const borrowMatch = p.match(/^\/api\/books\/([^/]+)\/borrow$/);
  if (borrowMatch && method === 'POST') {
    const u = currentUser(req, db);
    if (!u) return json(res, 401, { error: '请先登录' });
    const book = db.books.find(b => b.id === borrowMatch[1]);
    if (!book) return json(res, 404, { error: '图书不存在' });
    if (book.available <= 0) return json(res, 409, { error: '该书已借完' });
    const existing = db.records.find(r => r.userId === u.id && r.bookId === book.id && r.status === 'borrowed');
    if (existing) return json(res, 409, { error: '您已借阅该书，请勿重复借阅' });
    const due = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    const rec = { id: uid('r'), userId: u.id, userName: u.name, bookId: book.id, bookTitle: book.title, borrowedAt: new Date().toISOString(), dueAt: due, returnedAt: null, status: 'borrowed' };
    db.records.push(rec);
    book.available -= 1;
    saveDB(db);
    return json(res, 201, { message: '借阅成功', record: rec });
  }

  // 归还图书
  const returnMatch = p.match(/^\/api\/books\/([^/]+)\/return$/);
  if (returnMatch && method === 'POST') {
    const u = currentUser(req, db);
    if (!u) return json(res, 401, { error: '请先登录' });
    const book = db.books.find(b => b.id === returnMatch[1]);
    if (!book) return json(res, 404, { error: '图书不存在' });
    const rec = db.records.find(r => r.userId === u.id && r.bookId === book.id && r.status === 'borrowed');
    if (!rec) return json(res, 404, { error: '没有找到您借阅该书的有效记录' });
    rec.status = 'returned';
    rec.returnedAt = new Date().toISOString();
    book.available += 1;
    saveDB(db);
    return json(res, 200, { message: '归还成功', record: rec });
  }

  // 借阅记录（读者看自己的，管理员看全部）
  if (p === '/api/records' && method === 'GET') {
    const u = currentUser(req, db);
    if (!u) return json(res, 401, { error: '请先登录' });
    let records = u.role === 'admin' ? db.records.slice() : db.records.filter(r => r.userId === u.id);
    // 计算逾期状态
    const now = Date.now();
    records = records.map(r => {
      const o = Object.assign({}, r);
      if (o.status === 'borrowed' && new Date(o.dueAt).getTime() < now) o.status = 'overdue';
      return o;
    });
    records.sort((a, b) => new Date(b.borrowedAt) - new Date(a.borrowedAt));
    return json(res, 200, { records, total: records.length });
  }

  // 统计
  if (p === '/api/stats' && method === 'GET') {
    return json(res, 200, {
      users: db.users.length,
      books: db.books.length,
      totalCopies: db.books.reduce((s, b) => s + b.total, 0),
      availableCopies: db.books.reduce((s, b) => s + b.available, 0),
      borrowed: db.records.filter(r => r.status === 'borrowed').length,
      returned: db.records.filter(r => r.status === 'returned').length
    });
  }

  return json(res, 404, { error: 'API 不存在' });
}

function publicUser(u) {
  return { id: u.id, username: u.username, name: u.name, role: u.role, createdAt: u.createdAt };
}

/* ---------------- 启动服务 ---------------- */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) {
    Promise.resolve(handleApi(req, res, url, db)).catch(e => {
      console.error('API error:', e);
      if (!res.headersSent) json(res, 500, { error: '服务器内部错误' });
    });
  } else {
    serveStatic(req, res, url.pathname);
  }
});

const db = loadDB();
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Campus Library running at http://0.0.0.0:${PORT} (student 2024214383 / tangjianghua)`);
});
