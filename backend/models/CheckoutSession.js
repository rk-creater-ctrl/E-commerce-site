const mongoose = require('mongoose');

const checkoutSessionSchema = new mongoose.Schema(
  {
    gatewayOrderId: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['created', 'verified', 'processing', 'consumed'],
      default: 'created'
    },
    amountPaise: { type: Number, required: true },
    order: { type: mongoose.Schema.Types.Mixed, required: true },
    paymentId: { type: String, default: '' },
    paymentMethod: { type: String, default: '' },
    createdOrder: { type: mongoose.Schema.Types.Mixed, default: null },
    createdAt: { type: Date, default: Date.now, expires: 900 }
  },
  { timestamps: false }
);

module.exports = mongoose.model('CheckoutSession', checkoutSessionSchema);
