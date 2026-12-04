/**
 * Site level constants. Change these first.
 */

export const BRAND_NAME = "Clearlane";

export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");

export const APP_HOME_HREF = `${APP_URL}/overview`;
export const LOGIN_HREF = `${APP_URL}/login`;
export const SIGNUP_HREF = `${APP_URL}/login?mode=register`;

// Primary CTAs route directly into the Clearlane application.
export const GET_STARTED_HREF = SIGNUP_HREF;
export const CONTACT_HREF = SIGNUP_HREF;

export const NAV_LINKS = [
  { label: "About", href: "#about" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Verification", href: "#verification" },
  { label: "Compliance", href: "#compliance" },
  { label: "WhatsApp", href: "#whatsapp" },
] as const;

export const SITE = {
  title: "Import documents. Verified before customs.",
  description:
    "AI document verification for Pakistani importers and clearing agents. Check supplier invoices, packing lists and bills of lading against each other before your Goods Declaration is filed.",
  supporting:
    "Send your supplier's invoice, packing list and bill of lading on WhatsApp. We catch every mismatch and missing permit before your Goods Declaration is filed, and explain it in Urdu with the rule behind each flag.",
} as const;
