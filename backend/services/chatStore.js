// JSON-file store for cancellation requests and enquiries, with MongoDB sync for serverless deployments.
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const ChatData = require('../models/ChatData');

const FILE = () =>
  process.env.CHAT_DATA_FILE ||
  (process.env.VERCEL
    ? path.join(os.tmpdir(), 'radha-swami-chat.json')
    : path.join(__dirname, '..', 'data', 'chat.json'));

let mongoCache = null;

function isMongoReady() {
  return !process.env.CHAT_DATA_FILE && mongoose.connection.readyState === 1;
}

async function syncFromMongo() {
  if (!isMongoReady()) return;
  let doc = await ChatData.findById('default').lean();
  if (!doc) {
    doc = await ChatData.create({ _id: 'default', cancellations: [], enquiries: [] });
    doc = doc.toObject();
  }
  mongoCache = {
    cancellations: Array.isArray(doc.cancellations) ? doc.cancellations : [],
    enquiries: Array.isArray(doc.enquiries) ? doc.enquiries : []
  };
}

async function flushToMongo() {
  if (!isMongoReady() || !mongoCache) return;
  await ChatData.findByIdAndUpdate(
    'default',
    {
      $set: {
        cancellations: mongoCache.cancellations,
        enquiries: mongoCache.enquiries
      }
    },
    { upsert: true }
  );
}

function load() {
  if (isMongoReady() && mongoCache) {
    return mongoCache;
  }

  let contents;
  try {
    contents = fs.readFileSync(FILE(), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return { cancellations: [], enquiries: [] };
    throw err;
  }

  let data;
  try {
    data = JSON.parse(contents);
  } catch (err) {
    throw new Error(`Could not parse chat data file: ${err.message}`);
  }
  if (!data || !Array.isArray(data.cancellations) || !Array.isArray(data.enquiries)) {
    throw new Error('Chat data file must contain cancellation and enquiry arrays.');
  }
  return data;
}

function save(data) {
  if (isMongoReady()) {
    mongoCache = data;
    flushToMongo().catch((err) => console.warn('Chat Mongo flush warning:', err.message));
    return;
  }
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(data, null, 2));
}

const newId = (prefix) => `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

function addCancellation(fields) {
  const data = load();
  const item = { id: newId('CR'), status: 'pending', createdAt: new Date().toISOString(), ...fields };
  data.cancellations.unshift(item);
  save(data);
  return item;
}

function latestCancellation(orderNumber) {
  return load().cancellations.find((c) => c.orderNumber === orderNumber) || null;
}

function listCancellations(status) {
  const all = load().cancellations;
  return status ? all.filter((c) => c.status === status) : all;
}

function getCancellation(id) {
  return load().cancellations.find((c) => c.id === id) || null;
}

function updateCancellation(id, patch) {
  const data = load();
  const item = data.cancellations.find((c) => c.id === id);
  if (!item) return null;
  Object.assign(item, patch, { updatedAt: new Date().toISOString() });
  save(data);
  return item;
}

function addEnquiry(fields) {
  const data = load();
  const item = { id: newId('EQ'), status: 'open', createdAt: new Date().toISOString(), ...fields };
  data.enquiries.unshift(item);
  save(data);
  return item;
}

function listEnquiries(status) {
  const all = load().enquiries;
  return status ? all.filter((e) => e.status === status) : all;
}

function updateEnquiry(id, patch) {
  const data = load();
  const item = data.enquiries.find((e) => e.id === id);
  if (!item) return null;
  Object.assign(item, patch, { updatedAt: new Date().toISOString() });
  save(data);
  return item;
}

module.exports = {
  syncFromMongo,
  flushToMongo,
  addCancellation,
  latestCancellation,
  listCancellations,
  getCancellation,
  updateCancellation,
  addEnquiry,
  listEnquiries,
  updateEnquiry
};
