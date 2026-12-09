"use client";
import { ComplaintPagination, useComplaintsPage } from "@/components/ComplaintPagination";
import { ComplaintPhoto } from "@/components/ComplaintPhoto";
import { api, dateTime, type Complaint } from "@/components/api";
import { AppShell } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { Loading, ErrorMessage } from "@/components/UI";
import { compressPhoto } from "@/lib/compress-photo";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, CheckCircle2, Clock, MapPin, Play, Tag, Upload } from "lucide-react";

type Lang = "en" | "hi";

const DICT = {
  "Work Queue": { en: "Work Queue", hi: "कार्य सूची" },
  "Review assigned tasks, update progress, and resolve issues.": { en: "Review assigned tasks, update progress, and resolve issues.", hi: "सौंपे गए कार्यों की समीक्षा करें, प्रगति अपडेट करें और समस्याओं का समाधान करें।" },
  "New Tasks": { en: "New Tasks", hi: "नए कार्य" },
  "In Progress Tasks": { en: "In Progress", hi: "कार्य जारी" },
  "No new tasks": { en: "No new tasks waiting to be started.", hi: "शुरू करने के लिए कोई नए कार्य नहीं हैं।" },
  "No tasks in progress": { en: "No tasks currently in progress.", hi: "वर्तमान में कोई कार्य जारी नहीं है।" },
  "Start Work": { en: "Start Work", hi: "कार्य शुरू करें" },
  "Updating": { en: "Updating…", hi: "अपडेट हो रहा है…" },
  "Provide Update": { en: "Provide Progress Update & ETA", hi: "प्रगति अपडेट और अनुमानित समय दें" },
  "What are you doing": { en: "What are you doing? (e.g. Buying parts)", hi: "आप क्या कर रहे हैं? (उदा. पुर्जे खरीद रहे हैं)" },
  "Update Progress": { en: "Update Progress", hi: "प्रगति अपडेट करें" },
  "Final Note": { en: "Final Resolution Note (at least 10 characters)", hi: "अंतिम समाधान नोट (कम से कम 10 अक्षर)" },
  "eg replaced": { en: "e.g. Replaced the faulty pipe and verified no leaks.", hi: "उदा. खराब पाइप बदल दिया गया और कोई रिसाव नहीं।" },
  "Mark Completed": { en: "Mark Completed", hi: "पूरा हुआ मार्क करें" },
  "Resolving": { en: "Resolving…", hi: "समाधान किया जा रहा है…" },
  "Error ETA": { en: "Please provide an ETA or a progress note.", hi: "कृपया एक अनुमानित समय या प्रगति नोट दें।" },
  "Error Note": { en: "Please provide a resolution note of at least 10 characters.", hi: "कृपया कम से कम 10 अक्षरों का समाधान नोट दें।" },
  "Resolved Tasks": { en: "Resolved", hi: "समाधान हो चुका" },
  "No resolved tasks": { en: "No resolved tasks yet.", hi: "अभी तक कोई समाधान किया गया कार्य नहीं है।" },
  "View details": { en: "View details", hi: "विवरण देखें" },
  "Resolution Photo Label": { en: "Work / Resolution Photo (optional)", hi: "कार्य / समाधान फोटो (वैकल्पिक)" },
  "Choose photo": { en: "Choose photo", hi: "फोटो चुनें" },
  "Remove photo": { en: "Remove photo", hi: "फोटो हटाएं" },
  "Uploading photo": { en: "Uploading photo…", hi: "फोटो अपलोड हो रहा है…" },
};

const PRIORITIES: Record<string, { en: string; hi: string }> = {
  critical: { en: "Critical", hi: "अत्यंत गंभीर" },
  high: { en: "High", hi: "उच्च" },
  medium: { en: "Medium", hi: "मध्यम" },
  low: { en: "Low", hi: "कम" },
};

