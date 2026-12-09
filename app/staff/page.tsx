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
import { Play, Clock, CheckCircle2, ArrowUpRight, Upload } from "lucide-react";

type Lang = "en" | "hi";

const DICT = {
  "Work Queue": { en: "Work Queue", hi: "कार्य सूची" },
  "Review assigned tasks, update progress, and resolve issues.": { en: "Review assigned tasks, update progress, and resolve issues.", hi: "सौंपे गए कार्यों की समीक्षा करें, प्रगति अपडेट करें और समस्याओं का समाधान करें।" },
  "New Tasks": { en: "New Tasks", hi: "नए कार्य" },
  "In Progress Tasks": { en: "In Progress", hi: "कार्य जारी" },
  "No new tasks": { en: "No new tasks waiting to be started.", hi: "शुरू करने के लिए कोई नए कार्य नहीं हैं।" },
  "No tasks in progress": { en: "No tasks currently in progress.", hi: "वर्तमान में कोई कार्य जारी नहीं है।" },
  "Start Work": { en: "Start Work", hi: "कार्य शुरू करें" },
  "Updating": { en: "Updating...", hi: "अपडेट हो रहा है..." },
  "Provide Update": { en: "Provide Progress Update & ETA:", hi: "प्रगति अपडेट और अनुमानित समय दें:" },
  "What are you doing": { en: "What are you doing? (e.g. Buying parts...)", hi: "आप क्या कर रहे हैं? (उदा. पुर्जे खरीद रहे हैं...)" },
  "Update Progress": { en: "Update Progress", hi: "प्रगति अपडेट करें" },
  "Final Note": { en: "Final Resolution Note (at least 10 characters):", hi: "अंतिम समाधान नोट (कम से कम 10 अक्षर):" },
  "eg replaced": { en: "e.g. Replaced the faulty pipe and verified no leaks.", hi: "उदा. खराब पाइप बदल दिया गया और कोई रिसाव नहीं।" },
  "Mark Completed": { en: "Mark Completed", hi: "पूरा हुआ मार्क करें" },
  "Resolving": { en: "Resolving...", hi: "समाधान किया जा रहा है..." },
  "Error ETA": { en: "Please provide an ETA or a progress note.", hi: "कृपया एक अनुमानित समय या प्रगति नोट दें।" },
  "Error Note": { en: "Please provide a resolution note of at least 10 characters.", hi: "कृपया कम से कम 10 अक्षरों का समाधान नोट दें।" },
  "Resolved Tasks": { en: "Resolved", hi: "समाधान हो चुका" },
  "No resolved tasks": { en: "No resolved tasks yet.", hi: "अभी तक कोई समाधान किया गया कार्य नहीं है।" },
  "View details": { en: "View details", hi: "विवरण देखें" },
  "Resolution Photo Label": { en: "Work / Resolution Photo (optional):", hi: "कार्य / समाधान फोटो (वैकल्पिक):" },
  "Choose photo": { en: "Choose photo", hi: "फोटो चुनें" },
  "Remove photo": { en: "Remove photo", hi: "फोटो हटाएं" },
  "Uploading photo": { en: "Uploading photo...", hi: "फोटो अपलोड हो रहा है..." },
};

