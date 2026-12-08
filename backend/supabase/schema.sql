-- Radha Swami Sweets — Complete Supabase PostgreSQL Schema
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Safe to re-run (uses IF NOT EXISTS).

-- 1. Products Catalog
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'Sweets',
      'Cakes',
      'Dry Fruits',
      'Gift Hampers',
      'Namkeen',
      'Cookies',
      'Breads',
      'Rusks',
      'Kulfi',
      'Ice Cream'
    )
  ),
  description TEXT NOT NULL,
  image TEXT NOT NULL,
  badge TEXT NOT NULL DEFAULT '',
  in_stock BOOLEAN NOT NULL DEFAULT TRUE,
  is_veg BOOLEAN NOT NULL DEFAULT TRUE,
  prep_time_mins INTEGER NOT NULL DEFAULT 15,
  prices JSONB NOT NULL DEFAULT '{}'::jsonb,
  portion_notes JSONB NOT NULL DEFAULT '{"piece":"1 Piece (Single Pc)","full":"Full Plate","half":"Half Plate"}'::jsonb,
  rating NUMERIC NOT NULL DEFAULT 4.8,
  review_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category);
CREATE INDEX IF NOT EXISTS idx_products_created_at ON public.products (created_at DESC);

-- 2. Promo Coupons
CREATE TABLE IF NOT EXISTS public.coupons (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'flat')),
  discount_value NUMERIC NOT NULL CHECK (discount_value >= 1),
  min_order_amount NUMERIC NOT NULL DEFAULT 0,
  max_discount NUMERIC,
  description TEXT NOT NULL DEFAULT '',
  valid_until TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  usage_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Store Delivery, Branding & Admin Password Config (single row id = 'default')
CREATE TABLE IF NOT EXISTS public.delivery_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  shop_name TEXT NOT NULL DEFAULT 'Radha Swami Sweets',
  shop_tagline TEXT NOT NULL DEFAULT 'Making Moments',
  shop_category TEXT NOT NULL DEFAULT 'Bakery | Restaurant | Dairy | Snacks',
  shop_address TEXT NOT NULL DEFAULT 'Shop No. 10–11, Tansen Complex, Sirmour Chowk, Rewa, Madhya Pradesh, India',
  contact_phones JSONB NOT NULL DEFAULT '["9755310549","9630093056"]'::jsonb,
  instagram_handle TEXT NOT NULL DEFAULT '@radhaswamisweetsrewa',
  instagram_url TEXT NOT NULL DEFAULT 'https://www.instagram.com/radhaswamisweetsrewa/',
  shop_lat DOUBLE PRECISION NOT NULL DEFAULT 24.5315,
  shop_lng DOUBLE PRECISION NOT NULL DEFAULT 81.2942,
  is_store_open BOOLEAN NOT NULL DEFAULT TRUE,
  cash_on_delivery_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  base_distance_km NUMERIC NOT NULL DEFAULT 2,
  base_fee NUMERIC NOT NULL DEFAULT 25,
  per_km_fee NUMERIC NOT NULL DEFAULT 8,
  packaging_charge NUMERIC NOT NULL DEFAULT 0,
  free_delivery_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  free_delivery_min_order NUMERIC NOT NULL DEFAULT 999,
  max_delivery_distance_km NUMERIC NOT NULL DEFAULT 20,
  brand_v3_migrated BOOLEAN NOT NULL DEFAULT TRUE,
  admin_password_hash TEXT NOT NULL DEFAULT '',
  admin_password_salt TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Users (Customers & Admins)
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  password_hash TEXT NOT NULL DEFAULT '',
  password_salt TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '',
  google_id TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  phone TEXT NOT NULL DEFAULT '',
  saved_address JSONB NOT NULL DEFAULT '{"street":"","landmark":"","city":"Rewa","pincode":"486001","distanceKm":3.5}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_phone ON public.users (phone);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON public.users (created_at DESC);

