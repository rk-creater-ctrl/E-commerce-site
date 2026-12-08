import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Mail,
  Phone,
  MapPin,
  Package,
  LogOut,
  CheckCircle2,
  ArrowRight
} from 'lucide-react';
import { apiRequest, setCustomerSession } from '../api';

export default function UserProfileModal({
  user,
  myOrders = [],
  onClose,
  onProfileUpdated,
  onOrdersLoaded,
  onTrackOrder,
  onLogout
}) {
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [street, setStreet] = useState(user?.savedAddress?.street || '');
  const [landmark, setLandmark] = useState(user?.savedAddress?.landmark || '');
  const [city, setCity] = useState(user?.savedAddress?.city || 'Rewa');
  const [pincode, setPincode] = useState(user?.savedAddress?.pincode || '486001');
  const [ordersList, setOrdersList] = useState(myOrders);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    setOrdersList(myOrders);
  }, [myOrders]);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    setLoadingOrders(true);
    setOrdersError('');
    apiRequest('/api/orders')
      .then((res) => {
        if (!active) return;
        const fresh = Array.isArray(res?.orders) ? res.orders : [];
        setOrdersList(fresh);
        onOrdersLoaded?.(fresh);
      })
      .catch((err) => {
        if (active) setOrdersError(err.message || 'Could not load order history.');
      })
      .finally(() => {
        if (active) setLoadingOrders(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?._id]);

  useEffect(() => {
    setName(user?.name || '');
    setPhone(user?.phone || '');
    setStreet(user?.savedAddress?.street || '');
    setLandmark(user?.savedAddress?.landmark || '');
    setCity(user?.savedAddress?.city || 'Rewa');
    setPincode(user?.savedAddress?.pincode || '486001');
  }, [user]);

  const deliveredOrders = ordersList.filter((o) => o.status === 'Delivered');
  const totalSpent = deliveredOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    setSaving(true);
    try {
      const res = await apiRequest('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          phone,
          savedAddress: { street, landmark, city, pincode }
        })
      });
      setCustomerSession(res.token, res.user);
      onProfileUpdated?.(res.user);
      setSavedMsg('Profile updated!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="auth-modal wide sw-profile-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sw-profile-head">
          <div className="sw-profile-identity">
            {user?.avatar ? (
              <img src={user.avatar} alt={user.name} className="sw-profile-avatar-img" />
            ) : (
              <div className="sw-profile-avatar">
                {(user?.name || user?.email || user?.phone || 'U')[0].toUpperCase()}
              </div>
            )}
            <div>
              <h3>{user?.name || 'Customer'}</h3>
              <p>{user?.email || user?.phone || 'Signed in customer'}</p>
            </div>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close profile">
            <X size={18} />
          </button>
        </div>

        <div className="sw-profile-stats">
          <div className="sw-profile-stat-card">
            <span>Total Orders</span>
            <strong>{ordersList.length}</strong>
          </div>
          <div className="sw-profile-stat-card">
            <span>Total Spent</span>
            <strong>₹{totalSpent.toLocaleString('en-IN')}</strong>
          </div>
          <div className="sw-profile-stat-card">
            <span>Account Status</span>
            <strong style={{ color: '#1BA672', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <CheckCircle2 size={14} /> Verified
            </strong>
          </div>
        </div>

        <form onSubmit={handleSave} className="sw-profile-form">
          <h4>Account &amp; Default Address</h4>
          {error && <div className="sw-error-alert">{error}</div>}
          {savedMsg && <div className="sw-profile-success">{savedMsg}</div>}

          <div className="sw-profile-grid">
            <div className="sw-profile-field">
              <label htmlFor="prof-name"><User size={13} /> Full Name</label>
              <input
                id="prof-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="sw-profile-field">
              <label htmlFor="prof-phone"><Phone size={13} /> Mobile Number</label>
              <input
                id="prof-phone"
                type="tel"
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            {user?.email && (
              <div className="sw-profile-field full">
                <label htmlFor="prof-email"><Mail size={13} /> Email Address</label>
                <input id="prof-email" type="email" value={user.email} disabled />
              </div>
            )}

            <div className="sw-profile-field full">
              <label htmlFor="prof-street"><MapPin size={13} /> Saved Street Address</label>
              <input
                id="prof-street"
                type="text"
                placeholder="House / Flat No., Street, Area"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
              />
            </div>

            <div className="sw-profile-field">
              <label htmlFor="prof-landmark">Landmark</label>
              <input
                id="prof-landmark"
                type="text"
                placeholder="Nearby landmark"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
              />
            </div>

            <div className="sw-profile-field-pair">
              <div className="sw-profile-field">
                <label htmlFor="prof-city">City</label>
                <input
                  id="prof-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
              <div className="sw-profile-field">
                <label htmlFor="prof-pin">Pincode</label>
                <input
                  id="prof-pin"
                  type="text"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="sw-profile-actions">
            <button type="submit" className="sw-btn-orange" disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>

        <div className="sw-profile-orders">
          <h4><Package size={15} /> Order History ({ordersList.length})</h4>
          {ordersError && <div className="sw-error-alert">{ordersError}</div>}
          {loadingOrders && ordersList.length === 0 ? (
            <p className="sw-profile-empty">Loading your order history…</p>
          ) : ordersList.length === 0 ? (
            <p className="sw-profile-empty">You haven&apos;t placed any orders yet.</p>
          ) : (
            <div className="sw-profile-orders-list">
              {ordersList.map((order) => {
                const isAcceptedOrActive = ['Accepted', 'Preparing', 'Out for Delivery'].includes(order.status);
                const itemsPreview = (order.items || [])
                  .map((it) => `${it.quantity}× ${it.name}`)
                  .join(', ');
                return (
                  <div className="sw-profile-order-row" key={order._id || order.orderNumber}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="sw-profile-order-top">
                        <strong>#{order.orderNumber}</strong>
                        <span className={`sw-profile-status-pill ${String(order.status || '').toLowerCase().replace(/\s+/g, '-')}`}>
                          {order.status}
                        </span>
                      </div>
                      {itemsPreview && <div className="sw-profile-items-line">{itemsPreview}</div>}
                      <span className="sw-profile-order-meta">
                        ₹{order.totalAmount} • {order.paymentMethod} ({order.paymentStatus}) •{' '}
                        {new Date(order.createdAt).toLocaleString()}
                      </span>
                      {order.status === 'Pending' && order.deliveryOtp && (
                        <div className="sw-profile-otp-wait">
                          ⏳ Awaiting store acceptance — Delivery OTP unlocks once accepted
                        </div>
                      )}
                      {isAcceptedOrActive && order.deliveryOtp && (
                        <div className="sw-profile-otp-badge">
                          🔐 Delivery OTP: <strong>{order.deliveryOtp}</strong>
                          <small>Share at doorstep handover</small>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="sw-outline-orange sm"
                      onClick={() => {
                        onTrackOrder?.(order);
                        onClose();
                      }}
                    >
                      {['Delivered', 'Cancelled'].includes(order.status) ? 'Receipt' : 'Track'}{' '}
                      <ArrowRight size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="sw-profile-footer">
          <button
            type="button"
            className="sw-profile-logout-btn"
            onClick={() => {
              onLogout?.();
              onClose();
            }}
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
