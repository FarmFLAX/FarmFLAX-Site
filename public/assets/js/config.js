// FarmFLAX site settings. Edit these values, save, and push: the site updates on its own.
window.FF_CONFIG = {
  brand: "FarmFLAX",
  tagline: "Feel Life At eXcellence",

  // Customer-facing WhatsApp number (country code + number, no + or spaces).
  whatsapp: "918826598018",

  // Shown in the footer and on policy pages. Replace the [ ] placeholders.
  email: "support@farmflax.com",      // orders, returns, help
  infoEmail: "info@farmflax.com",     // general, bulk and business enquiries
  phoneDisplay: "+91 88265 98018",
  address: "H No 29, Allipur, Mandola, Tronica City, Ghaziabad, Uttar Pradesh 201102",
  legalName: "FARMFLAX PRIVATE LIMITED",
  gstin: "09AAHCF2091A1ZX",
  fssai: "[FSSAI NUMBER]",

  // Shipping rules (in rupees). Keep in sync with functions/api/order.js.
  freeShippingAbove: 499,
  shippingFee: 49,

  // Turn on once the HDFC payment gateway is set up (see README).
  onlinePayment: false,
  // Cash on delivery.
  cod: false,

  // While true, a banner tells visitors that prices are samples.
  preview: true
};
