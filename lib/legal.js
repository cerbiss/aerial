// Who runs the site, for the privacy notice and the terms. Set these in the hosting environment (see .env.example);
// they are read when the site is built. Nothing here is invented: whatever is missing is shown as missing,
// so the pages cannot quietly go live without a data controller.
export const OPERATOR = {
  name: process.env.LEGAL_NAME || '',          // person or company that sells the service
  email: process.env.LEGAL_EMAIL || '',        // where customers write: privacy requests, withdrawal, refunds
  address: process.env.LEGAL_ADDRESS || '',    // street, postcode, town (registered office or residence)
  vat: process.env.LEGAL_VAT || '',            // partita IVA or codice fiscale, if you have one to show
};

export const OPERATOR_READY = Boolean(OPERATOR.name && OPERATOR.email && OPERATOR.address);

export const LEGAL_UPDATED = '24 dicembre 2026';
export const LEGAL_UPDATED_EN = '24 December 2026';
