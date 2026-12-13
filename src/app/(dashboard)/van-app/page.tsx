"use client";

import { askConfirm } from "../../../components/confirm";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Badge, BarChart, Button, Card, Chips, ErrorNote, Field, Modal, PageHeader, Stat, TableCard, TableEmpty, TableError, TableLoading, theadClass, thClass } from "../../../components/ui";
import { useSession } from "../../../hooks/session";
import { ApiError, api } from "../../../lib/api";
import { API_URL, authHeaders } from "../../../lib/auth";
import { formatDateTime } from "../../../lib/format";
import qrcode from "../../../lib/vendor/qrcode";

type Release = { id: number; version: string; notes: string | null; file_name: string | null; file_size: number | null; external_url: string | null; is_current: boolean; downloads: number; uploaded_at: string };
type Device = { id: number; model: string | null; device_name: string | null; os_version: string | null; app_version: string | null; push: boolean; first_seen_at: string | null; last_seen_at: string | null; outdated: boolean };
type Install = { user: { id: number; name: string; phone: string | null }; installed: boolean; devices: Device[]; last_seen_at: string | null };
type Sent = { id: number; title: string; body: string; audience: "all" | "selected"; sent_at: string; sent_by: string | null; recipients: number; read: number; pushed: number; push_failed: number };
type Overview = {
  download_url: string; current: Release | null; releases: Release[];
  downloads: { total: number; last_30_days: number; by_day: Record<string, number> };
  installs: Install[]; notifications: Sent[];
};

