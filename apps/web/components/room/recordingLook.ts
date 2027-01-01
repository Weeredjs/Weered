// What the recording banner (RoomRecording.tsx) and the finished file's sheet
// (RecordingSheet.tsx) share.
export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

export const RECORDING_CSS = `
.rec-dot{display:inline-block;width:8px;height:8px;border-radius:50%!important;background:#ef4444;box-shadow:0 0 0 0 rgba(239,68,68,.6);animation:recPulse 1.6s infinite;flex-shrink:0}
@keyframes recPulse{0%{box-shadow:0 0 0 0 rgba(239,68,68,.55)}70%{box-shadow:0 0 0 7px rgba(239,68,68,0)}100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}}
@media (prefers-reduced-motion:reduce){.rec-dot{animation:none}}
.rec-btn{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border:1px solid rgba(239,68,68,.45);background:rgba(239,68,68,.08);color:#fecaca;font:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}
.rec-btn:hover{background:rgba(239,68,68,.16)}
.rec-btn:disabled{opacity:.45;cursor:not-allowed}
.rec-btn.is-on{background:rgba(239,68,68,.2);color:#fff;border-color:#ef4444;font-variant-numeric:tabular-nums}
.rec-banner{position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:65;display:flex;align-items:center;gap:8px;padding:6px 8px 6px 12px;
  background:rgba(40,8,12,.94);border:1px solid rgba(239,68,68,.55);color:#fde2e2;font-size:12.5px;box-shadow:0 8px 24px rgba(0,0,0,.4);max-width:calc(100vw - 24px)}
.rec-banner b{color:#fff;letter-spacing:.04em}
.rec-by{opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.rec-stop{padding:3px 10px;border:1px solid rgba(255,255,255,.3);background:transparent;color:#fff;font:inherit;font-size:11.5px;font-weight:700;cursor:pointer}
.rec-stop:hover{background:rgba(255,255,255,.1)}
@media (max-width:700px){
  .weered-center-body>.rec-banner{position:static;transform:none;order:-2;margin:8px 10px 0;max-width:none;flex-wrap:wrap}
  .rec-by{white-space:normal}
}
.rec-scrim{position:fixed;inset:0;z-index:9100;display:flex;align-items:center;justify-content:center;background:rgba(3,10,22,.62);padding:16px}
.rec-sheet{outline:none;width:min(440px,100%);max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:18px;background:#0C1A30;border:1px solid rgba(255,255,255,.12);color:#EEF3F9;box-shadow:0 24px 60px rgba(0,0,0,.5)}
.rec-h{display:flex;align-items:center;gap:8px;font-size:16px}
.rec-p{margin:0;font-size:13.5px;line-height:1.5;color:rgba(238,243,249,.86)}
.rec-name{font-size:12px;color:rgba(163,180,202,.9);word-break:break-all}
.rec-small{margin:0;font-size:11.5px;line-height:1.45;color:rgba(163,180,202,.85)}
.rec-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.rec-go{display:inline-flex;align-items:center;justify-content:center;flex:1 1 150px;min-height:38px;padding:8px 12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);
  color:#EEF3F9;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;text-decoration:none}
.rec-go:hover{border-color:rgba(239,159,39,.7);background:rgba(239,159,39,.1)}
.rec-go.is-quiet{color:rgba(238,243,249,.75)}
.rec-link{align-self:flex-start;padding:4px 0;border:0;background:none;color:rgba(163,180,202,.95);font:inherit;font-size:12.5px;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.rec-link.is-red{color:#fca5a5}
.rec-tx{display:flex;flex-direction:column;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08)}
.rec-pre{margin:0;max-height:120px;overflow:auto;padding:8px 10px;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.08);
  font:12px/1.45 ui-monospace,Consolas,monospace;color:rgba(238,243,249,.85);white-space:pre-wrap}
`;
