const mongoose = require('mongoose');

const chatDataSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'default' },
    cancellations: { type: [mongoose.Schema.Types.Mixed], default: [] },
    enquiries: { type: [mongoose.Schema.Types.Mixed], default: [] }
  },
  { timestamps: true }
);

module.exports = mongoose.model('ChatData', chatDataSchema);