const PRIORITIES: Record<string, { en: string, hi: string }> = {
  critical: { en: "CRITICAL", hi: "अत्यंत गंभीर" },
  high: { en: "HIGH", hi: "उच्च" },
  medium: { en: "MEDIUM", hi: "मध्यम" },
  low: { en: "LOW", hi: "कम" }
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <label style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text)' }}>{DICT["Resolution Photo Label"][lang]}</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <label className="button secondary small-button" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
          <Upload size={14} /> {DICT["Choose photo"][lang]}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            disabled={isSubmitting || processingPhoto}
            style={{ display: 'none' }}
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
        <img src={preview} alt="Staff resolution preview" style={{ maxWidth: '180px', maxHeight: '120px', borderRadius: '6px', objectFit: 'cover', border: '1px solid var(--line)' }} />
      )}
    </div>
  );

  return (
    <div style={{ padding: '1.5rem', backgroundColor: 'var(--card)', borderRadius: '12px', border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <ComplaintPhoto id={issue.id} hasPhoto={!!issue.image_path} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--text)', marginBottom: '0.25rem' }}>{issue.title}</h3>
          <p style={{ color: 'var(--muted)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>{issue.description}</p>
          <div style={{ display: 'flex', gap: '1rem', color: 'var(--muted)', fontSize: '0.85rem' }}>
            <span>📍 {issue.location || (issue.room_number ? `Room ${issue.room_number}` : "Not specified")}</span>
            <span>🏷️ {issue.category}</span>
          </div>
        </div>
        <span style={{ padding: '0.25rem 0.75rem', borderRadius: '9999px', fontSize: '0.8rem', backgroundColor: issue.priority === 'critical' ? '#fee2e2' : 'var(--soft)', color: issue.priority === 'critical' ? '#e50914' : 'var(--text)', fontWeight: 600 }}>
          {PRIORITIES[issue.priority]?.[lang] || issue.priority.toUpperCase()}
        </span>
      </div>

      {error && <div style={{ color: '#e50914', fontSize: '0.85rem' }}>{error}</div>}

      <div style={{ marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid var(--line)' }}>
        {issue.status === "approved" && (
          <button 
            onClick={handleStartWork} 
            disabled={isSubmitting} 
            className="button primary" 
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%', justifyContent: 'center', backgroundColor: '#3b82f6', padding: '0.75rem' }}
          >
            <Play size={18} /> {isSubmitting ? DICT["Updating"][lang] : DICT["Start Work"][lang]}
          </button>
        )}

        {issue.status === "work_started" && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <label style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text)' }}>{DICT["Provide Update"][lang]}</label>
            <input 
              type="datetime-local" 
              value={eta} 
              onChange={(e) => setEta(e.target.value)}
              style={{ padding: '0.75rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', width: '100%' }}
            />
            <textarea 
              value={resolutionNote} 
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder={DICT["What are you doing"][lang]}
              style={{ padding: '0.75rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', width: '100%', minHeight: '60px' }}
            />
            {photoPicker}
            <button 
              onClick={handleSetProgress} 
              disabled={isSubmitting || processingPhoto} 
              className="button primary" 
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%', justifyContent: 'center', backgroundColor: '#f59e0b', padding: '0.75rem' }}
            >
              <Clock size={18} /> {uploadingPhoto ? DICT["Uploading photo"][lang] : isSubmitting ? DICT["Updating"][lang] : DICT["Update Progress"][lang]}
            </button>
          </div>
        )}

        {issue.status === "in_progress" && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <label style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text)' }}>{DICT["Final Note"][lang]}</label>
            <textarea 
              value={resolutionNote} 
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder={DICT["eg replaced"][lang]}
              style={{ padding: '0.75rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', width: '100%', minHeight: '80px' }}
            />
            {photoPicker}
            <button 
              onClick={handleResolve} 
              disabled={isSubmitting || processingPhoto} 
              className="button primary" 
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%', justifyContent: 'center', backgroundColor: '#16a34a', padding: '0.75rem' }}
            >
              <CheckCircle2 size={18} /> {uploadingPhoto ? DICT["Uploading photo"][lang] : isSubmitting ? DICT["Resolving"][lang] : DICT["Mark Completed"][lang]}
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
        <div style={{ display: "flex", gap: "0.5rem", background: "var(--line)", padding: "0.25rem", borderRadius: "8px" }}>
          <button 
            onClick={() => handleLang("en")}
            style={{ padding: "0.5rem 1rem", borderRadius: "6px", background: mounted && lang === "en" ? "var(--card)" : "transparent", border: mounted && lang === "en" ? "1px solid var(--line)" : "none", color: mounted && lang === "en" ? "var(--text)" : "var(--muted)", fontWeight: 600, boxShadow: mounted && lang === "en" ? "0 1px 3px rgba(0,0,0,0.1)" : "none" }}
          >
            English
          </button>
          <button 
            onClick={() => handleLang("hi")}
            style={{ padding: "0.5rem 1rem", borderRadius: "6px", background: mounted && lang === "hi" ? "var(--card)" : "transparent", border: mounted && lang === "hi" ? "1px solid var(--line)" : "none", color: mounted && lang === "hi" ? "var(--text)" : "var(--muted)", fontWeight: 600, boxShadow: mounted && lang === "hi" ? "0 1px 3px rgba(0,0,0,0.1)" : "none" }}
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '2rem' }}>
          
          <section>
            <h2 style={{ marginBottom: '1.5rem', fontSize: '1.25rem', color: 'var(--text)', borderBottom: '2px solid #e50914', paddingBottom: '0.5rem', display: 'inline-block' }}>
              {(mounted ? DICT["New Tasks"][lang] : DICT["New Tasks"]["en"])} ({newlyAssigned.length})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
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
            <h2 style={{ marginBottom: '1.5rem', fontSize: '1.25rem', color: 'var(--text)', borderBottom: '2px solid #f59e0b', paddingBottom: '0.5rem', display: 'inline-block' }}>
              {(mounted ? DICT["In Progress Tasks"][lang] : DICT["In Progress Tasks"]["en"])} ({inProgressTasks.length})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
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
            <h2 style={{ marginBottom: '1.5rem', fontSize: '1.25rem', color: 'var(--text)', borderBottom: '2px solid #16a34a', paddingBottom: '0.5rem', display: 'inline-block' }}>
              {(mounted ? DICT["Resolved Tasks"][lang] : DICT["Resolved Tasks"]["en"])} ({resolvedTasks.length})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {resolvedTasks.length === 0 ? (
                <p className="muted">{mounted ? DICT["No resolved tasks"][lang] : DICT["No resolved tasks"]["en"]}</p>
              ) : (
                resolvedTasks.map((issue) => (
                  <div key={issue.id} style={{ padding: '1.5rem', backgroundColor: 'var(--card)', borderRadius: '12px', border: '1px solid var(--line)', borderLeft: '4px solid #16a34a', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                      <div>
                        <small className="muted">{issue.public_id} · {dateTime(issue.resolved_at || issue.updated_at)}</small>
                        <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text)', margin: '0.25rem 0' }}>{issue.title}</h3>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', color: 'var(--muted)', fontSize: '0.85rem' }}>
                          <span>📍 {issue.location || (issue.room_number ? `Room ${issue.room_number}` : "Not specified")}</span>
                          <span>🏷️ {issue.category}</span>
                        </div>
                      </div>
                      <StatusBadge value={issue.status} />
                    </div>
                    {issue.resolution_note && (
                      <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text)', background: 'var(--soft)', padding: '0.75rem', borderRadius: '6px' }}>
                        {issue.resolution_note}
                      </p>
                    )}
                    <ComplaintPhoto id={issue.id} hasPhoto={!!issue.resolution_image_path} kind="resolution" />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <Link href={`/staff/complaints/${issue.id}`} className="button secondary small-button" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        {mounted ? DICT["View details"][lang] : DICT["View details"]["en"]} <ArrowUpRight size={15} />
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
