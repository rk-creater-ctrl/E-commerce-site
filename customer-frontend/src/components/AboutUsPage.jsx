import React, { useRef, useState } from 'react';
import {
  TypewriterText,
  CountUpNumber,
  useScrollReveal,
  MagneticButton,
  useVelocityTilt,
  LiquidHeartButton
} from './MotionPrimitives';

export default function AboutUsPage({
  storeInfo,
  onExploreMenu,
  onSelectCategory,
  onOpenHelp,
  onOpenAddress,
}) {
  const rootRef = useRef(null);
  const [storyLiked, setStoryLiked] = useState(true);
  const tilt1 = useVelocityTilt({ maxDeg: 6, scale: 1.015, baseTransform: 'rotate(-6deg)' });
  const tilt2 = useVelocityTilt({ maxDeg: 6, scale: 1.015, baseTransform: 'rotate(5deg)' });
  const phones = storeInfo?.contactPhones || ['9755310549', '9630093056'];
  const instagram = storeInfo?.instagramHandle || '@radhaswamisweetsrewa';
  const instaSlug = instagram.replace(/^@/, '');
  const address =
    storeInfo?.shopAddress ||
    'Shop No. 10–11, Tansen Complex, Sirmour Chowk, Narendra Nagar, Amaiya Colony, Rewa, Madhya Pradesh 486001';

  useScrollReveal(rootRef, []);

  const offerings = [
    {
      title: 'Pure vegetarian sweets',
      copy: 'Gulab jamun, rasgulla, barfi, kaju katli, malai ghevar and more.',
      img: '/assets/sweets-counter.jpg',
      alt: 'Traditional Indian sweets displayed at the shop',
      category: 'Sweets',
    },
    {
      title: 'Bakery & snacks',
      copy: 'Fresh bakery favorites, savory bites and treats for the journey.',
      img: '/assets/chocolate-cake.jpg',
      alt: 'Freshly decorated chocolate cake',
      category: 'Cakes',
    },
    {
      title: 'Comforting meals',
      copy: 'North Indian, South Indian and Chinese dishes for every appetite.',
      img: '/assets/dining-room.jpg',
      alt: 'The restaurant dining space, ready to welcome guests',
      category: 'Namkeen',
    },
    {
      title: 'Celebration moments',
      copy: 'Make birthdays, festivals and family gatherings a little sweeter.',
      img: '/assets/traditional-cake.jpg',
      alt: 'A festive celebration cake from the bakery',
      category: 'Gift Hampers',
    },
  ];

  const guestNotes = [
    {
      initials: 'AG',
      avatarBg: '#ffead7',
      avatarColor: '#bb4d13',
      tag: 'Sweet Shop Favorite',
      name: 'Ananya Gupta',
      sub: 'Sirmour Chowk, Rewa',
      quote:
        '“The sweets are always fresh and the kaju katli is a family favorite. We always stop by when there’s something to celebrate.”',
    },
    {
      initials: 'RS',
      avatarBg: '#ffe9ed',
      avatarColor: '#b23d54',
      tag: 'Family Dining',
      name: 'Rajeshwari Shukla',
      sub: 'Narendra Nagar, Rewa',
      quote:
        '“A lovely place to enjoy a meal together. Plenty of choice, warm service and something sweet to take home.”',
    },
    {
      initials: 'MK',
      avatarBg: '#e8f1ff',
      avatarColor: '#446dba',
      tag: 'Festive Celebration',
      name: 'Mayank Tiwari',
      sub: 'Civil Lines, Rewa',
      quote:
        '“We ordered treats for a special day and everyone loved them. The festive cake was a real showstopper!”',
    },
  ];

  const scrollToStory = (e) => {
    e.preventDefault();
    document.getElementById('sw-ab-story')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="sw-ab-page" ref={rootRef}>
      <div className="sw-ab-container">
        <div className="sw-ab-crumb">
          <button type="button" onClick={onExploreMenu}>
            Home
          </button>{' '}
          <span>›</span> <span>About Us</span>
        </div>

        <section className="sw-ab-hero">
          <div className="sw-ab-hero-copy">
            <div className="sw-ab-eyebrow">
              <span className="dot" /> A LITTLE TASTE OF REWA, SINCE 2006
            </div>
            <h1>
              Made with love.
              <br />
              <em>Shared with joy.</em>
            </h1>
            <p>
              From the first bite of fresh mithai to a meal around the table, Radha Swami is where
              Rewa comes together for life&apos;s everyday treats and biggest celebrations.
            </p>
            <div className="sw-ab-hero-actions">
              <MagneticButton as="a" className="sw-ab-button" href="#sw-ab-story" onClick={scrollToStory}>
                Discover our story <span>↓</span>
              </MagneticButton>
              <MagneticButton className="sw-ab-button-ghost" onClick={onExploreMenu}>
                Explore Menu <span>→</span>
              </MagneticButton>
            </div>
          </div>

          <div className="sw-ab-hero-art">
            <span className="sw-ab-sparkle s1" aria-hidden="true">
              ✦
            </span>
            <span className="sw-ab-sparkle s2" aria-hidden="true">
              ✧
            </span>
            <img
              ref={tilt1.ref}
              onMouseMove={tilt1.onMouseMove}
              onMouseLeave={tilt1.onMouseLeave}
              className="sw-ab-hero-photo one sw-velocity-card"
              src="/assets/sweets-counter.jpg"
              alt="A colorful selection of sweets at Radha Swami"
            />
            <img
              ref={tilt2.ref}
              onMouseMove={tilt2.onMouseMove}
              onMouseLeave={tilt2.onMouseLeave}
              className="sw-ab-hero-photo two sw-velocity-card"
              src="/assets/dining-room.jpg"
              alt="Warm, welcoming dining area"
            />
            <div className="sw-ab-since-tag">
              <strong>Since 2006</strong>
              <small>Sweet moments, made daily</small>
            </div>
          </div>
        </section>
      </div>

      <section className="sw-ab-section" id="sw-ab-story">
        <div className="sw-ab-container sw-ab-story">
          <div className="sw-ab-story-copy sw-reveal">
            <span className="sw-ab-kicker">Our story</span>
            <TypewriterText
              as="h2"
              className="sw-ab-story-h2"
              lines={[
                { text: 'Rooted in Rewa.' },
                { text: 'Made for every moment.', className: 'sw-ab-typing-accent' },
              ]}
            />
            <p>
              Radha Swami began in 2006 with a simple idea: bring people together over food made
              with care. What started as a neighborhood sweet shop has grown into a place for
              celebrations, quick bites, family meals and little treats just because.
            </p>
            <p>
              Today, our counters are filled with pure vegetarian sweets, bakery favorites and
              snacks, while our kitchen serves comforting North Indian, South Indian and Chinese
              dishes. Whether you&apos;re dining in, taking something home or sending a little joy
              to someone, we&apos;re glad you&apos;re here.
            </p>
            <div className="sw-ab-story-foot">
              <LiquidHeartButton
                liked={storyLiked}
                onToggle={(next) => setStoryLiked(next)}
                size={24}
                className="sw-ab-seal"
                ariaLabel="Send love to Radha Swami Sweets"
                title="Click for Rewa love"
              />
              <span>
                Made fresh. Served warmly.
                <br />
                <small>A neighborhood favorite since 2006.</small>
              </span>
            </div>
          </div>

          <div className="sw-ab-story-photos sw-reveal" style={{ transitionDelay: '100ms' }}>
            <img
              className="sw-ab-story-main"
              src="/assets/storefront.jpg"
              alt="Radha Swami Sweets storefront in Rewa"
            />
            <img
              className="sw-ab-story-inset"
              src="/assets/traditional-cake.jpg"
              alt="A festive handcrafted cake"
            />
            <div className="sw-ab-photo-caption">
              <b>Rewa, our home</b>
              <br />
              Serving the community since 2006
            </div>
          </div>
        </div>
      </section>

      <section className="sw-ab-stats">
        <div className="sw-ab-container sw-ab-stats-row">
          <div className="sw-ab-stat sw-reveal">
            <strong>
              <CountUpNumber target={789234} suffix="+" />
            </strong>
            <span>HAPPY CUSTOMERS</span>
          </div>
          <div className="sw-ab-stat sw-reveal" style={{ transitionDelay: '80ms' }}>
            <strong>
              4.5 <small style={{ fontSize: '.55em' }}>★</small>
            </strong>
            <span>RATING · 7,015 REVIEWS</span>
          </div>
          <div className="sw-ab-stat sw-reveal" style={{ transitionDelay: '160ms' }}>
            <strong>2006</strong>
            <span>THE YEAR OUR STORY BEGAN</span>
          </div>
          <div className="sw-ab-stat sw-reveal" style={{ transitionDelay: '240ms' }}>
            <strong>7 days</strong>
            <span>OPEN EVERY DAY</span>
          </div>
        </div>
      </section>

      <section className="sw-ab-section sw-ab-offer-section" id="sw-ab-offerings">
        <div className="sw-ab-container">
          <div className="sw-ab-section-head sw-reveal">
            <span className="sw-ab-kicker">Something for everyone</span>
            <h2>
              A little bit of everything.
              <br />A lot of heart.
            </h2>
            <p>
              Come in for a favorite, stay for something new. Our vegetarian menu brings together
              sweet-shop classics, bakery treats and comforting meals.
            </p>
          </div>

          <div className="sw-ab-offer-grid">
            {offerings.map((item, idx) => (
              <article
                className="sw-ab-offer-card sw-reveal"
                style={{ transitionDelay: `${idx * 75}ms` }}
                key={item.title}
                onClick={() => (onSelectCategory ? onSelectCategory(item.category) : onExploreMenu())}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (onSelectCategory) onSelectCategory(item.category);
                    else onExploreMenu();
                  }
                }}
              >
                <div className="sw-ab-offer-img-wrap">
                  <img className="sw-ab-offer-image" src={item.img} alt={item.alt} loading="lazy" />
                </div>
                <div className="sw-ab-offer-text">
                  <h3>{item.title}</h3>
                  <p>{item.copy}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="sw-ab-section" style={{ paddingTop: 0 }}>
        <div className="sw-ab-container sw-ab-experience sw-reveal">
          <div>
            <span className="sw-ab-kicker">Your kind of visit</span>
            <h2>
              Stay a while.
              <br />
              Take it to go.
              <br />
              We’ve got you.
            </h2>
            <p>
              Drop by for a relaxed meal, pick up a box of sweets, or let us bring your favorites
              to your doorstep.
            </p>
          </div>

          <div className="sw-ab-perks">
            <div className="sw-ab-perk">
              <span className="sw-ab-perk-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 11h18M5 11v8m14-8v8M3 19h18M7 11V7a5 5 0 0 1 10 0v4M8 15h.01M16 15h.01" />
                </svg>
              </span>
              <span>
                <strong>Dine-in</strong>
                <small>Settle in and enjoy</small>
              </span>
            </div>

            <div className="sw-ab-perk">
              <span className="sw-ab-perk-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 7h18l-2 13H5L3 7Zm0 0-1-3M8 10v7m4-7v7m4-7v7" />
                </svg>
              </span>
              <span>
                <strong>Takeout</strong>
                <small>Ready when you are</small>
              </span>
            </div>

            <div className="sw-ab-perk">
              <span className="sw-ab-perk-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 16h12V6H3v10Zm12-6h4l3 3v3h-7m-8 3a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm12 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
                </svg>
              </span>
              <span>
                <strong>Delivery</strong>
                <small>Good things, delivered</small>
              </span>
            </div>

            <div className="sw-ab-perk">
              <span className="sw-ab-perk-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 9a10 10 0 0 1 14 0M8 12a6 6 0 0 1 8 0m-5 4a2 2 0 0 1 2 0m-1 4h.01" />
                </svg>
              </span>
              <span>
                <strong>Free Wi-Fi</strong>
                <small>Stay connected</small>
              </span>
            </div>

            <div className="sw-ab-perk">
              <span className="sw-ab-perk-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 17h18l-2-6h-4l-2-5H6l-3 11Zm4 0v2m10-2v2M7 14h3m4 0h3" />
                </svg>
              </span>
              <span>
                <strong>Parking</strong>
                <small>Easy stop-in visits</small>
              </span>
            </div>

            <div className="sw-ab-perk">
              <span className="sw-ab-perk-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 21s-8-4.6-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.4-8 11-8 11Z" />
                  <path d="m8 12 2.5 2.5L16 9" />
                </svg>
              </span>
              <span>
                <strong>Pure vegetarian</strong>
                <small>Something for everyone</small>
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="sw-ab-section sw-ab-reviews" id="sw-ab-reviews">
        <div className="sw-ab-container">
          <div className="sw-ab-review-top sw-reveal">
            <div>
              <span className="sw-ab-kicker">Kind words &amp; happy visits</span>
              <h2 style={{ margin: '10px 0 0' }}>A little love from our guests.</h2>
            </div>
            <div className="sw-ab-rating">
              <span className="sw-ab-rating-number">4.5</span>
              <span>
                <span className="sw-ab-stars">★★★★★</span>
                <span className="sw-ab-rating-copy">
                  <br />
                  Based on 7,015 reviews
                </span>
              </span>
            </div>
          </div>

          <div className="sw-ab-review-grid">
            {guestNotes.map((g, idx) => (
              <article
                className="sw-ab-review-card sw-reveal"
                style={{ transitionDelay: `${idx * 80}ms` }}
                key={g.name}
              >
                <span className="sw-ab-guest-tag">{g.tag}</span>
                <span className="sw-ab-stars">★★★★★</span>
                <blockquote>{g.quote}</blockquote>
                <div className="sw-ab-reviewer">
                  <span
                    className="sw-ab-avatar"
                    style={{ background: g.avatarBg, color: g.avatarColor }}
                  >
                    {g.initials}
                  </span>
                  <span>
                    <strong>{g.name}</strong>
                    <small>{g.sub}</small>
                  </span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="sw-ab-visit" id="sw-ab-visit">
        <div className="sw-ab-container sw-ab-visit-card sw-reveal">
          <div>
            <span className="sw-ab-kicker">Find us in Rewa</span>
            <h2>Your table is waiting.</h2>

            <div className="sw-ab-detail">
              <span className="sw-ab-detail-icon" aria-hidden="true">
                ⌖
              </span>
              <span>
                <strong>Visit Radha Swami Sweets</strong>
                <span>{address}</span>
              </span>
            </div>

            <div className="sw-ab-detail">
              <span className="sw-ab-detail-icon" aria-hidden="true">
                ◷
              </span>
              <span>
                <strong>Open every day</strong>
                <span>Monday–Sunday · 8:00 AM – 12:00 AM</span>
              </span>
            </div>

            <div className="sw-ab-detail">
              <span className="sw-ab-detail-icon" aria-hidden="true">
                ☎
              </span>
              <span>
                <strong>Order desk &amp; celebrations</strong>
                <span>
                  {phones.map((num, idx) => (
                    <React.Fragment key={num}>
                      {idx > 0 ? ' · ' : ''}
                      <a href={`tel:${num}`}>{num}</a>
                    </React.Fragment>
                  ))}{' '}
                  ·{' '}
                  <a
                    href={`https://www.instagram.com/${instaSlug}/`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {instagram}
                  </a>
                </span>
              </span>
            </div>

            <div className="sw-ab-hours">● Open daily · 8 AM to midnight</div>

            <div className="sw-ab-visit-actions">
              <button type="button" className="sw-ab-button" onClick={onExploreMenu}>
                Order Online Now →
              </button>
              {onOpenAddress && (
                <button type="button" className="sw-ab-btn-soft" onClick={onOpenAddress}>
                  Set Delivery Location
                </button>
              )}
              {onOpenHelp && (
                <button type="button" className="sw-ab-btn-soft" onClick={onOpenHelp}>
                  Store Help
                </button>
              )}
            </div>
          </div>

          <div className="sw-ab-visit-photo">
            <img
              src="/assets/party-room.jpg"
              alt="A decorated dining space ready for a celebration"
            />
            <div className="sw-ab-visit-badge">
              <b>Come celebrate</b>
              Good food, sweet memories
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
