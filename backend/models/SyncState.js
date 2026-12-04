const mongoose = require('mongoose');

const syncStateSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'global' },
    version: { type: Number, default: 1 },
    lastEvent: {
      event: { type: String, default: 'init' },
      version: { type: Number, default: 1 },
      timestamp: { type: Number, default: Date.now }
    },
    events: { type: [mongoose.Schema.Types.Mixed], default: [] }
  },
  { timestamps: true }
);

module.exports = mongoose.model('SyncState', syncStateSchema);
