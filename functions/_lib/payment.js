// HDFC payment gateway adapter. Fill in once HDFC shares the integration kit.
// Keep merchant ID / keys only in Cloudflare secrets (HDFC_MERCHANT_ID, HDFC_KEY, ...), never in code.

export function paymentConfigured(env) {
  return Boolean(env.HDFC_MERCHANT_ID && env.HDFC_KEY);
}

// Returns { payUrl } to send the customer to the bank's payment page.
export async function createPaymentSession(env, order, request) {
  // TODO: call HDFC's create-order / session API with order.orderId and order.total,
  // with return URL new URL("/api/payment-return", request.url).
  throw new Error("HDFC payment gateway not set up yet");
}

// Verify the bank's response on return. Returns { ok, orderId }.
export async function verifyPayment(env, params) {
  // TODO: verify the signature/checksum with HDFC's kit before trusting the result.
  return { ok: false, orderId: params.get("order") || "" };
}
