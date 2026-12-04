/** Fictional sample documents. Every name, number and reference here is invented. */

export type DocKind = "inv" | "pl" | "bl";
export type FieldKey = "consignee" | "qty" | "weight" | "value" | "container";
export type DocRow = { k: string; v: string; f?: FieldKey };

export const DOCS: Record<DocKind, { title: string; ref: string; rows: DocRow[] }> = {
  inv: {
    title: "Commercial Invoice",
    ref: "INV 2026 0412",
    rows: [
      { k: "Supplier", v: "Shenzhen Brightline Trading Co." },
      { k: "Consignee", v: "Karachi Home Imports (Pvt) Ltd", f: "consignee" },
      { k: "Goods", v: "LED desk lamps, model DL 220" },
      { k: "Quantity", v: "1,200 units", f: "qty" },
      { k: "Unit price", v: "USD 12.00" },
      { k: "Total value", v: "USD 14,400.00", f: "value" },
      { k: "Incoterms", v: "FOB Shenzhen" },
    ],
  },
  pl: {
    title: "Packing List",
    ref: "PL 2026 0412",
    rows: [
      { k: "Supplier", v: "Shenzhen Brightline Trading Co." },
      { k: "Consignee", v: "Karachi Home Imports (Pvt) Ltd", f: "consignee" },
      { k: "Goods", v: "LED desk lamps, model DL 220" },
      { k: "Quantity", v: "1,000 units", f: "qty" },
      { k: "Cartons", v: "50" },
      { k: "Gross weight", v: "1,150 kg", f: "weight" },
      { k: "Container", v: "TXQU 804512 3", f: "container" },
    ],
  },
  bl: {
    title: "Bill of Lading",
    ref: "BL 2026 0412",
    rows: [
      { k: "Shipper", v: "Shenzhen Brightline Trading Co." },
      { k: "Consignee", v: "Karachi Home Imports (Pvt) Ltd", f: "consignee" },
      { k: "Loading", v: "Shenzhen" },
      { k: "Discharge", v: "Karachi" },
      { k: "Packages", v: "50 cartons" },
      { k: "Gross weight", v: "1,150 kg", f: "weight" },
      { k: "Container / seal", v: "TXQU 804512 3 / SL 55120", f: "container" },
    ],
  },
};

/** Five row versions used in the Document Intelligence section (same row count per document). */
export const INTEL_ROWS: Record<DocKind, DocRow[]> = {
  inv: [
    { k: "Supplier", v: "Shenzhen Brightline Trading Co." },
    { k: "Consignee", v: "Karachi Home Imports (Pvt) Ltd", f: "consignee" },
    { k: "Quantity", v: "1,200 units", f: "qty" },
    { k: "Total value", v: "USD 14,400.00", f: "value" },
    { k: "Incoterms", v: "FOB Shenzhen" },
  ],
  pl: [
    { k: "Supplier", v: "Shenzhen Brightline Trading Co." },
    { k: "Consignee", v: "Karachi Home Imports (Pvt) Ltd", f: "consignee" },
    { k: "Quantity", v: "1,000 units", f: "qty" },
    { k: "Gross weight", v: "1,150 kg", f: "weight" },
    { k: "Container", v: "TXQU 804512 3", f: "container" },
  ],
  bl: [
    { k: "Shipper", v: "Shenzhen Brightline Trading Co." },
    { k: "Consignee", v: "Karachi Home Imports (Pvt) Ltd", f: "consignee" },
    { k: "Packages", v: "50 cartons" },
    { k: "Gross weight", v: "1,150 kg", f: "weight" },
    { k: "Container", v: "TXQU 804512 3", f: "container" },
  ],
};

export const CONTAINER_NO = "TXQU 804512 3";
