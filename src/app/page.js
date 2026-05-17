"use client";

import { useState, useEffect } from "react";
import styles from "./page.module.css";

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

const CANCELLABLE = new Set(["pending"]);
const DELETABLE = new Set(["processing", "done"]);

export default function Home() {
  const [url, setUrl] = useState("");
  const [jobs, setJobs] = useState([]);
  const [queueStatus, setQueueStatus] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [playlistInfo, setPlaylistInfo] = useState("");
  const [cancelling, setCancelling] = useState(new Set());

  async function fetchJobs() {
    try {
      const [jobsRes, queueRes] = await Promise.all([
        fetch("/api-mp3/jobs"),
        fetch("/api-mp3/queue/status"),
      ]);
      if (jobsRes.ok) setJobs(await jobsRes.json());
      if (queueRes.ok) setQueueStatus(await queueRes.json());
    } catch {}
  }

  useEffect(() => {
    fetchJobs();
    const interval = setInterval(fetchJobs, 5000);
    return () => clearInterval(interval);
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setPlaylistInfo("");
    setSubmitting(true);
    try {
      const res = await fetch("/api-mp3/jobs", {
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
          setJobs((prev) => [...data.jobs, ...prev]);
        } else {
          setJobs((prev) => [data, ...prev]);
        }
        fetchJobs();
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
      const res = await fetch(`/api-mp3/jobs/${jobId}`, { method: "DELETE" });
      if (res.ok) {
        const data = await res.json();
        if (data.deleted) {
          setJobs((prev) => prev.filter((j) => j.id !== jobId));
        } else {
          setJobs((prev) => prev.map((j) => (j.id === jobId ? data : j)));
        }
      }
    } finally {
      setCancelling((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  }

  async function handleDelete(jobId) {
    setCancelling((prev) => new Set(prev).add(jobId));
    try {
      const res = await fetch(`/api-mp3/jobs/${jobId}?hard=1`, { method: "DELETE" });
      if (res.ok) {
        setJobs((prev) => prev.filter((j) => j.id !== jobId));
      }
    } finally {
      setCancelling((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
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

        {jobs.length > 0 && (
          <section className={styles.jobList}>
            <h2 className={styles.sectionTitle}>Download Queue</h2>
            <ul className={styles.list}>
              {jobs.map((job) => (
                <li key={job.id} className={styles.jobItem}>
                  <div className={styles.jobInfo}>
                    <span className={styles.jobUrl}>{job.title || job.url}</span>
                    <span className={styles.jobDate} suppressHydrationWarning>
                      {new Date(job.createdAt).toISOString().replace("T", " ").slice(0, 16)} UTC
                    </span>
                  </div>

                  <span
                    className={styles.badge}
                    style={{ backgroundColor: STATUS_COLOR[job.status] }}
                  >
                    {STATUS_LABEL[job.status] || job.status}
                  </span>

                  {job.status === "done" && job.filePath && (
                    <a className={styles.downloadLink} href={job.filePath} download>
                      Download MP3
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

                  {job.error && <p className={styles.jobError}>{job.error}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
