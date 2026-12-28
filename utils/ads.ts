/** Mã nhà xuất bản AdSense. Đặt NEXT_PUBLIC_ADSENSE_CLIENT rỗng thì mọi quảng cáo tự ẩn. */
export const ADSENSE_CLIENT = (
  process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? "ca-pub-3463010229160172"
).trim();

/** data-ad-slot của từng đơn vị quảng cáo. Để trống thì vị trí đó không hiện. */
export const AD_SLOTS = {
  left: "2578371225",
  right: "2942643783",
  bottom: "5568807121",
};
