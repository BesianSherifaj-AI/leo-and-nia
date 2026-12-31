export const dockStyle = `
#observer .observer-dock.is-open{
  box-sizing:border-box;container-type:inline-size;pointer-events:auto;overflow:hidden;
  background:var(--observer-panel);border:1px solid var(--observer-line);
  border-inline-start:2px solid var(--hud-signal,var(--observer-accent));
}
#observer .observer-dock.dock-compact.is-open{z-index:2;background:#071116}
#observer .dock-handle{width:100%;height:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#observer .dock-panel{box-sizing:border-box;display:grid;grid-template-rows:auto auto auto minmax(124px,1fr);height:100%;padding:4px;gap:3px;overflow:auto}
#observer .dock-toolbar,#observer .dock-editor{display:flex;min-width:0;gap:4px;align-items:center}
#observer .dock-toolbar input,#observer .dock-editor input,#observer .dock-editor select{flex:1;min-width:0}
#observer .dock-panel input:not([type=checkbox]){
  box-sizing:border-box;padding:3px 5px;color:var(--observer-ink);background:var(--observer-panel);
  border:1px solid var(--observer-line);border-radius:2px;font:inherit;
}
#observer .dock-panel :focus-visible{outline:2px solid var(--observer-accent);outline-offset:-2px}
#observer .dock-filters{overflow:auto;max-height:75px;color:var(--hud-muted,var(--observer-ink))}
#observer .dock-filters summary{cursor:pointer}
#observer .dock-filter-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px;padding:3px}
#observer .dock-filter-fields :is(label,select){min-width:0;width:100%}
#observer .dock-filter-fields .dock-changed{grid-column:1/-1}
#observer .dock-body{display:grid;min-height:0;grid-template-rows:minmax(0,2fr) minmax(0,3fr);gap:3px}
#observer :is(.dock-results,.dock-detail){min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable}
#observer .dock-results{border-block:1px solid var(--observer-line);position:relative}
#observer .dock-rows{position:absolute;inset-inline:0;top:0}
#observer .dock-result{
  box-sizing:border-box;height:40px;padding:4px;cursor:pointer;overflow:hidden;
  border-bottom:1px solid var(--observer-line);display:block;width:100%;text-align:start;
}
#observer .dock-result:hover,#observer .dock-result[aria-selected=true]{
  background:color-mix(in srgb,var(--hud-signal,var(--observer-accent)) 18%,var(--observer-panel));color:var(--hud-signal,var(--observer-accent))
}
#observer .dock-result :is(b,small){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#observer .dock-detail{overflow-wrap:anywhere;padding:2px 3px}
#observer .dock-detail :is(h3,p){margin:0 0 4px;font-size:inherit}
#observer .dock-value{font-weight:700;font-variant-numeric:tabular-nums}
#observer .dock-panel :is(small,.dock-meta){color:var(--hud-muted,var(--observer-ink))}
#observer .dock-editor{margin-block:4px;flex-wrap:wrap}
#observer .dock-editor input[type=number]{min-inline-size:8ch;font-family:var(--hud-mono,monospace)}
#observer .dock-editor select{min-inline-size:8ch}
#observer .dock-editor button:disabled{opacity:.55;cursor:default}
#observer .dock-status{color:var(--hud-ok,#6fe4af)}
#observer .dock-status[data-phase=unconfirmed],#observer .dock-arm{color:var(--hud-wait,#ffd58a)}
#observer .dock-status[data-phase=refused],#observer .dock-gap{color:var(--hud-fault,#ffb2a3)}
@container (min-width:360px){
  #observer .dock-body{grid-template-columns:minmax(0,2fr) minmax(0,3fr);grid-template-rows:minmax(0,1fr)}
  #observer .dock-filter-fields{grid-template-columns:repeat(5,minmax(0,1fr))}
  #observer .dock-filter-fields .dock-changed{grid-column:auto}
}
#observer .dock-workspace .dock-body{grid-template-columns:minmax(0,2fr) minmax(0,3fr);grid-template-rows:minmax(0,1fr)}
#observer .dock-band .dock-panel{grid-template-rows:auto auto auto minmax(0,1fr)}
#observer .dock-band .dock-filters{max-height:42px}
#observer .dock-band .dock-body{grid-template-columns:minmax(0,2fr) minmax(min(60%,148px),3fr)}
#observer .dock-band .dock-detail{font-size:13px;line-height:1.25}
#observer .dock-band .dock-editor input[type=number]{min-inline-size:min(8ch,35%)}
`