type Tab = "downloads" | "installs" | "notifications";
const size = (b: number | null) => (b ? `${(b / 1048576).toFixed(1)} MB` : "");
const ago = (iso: string | null) => {
  if (!iso) return "Never";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 2) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} hr ago`;
  return formatDateTime(iso);
};

/** The van salesman app: share the APK, see who downloaded and installed it, and send notifications to their phones. */
export default function VanAppPage() {
  const s = useSession();
  const [tab, setTab] = useState<Tab>("downloads");
  const q = useQuery({ queryKey: ["van-app"], queryFn: () => api<Overview>("/mobile-app"), refetchInterval: 30_000 });
  const d = q.data;
  const installed = d?.installs.filter((i) => i.installed).length ?? 0;

  if (!s.can("trips.manage")) return <ErrorNote>Only managers can manage the van app.</ErrorNote>;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Van app" description="The Android app your van salesmen sell with. Share it, see who has it, and send them messages that pop up on their phones." />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Current version" value={d?.current ? `v${d.current.version}` : d ? "None yet" : "…"} note={d?.current ? `Shared ${formatDateTime(d.current.uploaded_at)}` : "Share the APK to start"} />
        <Stat label="Downloads" value={d ? d.downloads.total.toLocaleString() : "…"} note={d ? `${d.downloads.last_30_days} in the last 30 days` : undefined} tone="blue" />
        <Stat label="Installed" value={d ? `${installed} of ${d.installs.length}` : "…"} note="Van salesmen using the app" tone="amber" />
        <Stat label="Messages sent" value={d ? d.notifications.length.toLocaleString() : "…"} note={d?.notifications[0] ? `Last ${ago(d.notifications[0].sent_at)}` : "None yet"} tone="rose" />
      </div>

      <div className="mb-4">
        <Chips label="Section" value={tab} onChange={setTab} options={[
          { value: "downloads", label: "Downloads" },
          { value: "installs", label: "Installs", count: d ? installed : undefined },
          { value: "notifications", label: "Notifications" },
        ]} />
      </div>

      {q.error && <ErrorNote>{(q.error as Error).message}</ErrorNote>}
      {tab === "downloads" && <Downloads d={d} />}
      {tab === "installs" && <Installs d={d} loading={q.isLoading} />}
      {tab === "notifications" && <Notifications d={d} />}
    </div>
  );
}

// ---- Downloads ----

function Qr({ text }: { text: string }) {
  const cells = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const out: string[] = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) out.push(`M${c} ${r}h1v1h-1z`);
    return { n, d: out.join("") };
  }, [text]);
  return (
    <svg viewBox={`-2 -2 ${cells.n + 4} ${cells.n + 4}`} className="size-40 rounded-xl border border-line bg-white" role="img" aria-label="QR code to download the app" shapeRendering="crispEdges">
      <rect x={-2} y={-2} width={cells.n + 4} height={cells.n + 4} fill="#fff" />
      <path d={cells.d} fill="#111" />
    </svg>
  );
}

function Downloads({ d }: { d?: Overview }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const current = useMutation({ mutationFn: (id: number) => api(`/mobile-app/releases/${id}/current`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["van-app"] }), onError: (e: Error) => setErr(e.message) });
  const remove = useMutation({ mutationFn: (id: number) => api(`/mobile-app/releases/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["van-app"] }), onError: (e: Error) => setErr(e.message) });

  const days = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(); day.setDate(day.getDate() - (13 - i));
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    return { label: String(day.getDate()), hint: `${key.slice(8)}/${key.slice(5, 7)}`, value: Number(d?.downloads.by_day[key] ?? 0) };
  });
  const message = d ? `Download the DepotPro Van app: ${d.download_url}\n\nOpen the link on your Android phone, download, then tap the file to install. If Android asks, allow installing from your browser.` : "";

  return (
    <div className="space-y-4">
      <Card title="Share the app" action={<Button onClick={() => setAdding(true)}>Share a new version</Button>}>
        {!d ? <p className="text-sm text-ink-soft">Loading…</p> : !d.current ? (
          <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center">
            <p className="font-semibold">No version shared yet</p>
            <p className="mt-1 text-sm text-ink-soft">Build the APK (see mobile/README.md), then press <strong>Share a new version</strong> and upload it. Your van salesmen then download it from one link.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <Qr text={d.download_url} />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-sm text-ink-soft">Download link (always the current version)</p>
                <p className="mt-1 break-all rounded-lg bg-paper px-3 py-2 font-mono text-sm">{d.download_url}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(d.download_url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? "Copied" : "Copy link"}</Button>
                <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><Button variant="secondary">Share on WhatsApp</Button></a>
              </div>
              <p className="text-sm text-ink-soft">Version <strong className="text-ink">{d.current.version}</strong>{d.current.notes ? ` · ${d.current.notes}` : ""}. Van salesmen scan the code or open the link on their phone, download, then tap the file to install. Phones on an older version are told a new one is ready.</p>
            </div>
          </div>
        )}
      </Card>

      <Card title="Downloads, last 14 days">
        {d && d.downloads.total === 0 ? <p className="text-sm text-ink-soft">No downloads yet.</p> : <BarChart points={days} format={(v) => `${v} download${v === 1 ? "" : "s"}`} />}
      </Card>

      {err && <ErrorNote>{err}</ErrorNote>}
      <TableCard min="44rem">
        <thead className={theadClass}><tr><th className={thClass}>Version</th><th className={thClass}>Shared</th><th className={thClass}>File</th><th className={`${thClass} text-right`}>Downloads</th><th className={thClass}><span className="sr-only">Actions</span></th></tr></thead>
        <tbody className="divide-y divide-line">
          {!d ? <TableLoading cols={5} /> : d.releases.length === 0 ? <TableEmpty cols={5} title="No versions yet" hint="Share the first APK." /> : d.releases.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3"><span className="font-semibold">v{r.version}</span> {r.is_current && <Badge tone="good">Current</Badge>}{r.notes && <p className="text-xs text-ink-soft">{r.notes}</p>}</td>
              <td className="px-4 py-3 text-ink-soft">{formatDateTime(r.uploaded_at)}</td>
              <td className="px-4 py-3 text-sm">{r.file_name ? `${r.file_name} · ${size(r.file_size)}` : r.external_url ? <a href={r.external_url} target="_blank" rel="noreferrer" className="text-[#f40009] hover:underline">Link</a> : "–"}</td>
              <td className="px-4 py-3 text-right font-semibold tabular-nums">{r.downloads.toLocaleString()}</td>
              <td className="px-4 py-3 text-right">
                <div className="flex justify-end gap-2">
                  {!r.is_current && <Button size="sm" variant="secondary" busy={current.isPending} onClick={() => current.mutate(r.id)}>Make current</Button>}
                  <Button size="sm" variant="danger" busy={remove.isPending} onClick={() => { void askConfirm(`Delete version ${r.version}?${r.is_current ? " The download link stops working until you share another version." : ""}`).then((ok) => { if (ok) remove.mutate(r.id); }); }}>Delete</Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>

      {adding && <ReleaseModal latest={d?.current?.version} onClose={() => setAdding(false)} />}
    </div>
  );
}

