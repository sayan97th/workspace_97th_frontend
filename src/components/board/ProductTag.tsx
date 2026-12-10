import React from "react";

export type ProductTagProps = {
  label: string;
};

/** Blue pill used for the "Product(s)" column tags (SEO, Ads, Content, …). */
const ProductTag: React.FC<ProductTagProps> = ({ label }) => (
  <span className="whitespace-nowrap rounded-md border border-accent-500/[0.28] bg-accent-500/[0.14] px-[9px] py-0.5 text-[11.5px] font-semibold text-accent-300">
    {label}
  </span>
);

/**
 * Neutral "+N" overflow badge shown after a truncated tag/avatar list. Only
 * used inside `BoardValueCell`'s cell editors, so it's on the boardtree
 * palette rather than the app-wide shell tokens.
 */
export const OverflowBadge: React.FC<{ label: string }> = ({ label }) => (
  <span className="rounded-md bg-boardtree-hover px-1.5 py-0.5 text-[11px] font-semibold text-boardtree-text-muted">
    {label}
  </span>
);

export default ProductTag;
