import React, { useState, useEffect } from 'react';
import {
  Search,
  CheckCircle2,
  Clock,
  ChefHat,
  Truck,
  PackageCheck,
  MapPin,
  PhoneCall,
  ShieldCheck,
  CalendarCheck2,
  XCircle,
  ArrowLeft,
  Cloud,
  Download,
  RotateCcw
} from 'lucide-react';
import { apiRequest } from '../api';

const STEPS = ['Pending', 'Accepted', 'Preparing', 'Out for Delivery', 'Delivered'];

function formatOrderTimestamp(rawValue) {
  const date = rawValue ? new Date(rawValue) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return { dateText: 'Date unavailable', timeText: '' };
  }
  return {
    dateText: date.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }),
    timeText: date.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit'
    })
  };
}

function getStatusTimestamp(order, targetStatus) {
  const entries = Array.isArray(order?.statusHistory) ? order.statusHistory : [];
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (entries[i]?.status === targetStatus && entries[i]?.timestamp) {
      return entries[i].timestamp;
    }
  }
  return order?.updatedAt || order?.createdAt;
}

function hasOrderDetails(order) {
  return Boolean(
    order && (Array.isArray(order.items) || order.createdAt || order.subtotal !== undefined)
  );
}

function ordersDiffer(a, b) {
  if (!a || !b) return a !== b;
  return (
    a.orderNumber !== b.orderNumber ||
    hasOrderDetails(a) !== hasOrderDetails(b) ||
    a.status !== b.status ||
    a.deliveryOtp !== b.deliveryOtp ||
    a.deliveryOtpVerified !== b.deliveryOtpVerified ||
    a.deliveryAgentPhone !== b.deliveryAgentPhone ||
    (a.statusHistory?.length || 0) !== (b.statusHistory?.length || 0)
  );
}

