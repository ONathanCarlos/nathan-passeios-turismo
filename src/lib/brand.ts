/** Shared identity and booking destination; legacy CMS contact falls back to the current destination. */
export const BRAND_NAME = "Ônix Turismo Búzios";
export const BRAND_WEBSITE_URL = "https://onixturismobuzios.com.br";
export const INSTAGRAM_HANDLE = "@onixbuziosoficial";
export const INSTAGRAM_URL = "https://www.instagram.com/onixbuziosoficial/";
export const BOOKING_WHATSAPP = "5522998216796";

export const bookingWhatsApp = (configured?: string) => {
  const number = configured?.replace(/\D/g, "");
  return number && number !== "5522998216796" && number !== "5522932662509" ? number : BOOKING_WHATSAPP;
};
