import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  MapPin,
  ChevronDown,
  Clock,
  Percent,
  Compass,
  Home as HomeIcon,
  LogOut,
  LogIn,
  SlidersHorizontal,
  Star,
  ShieldCheck,
  CheckCircle2,
  Zap,
  Award,
  ArrowRight,
  HelpCircle,
  Truck,
  Menu as MenuIcon,
  X,
  Phone,
  ShoppingBag,
  User as UserIcon,
  Info
} from 'lucide-react';
import {
  apiRequest,
  subscribeRealtime,
  safeStorage,
  getActiveToken,
  getSavedCustomerUser,
  setCustomerSession,
  clearCustomerSession,
  clearExplicitStorefrontMode,
  navigateToAdminDashboard
} from './api';
import GoogleAuthModal from './components/GoogleAuthModal';
import ProductCard from './components/ProductCard';
import SwiggyCartView from './components/SwiggyCartView';
import SwiggyAddressModal, { DEFAULT_SAVED_ADDRESSES } from './components/SwiggyAddressModal';
import OrderTracker from './components/OrderTracker';
import ReviewsModal from './components/ReviewsModal';
import ChatWidget from './components/ChatWidget';
import UserProfileModal from './components/UserProfileModal';
import AboutUsPage from './components/AboutUsPage';
import LegalPoliciesPage from './components/LegalPoliciesPage';
import {
  TypewriterText,
  useScrollReveal,
  useGlidingIndicator,
  getClickOriginStyle,
  MagneticButton,
  useVelocityTilt
} from './components/MotionPrimitives';

const MIND_CATEGORIES = [
  { id: 'All', label: 'All Menu', img: '/uploads/images/kaju-katli.jpg' },
  { id: 'Sweets', label: 'Sweets', img: '/uploads/images/motichoor-ladoo.jpg' },
  { id: 'Cakes', label: 'Cakes', img: '/uploads/images/cakes.jpg' },
  { id: 'Dry Fruits', label: 'Dry Fruits', img: '/uploads/images/dry-fruits.jpg' },
  { id: 'Gift Hampers', label: 'Gift Hampers', img: '/uploads/images/festive-gift-box.jpg' },
  { id: 'Namkeen', label: 'Namkeen', img: '/uploads/images/bikaneri-bhujia.jpg' },
  { id: 'Cookies', label: 'Cookies', img: '/uploads/images/cookies.jpg' },
  { id: 'Breads', label: 'Breads', img: '/uploads/images/breads.jpg' },
  { id: 'Rusks', label: 'Rusks', img: '/uploads/images/rusks.jpg' },
  { id: 'Kulfi', label: 'Kulfi', img: '/uploads/images/kulfi.jpg' },
  { id: 'Ice Cream', label: 'Ice Cream', img: '/uploads/images/ice-cream.jpg' }
];
const TRACKING_ACCESS_KEY = 'shree_active_order_tracking';

function hasOrderDetails(order) {
  return Boolean(
    order && (Array.isArray(order.items) || order.createdAt || order.subtotal !== undefined)
  );
}

const ROUTE_PATH_MAP = {
  '/': { view: 'menu' },
  '/about': { view: 'about' },
  '/about-us': { view: 'about' },
  '/track': { view: 'track' },
  '/cart': { view: 'cart' },
  '/privacy-policy': { view: 'legal', legalSection: 'privacy' },
  '/terms': { view: 'legal', legalSection: 'terms' },
  '/refund-policy': { view: 'legal', legalSection: 'refund' },
  '/delivery-policy': { view: 'legal', legalSection: 'shipping' }
};

function resolveRouteFromPath(pathname = '') {
  const clean = String(pathname || '/').replace(/\/+$/, '') || '/';
  return ROUTE_PATH_MAP[clean.toLowerCase()] || { view: 'menu' };
}

function getPathForState(view, legalSection) {
  if (view === 'about') return '/about';
  if (view === 'track') return '/track';
  if (view === 'cart') return '/cart';
  if (view === 'legal') {
    if (legalSection === 'terms') return '/terms';
    if (legalSection === 'refund') return '/refund-policy';
    if (legalSection === 'shipping') return '/delivery-policy';
    return '/privacy-policy';
  }
  return '/';
}

