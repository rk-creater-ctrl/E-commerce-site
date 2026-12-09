import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  HeartHandshake,
  Info,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed
} from 'lucide-react';

const CRAFT_PILLARS = [
  {
    category: 'Sweets',
    badge: 'Heritage Mithai',
    title: 'Pure Ghee Sweets & Mithai',
    desc: 'Slow-cooked Kaju Katli, Motichoor Ladoo, Kesar Peda, and warm Gulab Jamun crafted fresh every morning.',
    img: '/uploads/images/kaju-katli.jpg'
  },
  {
    category: 'Cakes',
    badge: '100% Eggless Bakery',
    title: 'Eggless Cakes, Breads, Cookies & Rusks',
    desc: 'Velvety celebration cakes, oven-fresh daily loaves, crisp tea rusks, and melt-in-the-mouth bakery cookies.',
    img: '/uploads/images/cakes.jpg'
  },
  {
    category: 'Kulfi',
    badge: 'Farm Fresh Dairy',
    title: 'Rich Dairy, Matka Kulfi & Ice Cream',
    desc: 'Slow-churned creamy Matka Kulfi, kesar malai flavours, and small-batch ice creams made from pure whole milk.',
    img: '/uploads/images/kulfi.jpg'
  },
  {
    category: 'Gift Hampers',
    badge: 'Snacks & Gifting',
    title: 'Hot Snacks, Crispy Namkeen & Gift Hampers',
    desc: 'Piping hot Punjabi Samosa, festive dry-fruit assortments, Bikaneri Bhujia, and curated gift boxes for every occasion.',
    img: '/uploads/images/festive-gift-box.jpg'
  }
];

const PROMISES = [
  {
    icon: Award,
    title: 'Pure A2 Ghee & Finest Nuts',
    desc: 'Selected Goan cashews, Kashmiri saffron, pistachios, and pure desi cow ghee with zero artificial shortcuts.'
  },
  {
    icon: Clock,
    title: 'Freshly Prepared Daily Batches',
    desc: 'From morning breakfast snacks to evening mithai trays, every item is packed hygienic and fresh to order.'
  },
  {
    icon: HeartHandshake,
    title: 'Order 1 Piece or Bulk Hampers',
    desc: 'Craving a single warm gulab jamun or ordering 1 kg festive hampers? Pick exact portions in seconds.'
  },
  {
    icon: ShieldCheck,
    title: 'Verified Handover & Support',
    desc: 'Live order stages, 4-digit OTP delivery confirmation, seamless Razorpay/COD, and direct store phone support.'
  }
];

