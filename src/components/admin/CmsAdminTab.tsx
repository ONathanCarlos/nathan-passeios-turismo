// ============================================================
// CMS Admin Tab — gerencia tours, modais, configuração global
// e upload de mídia direto no Supabase. Tudo persiste após salvar.
// ============================================================
import { useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Upload, Trash2, Save, Plus, Loader2, HelpCircle, CheckCircle2,
} from "lucide-react";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  useTours, useModais, useConfig,
  useUpsertTour, useDeleteTour, useUpsertModal, useDeleteModal,
  useUpsertConfig,
  uploadMedia, deleteMedia, type CmsTour, type CmsModal,
} from "@/lib/cms";

import { quoteQr20, QR20_KEY, QR20_PERCENT, QR20_TOURS, readQr20Campaign, type Qr20Tour } from "@/lib/qr20Campaign";

// ---------------- Sub: Help Tooltip ----------------
const HelpTooltip = ({ children }: { children: React.ReactNode }) => (
  <TooltipProvider delayDuration={200}>
    <Tooltip>
      <TooltipTrigger asChild>
        <HelpCircle className="h-3.5 w-3.5 text-muted-foreground hover:text-turquoise-glow cursor-help inline-block ml-1" />
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs text-xs leading-relaxed">
        {children}
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
);

