import { useState } from "react";
import { Link } from "react-router-dom";
import {
  MessageSquarePlus, Trash2, Edit3, Check, X, StickyNote, Bookmark, Copy, Download, ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnnotations, NOTE_MAX_LENGTH, type Annotation } from "@/hooks/useAnnotations";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/contexts/LanguageContext";
import { buildWorkNotesText, notesFileName, type ExportedWork } from "@/lib/notes-export";
import { canDownloadTextFile, copyText, downloadTextFile } from "@/lib/notes-share";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const NOTE_COLORS = [
  { value: "#FDE047", label: "Jaune" },
  { value: "#86EFAC", label: "Vert" },
  { value: "#93C5FD", label: "Bleu" },
  { value: "#FCA5A5", label: "Rouge" },
  { value: "#C4B5FD", label: "Violet" },
];

interface AnnotationsPanelProps {
  publicationId: string;
  currentPage: number;
  /** Aller à une page du lecteur (clic sur une note ou un signet). */
  onGoToPage?: (page: number) => void;
  /** Référence de l'ouvrage pour l'export des notes. */
  work?: ExportedWork;
  /** Bouton « Fermer » (panneau ouvert depuis le lecteur). */
  onClose?: () => void;
  className?: string;
}

export function AnnotationsPanel({ publicationId, currentPage, onGoToPage, work, onClose, className }: AnnotationsPanelProps) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { notes, bookmarks, all, getPageAnnotations, addAnnotation, updateAnnotation, deleteAnnotation } = useAnnotations(publicationId);
  const [newNote, setNewNote] = useState("");
  const [selectedColor, setSelectedColor] = useState("#FDE047");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [showAllPages, setShowAllPages] = useState(false);
  const page = String(currentPage);

  const header = (
    <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
      <h3 className="font-semibold text-sm flex items-center gap-2">
        <StickyNote className="h-4 w-4 text-primary" />
        {t("notes.title")}
      </h3>
      {onClose && (
        <Button size="sm" variant="ghost" onClick={onClose} className="h-8 gap-1 px-2" aria-label={t("notes.close")}>
          <X className="h-4 w-4" />
          <span className="text-xs">{t("notes.close")}</span>
        </Button>
      )}
    </div>
  );

  if (!user) {
    return (
      <div className={cn("bg-card border border-border rounded-xl overflow-hidden flex flex-col", className)}>
        {header}
        <div className="p-4 text-center space-y-3">
          <StickyNote className="h-8 w-8 mx-auto text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">{t("notes.loginPrompt")}</p>
          <Link
            to="/auth"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            {t("notes.login")}
          </Link>
        </div>
      </div>
    );
  }

  const displayNotes = showAllPages ? notes : getPageAnnotations(currentPage);
  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      toast.success(success);
      return true;
    } catch {
      toast.error(t("notes.error"));
      return false;
    }
  };

  const handleAdd = async () => {
    const content = newNote.trim();
    if (!content) return;
    if (await run(() => addAnnotation.mutateAsync({ pageNumber: currentPage, content, color: selectedColor }), t("notes.added"))) {
      setNewNote("");
    }
  };
  const handleUpdate = async (id: string) => {
    const content = editContent.trim();
    if (!content) return;
    if (await run(() => updateAnnotation.mutateAsync({ id, content }), t("notes.updated"))) setEditingId(null);
  };
  const handleDelete = async (id: string) => {
    if (await run(() => deleteAnnotation.mutateAsync(id), t("notes.deleted"))) setConfirmId(null);
  };

  const exportText = () => buildWorkNotesText(work ?? { title: "" }, all);
  const handleCopy = async () => {
    if (await copyText(exportText())) toast.success(t("notes.copied"));
    else toast.error(t("notes.copyFailed"));
  };
  const handleDownload = () => downloadTextFile(notesFileName(work?.title ?? "kmg"), exportText());
  const hasContent = all.length > 0;

  return (
    <div className={cn("bg-card border border-border rounded-xl overflow-hidden flex flex-col", className)}>
      {header}

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {/* Nouvelle note */}
        <div className="p-3 border-b border-border space-y-2">
          <Textarea
            value={newNote}
            onChange={(e) => setNewNote(e.target.value.slice(0, NOTE_MAX_LENGTH))}
            placeholder={t("notes.placeholder", { page })}
            className="min-h-[64px] text-sm resize-y select-text"
            maxLength={NOTE_MAX_LENGTH}
            rows={2}
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5" role="radiogroup" aria-label="Couleur">
              {NOTE_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={selectedColor === c.value}
                  onClick={() => setSelectedColor(c.value)}
                  className={cn(
                    "w-6 h-6 rounded-full border-2 transition-transform",
                    selectedColor === c.value ? "scale-110 border-foreground" : "border-transparent hover:scale-110",
                  )}
                  style={{ backgroundColor: c.value }}
                  title={c.label}
                  aria-label={c.label}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              {newNote.length > NOTE_MAX_LENGTH * 0.8 && (
                <span className="text-[10px] text-muted-foreground">{t("notes.chars", { count: String(newNote.length) })}</span>
              )}
              <Button size="sm" onClick={handleAdd} disabled={!newNote.trim() || addAnnotation.isPending} className="gap-1.5 h-8 text-xs">
                <MessageSquarePlus className="h-3.5 w-3.5" />
                {t("notes.add")}
              </Button>
            </div>
          </div>
        </div>

        {/* Signets */}
        <div className="px-3 py-2.5 border-b border-border">
          <div className="text-xs font-semibold text-muted-foreground mb-1.5 flex items-center gap-1.5">
            <Bookmark className="h-3.5 w-3.5" />
            {t("notes.bookmarks")}
          </div>
          {bookmarks.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("notes.noBookmarks")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {bookmarks.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onGoToPage?.(b.page_number)}
                  disabled={!onGoToPage}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs transition-colors",
                    b.page_number === currentPage
                      ? "border-primary bg-primary/10 text-primary font-medium"
                      : "border-border hover:bg-accent",
                  )}
                  title={t("notes.goTo", { page: String(b.page_number) })}
                >
                  p. {b.page_number}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Choix : cette page / tout l'ouvrage */}
        <div className="flex gap-1 p-2 border-b border-border" role="tablist">
          {[false, true].map((whole) => (
            <button
              key={String(whole)}
              type="button"
              role="tab"
              aria-selected={showAllPages === whole}
              onClick={() => setShowAllPages(whole)}
              className={cn(
                "flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                showAllPages === whole ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent",
              )}
            >
              {whole ? t("notes.allBook", { count: String(notes.length) }) : t("notes.thisPage", { page })}
            </button>
          ))}
        </div>

        {/* Liste des notes */}
        {displayNotes.length === 0 ? (
          <div className="p-4 text-center text-xs text-muted-foreground">
            {showAllPages ? t("notes.emptyAll") : t("notes.emptyPage", { page })}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {displayNotes.map((note) => (
              <NoteItem
                key={note.id}
                note={note}
                isEditing={editingId === note.id}
                isConfirming={confirmId === note.id}
                editContent={editContent}
                onStartEdit={() => { setConfirmId(null); setEditingId(note.id); setEditContent(note.content); }}
                onCancelEdit={() => setEditingId(null)}
                onSaveEdit={() => handleUpdate(note.id)}
                onEditChange={setEditContent}
                onAskDelete={() => { setEditingId(null); setConfirmId(note.id); }}
                onCancelDelete={() => setConfirmId(null)}
                onConfirmDelete={() => handleDelete(note.id)}
                onGoToPage={showAllPages && onGoToPage && note.page_number !== currentPage ? () => onGoToPage(note.page_number) : undefined}
                showPage={showAllPages}
              />
            ))}
          </div>
        )}
      </div>

      {/* Export + lien vers toutes les notes */}
      <div className="border-t border-border p-2 flex flex-wrap items-center gap-1.5 shrink-0">
        <Button size="sm" variant="outline" onClick={handleCopy} disabled={!hasContent} className="h-8 gap-1.5 text-xs">
          <Copy className="h-3.5 w-3.5" />
          {t("notes.copy")}
        </Button>
        {canDownloadTextFile() && (
          <Button size="sm" variant="outline" onClick={handleDownload} disabled={!hasContent} className="h-8 gap-1.5 text-xs">
            <Download className="h-3.5 w-3.5" />
            {t("notes.download")}
          </Button>
        )}
        <Link to="/profil/notes" className="ml-auto inline-flex items-center gap-0.5 text-xs text-primary hover:underline px-1">
          {t("notes.myNotes")}
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

function NoteItem({
  note, isEditing, isConfirming, editContent, onStartEdit, onCancelEdit, onSaveEdit, onEditChange,
  onAskDelete, onCancelDelete, onConfirmDelete, onGoToPage, showPage,
}: {
  note: Annotation; isEditing: boolean; isConfirming: boolean; editContent: string;
  onStartEdit: () => void; onCancelEdit: () => void; onSaveEdit: () => void; onEditChange: (v: string) => void;
  onAskDelete: () => void; onCancelDelete: () => void; onConfirmDelete: () => void;
  onGoToPage?: () => void; showPage: boolean;
}) {
  const { t } = useLanguage();
  const pageLabel = t("notes.page", { page: String(note.page_number) });
  return (
    <div className="p-3">
      <div className="flex items-start gap-2">
        <div className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" style={{ backgroundColor: note.color }} />
        <div className="flex-1 min-w-0">
          {showPage && (
            onGoToPage ? (
              <button type="button" onClick={onGoToPage} className="text-[11px] text-primary font-medium hover:underline">
                {pageLabel} →
              </button>
            ) : (
              <span className="text-[11px] text-muted-foreground font-medium">{pageLabel}</span>
            )
          )}
          {isEditing ? (
            <div className="space-y-1.5">
              <Textarea
                value={editContent}
                onChange={(e) => onEditChange(e.target.value.slice(0, NOTE_MAX_LENGTH))}
                maxLength={NOTE_MAX_LENGTH}
                className="min-h-[64px] text-sm select-text"
                rows={3}
                autoFocus
              />
              <div className="flex gap-1.5">
                <Button size="sm" onClick={onSaveEdit} disabled={!editContent.trim()} className="h-7 gap-1 text-xs">
                  <Check className="h-3.5 w-3.5" />
                  {t("notes.save")}
                </Button>
                <Button size="sm" variant="ghost" onClick={onCancelEdit} className="h-7 text-xs">{t("notes.cancel")}</Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-foreground whitespace-pre-wrap break-words select-text">{note.content}</p>
          )}
          {isConfirming && (
            <div className="mt-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 space-y-1.5">
              <p className="text-xs font-medium text-destructive">{t("notes.confirmDelete")}</p>
              <div className="flex gap-1.5">
                <Button size="sm" variant="destructive" onClick={onConfirmDelete} className="h-7 text-xs">{t("notes.confirmYes")}</Button>
                <Button size="sm" variant="ghost" onClick={onCancelDelete} className="h-7 text-xs">{t("notes.cancel")}</Button>
              </div>
            </div>
          )}
        </div>
        {/* Toujours visibles (téléphone compris) : plus de boutons cachés au survol. */}
        {!isEditing && !isConfirming && (
          <div className="flex gap-0.5 shrink-0">
            <Button size="sm" variant="ghost" onClick={onStartEdit} className="h-8 w-8 p-0" aria-label={t("notes.edit")} title={t("notes.edit")}>
              <Edit3 className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="ghost" onClick={onAskDelete} className="h-8 w-8 p-0 text-destructive" aria-label={t("notes.delete")} title={t("notes.delete")}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