-- 5. Orders & Live Tracking + Delivery OTP
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  order_number TEXT UNIQUE NOT NULL,
  customer_id TEXT NOT NULL DEFAULT '',
  customer_email TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  user_data JSONB NOT NULL,
  items JSONB NOT NULL,
  subtotal NUMERIC NOT NULL,
  coupon_code TEXT NOT NULL DEFAULT '',
  discount_amount NUMERIC NOT NULL DEFAULT 0,
  distance_km NUMERIC NOT NULL DEFAULT 0,
  delivery_charge NUMERIC NOT NULL DEFAULT 0,
  packaging_charge NUMERIC NOT NULL DEFAULT 0,
  total_amount NUMERIC NOT NULL,
  cooking_instructions TEXT NOT NULL DEFAULT '',
  no_contact_delivery BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_agent_phone TEXT NOT NULL DEFAULT '',
  delivery_otp TEXT NOT NULL DEFAULT '',
  delivery_otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  tracking_token TEXT NOT NULL DEFAULT '',
  whatsapp_notification_status TEXT NOT NULL DEFAULT 'not_requested' CHECK (
    whatsapp_notification_status IN ('not_requested', 'waiting_for_agent', 'sending', 'sent', 'failed')
  ),
  whatsapp_notification_sent_for TEXT NOT NULL DEFAULT '',
  delivery_address JSONB NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'UPI' CHECK (
    payment_method IN ('UPI', 'Card', 'Netbanking', 'Razorpay', 'Cash on Delivery')
  ),
  payment_status TEXT NOT NULL DEFAULT 'Paid' CHECK (
    payment_status IN ('Paid', 'COD Pending')
  ),
  payment_id TEXT NOT NULL DEFAULT '',
  gateway_order_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (
    status IN ('Pending', 'Accepted', 'Preparing', 'Out for Delivery', 'Delivered', 'Cancelled')
  ),
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  estimated_minutes INTEGER NOT NULL DEFAULT 28,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON public.orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON public.orders (customer_email);
CREATE INDEX IF NOT EXISTS idx_orders_customer_phone ON public.orders (customer_phone);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);

-- 6. Product Reviews
CREATE TABLE IF NOT EXISTS public.reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  order_number TEXT NOT NULL DEFAULT '',
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL DEFAULT '',
  user_avatar TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL,
  admin_reply TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_product_id ON public.reviews (product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_created_at ON public.reviews (created_at DESC);

-- 7. Razorpay Server-Side Verified Checkout Sessions
CREATE TABLE IF NOT EXISTS public.checkout_sessions (
  gateway_order_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'created' CHECK (
    status IN ('created', 'verified', 'processing', 'consumed')
  ),
  amount_paise INTEGER NOT NULL,
  order_data JSONB NOT NULL,
  payment_id TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT '',
  created_order JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_checkout_sessions_created_at ON public.checkout_sessions (created_at DESC);

-- 8. Real-Time Sync State (single row id = 'global')
CREATE TABLE IF NOT EXISTS public.sync_state (
  id TEXT PRIMARY KEY DEFAULT 'global',
  version INTEGER NOT NULL DEFAULT 1,
  last_event JSONB NOT NULL DEFAULT '{"event":"init","version":1}'::jsonb,
  events JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Chatbot Support Enquiries & Cancellation Requests (single row id = 'default')
CREATE TABLE IF NOT EXISTS public.chat_data (
  id TEXT PRIMARY KEY DEFAULT 'default',
  cancellations JSONB NOT NULL DEFAULT '[]'::jsonb,
  enquiries JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Atomic Real-Time Sync Version Bump RPC
CREATE OR REPLACE FUNCTION public.bump_sync_state(p_event TEXT, p_timestamp BIGINT)
RETURNS TABLE(version INTEGER, last_event JSONB, events JSONB)
LANGUAGE plpgsql
AS $$
DECLARE
  v_row public.sync_state%ROWTYPE;
  v_next_version INTEGER;
  v_entry JSONB;
  v_events JSONB;
BEGIN
  INSERT INTO public.sync_state (id, version, last_event, events, updated_at)
  VALUES (
    'global',
    1,
    jsonb_build_object('event', 'init', 'version', 1, 'timestamp', p_timestamp),
    '[]'::jsonb,
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_row FROM public.sync_state WHERE id = 'global' FOR UPDATE;
  v_next_version := COALESCE(v_row.version, 1) + 1;
  v_entry := jsonb_build_object('event', p_event, 'version', v_next_version, 'timestamp', p_timestamp);

  SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
  INTO v_events
  FROM (
    SELECT elem
    FROM jsonb_array_elements(COALESCE(v_row.events, '[]'::jsonb) || jsonb_build_array(v_entry)) WITH ORDINALITY AS t(elem, ord)
    ORDER BY ord DESC
    LIMIT 50
  ) sub;

  UPDATE public.sync_state
  SET version = v_next_version,
      last_event = v_entry,
      events = (
        SELECT COALESCE(jsonb_agg(elem ORDER BY ord), '[]'::jsonb)
        FROM (
          SELECT elem, ord
          FROM jsonb_array_elements(COALESCE(v_row.events, '[]'::jsonb) || jsonb_build_array(v_entry)) WITH ORDINALITY AS t(elem, ord)
          ORDER BY ord DESC
          LIMIT 50
        ) sub2
      ),
      updated_at = NOW()
  WHERE id = 'global'
  RETURNING public.sync_state.version, public.sync_state.last_event, public.sync_state.events
  INTO version, last_event, events;

  RETURN NEXT;
END;
$$;

-- Enable Row Level Security (only backend SUPABASE_SECRET_KEY / service_role accesses these tables)
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_data ENABLE ROW LEVEL SECURITY;