// ---------------- Sub: Tour Editor ----------------
const TourRow = ({ t }: { t: CmsTour }) => {
  const upsert = useUpsertTour();
  const del = useDeleteTour();
  const [draft, setDraft] = useState<CmsTour>(t);
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const mediaBusy = useRef(false);
  const busy = uploading || upsert.isPending;
  const mediaSchemaReady = Object.prototype.hasOwnProperty.call(draft, "gallery_imagens")
    && Object.prototype.hasOwnProperty.call(draft, "video_2_url");

  const update = <K extends keyof CmsTour>(key: K, value: CmsTour[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    try {
      await upsert.mutateAsync(draft);
      setSaved(true);
      toast.success("Alterações salvas e publicadas");
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar. Tente novamente.");
    }
  };
  const onUpload = async (file: File, kind: "imagem_url" | "video_url" | "video_2_url", galleryIndex?: number) => {
    if (mediaBusy.current || upsert.isPending) return;
    if (!mediaSchemaReady && (galleryIndex !== undefined || kind === "video_2_url")) {
      toast.error("Fotos extras e Vídeo 2 estarão disponíveis após a atualização do banco.");
      return;
    }
    let uploadedUrl: string | null = null;
    try {
      mediaBusy.current = true;
      setUploading(true);
      const url = await uploadMedia(file, kind.includes("video") ? "videos" : "tours");
      uploadedUrl = url;
      const next = galleryIndex === undefined
        ? { ...draft, [kind]: url }
        : (() => {
            const gallery = [...(draft.gallery_imagens ?? [])];
            while (gallery.length <= galleryIndex) gallery.push("");
            gallery[galleryIndex] = url;
            return { ...draft, gallery_imagens: gallery };
          })();
      await upsert.mutateAsync(next);
      setDraft(next);
      toast.success("Mídia enviada e publicada");
    } catch (e: any) {
      if (uploadedUrl) await deleteMedia(uploadedUrl).catch(() => undefined);
      toast.error(e?.message || "Não foi possível salvar a mídia. Tente novamente.");
    }
    finally { mediaBusy.current = false; setUploading(false); }
  };
  const removeMedia = async (url: string | null | undefined, kind: "imagem_url" | "video_url" | "video_2_url", galleryIndex?: number) => {
    if (mediaBusy.current || upsert.isPending) return;
    mediaBusy.current = true;
    setUploading(true);
    try {
    const next = galleryIndex === undefined
      ? { ...draft, [kind]: null }
      : { ...draft, gallery_imagens: (draft.gallery_imagens ?? []).map((item, index) => index === galleryIndex ? "" : item) };
    await upsert.mutateAsync(next);
    setDraft(next);
    if (url) await deleteMedia(url).catch(() => undefined);
    toast.success("Mídia removida");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível remover a mídia.");
    } finally { mediaBusy.current = false; setUploading(false); }
  };

  return (
    <div className="glass-card rounded-xl p-4 space-y-3">
      {/* Header: nome + preço + ordem + ativo */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-5 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
            Nome do passeio
          </Label>
          <Input
            className="bg-night/70 border-turquoise/40 text-foreground"
            value={draft.nome_pt ?? ""}
            onChange={(e) => update("nome_pt", e.target.value)}
            placeholder="Passeio de Escuna em Búzios"
          />
        </div>

        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Preço em dinheiro/Pix (R$)
            <HelpTooltip>Este é o valor-base em dinheiro ou Pix. O site calcula automaticamente o preço no cartão de crédito ou débito com acréscimo de 10%.</HelpTooltip>
          </Label>
          <Input
            type="number" min={0}
            className="bg-night/70 border-turquoise/40 text-foreground"
            value={draft.preco ?? 0}
            onChange={(e) => update("preco", parseFloat(e.target.value) || 0)}
            placeholder="Ex.: 220 (dinheiro/Pix)"
          />
        </div>

        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Ordem
            <HelpTooltip>Posição em que o passeio aparece. 1 = primeiro.</HelpTooltip>
          </Label>
          <Input
            type="number"
            className="bg-night/70 border-turquoise/40 text-foreground"
            value={draft.ordem ?? 0}
            onChange={(e) => update("ordem", parseInt(e.target.value) || 0)}
            placeholder="Ex: 1"
          />
        </div>

        <div className="sm:col-span-3 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Ativo / Inativo
            <HelpTooltip>Controla se o passeio aparece publicamente no site.</HelpTooltip>
          </Label>
          <div className="flex items-center gap-2 h-10">
            <Switch
              checked={!!draft.ativo}
              onCheckedChange={(v) => update("ativo", v)}
            />
            <span className={`text-xs font-medium ${draft.ativo ? "text-emerald-400" : "text-rose-300"}`}>
              {draft.ativo ? "Ativo — visível" : "Inativo — oculto"}
            </span>
          </div>
        </div>
      </div>

      {/* Badge + Urgência */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-4 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Selo (Badge)
            <HelpTooltip>Selo destacado no card. Ex.: mais_vendido, premium, novo, experiencia_completa.</HelpTooltip>
          </Label>
          <Input className="bg-night/70 border-turquoise/40 text-foreground h-9 text-xs"
            value={draft.badge ?? ""}
            onChange={(e) => update("badge", e.target.value || null)}
            placeholder="mais_vendido | premium | novo | experiencia_completa" />
        </div>
        <div className="sm:col-span-8 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Urgência (texto pulsante)
            <HelpTooltip>Texto curto destacado abaixo do preço para criar urgência. Ex.: "Alta procura hoje".</HelpTooltip>
          </Label>
          <Input className="bg-night/70 border-turquoise/40 text-foreground h-9 text-xs"
            value={draft.urgencia ?? ""}
            onChange={(e) => update("urgencia", e.target.value || null)}
            placeholder='Ex.: "Últimas vagas hoje" — deixe vazio para ocultar' />
        </div>
      </div>



      {/* Descrição */}
      <div className="space-y-1">
        <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
          Descrição
        </Label>
        <Textarea
          rows={2}
          placeholder="Texto exibido no card público"
          value={draft.descricao_pt ?? ""}
          onChange={(e) => update("descricao_pt", e.target.value)}
          className="bg-night/70 border-turquoise/30 text-foreground"
        />
      </div>

      {/* Toggle detalhes */}
      <button type="button" onClick={() => setExpanded((v) => !v)}
        className="text-[11px] text-turquoise-glow hover:underline">
        {expanded ? "− Ocultar detalhes do passeio" : "+ Editar detalhes (capacidade, duração, horário, local, info, observações)"}
      </button>

      {expanded && (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 border-t border-turquoise/20 pt-3">
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
              Capacidade máx. (passageiros)
            </Label>
            <Input type="number" min={0}
              className="bg-night/70 border-turquoise/40 text-foreground"
              value={draft.capacidade_max ?? ""}
              onChange={(e) => update("capacidade_max", e.target.value === "" ? null : parseInt(e.target.value) || 0)}
              placeholder="Ex: 30" />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Duração</Label>
            <Input
              className="bg-night/70 border-turquoise/40 text-foreground"
              value={draft.duracao ?? ""}
              onChange={(e) => update("duracao", e.target.value)}
              placeholder="Ex: 4 horas" />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Horário</Label>
            <Input
              className="bg-night/70 border-turquoise/40 text-foreground"
              value={draft.horario ?? ""}
              onChange={(e) => update("horario", e.target.value)}
              placeholder="Ex: 09h às 13h" />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Local de saída</Label>
            <Input
              className="bg-night/70 border-turquoise/40 text-foreground"
              value={draft.local_saida ?? ""}
              onChange={(e) => update("local_saida", e.target.value)}
              placeholder="Ex: Píer da Orla Bardot" />
          </div>
          <div className="sm:col-span-6 space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Informações adicionais</Label>
            <Textarea rows={3}
              className="bg-night/70 border-turquoise/30 text-foreground"
              value={draft.info_adicional ?? ""}
              onChange={(e) => update("info_adicional", e.target.value)}
              placeholder="O que está incluso, paradas, almoço..." />
          </div>
          <div className="sm:col-span-6 space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Observações importantes</Label>
            <Textarea rows={3}
              className="bg-night/70 border-turquoise/30 text-foreground"
              value={draft.observacoes ?? ""}
              onChange={(e) => update("observacoes", e.target.value)}
              placeholder="Levar protetor solar, água..." />
          </div>
        </div>
      )}

      {/* Galeria de fotos e vídeos */}
      <fieldset disabled={busy} className="space-y-3 border-t border-turquoise/20 pt-3 disabled:opacity-60">
        <div>
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">📸 Galeria de fotos</Label>
          {!mediaSchemaReady && <p className="mt-1 text-[10px] text-amber-200/80">Compatibilidade temporária: a capa pode ser enviada agora. Fotos 2–4 serão liberadas após a migration do banco.</p>}
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="space-y-1">
              <label className="relative block aspect-[4/3] cursor-pointer overflow-hidden rounded-md border border-turquoise/30 bg-night/50 hover:border-turquoise/70">
                {draft.imagem_url ? <img src={draft.imagem_url} alt="Capa" className="w-full h-full object-cover" /> : <div className="h-full flex items-center justify-center text-[9px] text-muted-foreground">sem capa</div>}
                <input type="file" aria-label={`Foto 1 — ${draft.nome_pt}`} accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ""; if (f) onUpload(f, "imagem_url"); }} />
              </label>
              <div className="text-center text-[10px] text-turquoise-glow">Foto 1 — Capa</div>
              {draft.imagem_url && <button type="button" onClick={() => removeMedia(draft.imagem_url, "imagem_url")} className="w-full text-[10px] text-rose-300 hover:underline">Remover</button>}
            </div>
            {[0, 1, 2].map((slot) => {
              const url = draft.gallery_imagens?.[slot] || "";
              return (
                <div key={slot} className="space-y-1">
                  <label className={`relative block aspect-[4/3] overflow-hidden rounded-md border border-turquoise/30 bg-night/50 ${mediaSchemaReady ? "cursor-pointer hover:border-turquoise/70" : "cursor-not-allowed opacity-60"}`}>
                    {url ? <img src={url} alt={`Foto ${slot + 2}`} className="w-full h-full object-cover" /> : <div className="h-full flex items-center justify-center text-[9px] text-muted-foreground">sem foto</div>}
                    <input type="file" aria-label={`Foto ${slot + 2} — ${draft.nome_pt}`} accept="image/*" disabled={!mediaSchemaReady} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ""; if (f) onUpload(f, "imagem_url", slot); }} />
                  </label>
                  <div className={`text-center text-[10px] ${mediaSchemaReady ? "text-turquoise-glow" : "text-muted-foreground"}`}>Foto {slot + 2}</div>
                  {url && <button type="button" onClick={() => removeMedia(url, "imagem_url", slot)} className="w-full text-[10px] text-rose-300 hover:underline">Remover</button>}
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">🎥 Vídeos</Label>
          {!mediaSchemaReady && <p className="mt-1 text-[10px] text-amber-200/80">Compatibilidade temporária: Vídeo 1 continua disponível. Vídeo 2 será liberado após a migration do banco.</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {[{ key: "video_url" as const, label: "Vídeo 1" }, { key: "video_2_url" as const, label: "Vídeo 2" }].map(({ key, label }) => (
              <div key={key} className="flex items-center gap-2 rounded-md border border-turquoise/20 bg-night/30 p-2">
                <label className={`relative block h-12 w-16 overflow-hidden rounded-md border border-turquoise/30 bg-night/50 ${key === "video_2_url" && !mediaSchemaReady ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-turquoise/70"}`}>
                  {draft[key] ? <><video src={draft[key] || undefined} muted playsInline preload="metadata" className="w-full h-full object-cover" /><span className="absolute inset-0 flex items-center justify-center text-white/90 text-xs">▶</span></> : <div className="h-full flex items-center justify-center text-[9px] text-muted-foreground">sem vídeo</div>}
                  <input type="file" aria-label={`${label} — ${draft.nome_pt}`} accept="video/mp4,video/webm,video/quicktime" disabled={key === "video_2_url" && !mediaSchemaReady} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ""; if (f) onUpload(f, key); }} />
                </label>
                <div className="space-y-1">
                  <div className={`text-[10px] ${key === "video_2_url" && !mediaSchemaReady ? "text-muted-foreground" : "text-turquoise-glow"}`}>{label}</div>
                  {draft[key] && <button type="button" onClick={() => removeMedia(draft[key], key)} className="block text-[10px] text-rose-300 hover:underline">Remover</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </fieldset>
      {uploading && <Loader2 aria-label="Enviando mídia" className="h-4 w-4 animate-spin text-turquoise" />}

      <Button size="sm" onClick={save} disabled={busy}
          className={`transition-colors ${saved ? "bg-emerald-500 text-white hover:bg-emerald-600" : "bg-turquoise text-night hover:bg-turquoise/80"}`}>
          {saved ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <Save className="h-3 w-3 mr-1" />}
          {saved ? "Publicado" : "Salvar"}
        </Button>

        <Button size="sm" variant="ghost" disabled={busy} className="text-rose-300 hover:text-rose-200"
          onClick={() => { if (confirm(`Excluir definitivamente "${draft.nome_pt}"? Esta ação não pode ser desfeita.`)) del.mutate(draft.id); }}>
          <Trash2 className="h-3 w-3 mr-1" /> Excluir
        </Button>

        <div className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground bg-night/40 px-2 py-1 rounded">
          <span>ID interno:</span>
          <code className="text-turquoise-glow/80">{draft.key}</code>
          <HelpTooltip>Identificador interno — não altere manualmente.</HelpTooltip>
        </div>
    </div>
  );
};

// ---------------- Sub: Modal Editor ----------------
const ModalRow = ({ m }: { m: CmsModal }) => {
  const upsert = useUpsertModal();
  const del = useDeleteModal();
  const [d, setD] = useState<CmsModal>(m);
  const [saved, setSaved] = useState(false);
  const [showI18n, setShowI18n] = useState(false);
  return (
    <div className="glass-card rounded-xl p-4 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Identificador</Label>
          <span className="text-xs font-bold text-turquoise-glow uppercase block py-2">{d.key}</span>
        </div>
        <div className="sm:col-span-5 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Título PT</Label>
          <Input className="bg-night/70 border-turquoise/40" placeholder="Título do modal"
            value={d.titulo_pt ?? ""} onChange={(e) => setD({ ...d, titulo_pt: e.target.value })} />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">% desconto</Label>
          <Input type="number" className="bg-night/70 border-turquoise/40" placeholder="15"
            value={d.percentual} onChange={(e) => setD({ ...d, percentual: parseInt(e.target.value) || 0 })} />
        </div>
        <div className="sm:col-span-3 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Código</Label>
          <Input className="bg-night/70 border-turquoise/40" placeholder="MAES15"
            value={d.codigo ?? ""} onChange={(e) => setD({ ...d, codigo: e.target.value })} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Switch checked={d.ativo} onCheckedChange={(v) => setD({ ...d, ativo: v })} />
        <span className={`text-xs font-medium ${d.ativo ? "text-emerald-400" : "text-rose-300"}`}>
          {d.ativo ? "Ativo" : "Inativo"}
        </span>
      </div>
      <Textarea rows={2} placeholder="Mensagem PT" className="bg-night/70 border-turquoise/30"
        value={d.mensagem_pt ?? ""} onChange={(e) => setD({ ...d, mensagem_pt: e.target.value })} />

      <button type="button" onClick={() => setShowI18n((v) => !v)}
        className="text-[11px] text-turquoise-glow hover:underline">
        {showI18n ? "− Ocultar idiomas" : "+ Editar idiomas (ES/EN/FR/IT)"}
      </button>
      {showI18n && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(["es", "en", "fr", "it"] as const).map((lng) => (
            <div key={lng} className="space-y-1.5 border border-turquoise/20 rounded-lg p-2 bg-night/40">
              <div className="text-[10px] uppercase font-bold text-turquoise-glow">{lng}</div>
              <Input className="bg-night/70 border-turquoise/30 h-8 text-xs" placeholder={`Título ${lng.toUpperCase()}`}
                value={(d as any)[`titulo_${lng}`] ?? ""}
                onChange={(e) => setD({ ...d, [`titulo_${lng}`]: e.target.value } as any)} />
              <Textarea rows={2} className="bg-night/70 border-turquoise/30 text-xs" placeholder={`Mensagem ${lng.toUpperCase()}`}
                value={(d as any)[`mensagem_${lng}`] ?? ""}
                onChange={(e) => setD({ ...d, [`mensagem_${lng}`]: e.target.value } as any)} />
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <Button size="sm" className={`transition-colors ${saved ? "bg-emerald-500 text-white hover:bg-emerald-600" : "bg-turquoise text-night hover:bg-turquoise/80"}`}
          onClick={async () => { await upsert.mutateAsync(d); setSaved(true); toast.success("Modal salvo e publicado"); setTimeout(() => setSaved(false), 2500); }}>
          {saved ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <Save className="h-3 w-3 mr-1" />}
          {saved ? "Publicado" : "Salvar"}
        </Button>
        <Button size="sm" variant="ghost" className="text-rose-300 hover:text-rose-200"
          onClick={() => { if (confirm(`Excluir modal "${d.key}"? Esta ação não pode ser desfeita.`)) del.mutate(d.id); }}>
          <Trash2 className="h-3 w-3 mr-1" /> Excluir
        </Button>
      </div>
    </div>
  );
};

// ============================================================
// SECTIONS — exported individually for the unified admin panel
// ============================================================

export const ToursSection = () => {
  const tours = useTours(false);
  const upsert = useUpsertTour();
  const [nv, setNv] = useState({ key: "", nome_pt: "", preco: 0, descricao_pt: "" });
  return (
    <TooltipProvider>
      <div className="space-y-3">
        <div className="glass-card rounded-xl p-4 border-turquoise/30 bg-turquoise/5 space-y-2">
          <h4 className="text-sm font-bold text-turquoise-glow flex items-center gap-2">
            <HelpCircle className="h-4 w-4" />
            COMO GERENCIAR PASSEIOS
          </h4>
          <ol className="text-xs text-foreground/80 space-y-1 list-decimal list-inside">
            <li>Crie um novo passeio no formulário abaixo, ou edite um existente</li>
            <li>Use "+ Editar detalhes" para capacidade, duração, horário, local de saída, info e observações</li>
            <li>Envie imagem (capa) e vídeo (página de detalhes) com os botões de upload</li>
            <li>Clique em <b>Salvar</b> para publicar — as mudanças aparecem em tempo real no site</li>
            <li>Use <b>Excluir</b> para remover um passeio (pede confirmação)</li>
          </ol>
        </div>

        {/* Criar novo passeio */}
        <div className="glass-card rounded-xl p-4 space-y-2 border-turquoise/40">
          <div className="text-xs font-bold text-turquoise-glow">+ Criar novo passeio</div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <Input className="sm:col-span-3 bg-night/70 border-turquoise/40 h-9 text-xs text-foreground"
              placeholder="ID interno (ex: lagoa_azul)"
              value={nv.key}
              onChange={(e) => setNv({ ...nv, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} />
            <Input className="sm:col-span-6 bg-night/70 border-turquoise/40 h-9 text-xs text-foreground"
              placeholder="Nome do passeio"
              value={nv.nome_pt}
              onChange={(e) => setNv({ ...nv, nome_pt: e.target.value })} />
            <Input type="number" className="sm:col-span-3 bg-night/70 border-turquoise/40 h-9 text-xs text-foreground"
              placeholder="Preço dinheiro/Pix (R$)"
              value={nv.preco}
              onChange={(e) => setNv({ ...nv, preco: parseFloat(e.target.value) || 0 })} />
          </div>
          <Textarea rows={2} className="bg-night/70 border-turquoise/30 text-xs text-foreground"
            placeholder="Descrição curta"
            value={nv.descricao_pt}
            onChange={(e) => setNv({ ...nv, descricao_pt: e.target.value })} />
          <Button size="sm" className="bg-turquoise text-night hover:bg-turquoise/80"
            disabled={!nv.key.trim() || !nv.nome_pt.trim() || upsert.isPending}
            onClick={async () => {
              try {
                await upsert.mutateAsync({
                  key: nv.key.trim(),
                  nome_pt: nv.nome_pt.trim(),
                  preco: nv.preco,
                  descricao_pt: nv.descricao_pt,
                  ativo: true,
                  ordem: (tours.data?.length ?? 0) + 1,
                } as any);
                setNv({ key: "", nome_pt: "", preco: 0, descricao_pt: "" });
                toast.success("Passeio criado e publicado");
              } catch (e: any) { toast.error(e?.message || "Erro ao criar passeio"); }
            }}>
            <Plus className="h-3 w-3 mr-1" /> Criar passeio
          </Button>
        </div>

        {tours.isLoading && <Loader2 className="h-4 w-4 animate-spin text-turquoise mx-auto" />}
        {tours.data?.map((t) => <TourRow key={t.id} t={t} />)}
        {tours.data?.length === 0 && !tours.isLoading && (
          <p className="text-xs text-muted-foreground text-center py-4">Nenhum passeio cadastrado ainda.</p>
        )}
      </div>
    </TooltipProvider>
  );
};

export const ModaisSection = () => {
  const modais = useModais();
  const upsert = useUpsertModal();
  const [nv, setNv] = useState({ key: "", titulo_pt: "", mensagem_pt: "", percentual: 10, codigo: "" });
  return (
    <TooltipProvider>
      <div className="space-y-3">
        <div className="text-[11px] text-muted-foreground">
          Edite, ative/desative, traduza ou exclua qualquer modal promocional. Códigos ativos com percentual são cupons: o cliente deve digitá-los no formulário da reserva. Só descontos de links QR são aplicados automaticamente. Tudo é salvo no banco e refletido em tempo real no site.
        </div>

        {/* Criar novo modal */}
        <div className="glass-card rounded-xl p-4 space-y-2 border-turquoise/40">
          <div className="text-xs font-bold text-turquoise-glow">+ Criar novo modal</div>
          <p className="text-xs text-muted-foreground">Para editar o modal QR20, use Config → Campanha QR20.</p>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <Input className="sm:col-span-3 bg-night/70 border-turquoise/40 h-9 text-xs"
              placeholder="ID interno (ex: blackfri)"
              value={nv.key} onChange={(e) => setNv({ ...nv, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} />
            <Input className="sm:col-span-5 bg-night/70 border-turquoise/40 h-9 text-xs"
              placeholder="Título PT"
              value={nv.titulo_pt} onChange={(e) => setNv({ ...nv, titulo_pt: e.target.value })} />
            <Input type="number" className="sm:col-span-1 bg-night/70 border-turquoise/40 h-9 text-xs"
              placeholder="%"
              value={nv.percentual} onChange={(e) => setNv({ ...nv, percentual: parseInt(e.target.value) || 0 })} />
            <Input className="sm:col-span-3 bg-night/70 border-turquoise/40 h-9 text-xs"
              placeholder="Código (ex: BF20)"
              value={nv.codigo} onChange={(e) => setNv({ ...nv, codigo: e.target.value.toUpperCase() })} />
          </div>
          <Textarea rows={2} className="bg-night/70 border-turquoise/30 text-xs"
            placeholder="Mensagem PT"
            value={nv.mensagem_pt} onChange={(e) => setNv({ ...nv, mensagem_pt: e.target.value })} />
          <Button size="sm" className="bg-turquoise text-night hover:bg-turquoise/80"
            disabled={!nv.key.trim() || nv.key === QR20_KEY || !nv.titulo_pt.trim()}
            onClick={async () => {
              try {
                await upsert.mutateAsync({
                  key: nv.key.trim(),
                  titulo_pt: nv.titulo_pt,
                  mensagem_pt: nv.mensagem_pt,
                  percentual: nv.percentual,
                  codigo: nv.codigo || null,
                  ativo: true,
                });
                setNv({ key: "", titulo_pt: "", mensagem_pt: "", percentual: 10, codigo: "" });
                toast.success("Modal criado e publicado");
              } catch (e: any) { toast.error(e?.message || "Erro ao criar"); }
            }}>
            <Plus className="h-3 w-3 mr-1" /> Criar modal
          </Button>
        </div>

        {modais.data?.filter((m) => m.key !== QR20_KEY).map((m) => <ModalRow key={m.id} m={m} />)}
        {modais.data?.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-4">Nenhum modal cadastrado.</p>
        )}
      </div>
    </TooltipProvider>
  );
};

const brlQr20 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const QR20_MODAL_LANGS = ["pt", "es", "en", "fr", "it"] as const;
type Qr20CopyField = `titulo_${typeof QR20_MODAL_LANGS[number]}` | `mensagem_${typeof QR20_MODAL_LANGS[number]}`;

const Qr20Form = ({ row }: { row?: CmsModal }) => {
  const [modalCopy, setModalCopy] = useState<Partial<Record<Qr20CopyField, string>>>({});
  const copyValue = (field: Qr20CopyField) => modalCopy[field] ?? row?.[field] ?? "";
  const updateCopy = (field: Qr20CopyField, value: string) => {
    setModalCopy((previous) => ({ ...previous, [field]: value }));
  };
  const copyFields = (lang: typeof QR20_MODAL_LANGS[number]) => {
    const titleField = `titulo_${lang}` as const;
    const messageField = `mensagem_${lang}` as const;
    const suffix = lang.toUpperCase();
    return (
      <div className="space-y-2">
        <Label htmlFor={`${id}-${titleField}`}>Título ({suffix})</Label>
        <Input id={`${id}-${titleField}`} value={copyValue(titleField)}
          onChange={(e) => updateCopy(titleField, e.target.value)} maxLength={100} placeholder="Usar o título padrão" />
        <Label htmlFor={`${id}-${messageField}`}>Mensagem ({suffix})</Label>
        <Textarea id={`${id}-${messageField}`} rows={3} value={copyValue(messageField)}
          onChange={(e) => updateCopy(messageField, e.target.value)} maxLength={400} placeholder="Usar a mensagem padrão" />
      </div>
    );
  };
  const [draft, setDraft] = useState(() => readQr20Campaign(row));
  const [inputs, setInputs] = useState<Partial<Record<Qr20Tour, string>>>(() =>
    Object.fromEntries(Object.entries(draft.tablePrices).map(([key, value]) => [key, String(value)])),
  );
  const id = useId();
  const upsert = useUpsertModal();
  const tours = useTours();
  const conventional = (key: Qr20Tour) => tours.data?.find((item) => item.key === key && item.ativo)?.preco;
  const draftQuote = (key: Qr20Tour) => quoteQr20(Number(inputs[key]), conventional(key));
  const valid = !draft.enabled || (draft.tourKeys.length > 0 && draft.tourKeys.every((key) => !!draftQuote(key)));

  const save = async () => {
    if (!valid || upsert.isPending) return;
    const tablePrices = Object.fromEntries(Object.entries(inputs)
      .map(([key, value]) => [key, Number(value)] as const)
      .filter(([, value]) => Number.isFinite(value) && value > 0)
      .map(([key, value]) => [key, Math.round(value * 100) / 100]));
    try {
      await upsert.mutateAsync({
        key: QR20_KEY,
        ...Object.fromEntries(QR20_MODAL_LANGS.flatMap((lang) => [
          [`titulo_${lang}`, copyValue(`titulo_${lang}`).trim() || null],
          [`mensagem_${lang}`, copyValue(`mensagem_${lang}`).trim() || null],
        ])),
        percentual: QR20_PERCENT,
        ativo: draft.enabled,
        codigo: null,
        regra: { tourKeys: draft.tourKeys, tablePrices },
      });
      toast.success(draft.enabled ? "Campanha QR20 ativa" : "Campanha QR20 desativada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar a campanha QR20.");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`${id}-enabled`}>Ativar campanha de 20%</Label>
        <Switch id={`${id}-enabled`} checked={draft.enabled} disabled={upsert.isPending}
          onCheckedChange={(enabled) => setDraft((previous) => ({ ...previous, enabled }))} />
      </div>
      <p className="text-xs text-muted-foreground">
        Informe o preço cheio de tabela realmente praticado. O preço convencional continua sendo o dinheiro/Pix
        da aba Passeios; ele é a base do QR5 e do QR10. O QR20 não acumula com promoções, nem altera taxas ou pacotes.
      </p>
      <fieldset className="space-y-3 rounded-lg border border-white/15 p-3" disabled={upsert.isPending}>
        <legend className="px-1 text-xs font-semibold">Texto do modal QR20</legend>
        {copyFields("pt")}
        <details className="space-y-3">
          <summary className="cursor-pointer text-xs text-turquoise-glow">Editar outros idiomas</summary>
          <div className="grid gap-3 sm:grid-cols-2">
            {QR20_MODAL_LANGS.slice(1).map((lang) => <div key={lang}>{copyFields(lang)}</div>)}
          </div>
        </details>
        <p className="text-xs text-muted-foreground">O desconto e as condições da campanha não mudam ao editar o texto.</p>
      </fieldset>
      <fieldset className="space-y-2" disabled={upsert.isPending}>
        <legend className="text-xs font-semibold">Passeios participantes</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.entries(QR20_TOURS) as [Qr20Tour, string][]).map(([key, label]) => {
            const selected = draft.tourKeys.includes(key);
            const standard = conventional(key);
            const offer = draftQuote(key);
            return (
              <div key={key} className="space-y-2 rounded-lg border border-white/10 p-3">
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input type="checkbox" checked={selected}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setDraft((previous) => ({
                        ...previous,
                        tourKeys: checked ? [...previous.tourKeys, key] : previous.tourKeys.filter((item) => item !== key),
                      }));
                    }} />
                  {label}
                </label>
                {selected && (
                  <div className="space-y-1">
                    <Label htmlFor={`${id}-${key}`} className="text-xs">Preço cheio de tabela (R$)</Label>
                    <Input id={`${id}-${key}`} value={inputs[key] ?? ""} type="number" min="0.01" step="0.01"
                      onChange={(event) => setInputs((previous) => ({ ...previous, [key]: event.target.value }))} />
                    <p className="text-xs text-muted-foreground">Convencional: {standard && standard > 0 ? brlQr20.format(standard) : "não disponível"}.</p>
                    {offer ? <p className="text-xs text-emerald-300">QR20: {brlQr20.format(offer.finalPrice)} antes das taxas.</p>
                      : <p className="text-xs text-amber-300">Para anunciar o QR20, informe um preço de tabela válido e garanta que a tarifa com 20% fique abaixo da convencional.</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>
      {draft.enabled && !valid && <p className="text-xs text-amber-300">Selecione ao menos um passeio e corrija os valores para ativar.</p>}
      <Button type="button" size="sm" onClick={() => void save()} disabled={!valid || upsert.isPending}>
        {upsert.isPending ? "Salvando…" : "Salvar campanha QR20"}
      </Button>
    </div>
  );
};

const Qr20Section = () => {
  const modais = useModais();
  const row = modais.data?.find((item) => item.key === QR20_KEY);
  return (
    <section className="glass-card rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 space-y-3" aria-label="Campanha QR20">
      <div>
        <h3 className="text-sm font-bold text-amber-300">Campanha QR20</h3>
        <p className="mt-1 text-xs text-muted-foreground">Link para o cartão: <code className="break-all">https://onixturismobuzios.com.br/qr20</code></p>
      </div>
      {modais.isPending ? <p className="text-xs">Carregando campanha…</p>
        : modais.isError ? <p className="text-xs text-amber-300">Não foi possível carregar a campanha.</p>
        : <Qr20Form row={row} key={JSON.stringify(row ?? null)} />}
    </section>
  );
};

export const ConfigSection = () => {
  const cfg = useConfig();
  const upsertCfg = useUpsertConfig();
  return (
    <div className="space-y-3">
      <Qr20Section />
      <div className="glass-card rounded-xl border border-turquoise/25 bg-turquoise/5 p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-turquoise-glow">Cupom de boas-vindas</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">O código é gerado para o WhatsApp informado e fica válido pelo período escolhido. Padrão atual: 10% de desconto por 3 dias.</p>
        </div>
        <div className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-night/30 px-3 py-2">
          <div>
            <Label className="text-xs font-semibold">Permitir emissão de cupom de boas-vindas</Label>
            <p className="text-[11px] text-muted-foreground">Desativar aqui esconde a opção para novos clientes.</p>
          </div>
          <Switch
            checked={cfg.data?.cupom_boas_vindas_ativo !== "false"}
            disabled={upsertCfg.isPending}
            onCheckedChange={async (enabled) => {
              try {
                await upsertCfg.mutateAsync({ chave: "cupom_boas_vindas_ativo", valor: String(enabled) });
                toast.success(enabled ? "Cupom de boas-vindas ativado" : "Cupom de boas-vindas desativado");
              } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
            }}
          />
        </div>
      </div>
      {[
        { k: "whatsapp",         label: "WhatsApp (somente dígitos com DDI)", placeholder: "5522998216796", type: "text" as const },
        { k: "desconto_padrao",  label: "Desconto do cupom de boas-vindas (%)", placeholder: "10", type: "number" as const, min: 1, max: 90 },
        { k: "validade_cupom_boas_vindas_dias", label: "Validade do cupom de boas-vindas (dias)", placeholder: "3", type: "number" as const, min: 1, max: 365 },
        { k: "texto_promo_topo", label: "Texto promocional do topo",          placeholder: "Ganhe 10% OFF...", type: "text" as const },
        { k: "instagram_url",    label: "Instagram URL",                       placeholder: "https://instagram.com/...", type: "text" as const },
        { k: "footer_region",    label: "Texto do rodapé",                     placeholder: "Búzios — RJ", type: "text" as const },
      ].map(({ k, label, placeholder, type, min, max }) => (
        <ConfigRow key={k} chave={k} label={label} placeholder={placeholder} type={type} min={min} max={max}
          current={cfg.data?.[k] ?? ""}
          onSave={async (v) => {
            if (type === "number") {
              const number = Number(v);
              if (!Number.isInteger(number) || number < (min ?? 1) || number > (max ?? 365)) throw new Error(`Informe um número entre ${min} e ${max}.`);
            }
            await upsertCfg.mutateAsync({ chave: k, valor: v });
            toast.success("Alterações salvas e publicadas");
          }} />
      ))}
    </div>
  );
};

// ---------------- Sub: Pacotes Editor ----------------
import { usePacotes, useUpsertPacote, useDeletePacote, type Pacote } from "@/lib/pacotes";
import { PacoteCardPreview } from "@/components/PacoteCardPreview";


const PacoteRow = ({ p, allTourKeys, tourImages }: { p: Pacote; allTourKeys: { key: string; nome_pt: string }[]; tourImages: Record<string, string> }) => {
  const upsert = useUpsertPacote();
  const del = useDeletePacote();
  const [d, setD] = useState<Pacote>(p);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showI18n, setShowI18n] = useState(false);
  const [showPreview, setShowPreview] = useState(false);


  const toggleTour = (k: string) => {
    const has = d.tour_keys.includes(k);
    setD({ ...d, tour_keys: has ? d.tour_keys.filter((x) => x !== k) : [...d.tour_keys, k] });
  };

  const save = async () => {
    await upsert.mutateAsync(d);
    setSaved(true);
    toast.success("Pacote salvo e publicado");
    setTimeout(() => setSaved(false), 2500);
  };

  const onUpload = async (file: File, kind: "imagem_url" | "video_url") => {
    try {
      setUploading(true);
      const url = await uploadMedia(file, kind === "video_url" ? "videos" : "tours");
      const next = { ...d, [kind]: url } as Pacote;
      setD(next);
      await upsert.mutateAsync(next);
      toast.success("Mídia enviada e publicada");
    } catch (e: any) { toast.error(e?.message || "Erro no upload"); }
    finally { setUploading(false); }
  };

  return (
    <div className="glass-card rounded-xl p-4 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-5 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Nome do pacote</Label>
          <Input className="bg-night/70 border-turquoise/40 text-foreground"
            value={d.nome_pt} onChange={(e) => setD({ ...d, nome_pt: e.target.value })} />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Preço em dinheiro/Pix (R$)
            <HelpTooltip>Este é o valor-base do pacote em dinheiro ou Pix. O site calcula automaticamente o preço no cartão de crédito ou débito com acréscimo de 10%.</HelpTooltip>
          </Label>
          <Input type="number" className="bg-night/70 border-turquoise/40 text-foreground"
            value={d.preco} onChange={(e) => setD({ ...d, preco: parseFloat(e.target.value) || 0 })} />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Ordem<HelpTooltip>Posição na listagem. 1 = primeiro.</HelpTooltip>
          </Label>
          <Input type="number" className="bg-night/70 border-turquoise/40 text-foreground"
            value={d.ordem ?? 0} onChange={(e) => setD({ ...d, ordem: parseInt(e.target.value) || 0 })} />
        </div>
        <div className="sm:col-span-3 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Ativo / Destaque</Label>
          <div className="flex items-center gap-3 h-10">
            <div className="flex items-center gap-1.5">
              <Switch checked={d.ativo} onCheckedChange={(v) => setD({ ...d, ativo: v })} />
              <span className={`text-[10px] font-semibold ${d.ativo ? "text-emerald-400" : "text-rose-300"}`}>
                {d.ativo ? "Visível" : "Oculto"}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Switch checked={d.destaque} onCheckedChange={(v) => setD({ ...d, destaque: v })} />
              <span className={`text-[10px] font-semibold ${d.destaque ? "text-amber-300" : "text-muted-foreground"}`}>
                Destaque
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Descrição (PT)</Label>
        <Textarea rows={2} placeholder="Ex.: Passeio de Escuna + Passeio de Buggy + Almoço"
          className="bg-night/70 border-turquoise/30 text-foreground"
          value={d.descricao_pt ?? ""} onChange={(e) => setD({ ...d, descricao_pt: e.target.value })} />
      </div>

      {/* Preço original + Badge + Urgência */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-3 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Preço "De" em dinheiro/Pix (R$)
            <HelpTooltip>Preço cheio em dinheiro/Pix (sem desconto). O cartão é calculado à parte com acréscimo de 10% sobre o preço correspondente.</HelpTooltip>
          </Label>
          <Input type="number" min={0} className="bg-night/70 border-turquoise/40 text-foreground h-9 text-xs"
            value={d.preco_original ?? ""}
            onChange={(e) => setD({ ...d, preco_original: e.target.value === "" ? null : parseFloat(e.target.value) || null })}
            placeholder="Ex.: 480 (opcional)" />
        </div>
        <div className="sm:col-span-4 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Selo (Badge)
            <HelpTooltip>Selo destacado no card. Ex.: mais_vendido, premium, experiencia_completa.</HelpTooltip>
          </Label>
          <Input className="bg-night/70 border-turquoise/40 text-foreground h-9 text-xs"
            value={d.badge ?? ""}
            onChange={(e) => setD({ ...d, badge: e.target.value || null })}
            placeholder="mais_vendido | premium | experiencia_completa" />
        </div>
        <div className="sm:col-span-5 space-y-1">
          <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center">
            Urgência
            <HelpTooltip>Texto pulsante abaixo do preço. Ex.: "Alta procura hoje".</HelpTooltip>
          </Label>
          <Input className="bg-night/70 border-turquoise/40 text-foreground h-9 text-xs"
            value={d.urgencia ?? ""}
            onChange={(e) => setD({ ...d, urgencia: e.target.value || null })}
            placeholder='Ex.: "Últimas vagas hoje"' />
        </div>
      </div>

      {/* Preview ao vivo */}
      <button type="button" onClick={() => setShowPreview((v) => !v)}
        className="text-[11px] text-amber-300 hover:underline font-semibold">
        {showPreview ? "− Ocultar preview" : "✦ Mostrar preview ao vivo do card"}
      </button>
      {showPreview && (
        <div className="border-t border-turquoise/20 pt-3 flex justify-center bg-night/30 rounded-lg">
          <PacoteCardPreview draft={d} tourImages={tourImages} />
        </div>
      )}


      <div className="space-y-1.5">
        <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
          Composição do pacote (passeios incluídos)
        </Label>
        <div className="flex flex-wrap gap-2">
          {allTourKeys.map((tk) => {
            const on = d.tour_keys.includes(tk.key);
            return (
              <button key={tk.key} type="button" onClick={() => toggleTour(tk.key)}
                className={`text-xs px-2 py-1 rounded border transition-colors ${on
                  ? "bg-turquoise/30 border-turquoise/70 text-foreground"
                  : "bg-night/40 border-turquoise/20 text-muted-foreground hover:border-turquoise/40"}`}>
                {tk.nome_pt} {on && "✓"}
              </button>
            );
          })}
          {(() => {
            const on = d.tour_keys.includes("almoco");
            return (
              <button type="button" onClick={() => toggleTour("almoco")}
                className={`text-xs px-2 py-1 rounded border transition-colors ${on
                  ? "bg-amber-400/30 border-amber-400/70 text-foreground"
                  : "bg-night/40 border-amber-400/20 text-muted-foreground hover:border-amber-400/40"}`}>
                Almoço {on && "✓"}
              </button>
            );
          })()}
        </div>
      </div>

      <button type="button" onClick={() => setExpanded((v) => !v)}
        className="text-[11px] text-turquoise-glow hover:underline">
        {expanded ? "− Ocultar detalhes avançados" : "+ Editar detalhes (textos promocionais, observações)"}
      </button>
      {expanded && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-turquoise/20 pt-3">
          <div className="space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Texto promocional / Info adicional</Label>
            <Textarea rows={3} className="bg-night/70 border-turquoise/30 text-foreground"
              value={d.info_adicional ?? ""} onChange={(e) => setD({ ...d, info_adicional: e.target.value })}
              placeholder="Ex.: Inclui translado, almoço buffet livre..." />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Observações</Label>
            <Textarea rows={3} className="bg-night/70 border-turquoise/30 text-foreground"
              value={d.observacoes ?? ""} onChange={(e) => setD({ ...d, observacoes: e.target.value })}
              placeholder="Ex.: Sujeito às condições climáticas." />
          </div>
        </div>
      )}

      <button type="button" onClick={() => setShowI18n((v) => !v)}
        className="text-[11px] text-turquoise-glow hover:underline">
        {showI18n ? "− Ocultar idiomas" : "+ Editar idiomas (ES/EN/FR/IT)"}
      </button>
      {showI18n && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(["es", "en", "fr", "it"] as const).map((lng) => (
            <div key={lng} className="space-y-1.5 border border-turquoise/20 rounded-lg p-2 bg-night/40">
              <div className="text-[10px] uppercase font-bold text-turquoise-glow">{lng}</div>
              <Input className="bg-night/70 border-turquoise/30 h-8 text-xs" placeholder={`Nome ${lng.toUpperCase()}`}
                value={(d as any)[`nome_${lng}`] ?? ""}
                onChange={(e) => setD({ ...d, [`nome_${lng}`]: e.target.value } as any)} />
              <Textarea rows={2} className="bg-night/70 border-turquoise/30 text-xs" placeholder={`Descrição ${lng.toUpperCase()}`}
                value={(d as any)[`descricao_${lng}`] ?? ""}
                onChange={(e) => setD({ ...d, [`descricao_${lng}`]: e.target.value } as any)} />
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-16 h-12 rounded-md overflow-hidden border border-turquoise/30 bg-night/50 shrink-0">
          {d.imagem_url ? (
            <img src={d.imagem_url} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[9px] text-muted-foreground">auto</div>
          )}
        </div>
        <div className="w-16 h-12 rounded-md overflow-hidden border border-turquoise/30 bg-night/50 shrink-0 relative">
          {d.video_url ? (
            <>
              <video src={d.video_url} muted playsInline preload="metadata" className="w-full h-full object-cover" />
              <span className="absolute inset-0 flex items-center justify-center text-white/90 text-xs">▶</span>
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[9px] text-muted-foreground">sem vídeo</div>
          )}
        </div>

        <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-md bg-turquoise/15 border border-turquoise/40 hover:bg-turquoise/25 transition-colors">
          {uploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
          Imagem (capa)
          <input type="file" accept="image/*" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f, "imagem_url"); }} />
        </label>
        <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-md bg-turquoise/15 border border-turquoise/40 hover:bg-turquoise/25 transition-colors">
          <Upload className="h-3 w-3" /> Vídeo
          <input type="file" accept="video/*" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f, "video_url"); }} />
        </label>
        {d.imagem_url && (
          <Button size="sm" variant="ghost" className="text-rose-300 hover:text-rose-200 text-xs"
            onClick={async () => {
              const next = { ...d, imagem_url: null } as Pacote;
              setD(next);
              await upsert.mutateAsync(next);
              toast.success("Imagem removida");
            }}>
            <Trash2 className="h-3 w-3 mr-1" /> Remover imagem
          </Button>
        )}

        <Button size="sm" onClick={save} disabled={upsert.isPending}
          className={`transition-colors ${saved ? "bg-emerald-500 text-white hover:bg-emerald-600" : "bg-turquoise text-night hover:bg-turquoise/80"}`}>
          {saved ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <Save className="h-3 w-3 mr-1" />}
          {saved ? "Publicado" : "Salvar"}
        </Button>
        <Button size="sm" variant="ghost" className="text-rose-300 hover:text-rose-200"
          onClick={() => { if (confirm(`Excluir pacote "${d.nome_pt}"?`)) del.mutate(d.id); }}>
          <Trash2 className="h-3 w-3 mr-1" /> Excluir
        </Button>
        <div className="ml-auto text-[10px] text-muted-foreground bg-night/40 px-2 py-1 rounded">
          ID: <code className="text-turquoise-glow/80">{d.key}</code>
        </div>
      </div>
    </div>
  );
};

export const PacotesSection = () => {
  const pacotes = usePacotes(false);
  const tours = useTours(false);
  const upsert = useUpsertPacote();
  const [nv, setNv] = useState({ key: "", nome_pt: "", preco: 0, descricao_pt: "" });
  const allTours = (tours.data || []).map((t) => ({ key: t.key, nome_pt: t.nome_pt }));
  const tourImages: Record<string, string> = {};
  (tours.data || []).forEach((t) => { if (t.imagem_url) tourImages[t.key] = t.imagem_url; });

  return (
    <TooltipProvider>
      <div className="space-y-3">
        <div className="glass-card rounded-xl p-4 border-amber-400/30 bg-amber-500/5 space-y-2">
          <h4 className="text-sm font-bold text-amber-300 flex items-center gap-2">
            <HelpCircle className="h-4 w-4" />
            COMO GERENCIAR PACOTES DE PASSEIOS
          </h4>
          <ol className="text-xs text-foreground/80 space-y-1 list-decimal list-inside">
            <li>Crie um novo pacote no formulário abaixo, ou edite um existente</li>
            <li>Marque os passeios incluídos na composição (e "Almoço" quando aplicável)</li>
            <li>Use "+ Editar detalhes" e "+ Editar idiomas" para textos promocionais e traduções</li>
            <li>Envie imagem/vídeo próprios (opcional — se vazio, a capa é montada automaticamente)</li>
            <li>Cupons promocionais <b>não</b> se aplicam a pacotes (já têm desconto embutido)</li>
          </ol>
        </div>

        <div className="glass-card rounded-xl p-4 space-y-2 border-turquoise/40">
          <div className="text-xs font-bold text-turquoise-glow">+ Criar novo pacote</div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <Input className="sm:col-span-3 bg-night/70 border-turquoise/40 h-9 text-xs text-foreground"
              placeholder="ID (ex: combo_lua)"
              value={nv.key} onChange={(e) => setNv({ ...nv, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} />
            <Input className="sm:col-span-6 bg-night/70 border-turquoise/40 h-9 text-xs text-foreground"
              placeholder="Nome do pacote"
              value={nv.nome_pt} onChange={(e) => setNv({ ...nv, nome_pt: e.target.value })} />
            <Input type="number" className="sm:col-span-3 bg-night/70 border-turquoise/40 h-9 text-xs text-foreground"
              placeholder="Preço dinheiro/Pix (R$)"
              value={nv.preco} onChange={(e) => setNv({ ...nv, preco: parseFloat(e.target.value) || 0 })} />
          </div>
          <Textarea rows={2} className="bg-night/70 border-turquoise/30 text-xs text-foreground"
            placeholder="Descrição curta (ex.: Passeio de Escuna + Passeio de Buggy + Almoço)"
            value={nv.descricao_pt} onChange={(e) => setNv({ ...nv, descricao_pt: e.target.value })} />
          <Button size="sm" className="bg-turquoise text-night hover:bg-turquoise/80"
            disabled={!nv.key || !nv.nome_pt || upsert.isPending}
            onClick={async () => {
              try {
                await upsert.mutateAsync({
                  key: nv.key, nome_pt: nv.nome_pt, preco: nv.preco,
                  descricao_pt: nv.descricao_pt, ativo: true, tour_keys: [],
                  ordem: (pacotes.data?.length ?? 0) + 1,
                } as any);
                setNv({ key: "", nome_pt: "", preco: 0, descricao_pt: "" });
                toast.success("Pacote criado e publicado");
              } catch (e: any) { toast.error(e?.message || "Erro ao criar pacote"); }
            }}>
            <Plus className="h-3 w-3 mr-1" /> Criar pacote
          </Button>
        </div>

        {pacotes.isLoading && <Loader2 className="h-4 w-4 animate-spin text-turquoise mx-auto" />}
        {pacotes.data?.map((p) => <PacoteRow key={p.id} p={p} allTourKeys={allTours} tourImages={tourImages} />)}
        {pacotes.data?.length === 0 && !pacotes.isLoading && (
          <p className="text-xs text-muted-foreground text-center py-4">Nenhum pacote cadastrado.</p>
        )}
      </div>
    </TooltipProvider>
  );
};

// ---------------- Backward-compat wrapper ----------------
export const CmsAdminTab = () => (
  <TooltipProvider>
    <Tabs defaultValue="tours" className="w-full">
      <TabsList className="grid grid-cols-4 w-full bg-night/60">
        <TabsTrigger value="tours">Passeios Avulsos</TabsTrigger>
        <TabsTrigger value="pacotes">Pacotes de Passeios</TabsTrigger>
        <TabsTrigger value="modais">Modais</TabsTrigger>
        <TabsTrigger value="config">Config</TabsTrigger>
      </TabsList>
      <TabsContent value="tours" className="mt-3"><ToursSection /></TabsContent>
      <TabsContent value="pacotes" className="mt-3"><PacotesSection /></TabsContent>
      <TabsContent value="modais" className="mt-3"><ModaisSection /></TabsContent>
      <TabsContent value="config" className="mt-3"><ConfigSection /></TabsContent>
    </Tabs>
  </TooltipProvider>
);

const ConfigRow = ({ chave, label, placeholder, current, onSave, type = "text", min, max }: {
  chave: string; label: string; placeholder?: string; current: string;
  type?: "text" | "number"; min?: number; max?: number;
  onSave: (v: string) => Promise<void>;
}) => {
  const [v, setV] = useState(current);
  const [saved, setSaved] = useState(false);
  if (current && !v) setV(current);
  return (
    <div className="glass-card rounded-xl p-4 space-y-2">
      <Label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">{label}</Label>
      <div className="flex gap-2">
        <Input className="flex-1 bg-night/70 border-turquoise/40" placeholder={placeholder} type={type} min={min} max={max}
          value={v} onChange={(e) => setV(e.target.value)} />
        <Button size="sm" className={`transition-colors ${saved ? "bg-emerald-500 text-white hover:bg-emerald-600" : "bg-turquoise text-night hover:bg-turquoise/80"}`}
          onClick={async () => {
            try {
              await onSave(v);
              setSaved(true);
              setTimeout(() => setSaved(false), 2500);
            } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar. Tente novamente."); }
          }}>
          {saved ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <Save className="h-3 w-3 mr-1" />}
          {saved ? "Publicado" : "Salvar"}
        </Button>
      </div>
    </div>
  );
};
