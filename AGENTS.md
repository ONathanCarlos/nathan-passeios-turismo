# Architecture rules

- Share booking contact resolution through the brand module so support and reservation links use the same current contact without changing reservation calculations.
- Share tour photo fitting and gallery limits through the tour media module; use Embla for touch navigation so catalog and details keep identical media behavior.
- StandardForm WhatsApp fixed-coupon lines must use the calculated priceInfo.discount, like the summary, so passenger counts and fare caps stay consistent without recalculating prices.

- Date availability uses private seat confirmations and reviewed external occupancy; only authenticated admin-data calls service-role RPCs, and public tour-availability returns aggregates to avoid exposing reservation data.
