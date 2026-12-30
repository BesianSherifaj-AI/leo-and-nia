export const style=String.raw`
:host{display:block;height:100%;width:100%;color:#143630;font:15px/1.42 "Segoe UI",system-ui,sans-serif;--teal:#103f40;--line:#e3e6df;--dim:#4d635e;--paper:#faf9f5;color-scheme:light}
*{box-sizing:border-box} [hidden]{display:none!important}
button,input,textarea{font:inherit;color:inherit}button{cursor:pointer;border:0;background:none;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:0;flex:none;border-radius:24px}button:hover{background:#123e3710}button:focus-visible,textarea:focus-visible{outline:2px solid #b06a28;outline-offset:3px}
button:disabled{opacity:.45;cursor:default}svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.85;stroke-linejoin:round;stroke-linecap:round;flex:none}
main{height:100%;display:flex;flex-direction:column;position:relative;overflow:hidden;background:var(--paper);isolation:isolate}
header{display:flex;align-items:center;gap:14px;padding:22px 22px 15px;background:white}
h1{font-weight:650;font-size:28px;line-height:1.18;letter-spacing:-1px;margin:0;flex:1}
.all{background:#e5f0ea;color:#12584d;font-size:13px;font-weight:650;padding:9px 14px}.all svg{width:17px;height:17px}
nav{display:flex;gap:7px;background:white;overflow:auto;padding:2px 18px 15px;border-bottom:1px solid var(--line);scrollbar-width:thin}
.person{padding:5px 13px 5px 5px;border:1px solid var(--line);font-weight:600;font-size:14px}
.person[aria-pressed=true]{background:var(--teal);color:white;border-color:var(--teal)}
.avatar{display:grid;place-items:center;background:#ffe1bf;color:#543516;width:32px;height:32px;border-radius:50%;font-weight:680;font-size:14px}
.person:nth-child(3n+2) .avatar{background:#c8dede;color:#214b50}.person:nth-child(3n) .avatar{background:#ded9ec;color:#514567}
.badge{font-size:12px;padding:1px 6px;background:#f2b468;border-radius:12px;color:#252718}
.group{padding:0 13px;background:#f4f6f3;font-size:13px;font-weight:600}
.top{display:flex;align-items:center;gap:12px;padding:14px 22px;border-bottom:1px solid var(--line)}
b.name{font-size:18px;letter-spacing:-.36px;display:block;overflow-wrap:anywhere}.title{flex:1;min-width:0;max-height:88px;overflow:auto}
.sub{font-size:12px;color:var(--dim);margin-top:1px}.circle{width:40px;height:40px;color:var(--teal);border:1px solid #d5ded9;background:white}
.log{display:flex;flex-direction:column;min-height:0;flex:1;overflow-y:auto;padding:16px 20px 20px;gap:13px;scrollbar-width:thin;overscroll-behavior:contain}
.log:before{content:"";margin-top:auto}.row{display:flex;flex-direction:column;align-items:flex-start;gap:4px;flex:none;min-width:0}
.mine{align-items:flex-end}.message{max-width:86%;background:white;border:1px solid #e9e8e0;padding:11px 15px;border-radius:19px 19px 19px 5px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:16px;line-height:1.42}
.mine .message{background:var(--teal);border-color:var(--teal);color:white;border-radius:19px 19px 5px 19px}
.by{color:#36645b;font-weight:650;font-size:13px;padding:0 6px}.meta{display:flex;align-items:center;gap:5px;color:var(--dim);font-size:12px;padding:0 5px}.meta svg{width:15px;height:15px}
.photo{max-width:100%;width:255px;border-radius:14px;display:block;max-height:250px;object-fit:contain;cursor:zoom-in}
.message:has(.photo){padding:5px}.caption{display:block;padding:7px 8px 5px}
.empty{margin:auto;max-width:260px;text-align:center;padding:20px 4px;color:var(--dim)}
.empty strong{display:block;margin:13px 0 4px;font-size:20px;color:#163e38;letter-spacing:-.4px}
.empty svg{width:60px;height:60px;border-radius:20px;background:#dcebe3;color:var(--teal);padding:14px}
footer{background:white;padding:14px 16px max(15px,env(safe-area-inset-bottom));border-top:1px solid var(--line)}
form{display:flex;align-items:center;gap:7px}
textarea{width:0;flex:1;resize:none;padding:11px 13px;border:1px solid #e1e5df;background:#f6f7f4;border-radius:20px;min-height:45px;max-height:125px;line-height:21px;font-size:16px}
textarea::placeholder{color:#687871}
.send,.primary{border:0;background:var(--teal);color:white}.send:hover,.primary:hover{background:#1f695c}
.action{width:32px;height:42px;color:#365f57}.action[aria-pressed=true]{background:#fbe1de;color:#9d2f27}
.status{font-size:13px;color:#864219;text-align:center;overflow-wrap:anywhere;margin-bottom:8px}
.status:empty,.preview:empty{display:none}.preview{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.preview img{width:65px;height:55px;object-fit:cover;border-radius:10px}
aside{background:#153f39;color:white;padding:12px 18px;display:flex;gap:10px;align-items:center;font-size:14px}
aside div{flex:1;min-width:0;overflow-wrap:anywhere;overflow:auto;max-height:99px}aside small{display:block;opacity:.84;margin-top:4px}
aside button,.primary{font-size:14px;font-weight:600;padding:10px 15px}aside button{background:#edf8ec;color:#21463a}aside button:hover{background:white}aside .end{background:#ffc7b5;color:#712921}
dialog{border:0;border-radius:22px;box-shadow:0 18px 60px #00291e30;padding:20px;max-width:min(90%,400px);color:inherit}dialog::backdrop{background:#0b302b77}
dialog h2{font-size:22px;margin:0 0 14px;letter-spacing:-.5px}dialog label{display:flex;gap:10px;align-items:center;padding:8px 14px 8px 2px}
dialog input{accent-color:var(--teal);width:18px;height:18px}.members{min-width:230px;max-height:45vh;overflow:auto;margin-bottom:12px}.choices{display:flex;justify-content:space-between;gap:18px}
.viewer{padding:8px;max-width:min(96vw,950px)}.viewer img{display:block;max-width:100%;max-height:76vh;border-radius:15px}.viewer button{display:flex;margin:8px auto 0;padding:4px 14px}
.top{padding:20px 17px 18px;gap:11px;background:#faf8f3}
.back{width:30px;height:42px;position:relative}.back svg{width:24px;height:24px;stroke-width:2.5}
.back:not([data-count=""]):after{content:attr(data-count);position:absolute;top:-5px;right:-3px;line-height:17px;min-width:17px;border-radius:12px;background:#e9b36c;font-size:11px;font-weight:700}
.portrait{border-radius:50%;background:linear-gradient(145deg,#286c64,#143e41);width:44px;height:44px;flex:none;display:grid;place-items:center;color:#fff5d9;font-size:19px;font-weight:680}
.dial,.circle{background:transparent;border:0}.all{font-size:12px;padding:10px 12px;gap:5px}.all svg{display:none}
nav{padding-top:13px;flex-wrap:wrap;max-height:175px;flex-shrink:0}.sub{font-size:13px}.name{font-size:19px}
.log{padding:18px 20px 23px;gap:12px;background:#faf8f3}
.message{background:#ece8e0;border:0;text-wrap:pretty;font-size:20px;padding:12px 15px 8px;line-height:1.35;max-width:81%}
.meta{justify-content:flex-end;margin-top:5px;padding:0;font-size:12px;font-variant-numeric:tabular-nums}
.smile{margin-left:-46px;margin-right:7px}.smile:not([hidden]){z-index:1}
form:has(.smile:not([hidden])) textarea{padding-right:42px}
.options{width:26px}.options svg{stroke-width:4}.row:has(.photo)>.meta{margin-top:0;max-width:100%;width:292px}
.mine .message .meta{color:#e4f4ec}.message:has(.photo){padding:0}.photo{width:292px}
footer{background:#faf8f3;border:0;padding-top:4px}.send{background:var(--teal)}textarea{background:#efece4;border-color:#c6cbbf;font-size:17px}
.person .avatar.current{background:#174c46;color:#fff5d9;border:1px solid #e3ebe3}
.person[aria-pressed=true]{background:#e0efe6;color:#143f39;border-color:#d6e4db}
nav{gap:6px;padding:9px 12px}.person{padding:3px 9px 3px 3px;gap:5px}.group{padding:0 9px}
nav .all{padding:9px}.meta{font-size:13px;font-weight:550}
.message{border-radius:20px 20px 20px 11px;padding:10px 15px 7px;line-height:1.3}
.mine .message{border-radius:20px 20px 11px 20px}
.message.attachment{background:transparent;color:inherit;max-width:81%;padding:0}
.attachment .meta,.mine .message.attachment .meta{color:var(--dim);padding:0 3px}
.meta{margin-top:2px}.log{gap:11px;padding:14px 20px}
.top b.name{font-size:20px}.sub{white-space:nowrap}
.top svg,.action svg{stroke-width:2.45;color:#113d35}.action svg{width:23px;height:23px}
.top .options svg{stroke-width:4}.log:before{margin-top:auto}
.caller{font-size:19px}aside small{margin-top:0}
nav .all{margin-left:auto;background:#155449;color:white;gap:6px}
nav .all svg{display:block;width:15px;height:15px}
nav .all:hover{background:#217067}
.log:after{content:"";margin-top:auto}
main:has(aside:not([hidden])) .log,main:has(nav:not([hidden])) .log{gap:8px;padding-block:10px}
main:has(aside:not([hidden])) .photo,main:has(nav:not([hidden])) .photo{width:270px}
aside .avatar{background:#ded9ec;color:#514567;flex:none}
@media(max-width:365px){aside{padding:12px 10px;gap:7px}aside button{padding:9px 11px}aside .avatar{display:none}}
@media(max-height:540px){header{padding:9px 18px}h1{font-size:21px}nav{padding-bottom:7px}.top{padding:5px 18px}footer{padding:7px 12px}}
@media(max-width:365px){header{padding:15px}h1{font-size:23px}.all{padding:9px;font-size:12px}.top{padding:9px 11px;gap:6px}.portrait{width:34px;height:34px}.all{max-width:76px;line-height:1.15}.sub{font-size:11px}.log{padding:12px}footer{padding:10px}.action{width:26px}}
:host-context([data-gui="2"]) :is(button,select,input){min-width:32px;min-height:32px}
`