export default function OrderTracker({
  user,
  activeOrder,
  myOrders,
  archiveSummary = null,
  archivedOrders = [],
  loadingArchivedOrders = false,
  onLoadArchivedOrders,
  onDownloadArchiveTxt,
  onReorder,
  onCancelOrder,
  onSelectOrder,
  onRequireAuth,
  onBackToMenu
}) {
  const [lookupInput, setLookupInput] = useState(activeOrder?.orderNumber || myOrders?.[0]?.orderNumber || '');
  const [tracked, setTracked] = useState(activeOrder || myOrders?.[0] || null);
  const [error, setError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const lastPropOrderNumRef = React.useRef(activeOrder?.orderNumber || '');

  useEffect(() => {
    setCancelOpen(false);
    setCancelReason('');
    setCancelError('');
  }, [tracked?.orderNumber, tracked?.status]);

  useEffect(() => {
    const incomingPropNum = activeOrder?.orderNumber || '';
    const propOrderSwitched = incomingPropNum && incomingPropNum !== lastPropOrderNumRef.current;
    if (incomingPropNum) {
      lastPropOrderNumRef.current = incomingPropNum;
    }

    const baseCandidate = activeOrder || myOrders?.[0] || null;
    if (!baseCandidate) return;

    const matchedFromList =
      !hasOrderDetails(baseCandidate) && Array.isArray(myOrders)
        ? myOrders.find(
            (o) =>
              (baseCandidate._id && String(o._id) === String(baseCandidate._id)) ||
              (baseCandidate.orderNumber && o.orderNumber === baseCandidate.orderNumber)
          )
        : null;

    const candidate = matchedFromList
      ? baseCandidate.customerTrackingToken
        ? { ...matchedFromList, customerTrackingToken: baseCandidate.customerTrackingToken }
        : matchedFromList
      : baseCandidate;

    setTracked((current) => {
      if (!current) {
        if (candidate.orderNumber) setLookupInput(candidate.orderNumber);
        return candidate;
      }

      if (propOrderSwitched && current.orderNumber !== candidate.orderNumber) {
        setLookupInput(candidate.orderNumber || '');
        return candidate;
      }

      if (current.orderNumber !== candidate.orderNumber) {
        return current;
      }

      const currentHydrated = hasOrderDetails(current);
      const candidateHydrated = hasOrderDetails(candidate);

      if (currentHydrated && !candidateHydrated) {
        return current;
      }

      const merged = current.customerTrackingToken && !candidate.customerTrackingToken
        ? { ...candidate, customerTrackingToken: current.customerTrackingToken }
        : candidate;

      return ordersDiffer(current, merged) ? merged : current;
    });
  }, [activeOrder, myOrders]);

  useEffect(() => {
    const orderNumber = tracked?.orderNumber;
    const trackingToken = tracked?.customerTrackingToken;
    if (
      !orderNumber ||
      (!trackingToken && !user) ||
      tracked?.status === 'Delivered' ||
      tracked?.status === 'Cancelled'
    ) {
      return undefined;
    }

    let active = true;
    let checking = false;
    const refreshTrackedOrder = async () => {
      if (checking) return;
      checking = true;
      try {
        const res = await apiRequest(
          `/api/orders/track/${encodeURIComponent(orderNumber)}`,
          trackingToken ? { headers: { 'X-Order-Tracking-Token': trackingToken } } : {}
        );
        if (!active || !res?.order) return;
        setError('');
        const hydrated = trackingToken
          ? { ...res.order, customerTrackingToken: trackingToken }
          : res.order;
        setTracked((current) => {
          if (!current || current.orderNumber !== orderNumber) return current;
          if (!ordersDiffer(current, hydrated)) return current;
          return hydrated;
        });
        onSelectOrder?.(hydrated);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        checking = false;
      }
    };

    refreshTrackedOrder();
    const timer = setInterval(refreshTrackedOrder, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [tracked?.orderNumber, tracked?.customerTrackingToken, tracked?.status, user, onSelectOrder]);

  const handleLookup = async (e) => {
    e?.preventDefault();
    if (!lookupInput.trim()) return;
    setError('');
    try {
      const orderNumber = lookupInput.trim();
      const trackingToken =
        tracked?.orderNumber === orderNumber ? tracked.customerTrackingToken : '';
      const res = await apiRequest(`/api/orders/track/${encodeURIComponent(orderNumber)}`, {
        headers: trackingToken ? { 'X-Order-Tracking-Token': trackingToken } : {}
      });
      const order = trackingToken
        ? { ...res.order, customerTrackingToken: trackingToken }
        : res.order;
      setTracked(order);
      onSelectOrder?.(order);
    } catch (err) {
      setError(err.message);
    }
  };

  const isHydrated = hasOrderDetails(tracked);
  const isCompleted = tracked?.status === 'Delivered';
  const isCancelled = tracked?.status === 'Cancelled';
  const canCancelOrder = Boolean(
    isHydrated && tracked && ['Pending', 'Accepted'].includes(tracked.status) && !tracked.isArchived
  );

  const handleConfirmCancel = async () => {
    if (!tracked || !onCancelOrder || cancelling) return;
    setCancelling(true);
    setCancelError('');
    try {
      const updated = await onCancelOrder(tracked, cancelReason.trim());
      if (updated) {
        setTracked(updated);
        onSelectOrder?.(updated);
      }
      setCancelOpen(false);
      setCancelReason('');
    } catch (err) {
      setCancelError(err.message || 'Could not cancel order.');
    } finally {
      setCancelling(false);
    }
  };
  const stepIndex = tracked ? Math.max(0, STEPS.indexOf(tracked.status)) : 0;
  // Rider position along route (12% -> 90%)
  const riderPct = [14, 30, 48, 76, 90][stepIndex] || 14;
  const placedDt = formatOrderTimestamp(tracked?.createdAt);
  const completedDt = formatOrderTimestamp(
    getStatusTimestamp(tracked, isCancelled ? 'Cancelled' : 'Delivered')
  );

  return (
    <div className="sw-tracker-wrap">
      <div className="sw-tracker-top-card">
        <div>
          <h2>
            {isCompleted
              ? 'Order Completed & Receipt'
              : isCancelled
              ? 'Order Details'
              : 'Live Order & Delivery Tracking'}
          </h2>
          <p>
            {isCompleted
              ? `Order #${tracked.orderNumber} was received on ${completedDt.dateText}${completedDt.timeText ? ` at ${completedDt.timeText}` : ''}.`
              : isCancelled
              ? `Summary for cancelled order #${tracked.orderNumber}.`
              : 'Real-time kitchen & GPS delivery route synced directly with Radha Swami Sweets'}
          </p>
        </div>

        <form className="sw-track-search" onSubmit={handleLookup}>
          <Search size={17} />
          <input
            type="text"
            placeholder="Order ID (e.g. ORD-10029)"
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value.toUpperCase())}
          />
          <button type="submit">Track</button>
        </form>
      </div>

      {error && <div className="sw-error-alert">{error}</div>}

      {!user && !tracked && (
        <div className="sw-empty-cart-page" style={{ marginTop: 18 }}>
          <h2>Sign in to track your orders</h2>
          <p>Sign in with your account to view live order updates and delivery partner details.</p>
          <button type="button" className="sw-btn-orange lg" onClick={onRequireAuth}>
            SIGN IN TO VIEW ORDERS
          </button>
        </div>
      )}

      {(myOrders.length > 0 || archivedOrders.length > 0 || (archiveSummary?.orderCount || 0) > 0) && (
        <div className="sw-recent-orders-bar">
          <span>Your Orders:</span>
          {[...myOrders, ...archivedOrders.filter((ao) => !myOrders.some((m) => m.orderNumber === ao.orderNumber))]
            .slice(0, 10)
            .map((o) => (
              <button
                key={o._id || o.orderNumber}
                className={`sw-ord-chip ${tracked?.orderNumber === o.orderNumber ? 'active' : ''}`}
                onClick={() => {
                  setTracked(o);
                  setLookupInput(o.orderNumber);
                  onSelectOrder?.(o);
                }}
              >
                #{o.orderNumber} • {o.status}{o.isArchived ? ' (Archive)' : ''}
              </button>
            ))}
          {(archiveSummary?.orderCount || 0) > 0 && archivedOrders.length === 0 && onLoadArchivedOrders && (
            <button
              type="button"
              className="sw-ord-chip"
              style={{ background: '#fff7ed', borderColor: '#fb923c', color: '#9a3412' }}
              disabled={loadingArchivedOrders}
              onClick={onLoadArchivedOrders}
            >
              <Cloud size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
              {loadingArchivedOrders
                ? 'Loading Archive...'
                : `Load ${archiveSummary.orderCount} Archived`}
            </button>
          )}
          {user && onDownloadArchiveTxt && (myOrders.length > 0 || (archiveSummary?.orderCount || 0) > 0) && (
            <button
              type="button"
              className="sw-ord-chip"
              onClick={onDownloadArchiveTxt}
            >
              <Download size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
              Export .txt
            </button>
          )}
        </div>
      )}

      {tracked && !isHydrated ? (
        <div className="sw-live-map-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 16 }}>Loading Order #{tracked.orderNumber}...</strong>
            <div className="sw-skel-line lg sw-shimmer" />
            <div className="sw-skel-line md sw-shimmer" />
            <div className="sw-skel-line sm sw-shimmer" />
          </div>
        </div>
      ) : tracked && (isCompleted || isCancelled) ? (
        <div className={`sw-completed-card ${isCancelled ? 'cancelled' : ''}`}>
          <div className="sw-completed-hero">
            <div className="sw-completed-hero-left">
              <div className="sw-completed-badge-icon">
                {isCancelled ? <XCircle size={26} /> : <CalendarCheck2 size={26} />}
              </div>
              <div>
                <span className="sw-completed-kicker">
                  {isCancelled ? 'ORDER CANCELLED' : 'ORDER RECEIVED'}
                </span>
                <h3>
                  {isCancelled ? 'Order cancelled on ' : 'Order received on '}
                  {completedDt.dateText}
                  {completedDt.timeText ? ` at ${completedDt.timeText}` : ''}
                </h3>
                <p>
                  Order ID: <strong>#{tracked.orderNumber}</strong> • Placed on {placedDt.dateText}
                  {placedDt.timeText ? ` at ${placedDt.timeText}` : ''}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className={`sw-completed-status-pill ${isCancelled ? 'cancelled' : ''}`}>
                {isCancelled ? 'Cancelled' : 'Delivered'}
              </span>
              {onReorder && (
                <button
                  type="button"
                  className="sw-btn-orange"
                  style={{ padding: '8px 14px', fontSize: 12.5 }}
                  onClick={() => onReorder(tracked)}
                >
                  <RotateCcw size={13} /> Reorder Items
                </button>
              )}
            </div>
          </div>

          <div className="sw-completed-grid">
            <div className="sw-completed-section">
              <h4>Order #{tracked.orderNumber} Summary</h4>
              {tracked.items?.map((it, i) => (
                <div className="sw-track-item" key={i}>
                  <span>{it.quantity} × {it.name} ({it.variantLabel || it.variant})</span>
                  <strong>₹{it.lineTotal}</strong>
                </div>
              ))}

              <div className="sw-track-totals">
                <div><span>Item Subtotal</span><span>₹{tracked.subtotal}</span></div>
                {tracked.discountAmount > 0 && (
                  <div style={{ color: '#1BA672' }}>
                    <span>Coupon ({tracked.couponCode})</span>
                    <span>− ₹{tracked.discountAmount}</span>
                  </div>
                )}
                <div><span>Delivery Fee ({tracked.distanceKm} km)</span><span>₹{tracked.deliveryCharge}</span></div>
                {tracked.packagingCharge > 0 && (
                  <div><span>Packaging Charge</span><span>₹{tracked.packagingCharge}</span></div>
                )}
                <div className="grand">
                  <strong>Total ({tracked.paymentMethod} • {tracked.paymentStatus})</strong>
                  <strong>₹{tracked.totalAmount}</strong>
                </div>
                {tracked.paymentId && (
                  <small className="gateway-ref">
                    <ShieldCheck size={13} /> Gateway Transaction ID: {tracked.paymentId}
                  </small>
                )}
              </div>
            </div>

            <div className="sw-completed-section">
              <h4>Order Information</h4>
              <div className="sw-completed-meta-list">
                <div>
                  <span>Order ID</span>
                  <strong>#{tracked.orderNumber}</strong>
                </div>
                <div>
                  <span>{isCancelled ? 'Cancelled Date & Time' : 'Received Date & Time'}</span>
                  <strong>
                    {completedDt.dateText}
                    {completedDt.timeText ? ` • ${completedDt.timeText}` : ''}
                  </strong>
                </div>
                <div>
                  <span>Order Placed</span>
                  <strong>
                    {placedDt.dateText}
                    {placedDt.timeText ? ` • ${placedDt.timeText}` : ''}
                  </strong>
                </div>
                <div>
                  <span>Payment</span>
                  <strong>{tracked.paymentMethod} ({tracked.paymentStatus})</strong>
                </div>
                <div>
                  <span>{isCancelled ? 'Delivery Address' : 'Delivered Address'}</span>
                  <strong>
                    [{tracked.deliveryAddress?.label || 'Home'}]{' '}
                    {tracked.deliveryAddress?.street}, {tracked.deliveryAddress?.city} -{' '}
                    {tracked.deliveryAddress?.pincode}
                  </strong>
                </div>
                {tracked.cookingInstructions && (
                  <div>
                    <span>Order Note</span>
                    <strong>{tracked.cookingInstructions}</strong>
                  </div>
                )}
              </div>

              {onBackToMenu && (
                <button
                  type="button"
                  className="sw-btn-orange sw-completed-menu-btn"
                  onClick={onBackToMenu}
                >
                  <ArrowLeft size={16} /> Order Again from Menu
                </button>
              )}
            </div>
          </div>
        </div>
      ) : tracked && (
        <div className="sw-live-map-card">
          {/* SWIGGY LIVE ROUTE MAP CANVAS */}
          <div className="sw-live-map-banner">
            <svg viewBox="0 0 800 220" className="live-route-svg">
              <rect width="800" height="220" fill="#FFF7ED" />
              {/* City blocks */}
              <rect x="40" y="25" width="160" height="65" rx="10" fill="#FFEDD5" />
              <rect x="260" y="130" width="210" height="65" rx="10" fill="#FFEDD5" />
              <rect x="540" y="30" width="190" height="60" rx="10" fill="#FFEDD5" />

              {/* Road base */}
              <path
                d="M 95 145 C 260 65, 510 175, 705 95"
                stroke="#FED7AA"
                strokeWidth="12"
                fill="none"
                strokeLinecap="round"
              />
              {/* Active Orange Route */}
              <path
                d="M 95 145 C 260 65, 510 175, 705 95"
                stroke="#FF5200"
                strokeWidth="4.5"
                strokeDasharray="8 6"
                fill="none"
                className={!isCompleted && !isCancelled ? 'sw-route-dash-flow' : ''}
              />
            </svg>

            {/* Shop Origin Pin */}
            <div className="route-pin shop" style={{ left: '11%', top: '60%' }}>
              <span>🏪 Radha Swami Sweets</span>
            </div>

            {/* Live Moving Delivery Partner Scooter */}
            <div
              className={`route-rider-marker ${tracked.status === 'Out for Delivery' ? 'is-riding' : ''}`}
              style={{
                left: `${riderPct}%`,
                top: stepIndex === 2 ? '54%' : stepIndex === 3 ? '58%' : '48%'
              }}
            >
              <div className="rider-scooter">🛵</div>
              <span>
                {tracked.status === 'Delivered'
                  ? 'Delivered ✓'
                  : tracked.status === 'Out for Delivery'
                  ? 'On the way!'
                  : tracked.status}
              </span>
            </div>

            {/* Customer Destination Pin */}
            <div className="route-pin dest" style={{ left: '86%', top: '40%' }}>
              <span>🏠 {tracked.deliveryAddress?.label || 'Home'} ({tracked.distanceKm} km)</span>
            </div>

            <div className="map-eta-overlay">
              <Clock size={16} />
              <strong>
                {tracked.status === 'Delivered'
                  ? 'Delivered on time!'
                  : `Arriving in ~${tracked.estimatedMinutes || 20} mins`}
              </strong>
            </div>
          </div>

          {/* ORDER STATUS STEPPER */}
          <div className="sw-status-stepper">
            {STEPS.map((st, idx) => {
              const active = idx <= stepIndex;
              const isCurrent = idx === stepIndex && tracked.status !== 'Delivered';
              const Icon =
                idx === 0
                  ? Clock
                  : idx === 1
                  ? CheckCircle2
                  : idx === 2
                  ? ChefHat
                  : idx === 3
                  ? Truck
                  : PackageCheck;
              return (
                <div className={`sw-step-item ${active ? 'done' : ''} ${isCurrent ? 'current' : ''}`} key={st}>
                  <div className="sw-step-dot"><Icon size={17} /></div>
                  <span>{st === 'Pending' ? 'Order Placed' : st}</span>
                </div>
              );
            })}
          </div>

          {/* RIDER + DETAILS */}
          <div className="sw-track-details-grid">
            <div className="sw-track-box">
              <div className="sw-rider-card">
                <div className="rider-av">🛵</div>
                <div style={{ flex: 1 }}>
                  <strong>Delivery partner</strong>
                  <span>
                    {tracked.deliveryAgentPhone || 'Contact number shared when assigned by the store'}
                  </span>
                </div>
                {tracked.deliveryAgentPhone ? (
                  <a
                    className="call-pill call-agent-link"
                    href={`tel:${tracked.deliveryAgentPhone.replace(/[^\d+]/g, '')}`}
                    aria-label={`Call delivery partner at ${tracked.deliveryAgentPhone}`}
                  >
                    <PhoneCall size={14} /> Call
                  </a>
                ) : (
                  <span className="call-pill call-agent-pending">Number pending</span>
                )}
              </div>

              {tracked.status === 'Pending' && (
                <div className="sw-delivery-otp-card pending">
                  <div>
                    <span className="sw-otp-kicker">
                      <Clock size={14} /> AWAITING STORE ACCEPTANCE
                    </span>
                    <p>
                      Your 4-digit Delivery OTP will appear right here as soon as Radha Swami Sweets accepts your order.
                    </p>
                  </div>
                </div>
              )}

              {tracked.deliveryOtp && tracked.status !== 'Pending' && tracked.status !== 'Cancelled' && (
                <div className={`sw-delivery-otp-card ${tracked.status === 'Delivered' ? 'verified' : ''}`}>
                  <div>
                    <span className="sw-otp-kicker">
                      <ShieldCheck size={14} />
                      {tracked.status === 'Delivered'
                        ? 'DELIVERY OTP VERIFIED'
                        : 'DELIVERY OTP (SHARE AT DOORSTEP)'}
                    </span>
                    <p>
                      {tracked.status === 'Delivered'
                        ? 'Handover confirmed with your delivery OTP.'
                        : 'Share this 4-digit OTP with your delivery partner when your order arrives.'}
                    </p>
                  </div>
                  <div className="sw-otp-digits" aria-label={`Delivery OTP ${tracked.deliveryOtp}`}>
                    {String(tracked.deliveryOtp).split('').map((digit, idx) => (
                      <span key={idx}>{digit}</span>
                    ))}
                  </div>
                </div>
              )}

              <h4 style={{ margin: '16px 0 8px' }}>Order #{tracked.orderNumber} Summary</h4>
              {(tracked.items || []).map((it, i) => (
                <div className="sw-track-item" key={i}>
                  <span>{it.quantity} × {it.name} ({it.variantLabel || it.variant})</span>
                  <strong>₹{it.lineTotal}</strong>
                </div>
              ))}

              <div className="sw-track-totals">
                <div><span>Item Subtotal</span><span>₹{tracked.subtotal ?? 0}</span></div>
                {Number(tracked.discountAmount || 0) > 0 && (
                  <div style={{ color: '#1BA672' }}>
                    <span>Coupon ({tracked.couponCode})</span>
                    <span>− ₹{tracked.discountAmount}</span>
                  </div>
                )}
                <div><span>Delivery Fee ({tracked.distanceKm ?? '—'} km)</span><span>₹{tracked.deliveryCharge ?? 0}</span></div>
                {Number(tracked.packagingCharge || 0) > 0 && (
                  <div><span>Packaging Charge</span><span>₹{tracked.packagingCharge}</span></div>
                )}
                <div className="grand">
                  <strong>Total ({tracked.paymentMethod || 'Online'} • {tracked.paymentStatus || 'Pending'})</strong>
                  <strong>₹{tracked.totalAmount ?? 0}</strong>
                </div>
                {tracked.paymentId && (
                  <small className="gateway-ref">
                    <ShieldCheck size={13} /> Gateway Transaction ID: {tracked.paymentId}
                  </small>
                )}
              </div>
            </div>

            <div className="sw-track-box">
              <h4>Delivering To [{tracked.deliveryAddress?.label || 'Home'}]</h4>
              <p className="dest-addr-line">
                <MapPin size={15} color="#FF5200" />
                <span>
                  {[tracked.deliveryAddress?.street, tracked.deliveryAddress?.city]
                    .filter(Boolean)
                    .join(', ') || 'Address updating...'}
                  {tracked.deliveryAddress?.pincode ? ` - ${tracked.deliveryAddress.pincode}` : ''}
                </span>
              </p>

              <h4 style={{ margin: '18px 0 10px' }}>Live Status Timeline</h4>
              <div className="sw-timeline">
                {(tracked.statusHistory || []).slice().reverse().map((h, i) => (
                  <div className="sw-tl-row" key={i}>
                    <span className="tl-pip" />
                    <div>
                      <strong>{h.status}</strong>
                      <p>{h.note}</p>
                      <small>{new Date(h.timestamp).toLocaleTimeString()}</small>
                    </div>
                  </div>
                ))}
              </div>

              {canCancelOrder && onCancelOrder ? (
                <div className="sw-cancel-order-box">
                  {!cancelOpen ? (
                    <div className="sw-cancel-trigger-row">
                      <div>
                        <strong>Need to cancel this order?</strong>
                        <span>
                          Available before preparation starts
                          {tracked.paymentMethod !== 'Cash on Delivery' && tracked.paymentStatus === 'Paid'
                            ? ' • Instant refund initiation'
                            : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="sw-cancel-trigger-btn"
                        onClick={() => {
                          setCancelError('');
                          setCancelOpen(true);
                        }}
                      >
                        <XCircle size={15} /> Cancel Order
                      </button>
                    </div>
                  ) : (
                    <div className="sw-cancel-confirm-panel">
                      <div className="sw-cancel-panel-head">
                        <strong>Cancel Order #{tracked.orderNumber}?</strong>
                        <span>Select or enter a short reason below</span>
                      </div>
                      <div className="sw-cancel-reason-chips">
                        {[
                          'Ordered by mistake',
                          'Wrong delivery address',
                          'Want to change items',
                          'Delivery taking too long'
                        ].map((preset) => (
                          <button
                            type="button"
                            key={preset}
                            className={`sw-cancel-reason-chip ${cancelReason === preset ? 'active' : ''}`}
                            onClick={() => setCancelReason(preset)}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        className="sw-cancel-reason-input"
                        placeholder="Optional cancellation reason..."
                        maxLength={200}
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                      />
                      {cancelError && <div className="sw-cancel-error">{cancelError}</div>}
                      <div className="sw-cancel-confirm-actions">
                        <button
                          type="button"
                          className="sw-cancel-keep-btn"
                          disabled={cancelling}
                          onClick={() => {
                            setCancelOpen(false);
                            setCancelError('');
                          }}
                        >
                          Keep Order
                        </button>
                        <button
                          type="button"
                          className="sw-cancel-submit-btn"
                          disabled={cancelling}
                          onClick={handleConfirmCancel}
                        >
                          {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                ['Preparing', 'Out for Delivery'].includes(tracked.status) && (
                  <div className="sw-cancel-locked-note">
                    Order is already <strong>{tracked.status.toLowerCase()}</strong>, so online cancellation is closed. For urgent concerns, call{' '}
                    <a href="tel:+919755310549">+91 9755310549</a> or{' '}
                    <a href="tel:+919630093056">+91 9630093056</a>.
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
