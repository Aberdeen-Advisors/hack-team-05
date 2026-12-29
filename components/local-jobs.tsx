"use client";

import { useEffect, useState, type ReactNode } from "react";

type Status = {
  synthetic?:boolean; approvalHold?:string|null; hold?:string|null; intake?:number; run: string | null; version: string; state: string; saved: number; unknown: number;
  attempts: {stage:string;status:string;model:string;unknown:boolean}[];
};

export function LocalJobs({id,children}:{id:string;children:(version:string,locked:boolean)=>ReactNode}) {
  const [refreshKey,bump]=useState(0);
  const [status,setStatus] = useState<Status>();
  const [error,setError] = useState(false);
  const [pending,setPending] = useState(false);
  const url = "/api/pursuit/" + id + "/jobs";
  const running = !status || ["queued","leased","running"].includes(status.state);

  useEffect(() => {
    if (pending || error) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const res = await fetch(url,{cache:"no-store",signal:controller.signal});
        if (!res.ok) throw Error();
        const data:Status = await res.json();
        if (controller.signal.aborted) return;
        setStatus(data);
        if(["queued","leased","running"].includes(data.state)) timer = setTimeout(poll,1200);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void poll();
    return () => {controller.abort(); clearTimeout(timer);};
  },[url,pending,error,refreshKey]);

  useEffect(()=>{
    function refresh(){bump(n=>n+1);setError(false);}
    window.addEventListener("intake-saved",refresh);
    window.addEventListener("qualification-saved",refresh);
    return ()=>{
      window.removeEventListener("intake-saved",refresh);
      window.removeEventListener("qualification-saved",refresh);
    };
  },[]);
  async function send(kind:"start"|"cancel"|"approve") {
    if (!status || pending) return;
    if (!window.confirm(kind === "cancel" ? "Cancel this rehearsal?" :
      kind === "approve" ? "Approve this saved strategy for the synthetic rehearsal?" :
      "Start a new synthetic run? Earlier results remain in history.")) return;
    setPending(true);
    try {
      const body = kind === "cancel" ? {kind,run:status.run} : {
        kind,command:crypto.randomUUID(),version:status.version,
        ...(kind==="approve" ? {run:status.run} : {}),
      };
      const res = await fetch(url,{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify(body)});
      if (!res.ok) throw Error();
      setStatus(await res.json());
    } catch {setError(true);}
    finally {setPending(false);}
  }
  if (error) return <p role="alert">Unable to verify the job. Reload to check saved progress before retrying.</p>;
  if (!status) return <p role="status">Loading saved progress…</p>;
  const review = status.state === "review";
  const uncertain = status.state === "uncertain";
  return <>
    <section className="space-y-2 rounded border p-4 text-sm">
      <strong>{status.synthetic?"Preview exercise":"Local rehearsal"} · Synthetic responses only</strong>
      {status.hold && <p>{status.hold}</p>}
      {!!status.intake && <p>Register version {status.intake} · Saved fixture responses only</p>}
      {status.state==="superseded" && <p>Earlier results are out of date. Review intake before restarting.</p>}
      <p role="status">{status.saved}/5 saved · {status.state} · {status.unknown} unpriced attempts</p>
      {uncertain && <p>Confirm the provider outcome before retrying. No automatic replay.</p>}
      <div className="flex gap-4">
        {review && status.approvalHold && <p>{status.approvalHold}</p>}
        {review && <button disabled={pending || !!status.approvalHold} onClick={()=>send("approve")}>Approve strategy and continue</button>}
        {(running || review || uncertain) ?
          <button disabled={pending} onClick={()=>send("cancel")}>Cancel run</button> :
          <button disabled={pending || !!status.hold} onClick={()=>send("start")}>{status.synthetic?"Start synthetic rehearsal":"Start local rehearsal"}</button>}
      </div>
      <details><summary>Attempts ({status.attempts.length})</summary>
        {status.attempts.map((a,i)=><p key={i}>{i+1}. {a.stage} · {a.model} · {a.status}
          {a.unknown && " · cost unknown"}</p>)}
      </details>
    </section>
    {children(status.version,running || review || uncertain || pending || status.state==="superseded")}
  </>;
}