function StaffIssueCard({ issue, onUpdate, lang }: { issue: Complaint, onUpdate: () => Promise<unknown> | void, lang: Lang }) {
  const [eta, setEta] = useState("");
  const [resolutionNote, setResolutionNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const uploadedPhotoPath = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const removePhoto = () => {
    uploadedPhotoPath.current = null;
    setPhoto(null);
    setPreview("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const choosePhoto = async (file?: File) => {
    removePhoto();
    if (!file) return;
    setProcessingPhoto(true);
    try {
      const compressed = await compressPhoto(file);
      setPhoto(compressed);
      setPreview(URL.createObjectURL(compressed));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Photo processing failed.");
    } finally {
      setProcessingPhoto(false);
    }
  };

  const uploadStaffPhotoIfSelected = async (): Promise<string | undefined> => {
    if (!photo) return undefined;
    if (uploadedPhotoPath.current) return uploadedPhotoPath.current;
    setUploadingPhoto(true);
    try {
      const form = new FormData();
      form.set("file", photo);
      const response = await fetch("/api/staff/uploads", { method: "POST", body: form, credentials: "include" });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.path) {
        throw new Error(data?.error || "Photo upload failed.");
      }
      uploadedPhotoPath.current = data.path;
      return data.path;
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleStatusChange = async (newStatus: string, payload: Record<string, unknown> = {}) => {
    setIsSubmitting(true);
    setError("");
    try {
      const photoPath = newStatus === "in_progress" || newStatus === "resolved"
        ? await uploadStaffPhotoIfSelected()
        : undefined;
      await api(`/api/complaints/${issue.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: newStatus,
          ...payload,
          ...(photoPath ? { resolution_image_path: photoPath } : {}),
        })
      });
      if (newStatus === "in_progress" || newStatus === "resolved") {
        setEta("");
        setResolutionNote("");
        removePhoto();
      }
      await onUpdate();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to update status to ${newStatus}.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartWork = () => handleStatusChange("work_started");

  const handleSetProgress = () => {
    if (!eta && !resolutionNote.trim()) {
      setError(DICT["Error ETA"][lang]);
      return;
    }
    handleStatusChange("in_progress", { eta, note: resolutionNote.trim() });
  };

  const handleResolve = () => {
    if (resolutionNote.trim().length < 10) {
      setError(DICT["Error Note"][lang]);
      return;
    }
    handleStatusChange("resolved", { resolution_note: resolutionNote.trim() });
  };

  const photoPicker = (
    <div className="stack-sm">
      <label className="field-label" style={{ color: "var(--text)", fontSize: "13px", marginBottom: 0 }}>
        {DICT["Resolution Photo Label"][lang]}
      </label>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <label className="button secondary small-button" style={{ cursor: "pointer" }}>
          <Upload size={14} strokeWidth={1.5} /> {DICT["Choose photo"][lang]}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            disabled={isSubmitting || processingPhoto}
            style={{ display: "none" }}
            onChange={(e) => void choosePhoto(e.target.files?.[0])}
          />
        </label>
        {photo && (
          <button type="button" onClick={removePhoto} disabled={isSubmitting} className="button secondary small-button">
            {DICT["Remove photo"][lang]}
          </button>
        )}
      </div>
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt="Staff resolution preview"
          style={{ maxWidth: "180px", maxHeight: "120px", borderRadius: "8px", objectFit: "cover", border: "1px solid var(--line)" }}
        />
      )}
    </div>
  );

  return (
    <div className="card stack-md">
      <ComplaintPhoto id={issue.id} hasPhoto={!!issue.image_path} />
      <div className="issue-card-header">
        <div>
          <h3 className="issue-card-title">{issue.title}</h3>
          <p className="issue-card-desc">{issue.description}</p>
          <div className="meta-row">
            <span className="meta-item"><MapPin size={14} strokeWidth={1.5} /> {issue.location || (issue.room_number ? `Room ${issue.room_number}` : "Not specified")}</span>
            <span className="meta-item"><Tag size={14} strokeWidth={1.5} /> {issue.category}</span>
          </div>
        </div>
        <span className={`badge badge-${issue.priority.toLowerCase()}`}>
          <span />{PRIORITIES[issue.priority]?.[lang] || issue.priority}
        </span>
      </div>

      {error && <div className="auth-form-error" role="alert">{error}</div>}

      <div style={{ paddingTop: "16px", borderTop: "1px solid var(--line)" }}>
        {issue.status === "approved" && (
          <button
            onClick={handleStartWork}
            disabled={isSubmitting}
            className="button primary full"
          >
            <Play size={16} strokeWidth={1.5} /> {isSubmitting ? DICT["Updating"][lang] : DICT["Start Work"][lang]}
          </button>
        )}

        {issue.status === "work_started" && (
          <div className="stack-sm">
            <label className="field-label" style={{ color: "var(--text)", fontSize: "13px" }}>
              {DICT["Provide Update"][lang]}
            </label>
            <input
              type="datetime-local"
              value={eta}
              onChange={(e) => setEta(e.target.value)}
              className="input-control"
            />
            <textarea
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder={DICT["What are you doing"][lang]}
              className="input-control"
              style={{ minHeight: "68px" }}
            />
            {photoPicker}
            <button
              onClick={handleSetProgress}
              disabled={isSubmitting || processingPhoto}
              className="button primary full warn-action"
            >
              <Clock size={16} strokeWidth={1.5} /> {uploadingPhoto ? DICT["Uploading photo"][lang] : isSubmitting ? DICT["Updating"][lang] : DICT["Update Progress"][lang]}
            </button>
          </div>
        )}

        {issue.status === "in_progress" && (
          <div className="stack-sm">
            <label className="field-label" style={{ color: "var(--text)", fontSize: "13px" }}>
              {DICT["Final Note"][lang]}
            </label>
            <textarea
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder={DICT["eg replaced"][lang]}
              className="input-control"
              style={{ minHeight: "84px" }}
            />
            {photoPicker}
            <button
              onClick={handleResolve}
              disabled={isSubmitting || processingPhoto}
              className="button primary full ok-action"
            >
              <CheckCircle2 size={16} strokeWidth={1.5} /> {uploadingPhoto ? DICT["Uploading photo"][lang] : isSubmitting ? DICT["Resolving"][lang] : DICT["Mark Completed"][lang]}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const emptySubscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(emptySubscribe, () => true, () => false);
}

export default function StaffDashboard() {
  const { data, loading, error, refresh, pagination } = useComplaintsPage(30_000);
  const [lang, setLang] = useState<Lang>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("staff-language") as Lang;
      if (saved === "hi" || saved === "en") return saved;
    }
    return "en";
  });
  const mounted = useMounted();

  const handleLang = (newLang: Lang) => {
    setLang(newLang);
    localStorage.setItem("staff-language", newLang);
  };

  const newlyAssigned = data?.complaints?.filter((c) => c.status === "approved") || [];
  const inProgressTasks = data?.complaints?.filter((c) => ["work_started", "in_progress"].includes(c.status)) || [];
  const resolvedTasks = data?.complaints?.filter((c) => ["resolved", "verified"].includes(c.status)) || [];

  return (
    <AppShell role="staff">
      <ComplaintPagination pagination={pagination} />
      <div className="workspace-header">
        <div>
          <h1>{mounted ? DICT["Work Queue"][lang] : DICT["Work Queue"]["en"]}</h1>
          <p>{mounted ? DICT["Review assigned tasks, update progress, and resolve issues."][lang] : DICT["Review assigned tasks, update progress, and resolve issues."]["en"]}</p>
        </div>
        <div className="segmented">
          <button
            onClick={() => handleLang("en")}
            className={mounted && lang === "en" ? "segmented-btn is-active" : "segmented-btn"}
          >
            English
          </button>
          <button
            onClick={() => handleLang("hi")}
            className={mounted && lang === "hi" ? "segmented-btn is-active" : "segmented-btn"}
          >
            हिन्दी
          </button>
        </div>
      </div>

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorMessage message={error} />
      ) : (
        <div className="queue-grid">
          <section>
            <h2 className="section-rule-pending" style={{ marginBottom: "20px", fontSize: "18px" }}>
              {(mounted ? DICT["New Tasks"][lang] : DICT["New Tasks"]["en"])} ({newlyAssigned.length})
            </h2>
            <div className="stack-md">
              {newlyAssigned.length === 0 ? (
                <p className="muted">{mounted ? DICT["No new tasks"][lang] : DICT["No new tasks"]["en"]}</p>
              ) : (
                newlyAssigned.map((issue) => (
                  <StaffIssueCard key={issue.id} issue={issue} onUpdate={refresh} lang={mounted ? lang : "en"} />
                ))
              )}
            </div>
          </section>

          <section>
            <h2 className="section-rule-active" style={{ marginBottom: "20px", fontSize: "18px" }}>
              {(mounted ? DICT["In Progress Tasks"][lang] : DICT["In Progress Tasks"]["en"])} ({inProgressTasks.length})
            </h2>
            <div className="stack-md">
              {inProgressTasks.length === 0 ? (
                <p className="muted">{mounted ? DICT["No tasks in progress"][lang] : DICT["No tasks in progress"]["en"]}</p>
              ) : (
                inProgressTasks.map((issue) => (
                  <StaffIssueCard key={issue.id} issue={issue} onUpdate={refresh} lang={mounted ? lang : "en"} />
                ))
              )}
            </div>
          </section>

          <section>
            <h2 className="section-rule-resolved" style={{ marginBottom: "20px", fontSize: "18px" }}>
              {(mounted ? DICT["Resolved Tasks"][lang] : DICT["Resolved Tasks"]["en"])} ({resolvedTasks.length})
            </h2>
            <div className="stack-md">
              {resolvedTasks.length === 0 ? (
                <p className="muted">{mounted ? DICT["No resolved tasks"][lang] : DICT["No resolved tasks"]["en"]}</p>
              ) : (
                resolvedTasks.map((issue) => (
                  <div key={issue.id} className="card card-resolved-border stack-sm">
                    <div className="issue-card-header">
                      <div>
                        <small className="ticket-ref muted">{issue.public_id} · {dateTime(issue.resolved_at || issue.updated_at)}</small>
                        <h3 className="issue-card-title">{issue.title}</h3>
                        <div className="meta-row">
                          <span className="meta-item"><MapPin size={14} strokeWidth={1.5} /> {issue.location || (issue.room_number ? `Room ${issue.room_number}` : "Not specified")}</span>
                          <span className="meta-item"><Tag size={14} strokeWidth={1.5} /> {issue.category}</span>
                        </div>
                      </div>
                      <StatusBadge value={issue.status} />
                    </div>
                    {issue.resolution_note && (
                      <p className="resolution-note-box">{issue.resolution_note}</p>
                    )}
                    <ComplaintPhoto id={issue.id} hasPhoto={!!issue.resolution_image_path} kind="resolution" />
                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                      <Link href={`/staff/complaints/${issue.id}`} className="button secondary small-button">
                        {mounted ? DICT["View details"][lang] : DICT["View details"]["en"]} <ArrowUpRight size={14} strokeWidth={1.5} />
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