export default function AboutUsPage({
  storeInfo,
  onExploreMenu,
  onSelectCategory,
  onOpenHelp,
  onOpenAddress
}) {
  const shopName = storeInfo?.shopName || 'Radha Swami Sweets';
  const tagline = storeInfo?.shopTagline || 'Making Moments';
  const categoryLine = storeInfo?.shopCategory || 'Bakery | Restaurant | Dairy | Snacks';
  const address =
    storeInfo?.shopAddress ||
    'Shop No. 10–11, Tansen Complex, Sirmour Chowk, Rewa, Madhya Pradesh, India';
  const phones =
    Array.isArray(storeInfo?.contactPhones) && storeInfo.contactPhones.length
      ? storeInfo.contactPhones
      : ['9755310549', '9630093056'];
  const instagramHandle = storeInfo?.instagramHandle || '@radhaswamisweetsrewa';
  const instagramUrl =
    storeInfo?.instagramUrl || 'https://www.instagram.com/radhaswamisweetsrewa/';

  return (
    <div className="sw-about-page">
      <div className="sw-about-top-nav">
        <button type="button" className="sw-back-link" onClick={onExploreMenu}>
          <ArrowLeft size={16} /> Back to Fresh Menu
        </button>
      </div>

      {/* HERO SHOWCASE */}
      <section className="sw-about-hero" aria-labelledby="about-hero-heading">
        <div className="sw-about-hero-copy">
          <div className="sw-about-crest-row">
            <img className="sw-about-crest-logo" src="/radha-swami-logo.jpg" alt={shopName} />
            <div>
              <span className="sw-about-kicker">{categoryLine.toUpperCase()}</span>
              <strong className="sw-about-brand-line">
                {shopName} • <em>{tagline}</em>
              </strong>
            </div>
          </div>

          <h1 id="about-hero-heading">
            Crafted with purity for Rewa&apos;s finest <span>celebrations.</span>
          </h1>
          <p>
            Welcome to <strong>{shopName}</strong> — where time-honoured Halwai recipes meet
            modern bakery craftsmanship, pure farm dairy, and piping-hot snacks under one warm roof
            at <strong>Tansen Complex, Sirmour Chowk, Rewa</strong>.
          </p>

          <div className="sw-about-hero-actions">
            <button type="button" className="sw-btn-orange lg" onClick={onExploreMenu}>
              Explore Fresh Menu <ArrowRight size={17} />
            </button>
            <button type="button" className="sw-about-glass-btn" onClick={onOpenAddress}>
              <MapPin size={16} /> Check 20-Min Delivery
            </button>
          </div>
        </div>

        <div className="sw-about-mosaic" aria-hidden="true">
          <figure className="sw-about-tile tall">
            <img src="/uploads/images/kaju-katli.jpg" alt="" />
            <figcaption>Royal Silver Kaju Katli</figcaption>
          </figure>
          <figure className="sw-about-tile">
            <img src="/uploads/images/cakes.jpg" alt="" />
            <figcaption>100% Eggless Cakes</figcaption>
          </figure>
          <figure className="sw-about-tile">
            <img src="/uploads/images/punjabi-samosa.jpg" alt="" />
            <figcaption>Hot Punjabi Samosa</figcaption>
          </figure>
        </div>
      </section>

      {/* STATS HIGHLIGHTS */}
      <section className="sw-about-stats" aria-label="Store highlights">
        <div className="sw-about-stat-card">
          <strong>100% Pure Veg</strong>
          <span>Hygienic Kitchen &amp; Zero Preservatives</span>
        </div>
        <div className="sw-about-stat-card">
          <strong>10 Specialty Lines</strong>
          <span>Sweets, Bakery, Dry Fruits, Dairy &amp; Snacks</span>
        </div>
        <div className="sw-about-stat-card">
          <strong>1 Pc – 1 Kg</strong>
          <span>Single Tastings to Festive Gift Boxes</span>
        </div>
        <div className="sw-about-stat-card">
          <strong>20 Min Dispatch</strong>
          <span>OTP-Protected Doorstep Delivery in Rewa</span>
        </div>
      </section>

      {/* OUR STORY & MAKING MOMENTS */}
      <section className="sw-about-story-card">
        <div className="sw-about-story-left">
          <span className="sw-about-sec-badge">
            <Sparkles size={13} /> OUR PHILOSOPHY
          </span>
          <h2>Why we believe in &ldquo;{tagline}&rdquo;</h2>
          <p>
            Every festival, family dinner, birthday cake cutting, or quiet evening cup of chai turns
            special with food made honestly. At <strong>{shopName}</strong>, our kitchen starts
            early every morning roasting pure besan in desi cow ghee, churning fresh milk for
            rasmalai and matka kulfi, and pulling warm eggless sponges and golden rusks straight
            from the oven.
          </p>
          <p>
            Whether you walk into our Sirmour Chowk counter or order online from home, you receive
            the exact same counter-fresh quality — weighed cleanly, packed safely, and delivered by
            our trusted local partners.
          </p>
          <div className="sw-about-story-ticks">
            <span><CheckCircle2 size={15} /> Pure Ingredients Only</span>
            <span><CheckCircle2 size={15} /> Custom Wedding &amp; Festive Hampers</span>
            <span><CheckCircle2 size={15} /> Direct Owner Helpline</span>
          </div>
        </div>

        <div className="sw-about-promises-grid">
          {PROMISES.map((item) => {
            const Icon = item.icon;
            return (
              <div className="sw-about-promise-box" key={item.title}>
                <div className="sw-about-promise-ic">
                  <Icon size={18} />
                </div>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* FOUR CRAFT PILLARS */}
      <section className="sw-about-pillars-sec">
        <div className="sw-about-sec-head">
          <div>
            <span className="sw-about-sec-badge">
              <UtensilsCrossed size={13} /> {categoryLine.toUpperCase()}
            </span>
            <h2>Crafted Fresh Across Every Counter</h2>
          </div>
          <button type="button" className="sw-outline-orange" onClick={onExploreMenu}>
            Browse Full Catalog
          </button>
        </div>

        <div className="sw-about-pillars-grid">
          {CRAFT_PILLARS.map((pillar) => (
            <article className="sw-about-pillar-card" key={pillar.title}>
              <div className="sw-about-pillar-media">
                <img src={pillar.img} alt={pillar.title} loading="lazy" />
                <span>{pillar.badge}</span>
              </div>
              <div className="sw-about-pillar-body">
                <h3>{pillar.title}</h3>
                <p>{pillar.desc}</p>
                <button
                  type="button"
                  className="sw-about-pillar-link"
                  onClick={() => onSelectCategory(pillar.category)}
                >
                  Explore {pillar.category} <ArrowRight size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* VISIT & CONNECT SECTION */}
      <section className="sw-about-outlet-card" aria-labelledby="about-visit-heading">
        <div className="sw-about-outlet-info">
          <span className="sw-about-sec-badge">
            <Info size={13} /> VISIT OR CONNECT
          </span>
          <h2 id="about-visit-heading">Visit {shopName} in Rewa</h2>
          <p className="sw-about-outlet-addr">
            <MapPin size={17} color="#FF5200" />
            <span>{address}</span>
          </p>
          <div className="sw-about-outlet-status">
            <span className={`sw-about-live-pill ${storeInfo?.isStoreOpen !== false ? 'open' : 'paused'}`}>
              <i />
              {storeInfo?.isStoreOpen !== false
                ? 'Kitchen & Online Orders Open Now'
                : 'Online Ordering Temporarily Paused'}
            </span>
          </div>
        </div>

        <div className="sw-about-contact-actions">
          <div className="sw-about-contact-links">
            {phones.map((num) => (
              <a key={num} className="sw-about-contact-chip" href={`tel:+91${num}`}>
                <Phone size={15} /> Call +91 {num}
              </a>
            ))}
            <a
              className="sw-about-contact-chip ig"
              href={instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              📸 {instagramHandle}
            </a>
          </div>
          <button type="button" className="sw-btn-orange" onClick={onOpenHelp}>
            Chat with Store Support
          </button>
        </div>
      </section>
    </div>
  );
}
