import { lazy, Suspense, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Home from "./pages/Home.tsx";
import Index from "./pages/Index.tsx";
const Admin = lazy(() => import("./pages/Admin.tsx"));
const Pacotes = lazy(() => import("./pages/Pacotes.tsx"));
const PacoteDetalhes = lazy(() => import("./pages/PacoteDetalhes.tsx"));
const CruiseCalendar = lazy(() => import("./pages/CruiseCalendar.tsx"));
const Vouchers = lazy(() => import("./pages/Vouchers.tsx"));
const BookingTerms = lazy(() => import("./pages/BookingTerms.tsx"));
const SobreNos = lazy(() => import("./pages/SobreNos.tsx"));
import NotFound from "./pages/NotFound.tsx";
import { ScrollToTopFab } from "@/components/ScrollToTopFab";
import { GlobalFloatingActions } from "@/components/GlobalFloatingActions";
import { bootCmsCache, forceRefreshCms, subscribeCmsCache } from "@/lib/cmsCache";
import { initAdminAuth, useIsAdmin } from "@/lib/adminAuth";
import { isQr20Remembered, parseQrFromUrl } from "@/lib/qrPromo";

const testCheckout = import.meta.env.DEV && import.meta.env.VITE_ONIX_TEST_CHECKOUT === "1";
const TestCheckout = lazy(() => import("./pages/OnixTestCheckout.tsx").then(m => ({default:m.OnixTestCheckout})));
const TestCheckoutAdmin = lazy(() => import("./pages/OnixTestCheckout.tsx").then(m => ({default:m.OnixTestCheckoutAdmin})));
const TestCheckoutLinks = () => {
  const admin = useIsAdmin();
  const {pathname} = useLocation();
  if (pathname.includes("pagamento-teste") || pathname.includes("pagamentos-teste")) return null;
  if (!admin && !/^\/passeios\/escuna(?:\/reserva)?$/.test(pathname)) return null;
  return <aside className="mx-auto max-w-md p-4 text-center">
    <Link className="text-turquoise underline" to={admin?"/admin/pagamentos-teste":"/passeios/escuna/pagamento-teste"}>
      {admin?"ADM de pagamentos de teste":"Testar pagamento online da escuna"}
    </Link>
  </aside>;
};

const queryClient = new QueryClient();

/**
 * Se o visitante entrar em outra rota com um QR promocional válido,
 * leva-o à Home preservando os parâmetros da URL.
 */
const QrPromoRouteGuard = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    // An inactive row can stop being visible under the public modal read policy.
    const refreshCampaign = () => {
      if (document.visibilityState === "visible" && isQr20Remembered()) void forceRefreshCms.modais();
    };
    window.addEventListener("focus", refreshCampaign);
    const timer = window.setInterval(refreshCampaign, 60_000);
    return () => {
      window.removeEventListener("focus", refreshCampaign);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const parsed = parseQrFromUrl();
    const validPromo = !!parsed;

    if (parsed?.campaign === "qr20" && location.pathname !== "/qr20") {
      const search = new URLSearchParams(location.search);
      search.delete("promo");
      search.delete("qr");
      const query = search.toString();
      navigate({ pathname: "/qr20", search: query ? `?${query}` : "", hash: location.hash }, { replace: true });
    } else if (validPromo && !parsed?.tourKey && location.pathname !== "/" && parsed?.campaign !== "qr20") {
      const search = `?promo=${parsed!.campaign}`;
      navigate(
        {
          pathname: "/",
          search,
          hash: location.hash,
        },
        { replace: true },
      );
    }
  }, [location.pathname, location.search, location.hash, navigate]);

  return null;
};

const CmsCacheBoot = ({ children }: { children: React.ReactNode }) => {
  const [, force] = useState(0);

  useEffect(() => {
    bootCmsCache();
    initAdminAuth();

    const unsub = subscribeCmsCache(() => force((x) => x + 1));

    return () => {
      unsub();
    };
  }, []);

  return <>{children}</>;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />

      <CmsCacheBoot>
        <BrowserRouter>
          <QrPromoRouteGuard />

          <Suspense fallback={null}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/qr20" element={<Home />} />
              <Route path="/qr:percent" element={<Home />} />
              <Route path="/passeios" element={<Index />} />
              <Route path="/passeios/:tourKey" element={<Index />} />
              <Route path="/passeios/:tourKey/:promoCode" element={<Index />} />
              <Route path="/passeios/:tourKey/reserva" element={<Index bookingRoute />} />
              <Route path="/passeios/:tourKey/:promoCode/reserva" element={<Index bookingRoute />} />
              <Route path="/pacotes" element={<Pacotes />} />
              <Route path="/pacotes/:key" element={<PacoteDetalhes />} />
              <Route path="/sobre-nos" element={<SobreNos />} />
              <Route path="/calendario-cruzeiros-2026-2027" element={<CruiseCalendar />} />
              <Route path="/v" element={<Vouchers />} />
              <Route path="/vouchers" element={<Vouchers />} />
              <Route path="/termos-de-uso" element={<BookingTerms />} />
              <Route path="/admin" element={<Admin />} />
              {testCheckout && <Route path="/passeios/escuna/pagamento-teste" element={<TestCheckout />} />}
              {testCheckout && <Route path="/admin/pagamentos-teste" element={<TestCheckoutAdmin />} />}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>

          {testCheckout && <TestCheckoutLinks />}
          <GlobalFloatingActions />
          <ScrollToTopFab />
        </BrowserRouter>
      </CmsCacheBoot>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