export default function App() {
  const [user, setUser] = useState(() => getSavedCustomerUser());

  // Saved Swiggy addresses + active delivery address
  const [addresses, setAddresses] = useState(() => {
    try {
      const saved = safeStorage.getItem('shree_saved_addresses');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.filter((a) => a.id !== 'addr-home' && a.id !== 'addr-work')
        : [];
    } catch {
      return [];
    }
  });

  const [selectedAddress, setSelectedAddress] = useState(() => {
    try {
      const saved = safeStorage.getItem('shree_active_address');
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (parsed?.id === 'addr-home' || parsed?.id === 'addr-work') return null;
      return parsed;
    } catch {
      return null;
    }
  });

  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [view, setView] = useState(() =>
    typeof window !== 'undefined' ? resolveRouteFromPath(window.location.pathname).view : 'menu'
  ); // 'menu' | 'cart' | 'track' | 'about' | 'legal'

  const [products, setProducts] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [storeInfo, setStoreInfo] = useState(null);
  const [myOrders, setMyOrders] = useState([]);
  const [archiveSummary, setArchiveSummary] = useState(null);
  const [archivedOrders, setArchivedOrders] = useState([]);
  const [loadingArchivedOrders, setLoadingArchivedOrders] = useState(false);
  const [activeTrackedOrder, setActiveTrackedOrder] = useState(() => {
    try {
      const saved = safeStorage.getItem(TRACKING_ACCESS_KEY);
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed?.orderNumber && parsed?.customerTrackingToken ? parsed : null;
    } catch {
      return null;
    }
  });

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [pieceOnly, setPieceOnly] = useState(false);
  const [sortBy, setSortBy] = useState('featured');
  const [search, setSearch] = useState('');
  const [preselectedCouponCode, setPreselectedCouponCode] = useState('');
  const [legalSection, setLegalSection] = useState(() => {
    if (typeof window === 'undefined') return 'privacy';
    return resolveRouteFromPath(window.location.pathname).legalSection || 'privacy';
  });
  const [menuLoading, setMenuLoading] = useState(true);
  const [searchFocused, setSearchFocused] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState(() => {
    try {
      const saved = safeStorage.getItem('shree_favorites');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  });
  const [drawerOriginStyle, setDrawerOriginStyle] = useState({});
  const navTrackRef = useRef(null);
  const heroTiltPrimary = useVelocityTilt({ maxDeg: 7 });
  const heroTiltSecondary = useVelocityTilt({ maxDeg: 7 });

  const [cart, setCart] = useState(() => {
    try {
      const saved = safeStorage.getItem('shree_cart');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed)
        ? parsed.filter(
            (i) =>
              i &&
              i.productId &&
              i.variant &&
              Number.isInteger(Number(i.quantity)) &&
              Number(i.quantity) > 0 &&
              Number(i.unitPrice) > 0
          )
        : [];
    } catch {
      return [];
    }
  });

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [helpChatOpen, setHelpChatOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [reviewProduct, setReviewProduct] = useState(null);
  const [toast, setToast] = useState('');
  const [orderConfirmation, setOrderConfirmation] = useState(null);
  const [navScrolled, setNavScrolled] = useState(false);
  const menuRef = useRef(null);
  const appRef = useRef(null);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    const onPopState = () => {
      const next = resolveRouteFromPath(window.location.pathname);
      setView(next.view);
      if (next.legalSection) setLegalSection(next.legalSection);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const targetPath = getPathForState(view, legalSection);
    const currentClean = window.location.pathname.replace(/\/+$/, '') || '/';
    if (currentClean !== targetPath) {
      window.history.pushState({}, '', `${targetPath}${window.location.search}`);
    }

    const titleMap = {
      about: 'About Radha Swami Sweets | Best Sweets & Family Restaurant in Sirmour Chowk, Rewa Since 2006',
      cart: 'Your Cart & Secure Checkout | Radha Swami Sweets, Rewa',
      track: 'Live Order Tracking & Delivery OTP | Radha Swami Sweets, Rewa',
      legal: 'Store Policies, Privacy & Refunds | Radha Swami Sweets, Rewa',
      menu:
        selectedCategory && selectedCategory !== 'All'
          ? `${selectedCategory} in Rewa | Radha Swami Sweets — Best Sweets Shop in Sirmour Chowk`
          : 'Radha Swami Sweets — Best Sweets Shop, Bakery & Cakes in Sirmour Chowk, Rewa'
    };
    document.title = titleMap[view] || titleMap.menu;

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', `${window.location.origin}${targetPath}`);
  }, [view, legalSection, selectedCategory]);

  useEffect(() => {
    const onScroll = () => {
      setNavScrolled(window.scrollY > 14);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleOpenAboutUs = () => {
    setView('about');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenLegal = (section = 'privacy') => {
    setLegalSection(section);
    setView('legal');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleHamburgerCategorySelect = (categoryId) => {
    setSelectedCategory(categoryId);
    setView('menu');
    setMobileMenuOpen(false);
    setTimeout(() => {
      menuRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3500);
  }, []);

  const handleCustomerLogout = useCallback(() => {
    clearCustomerSession();
    clearExplicitStorefrontMode();
    setActiveTrackedOrder(null);
    setMyOrders([]);
    setArchiveSummary(null);
    setArchivedOrders([]);
    setUser(null);
  }, []);

  const handleLoadArchivedOrders = useCallback(async () => {
    if (!user) return [];
    setLoadingArchivedOrders(true);
    try {
      const res = await apiRequest('/api/orders/archived');
      const list = Array.isArray(res?.orders) ? res.orders : [];
      setArchivedOrders(list);
      if (res?.archiveSummary) setArchiveSummary(res.archiveSummary);
      return list;
    } catch (err) {
      notify(err.message || 'Could not load archived order history');
      return [];
    } finally {
      setLoadingArchivedOrders(false);
    }
  }, [user, notify]);

  const handleDownloadArchiveTxt = useCallback(async () => {
    const token = getActiveToken();
    if (!token) return;
    try {
      const apiBase = import.meta.env.VITE_API_URL || '';
      const res = await fetch(`${apiBase}/api/orders/archived/download`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Auth-Token': token
        }
      });
      if (!res.ok) throw new Error('Could not export order history');
      const text = await res.text();
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'radha-swami-order-history.txt';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('Downloaded order history (.txt)');
    } catch (err) {
      notify(err.message || 'Download failed');
    }
  }, [notify]);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    apiRequest('/api/auth/me')
      .then((res) => {
        if (!active || !res?.user) return;
        const tok = getActiveToken();
        if (tok) setCustomerSession(tok, res.user);
        setUser((prev) =>
          prev &&
          prev.role === res.user.role &&
          prev.name === res.user.name &&
          prev.email === res.user.email &&
          prev.phone === res.user.phone
            ? prev
            : res.user
        );
      })
      .catch((err) => {
        if (active && (err?.status === 401 || err?.status === 403)) {
          handleCustomerLogout();
          notify('Session expired. Please sign in again.');
        }
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?._id, handleCustomerLogout, notify]);

  const hasSignedInUser = Boolean(user);
  const userKey = user ? `${user._id || user.id || ''}:${user.email || ''}:${user.phone || ''}` : '';

  const fetchStoreData = useCallback(async (cacheVersion = null) => {
    const vParam = cacheVersion ? `?v=${encodeURIComponent(cacheVersion)}` : '';
    const vJoin = cacheVersion ? `&v=${encodeURIComponent(cacheVersion)}` : '';
    try {
      const [prodRes, coupRes, storeRes, ordRes, revRes] = await Promise.all([
        apiRequest(`/api/products${vParam}`, { skipAuth: true }),
        apiRequest(`/api/coupons?active=true${vJoin}`, { skipAuth: true }),
        apiRequest(`/api/delivery/public${vParam}`, { skipAuth: true }),
        hasSignedInUser
          ? apiRequest('/api/orders').catch((err) => {
              if (err?.status === 401) handleCustomerLogout();
              return { orders: [] };
            })
          : Promise.resolve({ orders: [] }),
        apiRequest(`/api/reviews${vParam}`, { skipAuth: true })
      ]);
      setProducts(prodRes.products || []);
      setCoupons(coupRes.coupons || []);
      setStoreInfo(storeRes.store || null);
      setMyOrders(ordRes.orders || []);
      setArchiveSummary(ordRes.archiveSummary || null);
      setReviews(revRes.reviews || []);

      if (Array.isArray(prodRes.products) && prodRes.products.length > 0) {
        setCart((prev) => {
          if (!prev.length) return prev;
          let changed = false;
          const next = [];
          for (const item of prev) {
            const byId = prodRes.products.find((p) => String(p._id) === String(item.productId));
            const byName = !byId && item.name
              ? prodRes.products.find(
                  (p) => String(p.name || '').trim().toLowerCase() === String(item.name).trim().toLowerCase()
                )
              : null;
            const latest = byId || byName;
            if (!latest || !latest.inStock) {
              changed = true;
              continue;
            }
            const updatedPrice = latest.prices?.[item.variant];
            if (!updatedPrice || Number(updatedPrice) <= 0) {
              changed = true;
              continue;
            }
            const nextId = String(latest._id);
            const nextPrice = Number(updatedPrice);
            const nextName = latest.name;
            const nextImg = latest.image;
            const nextQty = Math.min(99, Math.max(1, Number.parseInt(item.quantity, 10) || 1));
            if (
              nextId !== String(item.productId) ||
              nextPrice !== Number(item.unitPrice) ||
              nextName !== item.name ||
              nextImg !== item.image ||
              nextQty !== Number(item.quantity)
            ) {
              changed = true;
              next.push({
                ...item,
                productId: nextId,
                unitPrice: nextPrice,
                name: nextName,
                image: nextImg,
                quantity: nextQty
              });
            } else {
              next.push(item);
            }
          }
          return changed ? next : prev;
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setMenuLoading(false);
    }
  }, [hasSignedInUser, userKey, handleCustomerLogout]);

  useEffect(() => {
    fetchStoreData();
  }, [fetchStoreData]);

  useEffect(() => {
    safeStorage.setItem('shree_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (activeTrackedOrder?.orderNumber && activeTrackedOrder?.customerTrackingToken) {
      safeStorage.setItem(
        TRACKING_ACCESS_KEY,
        JSON.stringify({
          orderNumber: activeTrackedOrder.orderNumber,
          customerTrackingToken: activeTrackedOrder.customerTrackingToken
        })
      );
    }
  }, [activeTrackedOrder]);

  useEffect(() => {
    safeStorage.setItem('shree_saved_addresses', JSON.stringify(addresses));
  }, [addresses]);

  useEffect(() => {
    if (selectedAddress) {
      safeStorage.setItem('shree_active_address', JSON.stringify(selectedAddress));
    }
  }, [selectedAddress]);

  useEffect(() => {
    if (!orderConfirmation) return undefined;
    const timer = setTimeout(() => setOrderConfirmation(null), 3200);
    return () => clearTimeout(timer);
  }, [orderConfirmation]);

  const viewRef = useRef(view);
  const trackedOrderRef = useRef(activeTrackedOrder);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    trackedOrderRef.current = activeTrackedOrder;
  }, [activeTrackedOrder]);

  // Real-time Instant Sync from Admin Dashboard (visibility-aware & adaptive rate)
  useEffect(() => {
    const unsub = subscribeRealtime(
      (event, meta) => {
        const version = meta?.version || Date.now();
        if (event === 'products:updated') {
          fetchStoreData(version);
          notify('⚡ Menu & prices updated live!');
        } else if (event === 'coupons:updated') {
          fetchStoreData(version);
          notify('🎟️ Store promo coupons updated live!');
        } else if (event === 'delivery:updated') {
          fetchStoreData(version);
          notify('🛵 Delivery charges updated by store!');
        } else if (event === 'reviews:updated') {
          fetchStoreData(version);
        } else if (event === 'orders:created' || event === 'orders:updated' || event === 'order:cancelled') {
          fetchStoreData(version);
          const currentTracked = trackedOrderRef.current;
          if (currentTracked?.orderNumber) {
            const trackingToken = currentTracked.customerTrackingToken || '';
            apiRequest(`/api/orders/track/${encodeURIComponent(currentTracked.orderNumber)}`, {
              headers: trackingToken ? { 'X-Order-Tracking-Token': trackingToken } : {}
            })
              .then((res) => {
                if (!res?.order) return;
                const prevStatus = currentTracked.status;
                setActiveTrackedOrder(
                  trackingToken ? { ...res.order, customerTrackingToken: trackingToken } : res.order
                );
                if (prevStatus && prevStatus !== res.order.status) {
                  notify(`📦 Order #${res.order.orderNumber} is now "${res.order.status}"!`);
                }
              })
              .catch(() => {});
          }
        }
      },
      {
        getIntervalMs: () => {
          const tracked = trackedOrderRef.current;
          const hasLiveOrder =
            tracked &&
            tracked.status &&
            !['Delivered', 'Cancelled'].includes(tracked.status);
          return viewRef.current === 'track' || hasLiveOrder ? 4000 : 20000;
        }
      }
    );
    return unsub;
  }, [fetchStoreData, notify]);

  const handleAddToCart = (product, variantObj, qtyToAdd = 1) => {
    if (!product?.inStock || !variantObj || Number(variantObj.price) <= 0) return;
    const increment = Math.max(1, Number.parseInt(qtyToAdd, 10) || 1);
    setCart((prev) => {
      const idx = prev.findIndex(
        (i) => String(i.productId) === String(product._id) && i.variant === variantObj.key
      );
      if (idx > -1) {
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          unitPrice: Number(variantObj.price),
          quantity: Math.min(99, copy[idx].quantity + increment)
        };
        return copy;
      }
      return [
        ...prev,
        {
          productId: String(product._id),
          name: product.name,
          image: product.image,
          variant: variantObj.key,
          variantLabel: variantObj.fullLabel,
          unitPrice: Number(variantObj.price),
          quantity: Math.min(99, increment)
        }
      ];
    });
    notify(`Added ${product.name} (${variantObj.shortLabel}) to Cart`);
  };

  const handleReorderOrder = useCallback(
    (order) => {
      if (!order?.items?.length) return;
      let addedCount = 0;
      const itemsToAdd = [];

      for (const item of order.items) {
        const prod =
          products.find((p) => String(p._id) === String(item.productId)) ||
          products.find(
            (p) =>
              String(p.name || '').trim().toLowerCase() ===
              String(item.name || '').trim().toLowerCase()
          );
        if (!prod || !prod.inStock) continue;
        const unitPrice = prod.prices?.[item.variant];
        if (!unitPrice || Number(unitPrice) <= 0) continue;
        addedCount += 1;
        itemsToAdd.push({
          productId: String(prod._id),
          name: prod.name,
          image: prod.image,
          variant: item.variant,
          variantLabel: item.variantLabel || item.variant,
          unitPrice: Number(unitPrice),
          quantity: Math.min(99, Math.max(1, Number(item.quantity) || 1))
        });
      }

      if (itemsToAdd.length === 0) {
        notify('Items from that order are currently unavailable.');
        return;
      }

      setCart((prev) => {
        const next = [...prev];
        for (const incoming of itemsToAdd) {
          const idx = next.findIndex(
            (c) => String(c.productId) === String(incoming.productId) && c.variant === incoming.variant
          );
          if (idx > -1) {
            next[idx] = {
              ...next[idx],
              unitPrice: incoming.unitPrice,
              quantity: Math.min(99, next[idx].quantity + incoming.quantity)
            };
          } else {
            next.push(incoming);
          }
        }
        return next;
      });
      setView('cart');
      notify(`🛒 Reordered ${addedCount} item${addedCount === 1 ? '' : 's'} into your Cart!`);
    },
    [products, notify]
  );

  const handleCancelOrder = useCallback(
    async (order, reason = '') => {
      const targetId = order?.orderNumber || order?._id;
      if (!targetId) throw new Error('Order identifier is missing.');
      const trackingToken = order?.customerTrackingToken || '';
      const res = await apiRequest(`/api/orders/${encodeURIComponent(targetId)}/cancel`, {
        method: 'POST',
        headers: trackingToken ? { 'X-Order-Tracking-Token': trackingToken } : {},
        body: JSON.stringify({ reason })
      });
      const updated = trackingToken && res?.order
        ? { ...res.order, customerTrackingToken: trackingToken }
        : res?.order;
      if (updated) {
        setMyOrders((prev) =>
          prev.map((o) =>
            String(o._id) === String(updated._id) || o.orderNumber === updated.orderNumber
              ? { ...updated, customerTrackingToken: o.customerTrackingToken || updated.customerTrackingToken }
              : o
          )
        );
        setActiveTrackedOrder((curr) =>
          curr && (String(curr._id) === String(updated._id) || curr.orderNumber === updated.orderNumber)
            ? { ...updated, customerTrackingToken: curr.customerTrackingToken || updated.customerTrackingToken }
            : curr
        );
        setOrderConfirmation((curr) =>
          curr && curr.orderNumber === updated.orderNumber ? null : curr
        );
      }
      fetchStoreData();
      notify(res?.message || `Order #${updated?.orderNumber || targetId} cancelled`);
      return updated;
    },
    [fetchStoreData, notify]
  );

  const handleUpdateQty = (productId, variant, newQty) => {
    const qty = Number.parseInt(newQty, 10) || 0;
    if (qty <= 0) {
      setCart((prev) =>
        prev.filter((i) => !(String(i.productId) === String(productId) && i.variant === variant))
      );
      return;
    }
    const clamped = Math.min(99, qty);
    setCart((prev) =>
      prev.map((i) =>
        String(i.productId) === String(productId) && i.variant === variant
          ? { ...i, quantity: clamped }
          : i
      )
    );
  };

  const getMinPrice = (p) => {
    const vals = Object.values(p.prices || {}).filter((v) => v !== null && Number(v) > 0);
    return vals.length ? Math.min(...vals.map(Number)) : 9999;
  };

  const filteredProducts = products
    .filter((p) => {
      const matchesCat = selectedCategory === 'All' || p.category === selectedCategory;
      const matchesPiece = !pieceOnly || (p.prices?.piece && Number(p.prices.piece) > 0);
      const matchesFav = !favoritesOnly || favorites.includes(String(p._id));
      const matchesSearch =
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.description.toLowerCase().includes(search.toLowerCase()) ||
        p.category.toLowerCase().includes(search.toLowerCase());
      return matchesCat && matchesPiece && matchesFav && matchesSearch;
    })
    .sort((a, b) => {
      if (sortBy === 'price-asc') return getMinPrice(a) - getMinPrice(b);
      if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
      if (sortBy === 'fast') return (a.prepTimeMins || 15) - (b.prepTimeMins || 15);
      return 0;
    });

  const isSweetsCategory = ['Sweets', 'Gift Hampers'].includes(selectedCategory);
  const matchedTrackedFromList = activeTrackedOrder
    ? myOrders.find(
        (o) =>
          (activeTrackedOrder._id && String(o._id) === String(activeTrackedOrder._id)) ||
          (activeTrackedOrder.orderNumber && o.orderNumber === activeTrackedOrder.orderNumber)
      )
    : null;
  const resolvedActiveOrder = matchedTrackedFromList
    ? activeTrackedOrder?.customerTrackingToken
      ? { ...matchedTrackedFromList, customerTrackingToken: activeTrackedOrder.customerTrackingToken }
      : matchedTrackedFromList
    : hasOrderDetails(activeTrackedOrder)
    ? activeTrackedOrder
    : myOrders[0] || activeTrackedOrder || null;

  const handleTrackSelectOrder = useCallback((nextOrder) => {
    if (!nextOrder) return;
    setActiveTrackedOrder((curr) => {
      if (
        curr &&
        curr.orderNumber === nextOrder.orderNumber &&
        hasOrderDetails(curr) === hasOrderDetails(nextOrder) &&
        curr.status === nextOrder.status &&
        curr.deliveryOtp === nextOrder.deliveryOtp &&
        curr.deliveryAgentPhone === nextOrder.deliveryAgentPhone &&
        curr.deliveryOtpVerified === nextOrder.deliveryOtpVerified &&
        (curr.statusHistory?.length || 0) === (nextOrder.statusHistory?.length || 0)
      ) {
        return curr;
      }
      return nextOrder;
    });
  }, []);
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const cartTotal = cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const navGliderStyle = useGlidingIndicator(navTrackRef, '.sw-head-btn.active', [view, helpChatOpen]);

  const handleToggleFavorite = useCallback(
    (product) => {
      const id = String(product?._id || '');
      if (!id) return;
      setFavorites((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((item) => item !== id) : [id, ...prev];
        safeStorage.setItem('shree_favorites', JSON.stringify(next));
        notify(exists ? `Removed ${product.name} from favourites` : `❤️ Saved ${product.name} to favourites`);
        return next;
      });
    },
    [notify]
  );

  useScrollReveal(appRef, [view, selectedCategory, search, filteredProducts.length, reviews.length]);

  const handleMenuNavigation = () => {
    setView('menu');
    window.requestAnimationFrame(() => {
      menuRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  // Auto-route Admin sessions directly to Admin Console (admin only sees Admin Panel)
  useEffect(() => {
    if (user && user.role === 'admin') {
      navigateToAdminDashboard();
    }
  }, [user]);

  if (user?.role === 'admin') {
    return null;
  }

  return (
    <div className="sw-app" ref={appRef}>
      {toast && <div className="sw-toast">{toast}</div>}
      {orderConfirmation && (
        <div className="sw-order-success-toast" role="status" aria-live="polite">
          <span className="sw-order-success-icon"><CheckCircle2 size={26} /></span>
          <div>
            <strong>Order confirmed!</strong>
            <p>
              Order #{orderConfirmation.orderNumber} placed!
              {orderConfirmation.status === 'Pending'
                ? ' Your 4-digit Delivery OTP unlocks once accepted by Radha Swami Sweets.'
                : orderConfirmation.deliveryOtp
                  ? ` Delivery OTP: ${orderConfirmation.deliveryOtp}.`
                  : ''}
              {orderConfirmation.whatsappNotification?.status === 'sent'
                ? ' WhatsApp confirmation sent.'
                : orderConfirmation.whatsappNotification?.status === 'waiting_for_agent'
                  ? ' WhatsApp order details will be sent after a delivery agent is assigned.'
                  : orderConfirmation.whatsappOptIn
                  ? ' WhatsApp confirmation could not be sent; please check your order details.'
                  : ''}
            </p>
          </div>
          <span className="sw-order-success-sparkle" aria-hidden="true">✦</span>
        </div>
      )}

      {/* VIBRANT ORANGE TOP OFFER RIBBON */}
      <div className="sw-top-promo-ribbon">
        <div className="sw-container sw-ribbon-inner">
          <span className="sw-ribbon-brand">
            <span className="sw-ribbon-live-dot" aria-hidden="true" />
            {storeInfo?.shopName || 'Radha Swami Sweets'} ·{' '}
            {storeInfo?.shopCategory || 'Bakery | Restaurant | Dairy | Snacks'} ·{' '}
            <em>{storeInfo?.shopTagline || 'Making Moments'}</em>
          </span>
          <span className="sw-ribbon-meta">
            <span>📞 {(storeInfo?.contactPhones || ['9755310549', '9630093056']).join(' / ')}</span>
            <span className="sw-ribbon-pill">
              Free Delivery ₹{storeInfo?.freeDeliveryMinOrder ?? 999}+
            </span>
          </span>
        </div>
      </div>

      {/* ATTRACTIVE WARM CREAM & SAFFRON STICKY NAVBAR */}
      <header className={`sw-navbar ${navScrolled ? 'is-scrolled' : ''}`}>
        <div className="sw-nav-inner">
          <div className="sw-nav-left">
            <div className="sw-brand" onClick={() => setView('menu')}>
              <span className="sw-brand-logo-wrap">
                <img className="sw-brand-logo" src="/radha-swami-logo.jpg" alt="Radha Swami Sweets" />
              </span>
              <div className="sw-brand-text">
                <span className="sw-brand-name">{storeInfo?.shopName || 'Radha Swami Sweets'}</span>
                <small className="sw-brand-tagline">
                  {storeInfo?.shopTagline || 'Making Moments'} · Est. 2006
                </small>
              </div>
            </div>

            {/* SWIGGY AUTO-DETECT & SAVED ADDRESS PILL */}
            <button
              type="button"
              className="sw-location-selector"
              onClick={() => setAddressModalOpen(true)}
            >
              <span className="sw-loc-pin-badge" aria-hidden="true">
                <MapPin size={14} />
              </span>
              <strong className="loc-tag">{selectedAddress ? selectedAddress.label : 'Set Location'}</strong>
              <span className="loc-trunc">
                {selectedAddress
                  ? `${selectedAddress.street}, ${selectedAddress.city}`
                  : 'Select or GPS-detect address'}
              </span>
              <ChevronDown size={15} color="#FF5200" />
            </button>
          </div>

          <nav className="sw-nav-links" aria-label="Primary navigation">
            <div className="sw-nav-track" ref={navTrackRef}>
              <span className="sw-tab-glider" style={navGliderStyle} aria-hidden="true" />
              <button
                type="button"
                className={`sw-head-btn sw-desktop-nav-action ${view === 'menu' && !helpChatOpen ? 'active' : ''}`}
                onClick={handleMenuNavigation}
              >
                <MenuIcon size={16} /> <span>Menu</span>
              </button>

              <button
                type="button"
                className={`sw-head-btn sw-desktop-nav-action ${view === 'about' && !helpChatOpen ? 'active' : ''}`}
                onClick={handleOpenAboutUs}
              >
                <Info size={16} /> <span>About Us</span>
              </button>

              <button
                type="button"
                className={`sw-head-btn sw-desktop-nav-action ${helpChatOpen ? 'active' : ''}`}
                onClick={() => setHelpChatOpen(true)}
              >
                <HelpCircle size={16} /> <span>Help</span>
              </button>

              <button
                type="button"
                className={`sw-head-btn sw-desktop-nav-action ${view === 'track' && !helpChatOpen ? 'active' : ''}`}
                onClick={() => setView('track')}
              >
                <Compass size={16} /> <span>Track Order</span>
              </button>
            </div>

            {user ? (
              <div
                className="sw-user-pill sw-mobile-account"
                title="View Profile & Orders"
                role="button"
                tabIndex={0}
                onClick={() => setProfileModalOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setProfileModalOpen(true);
                  }
                }}
              >
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.name}
                    style={{ width: 24, height: 24, borderRadius: '50%', objectFit: 'cover' }}
                  />
                ) : (
                  <span className="u-dot">{(user.name || user.email || 'U')[0].toUpperCase()}</span>
                )}
                <div className="sw-user-meta">
                  <strong>{user.name || user.email || user.phone}</strong>
                  {(user.email || user.phone) && (
                    <small>{user.email || user.phone}</small>
                  )}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCustomerLogout();
                  }}
                  title="Sign out"
                >
                  <LogOut size={14} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="sw-signin-corner-btn sw-mobile-account"
                onClick={() => setAuthModalOpen(true)}
              >
                <LogIn size={15} />
                <span>Sign In</span>
              </button>
            )}

            <MagneticButton
              className={`sw-cart-nav-btn sw-mobile-cart ${cartCount > 0 ? 'has-items' : ''}`}
              onClick={() => setView('cart')}
            >
              <img className="sw-cart-icon" src="/cart-icon.png" alt="" />
              <span>Cart</span>
              <span className="cart-badge-num">{cartCount}</span>
            </MagneticButton>

            <button
              type="button"
              className="sw-hamburger-btn"
              onClick={(e) => {
                setDrawerOriginStyle(getClickOriginStyle(e, '92% 28px'));
                setMobileMenuOpen(true);
              }}
              aria-label="Open menu"
              aria-expanded={mobileMenuOpen}
            >
              <MenuIcon size={21} />
            </button>
          </nav>
        </div>
      </header>

      {mobileMenuOpen && (
        <div
          className="sw-drawer-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          role="presentation"
        >
          <aside
            className="sw-drawer-panel sw-origin-menu"
            style={drawerOriginStyle}
            role="dialog"
            aria-modal="true"
            aria-label="Store navigation menu"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sw-drawer-head">
              <div className="sw-drawer-brand">
                <img className="sw-brand-logo" src="/radha-swami-logo.jpg" alt="Radha Swami Sweets" />
                <div>
                  <strong>{storeInfo?.shopName || 'Radha Swami Sweets'}</strong>
                  <small>{storeInfo?.shopTagline || 'Making Moments'}</small>
                </div>
              </div>
              <button
                type="button"
                className="sw-icon-close"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
              >
                <X size={18} />
              </button>
            </div>

            <div className="sw-drawer-scroll">
              {user ? (
                <div className="sw-drawer-user-card">
                  <div className="sw-drawer-user-info">
                    {user.avatar ? (
                      <img src={user.avatar} alt={user.name} className="sw-drawer-avatar-img" />
                    ) : (
                      <span className="sw-drawer-avatar">
                        {(user.name || user.email || user.phone || 'U')[0].toUpperCase()}
                      </span>
                    )}
                    <div>
                      <strong>{user.name || 'Customer'}</strong>
                      <span>{user.phone || user.email || 'Signed in account'}</span>
                    </div>
                  </div>
                  <div className="sw-drawer-user-actions">
                    <button
                      type="button"
                      className="sw-outline-orange sm"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setProfileModalOpen(true);
                      }}
                    >
                      <UserIcon size={14} /> Profile &amp; Orders
                    </button>
                    <button
                      type="button"
                      className="sw-drawer-logout-btn"
                      onClick={() => {
                        handleCustomerLogout();
                        setMobileMenuOpen(false);
                        notify('Signed out');
                      }}
                      title="Sign out"
                    >
                      <LogOut size={14} /> Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="sw-btn-orange sw-drawer-signin-btn"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalOpen(true);
                  }}
                >
                  <LogIn size={16} /> Sign In / Create Account
                </button>
              )}

              <button
                type="button"
                className="sw-drawer-loc-card"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAddressModalOpen(true);
                }}
              >
                <MapPin size={17} color="#FF5200" />
                <div>
                  <small>DELIVERY LOCATION</small>
                  <strong>
                    {selectedAddress
                      ? `${selectedAddress.label} • ${selectedAddress.street}, ${selectedAddress.city}`
                      : 'Set your delivery location'}
                  </strong>
                </div>
                <span>Change</span>
              </button>

              <div className="sw-drawer-section">
                <span className="sw-drawer-section-lbl">NAVIGATION</span>
                <div className="sw-drawer-nav-list">
                  <button
                    type="button"
                    className={`sw-drawer-nav-item ${view === 'menu' ? 'active' : ''}`}
                    onClick={() => {
                      handleMenuNavigation();
                      setMobileMenuOpen(false);
                    }}
                  >
                    <HomeIcon size={18} />
                    <span>Menu &amp; Fresh Storefront</span>
                  </button>
                  <button
                    type="button"
                    className={`sw-drawer-nav-item ${view === 'about' ? 'active' : ''}`}
                    onClick={handleOpenAboutUs}
                  >
                    <Info size={18} />
                    <span>About Us &amp; Our Story</span>
                  </button>
                  <button
                    type="button"
                    className={`sw-drawer-nav-item ${view === 'track' ? 'active' : ''}`}
                    onClick={() => {
                      setView('track');
                      setMobileMenuOpen(false);
                    }}
                  >
                    <Compass size={18} />
                    <span>Orders &amp; Live Tracking</span>
                  </button>
                  <button
                    type="button"
                    className={`sw-drawer-nav-item ${view === 'cart' ? 'active' : ''}`}
                    onClick={() => {
                      setView('cart');
                      setMobileMenuOpen(false);
                    }}
                  >
                    <ShoppingBag size={18} />
                    <span>My Cart</span>
                    {cartCount > 0 && (
                      <em className="sw-drawer-badge">
                        {cartCount} • ₹{cartTotal}
                      </em>
                    )}
                  </button>
                  <button
                    type="button"
                    className="sw-drawer-nav-item"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setHelpChatOpen(true);
                    }}
                  >
                    <HelpCircle size={18} />
                    <span>Help, Order Cancel &amp; Support</span>
                  </button>
                </div>
              </div>

              <div className="sw-drawer-section">
                <span className="sw-drawer-section-lbl">MENU ITEMS &amp; CATEGORIES</span>
                <div className="sw-drawer-cat-grid">
                  {MIND_CATEGORIES.map((cat) => (
                    <button
                      type="button"
                      key={cat.id}
                      className={`sw-drawer-cat-btn ${selectedCategory === cat.id && view === 'menu' ? 'active' : ''}`}
                      onClick={() => handleHamburgerCategorySelect(cat.id)}
                    >
                      <img src={cat.img} alt="" />
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="sw-drawer-contact">
                <small>
                  {storeInfo?.shopAddress ||
                    'Shop No. 10–11, Tansen Complex, Sirmour Chowk, Rewa, Madhya Pradesh'}
                </small>
                <div className="sw-drawer-contact-links">
                  {(storeInfo?.contactPhones || ['9755310549', '9630093056']).map((phone) => (
                    <a key={phone} href={`tel:+91${phone}`}>
                      <Phone size={13} /> {phone}
                    </a>
                  ))}
                  <a
                    href={storeInfo?.instagramUrl || 'https://www.instagram.com/radhaswamisweetsrewa/'}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {storeInfo?.instagramHandle || '@radhaswamisweetsrewa'}
                  </a>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {view === 'menu' && (
        <section className="sw-mobile-store-overview" aria-label="Store information">
          <div className="sw-mobile-store-card">
            <div className="sw-mobile-store-title-row">
              <div>
                <span className="sw-mobile-store-kicker">
                  {(storeInfo?.shopCategory || 'Bakery | Restaurant | Dairy | Snacks').toUpperCase()}
                </span>
                <h1>{storeInfo?.shopName || 'Radha Swami Sweets'}</h1>
                <p>{storeInfo?.shopTagline || 'Making Moments'} • Pure Veg &amp; Freshly Made</p>
              </div>
              <span className="sw-mobile-pure-veg">100% Veg</span>
            </div>

            <div className="sw-mobile-store-meta">
              <div>
                <MapPin size={16} />
                <span>
                  <strong>Outlet</strong>
                  {storeInfo?.shopAddress ||
                    'Shop No. 10–11, Tansen Complex, Sirmour Chowk, Rewa, Madhya Pradesh, India'}
                </span>
              </div>
              <button type="button" onClick={() => setAddressModalOpen(true)}>
                <Clock size={16} />
                <span>
                  <strong>20 min delivery</strong>
                  {selectedAddress
                    ? `${selectedAddress.street}, ${selectedAddress.city}`
                    : 'Choose a delivery location'}
                </span>
                <ChevronDown size={16} />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* MAIN CONTENT ROUTER */}
      {view === 'cart' ? (
        <main className="sw-container">
          <SwiggyCartView
            cart={cart}
            user={user}
            addresses={addresses}
            selectedAddress={selectedAddress}
            coupons={coupons}
            storeInfo={storeInfo}
            cashOnDeliveryEnabled={storeInfo?.cashOnDeliveryEnabled !== false}
            preselectedCouponCode={preselectedCouponCode}
            onSelectAddress={(addr) => setSelectedAddress(addr)}
            onOpenAddressModal={() => setAddressModalOpen(true)}
            onRequireAuth={() => setAuthModalOpen(true)}
            onUpdateQty={handleUpdateQty}
            onClearCart={() => {
              setCart([]);
              setPreselectedCouponCode('');
            }}
            onBackToMenu={() => setView('menu')}
            onOrderPlaced={(newOrder) => {
              setMyOrders((prev) => [
                newOrder,
                ...prev.filter((o) => o.orderNumber !== newOrder.orderNumber)
              ]);
              setActiveTrackedOrder(newOrder);
              setView('track');
              setOrderConfirmation(newOrder);
              fetchStoreData();
              notify(`🎉 Order #${newOrder.orderNumber} Placed Successfully!`);
            }}
          />
        </main>
      ) : view === 'track' ? (
        <main className="sw-container">
          <OrderTracker
            user={user}
            activeOrder={resolvedActiveOrder}
            myOrders={myOrders}
            archiveSummary={archiveSummary}
            archivedOrders={archivedOrders}
            loadingArchivedOrders={loadingArchivedOrders}
            onLoadArchivedOrders={handleLoadArchivedOrders}
            onDownloadArchiveTxt={handleDownloadArchiveTxt}
            onReorder={handleReorderOrder}
            onCancelOrder={handleCancelOrder}
            onSelectOrder={handleTrackSelectOrder}
            onRequireAuth={() => setAuthModalOpen(true)}
            onBackToMenu={() => setView('menu')}
          />
        </main>
      ) : view === 'legal' ? (
        <main className="sw-container">
          <LegalPoliciesPage
            activeSection={legalSection}
            onSelectSection={(sec) => setLegalSection(sec)}
            storeInfo={storeInfo}
            onBackToMenu={() => setView('menu')}
          />
        </main>
      ) : view === 'about' ? (
        <main className="sw-ab-main">
          <AboutUsPage
            storeInfo={storeInfo}
            onExploreMenu={() => {
              setView('menu');
              setTimeout(() => {
                menuRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 60);
            }}
            onSelectCategory={(cat) => handleHamburgerCategorySelect(cat)}
            onOpenHelp={() => setHelpChatOpen(true)}
            onOpenAddress={() => setAddressModalOpen(true)}
          />
        </main>
      ) : (
        <>
          {/* REDESIGNED SUNRISE ORANGE & WHITE BOUTIQUE HERO */}
          <section className="sw-hero">
            <div className="sw-container">
              <div className="sw-hero-orange-card">
                <span className="sw-hero-sparkle s1" aria-hidden="true">✦</span>
                <span className="sw-hero-sparkle s2" aria-hidden="true">✧</span>
                <div className="sw-hero-left">
                  <span className="sw-hero-pill">
                    <Zap size={13} />{' '}
                    {selectedAddress
                      ? `20-Min Express Delivery to ${selectedAddress.label} (${selectedAddress.street})`
                      : `${storeInfo?.shopTagline || 'Making Moments'} • ${storeInfo?.shopCategory || 'Bakery | Restaurant | Dairy | Snacks'}`}
                  </span>
                  <TypewriterText
                    as="h1"
                    startOnMount
                    delayPerChar={40}
                    lineGap={140}
                    ariaLabel="Fresh Mithai, Eggless Cakes, Dry Fruits & Dairy Delights."
                    lines={[
                      { text: 'Fresh Mithai, Eggless Cakes,' },
                      { text: 'Dry Fruits & Dairy Delights.', className: 'sw-hero-typing-accent' },
                    ]}
                  />
                  <p>
                    Order handcrafted <strong>Sweets, Cakes, Dry Fruits, Gift Hampers, Namkeen, Cookies, Breads, Rusks, Kulfi &amp; Ice Cream</strong> freshly made at <strong>Tansen Complex, Sirmour Chowk, Rewa</strong>.
                  </p>

                  <div className="sw-hero-actions">
                    <MagneticButton
                      className="sw-btn-hero-white"
                      onClick={() => menuRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    >
                      Explore Fresh Menu <ArrowRight size={17} />
                    </MagneticButton>
                    <MagneticButton
                      className="sw-btn-hero-glass"
                      onClick={() => setAddressModalOpen(true)}
                    >
                      <MapPin size={17} /> {selectedAddress ? 'Change Location' : 'Set Delivery Address'}
                    </MagneticButton>
                  </div>

                  <div className="sw-hero-metrics">
                    <div><strong>100% Pure</strong><span>A2 Desi Cow Ghee</span></div>
                    <div><strong>1 Pc – 1 Kg</strong><span>Flexible Portions</span></div>
                    <div><strong>₹{storeInfo?.freeDeliveryMinOrder ?? 999}+</strong><span>Free Delivery</span></div>
                  </div>
                </div>

                <div className="sw-hero-cards">
                <div
                  className="sw-featured-visual sw-velocity-card"
                  ref={heroTiltPrimary.ref}
                  onMouseMove={heroTiltPrimary.onMouseMove}
                  onMouseLeave={heroTiltPrimary.onMouseLeave}
                >
                  <span className="sw-tilt-glare" aria-hidden="true" />
                  <img src="/uploads/images/kaju-katli.jpg" alt="Kaju Katli" />
                  <div className="sw-visual-cap">
                    <span>Bestseller</span>
                    <h4>Royal Silver Kaju Katli</h4>
                    <p>From ₹22 / Piece • ₹460 / 500g</p>
                  </div>
                </div>
                  <div
                    className="sw-featured-visual secondary sw-velocity-card"
                    ref={heroTiltSecondary.ref}
                    onMouseMove={heroTiltSecondary.onMouseMove}
                    onMouseLeave={heroTiltSecondary.onMouseLeave}
                  >
                    <span className="sw-tilt-glare" aria-hidden="true" />
                    <img src="/uploads/images/punjabi-samosa.jpg" alt="Hot Samosa" />
                    <div className="sw-visual-cap">
                      <span>Piping Hot</span>
                      <h4>Crispy Punjabi Samosa</h4>
                      <p>₹22 / Piece • ₹80 Full Plate</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <main
            className={`sw-container sw-menu-content ${cartCount > 0 ? 'has-cart-bar' : ''}`}
            ref={menuRef}
          >
            {/* SWIGGY DEALS FOR YOU CAROUSEL */}
            {storeInfo?.showCouponsOnWebsite !== false && coupons.length > 0 && (
              <section className="sw-deals-sec sw-reveal">
                <h2>Deals for you</h2>
                <div className="sw-deals-row">
                  {coupons.map((c) => (
                    <div
                      className="sw-deal-card"
                      key={c._id}
                      onClick={() => {
                        setPreselectedCouponCode(c.code);
                        notify(`🎟️ "${c.code}" ready! Will auto-apply in Cart.`);
                      }}
                    >
                      <div className="deal-badge"><Percent size={20} /></div>
                      <div>
                        <strong>
                          {c.discountType === 'percentage' ? `${c.discountValue}% OFF` : `FLAT ₹${c.discountValue} OFF`}
                        </strong>
                        <span>USE {c.code} | ABOVE ₹{c.minOrderAmount}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="sw-mobile-menu-heading">
              <span>MENU</span>
              <i />
              <span className="sw-mobile-menu-caption">Choose your favourites</span>
            </div>

            {/* SWIGGY "WHAT'S ON YOUR MIND?" CIRCULAR CATEGORIES */}
            <section className="sw-mind-sec sw-reveal">
              <h2>What&apos;s on your mind?</h2>
              <div className="sw-mind-row">
                {MIND_CATEGORIES.map((cat) => (
                  <button
                    type="button"
                    key={cat.id}
                    className={`sw-mind-item ${selectedCategory === cat.id ? 'active' : ''}`}
                    onClick={() => setSelectedCategory(cat.id)}
                  >
                    <div className="mind-circle">
                      <img src={cat.img} alt={cat.label} />
                    </div>
                    <span>{cat.label}</span>
                  </button>
                ))}
              </div>
            </section>

            {isSweetsCategory && (
              <section className="sw-premium-sweets sw-reveal" aria-labelledby="premium-sweets-title">
                <div className="sw-premium-sweets-copy">
                  <span className="sw-premium-sweets-kicker">
                    <Award size={14} /> SMALL-BATCH · HANDCRAFTED
                  </span>
                  <TypewriterText
                    as="h2"
                    id="premium-sweets-title"
                    className="sw-premium-sweets-heading"
                    delayPerChar={48}
                    lineGap={140}
                    lines={[
                      { text: 'A little piece of ' },
                      { text: 'tradition.', className: 'sw-premium-sweets-em' },
                    ]}
                  />
                  <p>
                    Handcrafted mithai, made fresh with time-honoured recipes and ingredients
                    worthy of every celebration.
                  </p>
                  <div className="sw-premium-sweets-promises">
                    <span><CheckCircle2 size={14} /> Quality ingredients</span>
                    <span><CheckCircle2 size={14} /> Made fresh daily</span>
                    <span><CheckCircle2 size={14} /> Beautifully portioned</span>
                  </div>
                </div>
                <div className="sw-premium-sweets-art" aria-hidden="true">
                  <img src="/uploads/images/kaju-katli.jpg" alt="" />
                  <img src="/uploads/images/motichoor-ladoo.jpg" alt="" />
                  <img src="/uploads/images/gulab-jamun.jpg" alt="" />
                </div>
              </section>
            )}

            {/* SEARCH + FILTER CHIPS */}
            <section className={`sw-filter-bar ${searchFocused || search ? 'search-expanded' : ''}`}>
              <div className={`sw-search-box ${searchFocused ? 'is-focused' : ''} ${search ? 'has-query' : ''}`}>
                <Search size={18} color="#FF5200" className="sw-search-icon" />
                <input
                  type="text"
                  placeholder="Search sweets, cakes, dry fruits, cookies, kulfi..."
                  value={search}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="sw-search-clear-btn"
                    aria-label="Clear search"
                    onClick={() => setSearch('')}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="sw-filter-chips">
                <button
                  type="button"
                  className={`sw-chip sw-toggle-squash ${pieceOnly ? 'active' : ''}`}
                  onClick={() => setPieceOnly((v) => !v)}
                >
                  🧩 Buy by Piece
                </button>
                <button
                  type="button"
                  className={`sw-chip sw-toggle-squash ${favoritesOnly ? 'active' : ''}`}
                  onClick={() => setFavoritesOnly((v) => !v)}
                >
                  ❤️ Saved{favorites.length > 0 ? ` (${favorites.length})` : ''}
                </button>

                <div className="sw-sort-pill">
                  <SlidersHorizontal size={14} />
                  <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                    <option value="featured">Relevance</option>
                    <option value="price-asc">Cost: Low to High</option>
                    <option value="rating">Rating 4.8+</option>
                    <option value="fast">Delivery Time</option>
                  </select>
                </div>
              </div>
            </section>

            {storeInfo && !storeInfo.isStoreOpen && (
              <div className="sw-error-alert" style={{ marginBottom: 18 }}>
                ⏸️ Store is temporarily paused for new online orders right now.
              </div>
            )}

            <div className="sw-mobile-recommendation-heading">
              <h2>{selectedCategory === 'All' ? 'Popular now' : selectedCategory}</h2>
              <span>{filteredProducts.length} items</span>
            </div>

            {/* MENU GRID */}
            <div className="sw-menu-grid">
              {menuLoading && products.length === 0 ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <div className="sw-skel-card" key={idx} aria-hidden="true">
                    <div className="sw-skel-media sw-shimmer" />
                    <div className="sw-skel-body">
                      <div className="sw-skel-line sm sw-shimmer" />
                      <div className="sw-skel-line lg sw-shimmer" />
                      <div className="sw-skel-line md sw-shimmer" />
                      <div className="sw-skel-foot">
                        <div className="sw-skel-pill sw-shimmer" />
                        <div className="sw-skel-btn sw-shimmer" />
                      </div>
                    </div>
                  </div>
                ))
              ) : filteredProducts.length === 0 ? (
                <div className="sw-empty-cart-page" style={{ gridColumn: '1 / -1', margin: '12px 0' }}>
                  <h3>No matching items found</h3>
                  <p>Try clearing the search text or switching back to All Menu.</p>
                  <button
                    type="button"
                    className="sw-btn-orange"
                    onClick={() => {
                      setSelectedCategory('All');
                      setPieceOnly(false);
                      setSearch('');
                    }}
                  >
                    Show Full Menu
                  </button>
                </div>
              ) : (
                filteredProducts.map((p, idx) => (
                  <ProductCard
                    key={p._id}
                    product={p}
                    handoffIndex={idx}
                    premium={isSweetsCategory}
                    isFavorite={favorites.includes(String(p._id))}
                    onToggleFavorite={handleToggleFavorite}
                    cart={cart}
                    onAddToCart={handleAddToCart}
                    onUpdateQty={handleUpdateQty}
                    onOpenReviews={(prod) => setReviewProduct(prod)}
                  />
                ))
              )}
            </div>

            {/* CUSTOMER REVIEWS */}
            {reviews.length > 0 && (
              <section className="sw-reviews-sec sw-reveal">
                <h2>Customer Reviews &amp; Ratings</h2>
                <div className="sw-rev-grid">
                  {reviews.slice(0, 4).map((r, idx) => (
                    <div className="sw-rev-card sw-reveal" style={{ transitionDelay: `${idx * 70}ms` }} key={r._id}>
                      <div className="sw-rev-top">
                        <strong>{r.userName}</strong>
                        <span className="rev-green-pill">
                          <Star size={11} fill="#fff" stroke="#fff" /> {r.rating}.0
                        </span>
                      </div>
                      <small className="rev-prod-lbl">{r.productName}</small>
                      <p>“{r.comment}”</p>
                      {r.adminReply && (
                        <div className="sw-owner-reply">
                          <strong>Radha Swami Sweets:</strong> {r.adminReply}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* TRUST STRIP */}
            <section className="sw-trust-grid sw-reveal">
              <div className="sw-trust-item">
                <Award size={22} color="#FF5200" />
                <div>
                  <h4>Pure A2 Cow Ghee</h4>
                  <p>Handcrafted fresh every morning with zero preservatives.</p>
                </div>
              </div>
              <div className="sw-trust-item">
                <MapPin size={22} color="#FF5200" />
                <div>
                  <h4>Auto GPS Address &amp; Tracking</h4>
                  <p>Pin your Home or Work address once for automatic delivery routing.</p>
                </div>
              </div>
              <div className="sw-trust-item">
                <ShieldCheck size={22} color="#FF5200" />
                <div>
                  <h4>100% Secure Payment Gateway</h4>
                  <p>
                    Pay seamlessly via UPI, cards
                    {storeInfo?.cashOnDeliveryEnabled !== false ? ', or Cash on Delivery.' : '.'}
                  </p>
                </div>
              </div>
            </section>

            {/* LOCAL SEO & FAQ SECTION FOR REWA / SIRMOUR CHOWK SEARCHES */}
            <section className="sw-local-seo-sec sw-reveal" aria-label="About Radha Swami Sweets in Rewa">
              <div className="sw-local-seo-copy">
                <span className="sw-local-seo-kicker">SIRMOUR CHOWK • TANSEN COMPLEX • REWA (MP)</span>
                <h2>Best Pure Vegetarian Sweets, Eggless Cakes &amp; Bakery Shop in Rewa</h2>
                <p>
                  Serving families in <strong>Sirmour Chowk (Sirmaur Chowk), Narendra Nagar, Amaiya Colony, Civil Lines &amp; across Rewa</strong> since 2006, <strong>Radha Swami Sweets</strong> is your neighborhood destination for pure A2 cow ghee <strong>Kaju Katli, Gulab Jamun, Rasmalai, Motichoor Ladoo</strong>, custom <strong>Eggless Birthday Cakes</strong>, roasted <strong>Dry Fruits</strong>, festive <strong>Gift Hampers</strong>, crisp <strong>Namkeen</strong>, fresh bakery <strong>Cookies, Breads, Rusks</strong>, <strong>Matka Kulfi</strong> &amp; wholesome family dining.
                </p>
              </div>
              <div className="sw-local-seo-faqs">
                <details open>
                  <summary>Where is Radha Swami Sweets located in Sirmour Chowk, Rewa?</summary>
                  <p>Shop No. 10–11, Tansen Complex, Sirmour Chowk (Sirmaur Chowk), Narendra Nagar, Amaiya Colony, Rewa, Madhya Pradesh 486001. Open every day from 8:00 AM to 12:00 AM.</p>
                </details>
                <details>
                  <summary>Which sweets and bakery items are available for online order?</summary>
                  <p>Fresh pure veg Indian sweets, eggless celebration cakes, dry fruits, festive hampers, namkeen, cookies, breads, rusks, kulfi, and ice cream prepared daily.</p>
                </details>
                <details>
                  <summary>Do you offer express home delivery in Rewa?</summary>
                  <p>Yes — order online for 20–30 minute express delivery across Rewa with live GPS pin routing and 4-digit doorstep delivery OTP verification.</p>
                </details>
              </div>
            </section>
          </main>
        </>
      )}

      {/* SWIGGY ICONIC BOTTOM STICKY VIEW CART BAR */}
      {view === 'menu' && cartCount > 0 && (
        <button
          type="button"
          className="sw-bottom-cart-bar"
          aria-label={`View cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}, total ₹${cartTotal}`}
          onClick={() => setView('cart')}
        >
          <span className="sw-cart-summary">
            <strong>{cartCount} {cartCount === 1 ? 'Item' : 'Items'} added</strong>
            <span>₹{cartTotal}</span>
          </span>
          <span className="view-cart-right">
            <span>VIEW CART</span>
            <img className="sw-cart-icon" src="/cart-icon.png" alt="" />
          </span>
        </button>
      )}

      <nav className="sw-mobile-bottom-nav" aria-label="Store navigation">
        <button
          type="button"
          className={`sw-mobile-tab ${view === 'menu' ? 'active' : ''}`}
          onClick={handleMenuNavigation}
        >
          <HomeIcon size={20} />
          <span>Menu</span>
        </button>
        <button
          type="button"
          className={`sw-mobile-tab ${view === 'track' ? 'active' : ''}`}
          onClick={() => setView('track')}
        >
          <Compass size={20} />
          <span>Orders</span>
        </button>
        <button
          type="button"
          className={`sw-mobile-tab ${helpChatOpen ? 'active' : ''}`}
          onClick={() => setHelpChatOpen(true)}
        >
          <HelpCircle size={20} />
          <span>Help</span>
        </button>
        <button
          type="button"
          className={`sw-mobile-tab sw-mobile-cart-tab ${view === 'cart' ? 'active' : ''}`}
          onClick={() => setView('cart')}
        >
          <img src="/cart-icon.png" alt="" />
          <span>Cart</span>
          {cartCount > 0 && <span className="sw-mobile-cart-count">{cartCount}</span>}
        </button>
      </nav>

      <footer className="sw-footer">
        <div className="sw-container sw-footer-inner">
          <div className="sw-footer-brand-col">
            <h3>
              <img className="sw-footer-logo" src="/radha-swami-logo.jpg" alt="Radha Swami Sweets" />
              <span>
                {storeInfo?.shopName || 'Radha Swami Sweets'}{' '}
                <em className="sw-footer-tagline">— {storeInfo?.shopTagline || 'Making Moments'}</em>
              </span>
            </h3>
            <p className="sw-footer-cat">
              {storeInfo?.shopCategory || 'Bakery | Restaurant | Dairy | Snacks'}
            </p>
            <p className="sw-footer-addr">
              📍{' '}
              {storeInfo?.shopAddress ||
                'Shop No. 10–11, Tansen Complex, Sirmour Chowk, Rewa, Madhya Pradesh, India'}
            </p>
          </div>
          <div className="sw-footer-contact-col">
            <div className="sw-footer-links">
              <button type="button" className="sw-footer-about-btn" onClick={handleOpenAboutUs}>
                About Us
              </button>
              {(storeInfo?.contactPhones || ['9755310549', '9630093056']).map((phone) => (
                <a key={phone} href={`tel:+91${phone}`}>
                  📞 {phone}
                </a>
              ))}
              <a
                href={storeInfo?.instagramUrl || 'https://www.instagram.com/radhaswamisweetsrewa/'}
                target="_blank"
                rel="noopener noreferrer"
              >
                📸 {storeInfo?.instagramHandle || '@radhaswamisweetsrewa'}
              </a>
            </div>
            <div className="sw-footer-legal-row">
              <button type="button" onClick={() => handleOpenLegal('privacy')}>Privacy Policy</button>
              <span>·</span>
              <button type="button" onClick={() => handleOpenLegal('terms')}>Terms &amp; Conditions</button>
              <span>·</span>
              <button type="button" onClick={() => handleOpenLegal('refund')}>Refund Policy</button>
              <span>·</span>
              <button type="button" onClick={() => handleOpenLegal('shipping')}>Delivery Policy</button>
            </div>
            <span className="sw-footer-copy">
              © {new Date().getFullYear()} {storeInfo?.shopName || 'Radha Swami Sweets'} • Making Moments
            </span>
          </div>
        </div>
      </footer>

      {addressModalOpen && (
        <SwiggyAddressModal
          addresses={addresses}
          selectedAddress={selectedAddress}
          onSelectAddress={(addr) => {
            setSelectedAddress(addr);
            notify(`📍 Delivering to ${addr.label}: ${addr.street}`);
          }}
          onSaveNewAddress={(newAddr) => {
            setAddresses((prev) => [newAddr, ...prev]);
          }}
          onClose={() => setAddressModalOpen(false)}
        />
      )}

      {authModalOpen && (
        <GoogleAuthModal
          onClose={() => setAuthModalOpen(false)}
          onSuccess={(u) => {
            setUser(u);
            notify(`Signed in as ${u.name}`);
          }}
        />
      )}

      {profileModalOpen && user && (
        <UserProfileModal
          user={user}
          myOrders={myOrders}
          archiveSummary={archiveSummary}
          archivedOrders={archivedOrders}
          loadingArchivedOrders={loadingArchivedOrders}
          onLoadArchivedOrders={handleLoadArchivedOrders}
          onDownloadArchiveTxt={handleDownloadArchiveTxt}
          onReorder={handleReorderOrder}
          onCancelOrder={handleCancelOrder}
          onClose={() => setProfileModalOpen(false)}
          onOrdersLoaded={(freshOrders, freshArchiveSummary) => {
            setMyOrders(freshOrders);
            if (freshArchiveSummary) setArchiveSummary(freshArchiveSummary);
          }}
          onProfileUpdated={(updatedUser) => {
            setUser(updatedUser);
            if (updatedUser.savedAddress?.street && !selectedAddress) {
              setSelectedAddress({
                id: 'addr-profile',
                label: 'Home',
                street: updatedUser.savedAddress.street,
                landmark: updatedUser.savedAddress.landmark || '',
                city: updatedUser.savedAddress.city || 'Rewa',
                pincode: updatedUser.savedAddress.pincode || '486001'
              });
            }
            notify('Profile saved!');
          }}
          onTrackOrder={(order) => {
            setActiveTrackedOrder(order);
            setView('track');
          }}
          onLogout={() => {
            handleCustomerLogout();
            notify('Signed out');
          }}
        />
      )}

      {reviewProduct && (
        <ReviewsModal
          product={reviewProduct}
          user={user}
          onClose={() => setReviewProduct(null)}
          onReviewSubmitted={() => {
            fetchStoreData();
            notify('⭐ Review posted!');
          }}
        />
      )}
      <ChatWidget
        open={helpChatOpen}
        onOpenChange={setHelpChatOpen}
        storeInfo={storeInfo}
        hasCartBar={view === 'menu' && cartCount > 0}
      />
    </div>
  );
}
