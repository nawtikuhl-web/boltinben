// Stripe payment links for every plan and option.
// One option per plan for now (Ben, 24 Nov 2026): the PDF, with the
// Ultimate Running Bible free. plan and voice are kept for the TrainingPeaks
// upsell later; nothing on the pages links to them at the moment.
//   pdf   = The PDF (+ the Ultimate Running Bible, sent by the Sparkies webhook)
//   plan  = PDF + Training Plan (not shown)
//   voice = PDF + Training Plan + Voice Feedback (not shown)
window.BB_CHECKOUT = {
  'zero-to-runner': { pdf: 'https://buy.stripe.com/14A5kw1OF4Ui8PkaofaZi0v', plan: '', voice: '' },
  // Run Faster in 30 Days at /run-faster (US$29 since 10 Dec 2026, was A$29; success URL /run-faster/thanks).
  // pdf = the full-price link; local = the price by country tier (geo.js);
  // watch, watchPrice, watchLocal = the TrainingPeaks upsell on the thank-you page.
  // plan and voice are the old Sparkies editions, kept but not shown.
  'run-faster': { pdf: 'https://buy.stripe.com/eVqbIUgJzaeC0iOcwnaZi16',
    local: { 2: { price: 17, link: 'https://buy.stripe.com/9B69AMdxnbiG4z4fIzaZi17' }, 3: { price: 12, link: 'https://buy.stripe.com/dRmeV69h7dqOd5A3ZRaZi18' } },
    watch: 'https://buy.stripe.com/8x26oA3WN4Ui9TocwnaZi0O', watchPrice: '$29',
    watchLocal: { 2: { price: 17, link: 'https://buy.stripe.com/9B600cctjgD0ghMbsjaZi0P' }, 3: { price: 12, link: 'https://buy.stripe.com/eVqdR2bpfeuS1mS9kbaZi0Q' } },
    plan: 'https://buy.stripe.com/3cI14gctj4UighMcwnaZi0x', voice: 'https://buy.stripe.com/bJe4gsdxn9ay0iOcwnaZi0y' },
  // 5K, 10K, 21K and marathon: US$29 since 10 Dec 2026 (were A$19).
  // watch = the US$29 TrainingPeaks upsell on each thank-you page (11 Dec 2026), a payment
  // link with metadata product_key = plan_5k_watch, plan_10k_watch, plan_half_watch or
  // plan_marathon_watch, coming back to /<plan>/watch?paid=1. Empty = the offer is hidden.
  '5k': { watch: '', watchPrice: '$29', pdf: 'https://buy.stripe.com/5kQ4gs1OFgD0c1w3ZRaZi19', plan: '', voice: '' },
  '10k': { watch: '', watchPrice: '$29', pdf: 'https://buy.stripe.com/3cIdR278Z72qe9EdAraZi1a', plan: '', voice: '' },
  '21k': { watch: '', watchPrice: '$29', pdf: 'https://buy.stripe.com/28EdR28d33Qe6HceEvaZi1b', plan: '', voice: '' },
  // The Base Builder Bible at /base-builder (US$19, success URL /base-builder/thanks).
  // pdf = the Stripe link for every buy button. watch = the TrainingPeaks
  // upsell on the thank-you page, watchPrice its label, e.g. 'US$29'.
  // Empty links fall back to an email to Ben.
  // local: the book's price by country tier (netlify/functions/geo.js picks
  // the tier from the visitor's IP). Tier 1 is pdf, the full US$19.
  'base-builder': { pdf: 'https://buy.stripe.com/8x214gbpf86uaXs0NFaZi0F',
    local: { 2: { price: 11, link: 'https://buy.stripe.com/9B66oAgJz5Ym9To9kbaZi0H' }, 3: { price: 8, link: 'https://buy.stripe.com/4gM3co2SJ4UiaXs67ZaZi0I' } }, watch: 'https://buy.stripe.com/aFabIU0KBaeC0iO0NFaZi0G', watchPrice: '$29',
    watchLocal: { 2: { price: 17, link: 'https://buy.stripe.com/bJe6oA2SJ72qaXs0NFaZi0J' }, 3: { price: 12, link: 'https://buy.stripe.com/9B69AM64VeuSc1w67ZaZi0K' } } },
  // All plans bundle at /bundle (US$79, success URL /bundle/thanks): every plan,
  // watch versions and the Ultimate Running Bible. local = price by country tier.
  'bundle': { pdf: 'https://buy.stripe.com/00w7sEfFvaeC4z43ZRaZi13',
    local: { 2: { price: 47, link: 'https://buy.stripe.com/bJeaEQ9h7aeC6HcdAraZi14' }, 3: { price: 32, link: 'https://buy.stripe.com/eVq00c78ZgD0c1w9kbaZi15' } } },
  'marathon': { watch: '', watchPrice: '$29', pdf: 'https://buy.stripe.com/8x28wI3WN3Qe9To9kbaZi1c', plan: '', voice: '' }
};
