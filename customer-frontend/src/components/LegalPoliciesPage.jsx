import React, { useRef } from 'react';
import { ShieldCheck, FileText, RotateCcw, Truck, ArrowLeft } from 'lucide-react';
import { useGlidingIndicator } from './MotionPrimitives';

const TABS = [
  { id: 'privacy', label: 'Privacy Policy', icon: ShieldCheck },
  { id: 'terms', label: 'Terms & Conditions', icon: FileText },
  { id: 'refund', label: 'Refund & Cancellation', icon: RotateCcw },
  { id: 'shipping', label: 'Shipping & Delivery', icon: Truck },
];

export default function LegalPoliciesPage({
  activeSection = 'privacy',
  onSelectSection,
  storeInfo,
  onBackToMenu,
}) {
  const tabsRef = useRef(null);
  const gliderStyle = useGlidingIndicator(tabsRef, '.sw-legal-tab.active', [activeSection]);
  const shopName = storeInfo?.shopName || 'Radha Swami Sweets';
  const address =
    storeInfo?.shopAddress ||
    'Shop No. 10–11, Tansen Complex, Sirmour Chowk, Rewa, Madhya Pradesh 486001, India';
  const phones = (storeInfo?.contactPhones || ['9755310549', '9630093056']).join(' / ');
  const instagram = storeInfo?.instagramHandle || '@radhaswamisweetsrewa';

  return (
    <section className="sw-legal-page" aria-label="Store policies and terms">
      <div className="sw-legal-header">
        <button type="button" className="sw-back-link" onClick={onBackToMenu}>
          <ArrowLeft size={16} /> Back to Menu
        </button>
        <h1>{shopName} — Store Policies</h1>
        <p>
          Official customer policies for online orders, payments, cancellations, and local delivery in Rewa.
        </p>
      </div>

      <div className="sw-legal-tabs sw-gliding-tabs" ref={tabsRef} role="tablist">
        <span className="sw-legal-glider" style={gliderStyle} aria-hidden="true" />
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`sw-legal-tab ${active ? 'active' : ''}`}
              onClick={() => onSelectSection?.(tab.id)}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <article className="sw-legal-card">
        {activeSection === 'privacy' && (
          <div className="sw-legal-body">
            <h2>Privacy Policy</h2>
            <p className="sw-legal-meta">Effective Date: December 2026 • {shopName}, Rewa</p>
            <h3>1. Information We Collect</h3>
            <p>
              When you sign in, place an order, or save a delivery address with {shopName}, we collect only the information needed to fulfil your order cleanly: your name, phone number, optional email address, delivery street address/landmark, and order history.
            </p>
            <h3>2. How Payments Are Handled</h3>
            <p>
              Online payments (UPI, Cards, Netbanking) are processed directly through <strong>Razorpay</strong> secure payment gateway. {shopName} never collects or stores your debit/credit card numbers, CVV, UPI PINs, or netbanking credentials on our servers.
            </p>
            <h3>3. Order History &amp; Storage</h3>
            <p>
              Active orders are stored securely to provide live kitchen status updates and 4-digit doorstep delivery OTP verification. Older completed order receipts may be archived into encrypted cloud backups so you can continue viewing or downloading your order history anytime.
            </p>
            <h3>4. Data Sharing</h3>
            <p>
              We do not sell or rent customer phone numbers or addresses to third-party marketers. Your contact number and delivery pin are shared strictly with our assigned local delivery rider and WhatsApp order update flow (when opted in) to complete delivery.
            </p>
            <h3>5. Contact &amp; Data Requests</h3>
            <p>
              To update or remove your saved profile details, contact us at <strong>{phones}</strong> or visit <strong>{address}</strong>.
            </p>
          </div>
        )}

        {activeSection === 'terms' && (
          <div className="sw-legal-body">
            <h2>Terms &amp; Conditions</h2>
            <p className="sw-legal-meta">Governing Online Orders &amp; Storefront Usage • {shopName}</p>
            <h3>1. Store Operations</h3>
            <p>
              All products listed on this website — including Sweets, Cakes, Dry Fruits, Gift Hampers, Namkeen, Cookies, Breads, Rusks, Kulfi, and Ice Cream — are 100% pure vegetarian and freshly prepared at {shopName}, {address}.
            </p>
            <h3>2. Pricing &amp; Availability</h3>
            <p>
              Menu prices are listed in Indian Rupees (INR). Seasonal festival hampers, eggless cakes, and specialty sweets are subject to daily fresh batch availability. Store management reserves the right to pause online ordering temporarily during peak festival rushes.
            </p>
            <h3>3. Order Acceptance &amp; Delivery OTP</h3>
            <p>
              Once an order is accepted by the store, a unique 4-digit Delivery OTP is unlocked in your account. Customers must share this OTP with the delivery partner upon receiving their order to confirm safe handover.
            </p>
            <h3>4. Promotions &amp; Coupons</h3>
            <p>
              Promo coupons are subject to minimum order thresholds, validity dates, and one coupon per order unless otherwise specified.
            </p>
          </div>
        )}

        {activeSection === 'refund' && (
          <div className="sw-legal-body">
            <h2>Refund &amp; Cancellation Policy</h2>
            <p className="sw-legal-meta">Fresh Food &amp; Online Payment Protection • {shopName}</p>
            <h3>1. Order Cancellation Window</h3>
            <p>
              Orders may be cancelled directly from <strong>Track Order</strong>, <strong>My Account → Order History</strong>, our in-site <strong>Support Chat</strong>, or by calling <strong>{phones}</strong> while the order is still in <strong>Pending</strong> or early <strong>Accepted</strong> status (before preparation or dispatch begins). Once food is prepared or out for delivery, cancellations cannot be accepted as sweets, snacks, and cakes are perishable fresh items.
            </p>
            <h3>2. Damaged, Incorrect, or Quality Concerns</h3>
            <p>
              If any item arrives damaged, spilled, or incorrect, please contact us within <strong>2 hours of delivery</strong> on <strong>{phones}</strong> with your Order ID (`ORD-...`) and a photo of the package. Our team will promptly arrange a fresh replacement or issue a refund.
            </p>
            <h3>3. Online Payment Refund Timeline</h3>
            <p>
              For eligible cancellations or failed/duplicate online transactions verified on Razorpay, refunds are initiated back to your original payment method (UPI / Card / Bank Account) within <strong>24 hours</strong> and typically credit within <strong>5–7 business days</strong> depending on your bank.
            </p>
          </div>
        )}

        {activeSection === 'shipping' && (
          <div className="sw-legal-body">
            <h2>Shipping &amp; Local Delivery Policy</h2>
            <p className="sw-legal-meta">Rewa Express Dispatch • {shopName}</p>
            <h3>1. Serviceable Delivery Area</h3>
            <p>
              We currently deliver across Rewa city and surrounding localities within the configured store radius from <strong>{address}</strong>. Distance and delivery charges are calculated transparently at checkout using your saved pin or GPS address.
            </p>
            <h3>2. Delivery Timings</h3>
            <p>
              Standard local express delivery takes approximately <strong>20–35 minutes</strong> depending on order size, custom cake preparation, traffic, and weather conditions. Store hours are <strong>8:00 AM – 12:00 AM daily</strong>.
            </p>
            <h3>3. Perishable Cold-Chain &amp; Care</h3>
            <p>
              Kulfi, Ice Cream, and fresh cream cakes are packed with cold/insulation care for local Rewa delivery only. Orders are not shipped outside the local delivery zone via third-party courier unless explicitly confirmed for dry gift hampers on direct phone enquiry ({phones} / Instagram {instagram}).
            </p>
          </div>
        )}
      </article>
    </section>
  );
}
