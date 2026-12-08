import { unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse } from "@/lib/http";

const DEFAULT_POLICY = {
  budget_bytes: 800_000_000,
  warning_percent: 80,
  critical_percent: 95,
  reconciled: true,
};

function safeStorageFile(storagePath: string): string | null {
  const baseDir = process.env.CAMPUSFIX_STORAGE_DIR?.trim();
  if (!baseDir || !storagePath) return null;
  const resolvedBase = resolve(baseDir);
  const resolvedTarget = resolve(resolvedBase, storagePath);
  if (!resolvedTarget.startsWith(resolvedBase)) return null;
  return resolvedTarget;
}

export async function GET() {
  try {
    const { identity } = await currentCampusContext(["admin"]);
    const summary = await withIdentity(identity, async (client) => {
      const policyRow = (
        await client.query<{ policy: Partial<typeof DEFAULT_POLICY> }>(
          "SELECT policy FROM app.storage_policy WHERE id = 1",
        )
      ).rows[0];
      const policy = { ...DEFAULT_POLICY, ...(policyRow?.policy ?? {}) };

      const attachmentStats = (
        await client.query<{
          used_bytes: string;
          files: string;
          active_files: string;
        }>(`
          SELECT
            COALESCE(SUM(CASE WHEN state <> 'deleted' THEN byte_size ELSE 0 END), 0)::text AS used_bytes,
            COUNT(*)::text AS files,
            COUNT(*) FILTER (WHERE state IN ('attached', 'uploaded', 'active'))::text AS active_files
          FROM app.complaint_attachments
        `)
      ).rows[0];

      const cleanupStats = (
        await client.query<{
          pending_deletions: string;
          failed_deletions: string;
          reclaimed_bytes: string;
        }>(`
          SELECT
            COUNT(*) FILTER (WHERE deleted_at IS NULL)::text AS pending_deletions,
            COUNT(*) FILTER (WHERE deleted_at IS NULL AND last_error IS NOT NULL)::text AS failed_deletions,
            COALESCE(SUM(CASE WHEN deleted_at IS NOT NULL THEN byte_size ELSE 0 END), 0)::text AS reclaimed_bytes
          FROM app.evidence_cleanup
        `)
      ).rows[0];

      return {
        policy,
        used_bytes: Number(attachmentStats?.used_bytes ?? 0),
        files: Number(attachmentStats?.files ?? 0),
        active_files: Number(attachmentStats?.active_files ?? 0),
        pending_deletions: Number(cleanupStats?.pending_deletions ?? 0),
        failed_deletions: Number(cleanupStats?.failed_deletions ?? 0),
        reclaimed_bytes: Number(cleanupStats?.reclaimed_bytes ?? 0),
      };
    });

    return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { identity } = await currentCampusContext(["admin"]);

    const result = await withIdentity(identity, async (client) => {
      const abandonedRows = (
        await client.query<{ id: string; storage_path: string }>(
          `SELECT id, storage_path FROM app.complaint_attachments WHERE state = 'deleting' LIMIT 25 FOR UPDATE`,
        )
      ).rows;

      let abandonedRemoved = 0;
      for (const row of abandonedRows) {
        const filePath = safeStorageFile(row.storage_path);
        if (filePath) {
          await unlink(filePath).catch(() => {});
        }
        await client.query("DELETE FROM app.complaint_attachments WHERE id = $1 AND state = 'deleting'", [row.id]);
        abandonedRemoved++;
      }

      const verifiedRows = (
        await client.query<{ id: string; storage_path: string }>(
          `SELECT id, storage_path
           FROM app.evidence_cleanup
           WHERE deleted_at IS NULL AND due_at <= now() AND (lease_until IS NULL OR lease_until < now())
           LIMIT 25
           FOR UPDATE`,
        )
      ).rows;

      let verifiedRemoved = 0;
      for (const job of verifiedRows) {
        const filePath = safeStorageFile(job.storage_path);
        let deleteError: string | null = null;
        if (filePath) {
          try {
            await unlink(filePath);
          } catch (err) {
            if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
              deleteError = "Storage deletion failed; retry scheduled.";
            }
          }
        }
        if (deleteError) {
          await client.query(
            `UPDATE app.evidence_cleanup
             SET attempts = attempts + 1, last_error = $2, lease_until = now() + interval '5 minutes'
             WHERE id = $1`,
            [job.id, deleteError],
          );
        } else {
          await client.query(
            `UPDATE app.evidence_cleanup SET deleted_at = now(), last_error = NULL WHERE id = $1`,
            [job.id],
          );
          verifiedRemoved++;
        }
      }

      return {
        abandoned: { removed: abandonedRemoved },
        verified: { removed: verifiedRemoved },
      };
    });

    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
