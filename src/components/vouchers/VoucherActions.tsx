import type { RefObject } from "react";
import { toPng } from "html-to-image";
import { jsPDF } from "jspdf";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { Lang } from "@/lib/i18n";
import { VOUCHER_COPY } from "@/lib/vouchers";
import { Download, FileDown, Printer, Share2 } from "lucide-react";

const safeFilePart = (value: string) => value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "onix-voucher";

export const VoucherActions = ({
  elementRef,
  lang,
  filename,
  shareUrl,
  shareText,
}: {
  elementRef: RefObject<HTMLDivElement>;
  lang: Lang;
  filename: string;
  shareUrl: string;
  shareText?: string;
}) => {
  const copy = VOUCHER_COPY[lang];
  const makePng = async () => {
    const element = elementRef.current;
    if (!element) throw new Error("voucher_not_ready");
    await document.fonts.ready;
    // Measure the displayed layout after the current CMS cover has loaded.
    // No fixed height: long translated labels and customer names must not clip.
    const images = Array.from(element.querySelectorAll("img"));
    try {
      await Promise.all(images.map(img => img.decode()));
    } catch {
      // React may replace a failed image with its branded empty state.
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    const bounds = element.getBoundingClientRect();
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    if (!width || !height) throw new Error("voucher_not_ready");
    const links = Array.from(element.querySelectorAll<HTMLAnchorElement>("a[href]")).map(a => {
      const r = a.getBoundingClientRect();
      return { x: r.left - bounds.left, y: r.top - bounds.top, w: r.width, h: r.height, url: a.href };
    });
    const dataUrl = await toPng(element, {
      cacheBust: false,
      width,
      height,
      pixelRatio: Math.min(3, 1080 / width),
      backgroundColor: "#07121b",
      style: { width: `${width}px`, height: `${height}px`, boxSizing: "border-box", margin: "0", transform: "none" },
    });
    return { dataUrl, width, height, links };
  };

  const downloadPng = async () => {
    try {
      const { dataUrl } = await makePng();
      const link = document.createElement("a");
      link.download = `${safeFilePart(filename)}.png`;
      link.href = dataUrl;
      link.click();
    } catch {
      toast.error(lang === "pt" ? "Não foi possível preparar a imagem. Tente novamente." : "Could not prepare the image. Please try again.");
    }
  };

  const downloadPdf = async () => {
    try {
      const { dataUrl, width, height, links } = await makePng();
      const scale = Math.min(210 / width, 380 / height);
      const pageWidth = width * scale;
      const pageHeight = height * scale;
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [pageWidth, pageHeight], compress: true });
      pdf.addImage(dataUrl, "PNG", 0, 0, pageWidth, pageHeight, undefined, "FAST");
      links.forEach(({ x, y, w, h, url }) => pdf.link(x * scale, y * scale, w * scale, h * scale, { url }));
      pdf.save(`${safeFilePart(filename)}.pdf`);
    } catch {
      toast.error(lang === "pt" ? "Não foi possível preparar o PDF. Tente novamente." : "Could not prepare the PDF. Please try again.");
    }
  };

  const share = async () => {
    try {
      const { dataUrl } = await makePng();
      const response = await fetch(dataUrl);
      const blob = await response.blob();
      const file = new File([blob], `${safeFilePart(filename)}.png`, { type: "image/png" });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: copy.shareTitle, text: shareText ?? copy.bookingNotice, url: shareUrl, files: [file] });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        toast.success(copy.copied);
        return;
      }
      window.prompt(copy.share, shareUrl);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(shareUrl);
        toast.success(copy.copied);
      } catch {
        window.prompt(copy.share, shareUrl);
      }
    }
  };

  return (
    <div className="no-print grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Button type="button" variant="outline" onClick={downloadPng} className="min-h-11 border-turquoise/30 bg-night/60 text-foreground">
        <Download className="mr-2 h-4 w-4" />{copy.downloadPng}
      </Button>
      <Button type="button" variant="outline" onClick={downloadPdf} className="min-h-11 border-turquoise/30 bg-night/60 text-foreground">
        <FileDown className="mr-2 h-4 w-4" />{copy.downloadPdf}
      </Button>
      <Button type="button" variant="outline" onClick={share} className="min-h-11 border-turquoise/30 bg-night/60 text-foreground">
        <Share2 className="mr-2 h-4 w-4" />{copy.share}
      </Button>
      <Button type="button" variant="outline" onClick={() => window.print()} className="min-h-11 border-turquoise/30 bg-night/60 text-foreground">
        <Printer className="mr-2 h-4 w-4" />{copy.print}
      </Button>
    </div>
  );
};
