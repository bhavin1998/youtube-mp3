"use client";

import { useState, useEffect } from "react";
import styles from "./page.module.css";

const PAGE_SIZE = 20;

const STATUS_LABEL = {
  pending: "Pending",
  processing: "Processing",
  done: "Done",
  failed: "Failed",
  cancelled: "Cancelled",
};

const STATUS_COLOR = {
  pending: "#f59e0b",
  processing: "#3b82f6",
  done: "#22c55e",
  failed: "#ef4444",
  cancelled: "#6b7280",
};

const FILTER_OPTIONS = [
  { value: "", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "processing", label: "Processing" },
  { value: "done", label: "Done" },
  { value: "failed", label: "Failed" },
  { value: "cancelled", label: "Cancelled" },
];

const CANCELLABLE = new Set(["pending"]);
const DELETABLE = new Set(["processing", "done", "failed", "cancelled"]);

export default function Home() {
  const [url, setUrl] = useState("");
  const [jobs, setJobs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [queueStatus, setQueueStatus] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [playlistInfo, setPlaylistInfo] = useState("");
  const [cancelling, setCancelling] = useState(new Set());
  const [retrying, setRetrying] = useState(new Set());
  const [retryingAll, setRetryingAll] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startIndex = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(page * PAGE_SIZE, total);

  useEffect(() => {
    let mounted = true;

    async function doFetch() {
      const params = new URLSearchParams({ page, pageSize: PAGE_SIZE });
      if (statusFilter) params.set("status", statusFilter);
      try {
        const [jobsRes, queueRes] = await Promise.all([
          fetch(`/api/jobs?${params}`),
          fetch("/api/queue/status"),
        ]);
        if (!mounted) return;
        if (jobsRes.ok) {
          const data = await jobsRes.json();
          setJobs(data.jobs);
          setTotal(data.total);
        }
        if (queueRes.ok) setQueueStatus(await queueRes.json());
      } catch {}
    }

    doFetch();
    const interval = setInterval(doFetch, 5000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [page, statusFilter, refreshKey]);

  function triggerRefresh() {
    setRefreshKey((k) => k + 1);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setPlaylistInfo("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to submit job");
      } else {
        setUrl("");
        if (data.playlist) {
          setPlaylistInfo(`Queued ${data.count} videos from playlist`);
        }
        setPage(1);
        setStatusFilter("");
        triggerRefresh();
      }
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(jobId) {
    setCancelling((prev) => new Set(prev).add(jobId));
    try {
      const res = await fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
      if (res.ok) triggerRefresh();
    } finally {
      setCancelling((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  }

  async function handleRetryAll() {
    setRetryingAll(true);
    try {
      const res = await fetch("/api/jobs", { method: "PATCH" });
      if (res.ok) triggerRefresh();
    } finally {
      setRetryingAll(false);
    }
  }

  async function handleRetry(jobId) {
    setRetrying((prev) => new Set(prev).add(jobId));
    try {
      const res = await fetch(`/api/jobs/${jobId}`, { method: "PATCH" });
      if (res.ok) triggerRefresh();
    } finally {
      setRetrying((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  }

  async function handleDelete(jobId) {
    setCancelling((prev) => new Set(prev).add(jobId));
    try {
      const res = await fetch(`/api/jobs/${jobId}?hard=1`, { method: "DELETE" });
      if (res.ok) triggerRefresh();
    } finally {
      setCancelling((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  }

  function handleFilterChange(value) {
    setStatusFilter(value);
    setPage(1);
  }

  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <h1 className={styles.title}>YouTube MP3 Downloader</h1>

        <form onSubmit={handleSubmit} className={styles.form}>
          <input
            className={styles.input}
            type="url"
            placeholder="https://www.youtube.com/watch?v=..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
          />
          <button className={styles.button} type="submit" disabled={submitting}>
            {submitting ? "Submitting..." : "Download MP3"}
          </button>
        </form>

        {error && <p className={styles.error}>{error}</p>}
        {playlistInfo && <p className={styles.playlistInfo}>{playlistInfo}</p>}

        {queueStatus && (
          <div className={styles.queueBar}>
            <span
              className={styles.queueDot}
              style={{ backgroundColor: queueStatus.running ? "#3b82f6" : "#6b7280" }}
            />
            {queueStatus.running
              ? `Downloading job #${queueStatus.currentJobId}…`
              : "Queue idle"}
            {queueStatus.queued > 0 && (
              <span className={styles.queueCount}>
                {queueStatus.queued} waiting · {queueStatus.betweenDelayMs / 1000}s rest between
              </span>
            )}
          </div>
        )}

        <section className={styles.jobList}>
          <div className={styles.filterRow}>
            <div className={styles.filterTabs}>
              {FILTER_OPTIONS.map(({ value, label }) => (
                <button
                  key={value}
                  className={`${styles.tab} ${statusFilter === value ? styles.tabActive : ""}`}
                  onClick={() => handleFilterChange(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              className={styles.retryAllBtn}
              onClick={handleRetryAll}
              disabled={retryingAll}
            >
              {retryingAll ? "Retrying..." : "Retry All Failed"}
            </button>
            <a className={styles.logBtn} href="/api/jobs/failed-log" download>
              Failed Log ↓
            </a>
          </div>

          {total > 0 && (
            <p className={styles.jobCount}>
              {total} job{total !== 1 ? "s" : ""}
              {statusFilter ? ` · ${STATUS_LABEL[statusFilter]}` : ""}
              {total > PAGE_SIZE ? ` · showing ${startIndex}–${endIndex}` : ""}
            </p>
          )}

          {jobs.length === 0 ? (
            <p className={styles.emptyState}>
              No {statusFilter ? STATUS_LABEL[statusFilter].toLowerCase() + " " : ""}jobs
            </p>
          ) : (
            <ul className={styles.list}>
              {jobs.map((job) => (
                <li
                  key={job.id}
                  className={styles.jobItem}
                  style={{ borderLeftColor: STATUS_COLOR[job.status] ?? "#555" }}
                >
                  <span className={styles.jobId}>#{job.id}</span>
                  <div className={styles.jobInfo}>
                    <span className={styles.jobUrl}>{job.title || job.url}</span>
                    <div className={styles.jobMeta}>
                      <span className={styles.jobDate} suppressHydrationWarning>
                        {new Date(job.createdAt).toISOString().replace("T", " ").slice(0, 16)} UTC
                      </span>
                      <span
                        className={styles.badge}
                        style={{ backgroundColor: STATUS_COLOR[job.status] ?? "#555" }}
                      >
                        {STATUS_LABEL[job.status] || job.status}
                      </span>
                    </div>
                    {job.error && <p className={styles.jobError}>{job.error}</p>}
                  </div>

                  <div className={styles.jobActions}>
                    {job.status === "done" && job.filePath && (
                      <a className={styles.downloadLink} href={job.filePath} download>
                        Download
                      </a>
                    )}
                    {CANCELLABLE.has(job.status) && (
                      <button
                        className={styles.cancelButton}
                        onClick={() => handleCancel(job.id)}
                        disabled={cancelling.has(job.id)}
                      >
                        {cancelling.has(job.id) ? "..." : "Cancel"}
                      </button>
                    )}
                    {job.status === "failed" && (
                      <button
                        className={styles.retryButton}
                        onClick={() => handleRetry(job.id)}
                        disabled={retrying.has(job.id)}
                      >
                        {retrying.has(job.id) ? "..." : "Retry"}
                      </button>
                    )}
                    {DELETABLE.has(job.status) && (
                      <button
                        className={styles.deleteButton}
                        onClick={() => handleDelete(job.id)}
                        disabled={cancelling.has(job.id)}
                        title="Delete"
                      >
                        {cancelling.has(job.id) ? "..." : (
                          <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
                            <path d="M10 11v6M14 11v6" />
                            <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
                          </svg>
                        )}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {totalPages > 1 && (
            <div className={styles.pagination}>
              <button
                className={styles.pageBtn}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                ← Prev
              </button>
              <span className={styles.pageInfo}>Page {page} of {totalPages}</span>
              <button
                className={styles.pageBtn}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next →
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