function ReleaseModal({ latest, onClose }: { latest?: string; onClose: () => void }) {
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState("");
  const [notes, setNotes] = useState("");
  const [how, setHow] = useState<"file" | "link">("file");
  const [picked, setPicked] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [pct, setPct] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);

  // XHR rather than fetch, so a large APK shows its upload progress.
  const upload = () => new Promise<void>((resolve, reject) => {
    const body = new FormData();
    body.append("version", version.trim());
    if (notes.trim()) body.append("notes", notes.trim());
    if (how === "file" && picked) body.append("file", picked);
    if (how === "link") body.append("external_url", url.trim());
    const x = new XMLHttpRequest();
    x.open("POST", `${API_URL}/mobile-app/releases`);
    for (const [k, v] of Object.entries(authHeaders())) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => { if (e.lengthComputable) setPct(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => {
      const data = (() => { try { return JSON.parse(x.responseText); } catch { return null; } })();
      if (x.status >= 200 && x.status < 300) resolve();
      else reject(new ApiError(data?.message ?? (x.status === 413 ? "The file is too big for the server. Ask your host to allow bigger uploads, or share a link instead." : "The upload failed."), x.status, data?.errors));
    };
    x.onerror = () => reject(new ApiError("Could not reach the server. Check your connection.", 0));
    x.send(body);
  });

  const save = useMutation({
    mutationFn: upload,
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["van-app"] }); onClose(); },
    onError: (e: Error) => { setPct(null); setErrors(e instanceof ApiError ? e.errors ?? {} : {}); setError(e.message); },
  });

  return (
    <Modal title="Share a new version" onClose={save.isPending ? () => undefined : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); setErrors({}); setError(null); setPct(0); save.mutate(); }} className="space-y-4">
        <Field label="Version" value={version} onChange={(e) => setVersion(e.target.value)} placeholder={latest ? `newer than ${latest}` : "1.0.0"} required
          hint="The version in the app's app.config.ts, e.g. 1.0.1." error={errors.version?.[0]} />
        <Field label="What's new (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Faster sync, new customer search" />
        <Chips label="How" value={how} onChange={setHow} options={[{ value: "file", label: "Upload the APK" }, { value: "link", label: "Paste a link" }]} />
        {how === "file" ? (
          <div>
            <input ref={file} type="file" accept=".apk,application/vnd.android.package-archive" className="sr-only" onChange={(e) => setPicked(e.target.files?.[0] ?? null)} />
            <Button type="button" variant="secondary" onClick={() => file.current?.click()}>{picked ? "Choose a different file" : "Choose the .apk file"}</Button>
            {picked && <span className="ml-3 text-sm text-ink-soft">{picked.name} · {size(picked.size)}</span>}
            {errors.file?.[0] && <p className="mt-1 text-sm text-[#c23a3a]">{errors.file[0]}</p>}
          </div>
        ) : (
          <Field label="Link to the APK" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://expo.dev/artifacts/eas/….apk" hint="Expo's build page gives this link. Downloads are still counted here." error={errors.external_url?.[0]} />
        )}
        {pct !== null && save.isPending && (
          <div><div className="h-2.5 overflow-hidden rounded-full bg-paper"><div className="h-full bg-[#ff3b3f] transition-all" style={{ width: `${pct}%` }} /></div><p className="mt-1 text-xs text-ink-soft">{pct}% uploaded</p></div>
        )}
        {error && !Object.keys(errors).length && <ErrorNote>{error}</ErrorNote>}
        <p className="text-xs text-ink-soft">The new version becomes the one the download link gives, and phones on older versions are told to update.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending} disabled={!version.trim() || (how === "file" ? !picked : !url.trim())}>Share</Button>
        </div>
      </form>
    </Modal>
  );
}

