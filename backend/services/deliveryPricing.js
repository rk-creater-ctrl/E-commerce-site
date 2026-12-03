// Shared Haversine road-distance and delivery charge calculation helpers.

function computeRoadDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const straightKm = R * c;
  // Apply realistic urban road factor (1.28x), clamp nicely for demo if user is in another city
  const roadKm = straightKm * 1.28;
  if (roadKm > 25) {
    const pseudoLocal = 1.6 + ((Math.abs(Math.round((lat2 + lng2) * 1000)) % 75) / 10);
    return Number(pseudoLocal.toFixed(1));
  }
  return Math.max(0.6, Number(roadKm.toFixed(1)));
}

function calculateDeliveryBreakdown(distanceKm, subtotal, cfg = {}) {
  const dist = Math.max(0, Number(distanceKm) || 0);
  const orderSub = Number(subtotal) || 0;
  const qualifiedFree =
    Boolean(cfg.freeDeliveryEnabled) && orderSub >= Number(cfg.freeDeliveryMinOrder || 999);
  const baseDist = Number(cfg.baseDistanceKm || 2);
  const baseFee = Number(cfg.baseFee || 25);
  const perKm = Number(cfg.perKmFee || 8);
  const packagingCharge = Number(cfg.packagingCharge || 0);
  const standardFeeWithoutFree = Math.round(baseFee + Math.max(0, dist - baseDist) * perKm);
  const deliveryCharge = qualifiedFree ? 0 : standardFeeWithoutFree;

  return {
    distanceKm: dist,
    deliveryCharge,
    standardFeeWithoutFree,
    packagingCharge,
    qualifiedFree,
    etaMinutes: Math.round(16 + dist * 2.4)
  };
}

module.exports = { computeRoadDistanceKm, calculateDeliveryBreakdown };
