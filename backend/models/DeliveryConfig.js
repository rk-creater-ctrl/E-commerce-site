const mongoose = require('mongoose');

const deliveryConfigSchema = new mongoose.Schema(
  {
    shopName: { type: String, default: 'Radha Swami Sweets' },
    shopTagline: { type: String, default: 'Making Moments' },
    shopCategory: { type: String, default: 'Bakery | Restaurant | Dairy | Snacks' },
    shopAddress: {
      type: String,
      default: 'Shop No. 10–11, Tansen Complex, Sirmour Chowk, Rewa, Madhya Pradesh, India'
    },
    contactPhones: { type: [String], default: ['9755310549', '9630093056'] },
    instagramHandle: { type: String, default: '@radhaswamisweetsrewa' },
    instagramUrl: { type: String, default: 'https://www.instagram.com/radhaswamisweetsrewa/' },
    shopLat: { type: Number, default: 24.5315 },
    shopLng: { type: Number, default: 81.2942 },
    isStoreOpen: { type: Boolean, default: true },
    cashOnDeliveryEnabled: { type: Boolean, default: true },
    baseDistanceKm: { type: Number, default: 2 },
    baseFee: { type: Number, default: 25 },
    perKmFee: { type: Number, default: 8 },
    packagingCharge: { type: Number, default: 5 },
    freeDeliveryEnabled: { type: Boolean, default: true },
    freeDeliveryMinOrder: { type: Number, default: 999 },
    maxDeliveryDistanceKm: { type: Number, default: 25 },
    brandV3Migrated: { type: Boolean, default: false },
    adminPasswordHash: { type: String, default: '' },
    adminPasswordSalt: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('DeliveryConfig', deliveryConfigSchema);