// ---- Installs ----

function Installs({ d, loading }: { d?: Overview; loading: boolean }) {
  return (
    <TableCard min="52rem">
      <thead className={theadClass}><tr><th className={thClass}>Van salesman</th><th className={thClass}>App</th><th className={thClass}>Phone</th><th className={thClass}>Notifications</th><th className={thClass}>Last seen</th></tr></thead>
      <tbody className="divide-y divide-line">
        {loading ? <TableLoading cols={5} /> : !d ? <TableError cols={5} message="Could not load." /> : d.installs.length === 0 ? <TableEmpty cols={5} title="No van salesmen yet" hint="Add van salesmen on the Van Salesmen page." /> : d.installs.map((i) => (
          <tr key={i.user.id} className="align-top">
            <td className="px-4 py-3"><p className="font-semibold">{i.user.name}</p>{i.user.phone && <p className="text-xs text-ink-soft">{i.user.phone}</p>}</td>
            <td className="px-4 py-3">
              {!i.installed ? <Badge tone="bad">Not installed</Badge> : i.devices.map((dv) => (
                <p key={dv.id} className="mb-1">v{dv.app_version ?? "?"} {dv.outdated ? <Badge tone="warn">Update needed</Badge> : <Badge tone="good">Up to date</Badge>}</p>
              ))}
            </td>
            <td className="px-4 py-3 text-sm">{i.devices.length ? i.devices.map((dv) => <p key={dv.id} className="mb-1">{dv.model ?? dv.device_name ?? "Android phone"}<span className="block text-xs text-ink-soft">{dv.os_version ?? ""}{dv.first_seen_at ? ` · installed ${formatDateTime(dv.first_seen_at)}` : ""}</span></p>) : <span className="text-ink-soft">–</span>}</td>
            <td className="px-4 py-3 text-sm">{!i.installed ? <span className="text-ink-soft">–</span> : i.devices.some((dv) => dv.push) ? <Badge tone="good">On</Badge> : <Badge tone="warn">Off</Badge>}</td>
            <td className="px-4 py-3 text-sm">{ago(i.last_seen_at)}</td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  );
}

// ---- Notifications ----

function Notifications({ d }: { d?: Overview }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [to, setTo] = useState<"all" | "some">("all");
  const [picked, setPicked] = useState<number[]>([]);
  const [result, setResult] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [viewing, setViewing] = useState<number | null>(null);
  const reps = d?.installs.map((i) => i.user) ?? [];

  const send = useMutation({
    mutationFn: () => api<{ recipients: number; pushed: number; push_failed: number; no_app: number }>("/mobile-app/notifications", { method: "POST", body: { title: title.trim(), body: body.trim(), ...(to === "some" ? { user_ids: picked } : {}) } }),
    onSuccess: (r) => {
      setResult(`Sent to ${r.recipients} van salesm${r.recipients === 1 ? "an" : "en"}. ${r.pushed} phone${r.pushed === 1 ? "" : "s"} got it as a notification${r.no_app ? `; ${r.no_app} without the app will see it when they install it` : ""}${r.push_failed ? `; ${r.push_failed} phone${r.push_failed === 1 ? "" : "s"} could not be reached` : ""}.`);
      setTitle(""); setBody(""); setPicked([]); setErrors({});
      void qc.invalidateQueries({ queryKey: ["van-app"] });
    },
    onError: (e: Error) => { setResult(null); setErrors(e instanceof ApiError ? e.errors ?? { body: [e.message] } : { body: [e.message] }); },
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card title="Send a message">
        <form onSubmit={(e) => { e.preventDefault(); setResult(null); send.mutate(); }} className="space-y-4">
          <Field label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="e.g. New price list" error={errors.title?.[0]} />
          <div>
            <label htmlFor="msg" className="mb-1.5 block text-sm font-medium">Message</label>
            <textarea id="msg" value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} required rows={4} className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm" placeholder="e.g. Coke 50cl is now ₦6,500 a crate from today." />
            <p className="mt-1 text-xs text-ink-soft">{body.length}/1000{errors.body?.[0] ? <span className="text-[#c23a3a]"> · {errors.body[0]}</span> : ""}</p>
          </div>
          <Chips label="Send to" value={to} onChange={setTo} options={[{ value: "all", label: `All van salesmen (${reps.length})` }, { value: "some", label: "Choose" }]} />
          {to === "some" && (
            <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-line p-2">
              {reps.map((r) => (
                <label key={r.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-paper">
                  <input type="checkbox" className="size-4 accent-[#f40009]" checked={picked.includes(r.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))} />
                  {r.name}{!d?.installs.find((i) => i.user.id === r.id)?.installed && <span className="text-xs text-ink-soft">(no app yet)</span>}
                </label>
              ))}
            </div>
          )}
          {result && <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">{result}</p>}
          <div className="flex justify-end"><Button type="submit" busy={send.isPending} disabled={!title.trim() || !body.trim() || (to === "some" && picked.length === 0) || reps.length === 0}>Send</Button></div>
        </form>
      </Card>

      <TableCard min="34rem">
        <thead className={theadClass}><tr><th className={thClass}>Message</th><th className={thClass}>Sent</th><th className={`${thClass} text-right`}>Read</th></tr></thead>
        <tbody className="divide-y divide-line">
          {!d ? <TableLoading cols={3} /> : d.notifications.length === 0 ? <TableEmpty cols={3} title="No messages yet" hint="Messages you send show here, with who has read them." /> : d.notifications.map((n) => (
            <tr key={n.id} className="cursor-pointer align-top hover:bg-[#fff5f5]" onClick={() => setViewing(n.id)}>
              <td className="px-4 py-3"><p className="font-semibold">{n.title}</p><p className="line-clamp-2 text-sm text-ink-soft">{n.body}</p></td>
              <td className="px-4 py-3 text-sm"><p>{formatDateTime(n.sent_at)}</p><p className="text-xs text-ink-soft">{n.sent_by ?? ""}{n.audience === "selected" ? " · chosen people" : " · everyone"}</p></td>
              <td className="px-4 py-3 text-right text-sm"><p className="font-semibold tabular-nums">{n.read} of {n.recipients}</p><p className="text-xs text-ink-soft">{n.pushed} pushed{n.push_failed ? ` · ${n.push_failed} failed` : ""}</p></td>
            </tr>
          ))}
        </tbody>
      </TableCard>

      {viewing !== null && <Receipts id={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

function Receipts({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useQuery({ queryKey: ["van-app", "message", id], queryFn: () => api<{ title: string; body: string; sent_at: string; recipients: { user: { id: number; name: string } | null; pushed_at: string | null; read_at: string | null }[] }>(`/mobile-app/notifications/${id}`) });
  return (
    <Modal title={q.data?.title ?? "Message"} onClose={onClose}>
      {!q.data ? <p className="text-sm text-ink-soft">Loading…</p> : (
        <div className="space-y-3 text-sm">
          <p className="whitespace-pre-wrap rounded-xl bg-paper px-3 py-2">{q.data.body}</p>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {(q.data.recipients ?? []).map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="font-medium">{r.user?.name ?? "Removed user"}</span>
                <span className="text-right">{r.read_at ? <Badge tone="good">Read {ago(r.read_at)}</Badge> : r.pushed_at ? <Badge tone="warn">Delivered, not read</Badge> : <Badge tone="neutral">Waiting (in app)</Badge>}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
