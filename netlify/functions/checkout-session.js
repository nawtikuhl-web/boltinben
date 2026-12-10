// netlify/functions/checkout-session.js
// POST /api/checkout-session  { product }
// Starts a Stripe Checkout that opens on the page itself (embedded), so a
// buyer never leaves boltin.io (Ben, 27 Nov 2026: 33 of 38 people who tapped
// buy left at Stripe's hosted checkout).
//
// The price tier is decided here from the visitor's country (the same list as
// /api/geo), never from anything the page sends. The session carries the same
// metadata as the payment links, so the Sparkies webhook delivers the books
// exactly as before.
//
// Environment variables (Netlify > Site configuration > Environment variables):
//   STRIPE_SECRET_KEY        a restricted key that can write Checkout Sessions
//   STRIPE_PUBLISHABLE_KEY   the pk_live_ key, sent to the page for Stripe.js
// If either is missing, or Stripe refuses, the page falls back to the payment link.

const geo = require('./geo');

const SITE = 'https://boltin.io';
const PRODUCTS = {
  'base-builder': {
    prices: { 1: 'price_1UfTFe5D7fRKN8PPRkXkN2I9', 2: 'price_1UfWNW5D7fRKN8PPwuqvEPKN', 3: 'price_1UfWNb5D7fRKN8PPH902lce2' },
    metadata: { product_key: 'plan_base_builder' }, back: '/base-builder/thanks'
  },
  'run-faster': {
    prices: { 1: 'price_1UkzdV5D7fRKN8PPZu0YXD9x', 2: 'price_1UkzdX5D7fRKN8PPuXKcxqWS', 3: 'price_1UkzdZ5D7fRKN8PPsbIYaQeL' },
    metadata: { product_key: 'plan_rf30', edition: 'plan' }, back: '/run-faster/thanks'
  },
  // The 5K Bible (US$29, one price for every country)
  '5k': {
    prices: { 1: 'price_1Ukzdb5D7fRKN8PPFMtNCAy1' },
    metadata: { product_key: 'plan_5k_bible' }, back: '/5k/thanks'
  },
  '10k': { prices: { 1: 'price_1Ukzdc5D7fRKN8PPr3ryXjer' }, metadata: { product_key: 'plan_10k_bible' }, back: '/10k/thanks' },
  '21k': { prices: { 1: 'price_1Ukzde5D7fRKN8PPU0q1Irdi' }, metadata: { product_key: 'plan_half21' }, back: '/21k/thanks' },
  'marathon': { prices: { 1: 'price_1Ukzdf5D7fRKN8PPZhY0Udpi' }, metadata: { product_key: 'plan_marathon_bible' }, back: '/marathon/thanks' },
  // every plan in one payment (US$79, US$47, US$32)
  'bundle': {
    prices: { 1: 'price_1Ukzbg5D7fRKN8PPmHc3ed50', 2: 'price_1Ukzd05D7fRKN8PPOeGVAOQF', 3: 'price_1UkzdT5D7fRKN8PPCQiC0cVt' },
    metadata: { product_key: 'bundle_all_plans' }, back: '/bundle/thanks'
  }
};

function reply(code, body) {
  return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { ok: false });
  let input = {};
  try { input = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { ok: false }); }
  const product = PRODUCTS[input.product];
  if (!product) return reply(400, { ok: false, error: 'unknown product' });
  const key = process.env.STRIPE_SECRET_KEY, pk = process.env.STRIPE_PUBLISHABLE_KEY;
  if (!key || !pk) { console.error('[checkout] missing', !key ? 'STRIPE_SECRET_KEY' : 'STRIPE_PUBLISHABLE_KEY'); return reply(503, { ok: false, error: !key ? 'no secret key' : 'no publishable key' }); }

  const tier = geo.tierOf(geo.countryOf(event.headers));
  const meta = Object.assign({}, product.metadata, { tier: String(tier), site: 'boltin', checkout: 'embedded' });
  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('line_items[0][price]', product.prices[tier] || product.prices[1]);
  form.set('line_items[0][quantity]', '1');
  form.set('return_url', SITE + product.back + '?session_id={CHECKOUT_SESSION_ID}');
  Object.keys(meta).forEach(k => { form.set('metadata[' + k + ']', meta[k]); form.set('payment_intent_data[metadata][' + k + ']', meta[k]); });

  // Stripe renamed this value: newer API versions call it "embedded_page",
  // older ones "embedded". The account's default version decides which is
  // accepted, so try the new name and fall back to the old one.
  async function create(uiMode) {
    form.set('ui_mode', uiMode);
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString()
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }
  try {
    let r = await create('embedded_page');
    if (!r.res.ok && r.data && r.data.error && r.data.error.param === 'ui_mode') r = await create('embedded');
    if (!r.res.ok || !r.data.client_secret) {
      const err = (r.data && r.data.error) || {};
      console.error('[checkout] Stripe said', r.res.status, err.type, err.code, err.param, err.message);
      // the reason goes back to the page (and into Plausible) so a silent fallback can be diagnosed
      return reply(502, { ok: false, error: ('stripe ' + r.res.status + ' ' + (err.code || err.type || '') + ' ' + (err.param || '')).trim().slice(0, 60) });
    }
    return reply(200, { ok: true, clientSecret: r.data.client_secret, pk: pk, tier: tier });
  } catch (e) {
    console.error('[checkout]', e && e.message);
    return reply(502, { ok: false, error: 'stripe unreachable' });
  }
};
