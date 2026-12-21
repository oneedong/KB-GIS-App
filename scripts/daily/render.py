import json,html,sys,base64
D=json.load(open(sys.argv[1] if len(sys.argv)>1 else 'data.json',encoding='utf-8'))
E=lambda s:html.escape(str(s),quote=True)
APP="https://oneedong.github.io/KB-GIS-App/"
GRPS=[('klp','Korea LP'),('펀드레이징','Fund Raising'),('딜','Deal · M&A'),('인프라','Real Asset'),('크레딧','크레딧 · 사모대출'),('인사','인사 · 조직'),('규제','규제 · 소송'),('etc','기타')]
GK=[g for g,_ in GRPS];GL=dict(GRPS);TIER={'major':'주요 GP','general':'일반 GP'}
grp=lambda i:'klp' if i.get('sec')=='klp' else (i.get('cat') if i.get('cat') in GK else 'etc')
IS=D.get('items',[])
for n,i in enumerate(IS):i.setdefault('id',f'n{n+1}')
SO=sorted(IS,key=lambda i:{'major':0,'general':1}.get(i.get('sec'),2))
BY={g:[i for i in SO if grp(i)==g] for g in GK};GS=[g for g in GK if BY[g]]
W=D.get('watch',[]);G=D.get('gaps',[]);Q=D.get('quiet',[]);QN=D.get('quiet_notes',[]);HL=D.get('headlines',[])
NB=len(IS);NKL=len(BY['klp']);ON=' class="on"'
STOP={'The','Group','Capital','Management','Global','Asset','Investment','Partners','AB'}
def ref(h):
    if h.get('ref') in [i['id'] for i in IS]:return h['ref']
    for i in IS:
        if i['org'] in h['text']:return i['id']
    for i in IS:
        for t in i['org'].replace('(',' ').replace('·',' ').split():
            if len(t)>=3 and t not in STOP and t in h['text']:return i['id']
    return None
def hk(h):
    r=ref(h);it=[i for i in IS if i['id']==r]
    return it[0].get('sec')=='klp' if it else bool(h.get('kr'))
HT=lambda h:'<span class="tg k">Korea LP</span> ' if hk(h) else '<span class="tg t1">Global GP</span> '
ymd=D['date'].replace('-','');dot=D['date'].replace('-','.')
GP23="Oak Hill Advisors · Apax Partners · Jefferies · BlackRock(HPS·Preqin·ElmTree) · Allianz Global Investors · Neuberger Berman · BC Partners · Wellington Management · DigitalBridge · BBAM · Partners Group · Global Infrastructure Partners · EQT AB · PAG · The Carlyle Group · Blackstone · Crescent Capital Group · Apollo Global Management · Ares Management · I Squared Capital · Stonepeak · CVC DIF · TD Asset Management"
DISC="본 메일은 KB증권 GIS를 위해 자동 생성된 뉴스 스크리닝입니다. 공개된 언론 보도 및 각 사 발표자료를 요약한 것으로 투자자문이 아니며, 원문 확인 후 활용하시기 바랍니다. 페이월 매체(Bloomberg, Infralogic, Debtwire 등)는 제목·요지만 수집될 수 있습니다."
TITLE="글로벌 대체투자 GP·LP 데일리 스크리닝"
DT=f"{dot} ({D['dow']})";WIN=f"수집구간 {D['window']} · Korea LP {D['lp_window']}"
# ================= 첨부 HTML (모션·카테고리 필터·다크모드) =================
CSS=""":root{--y:#FFBC00;--ys:#FFF6DB;--g:#60584C;--ink:#2B2722;--mut:#7A7268;--ln:#E7E2DA;--bg:#F5F3EF;--cd:#fff;--w:#B5432F;--wb:#FCF1EE;--ch:#F0ECE5;--sh:rgba(43,39,34,.08)}
@media(prefers-color-scheme:dark){:root{--ys:#352C17;--g:#D9D2C7;--ink:#EEEAE3;--mut:#A69E92;--ln:#3A3530;--bg:#1A1815;--cd:#24211D;--w:#F2957F;--wb:#3A221C;--ch:#302B25;--sh:rgba(0,0,0,.35)}}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;font-size:16px;line-height:1.6;-webkit-text-size-adjust:100%;word-break:keep-all}
a{color:inherit;text-decoration:underline;text-decoration-color:var(--y);text-decoration-thickness:2px;text-underline-offset:3px}
.tb{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:-10px 0 14px}.inf{font-size:11px;color:var(--mut);line-height:1.4}.inf a{color:var(--mut);text-decoration-thickness:1px;word-break:break-all}.mb{flex:none;font-size:12px;font-weight:800;color:#2B2722;background:var(--y);padding:5px 11px;border-radius:99px;text-decoration:none;transition:transform .2s}.mb:hover{transform:translateY(-1px)}
.top{height:5px;background:var(--y)}.wrap{max-width:760px;margin:0 auto;padding:22px 16px 64px}
.br{font-size:12px;font-weight:800;letter-spacing:.06em;color:var(--g);display:flex;align-items:center;gap:7px}.br i{width:10px;height:10px;background:var(--y);display:inline-block;border-radius:2px}
h1{font-size:23px;line-height:1.3;margin:8px 0 8px;letter-spacing:-.02em}.mt{font-size:13px;color:var(--mut)}.mt b{color:var(--ink)}.cv{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px}
.tg{display:inline-block;font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:99px;background:var(--ch);color:var(--mut);white-space:nowrap}.tg.k{background:var(--y);color:#2B2722}.tg.t1{background:var(--g);color:var(--bg)}
.sts{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:18px 0 12px}.st{all:unset;cursor:pointer;background:var(--cd);border:1px solid var(--ln);border-radius:12px;padding:11px 13px;transition:transform .2s,box-shadow .2s}.st:hover{transform:translateY(-2px);box-shadow:0 6px 16px var(--sh)}.st b{display:block;font-size:24px;line-height:1.2;font-variant-numeric:tabular-nums}.st span{font-size:12.5px;color:var(--mut)}.st.k{border-bottom:3px solid var(--y)}
.hl{background:var(--ys);border-left:4px solid var(--y);border-radius:0 12px 12px 0;padding:14px 16px;margin:14px 0}.hl h2{font-size:13px;letter-spacing:.06em;color:var(--g);margin:0 0 8px}.hl ol{margin:0;padding-left:20px}.hl li{margin:6px 0;font-size:15px;line-height:1.5}.hl li::marker{font-weight:800;color:var(--g)}.hl a{text-decoration-thickness:1px}
.wn{background:var(--wb);border-radius:12px;padding:12px 14px;margin:0 0 14px;font-size:13.5px}.wn strong{color:var(--w)}.wn summary{cursor:pointer;color:var(--mut);margin-top:4px}.wn ul{margin:6px 0 0;padding-left:18px}.wn li{margin:3px 0}
.fb{position:sticky;top:0;z-index:5;margin:8px -16px 0;padding:10px 16px;background:var(--bg);display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;transition:box-shadow .25s}.fb::-webkit-scrollbar{display:none}.fb.stk{box-shadow:0 6px 14px -8px var(--sh)}
.fb button{all:unset;cursor:pointer;flex:none;font-size:13px;font-weight:700;padding:6px 12px;border-radius:99px;background:var(--cd);border:1px solid var(--ln);color:var(--ink);transition:background .2s,color .2s,border-color .2s,box-shadow .2s}.fb button span{color:var(--mut);font-weight:600;margin-left:4px}.fb button.cur{box-shadow:inset 0 -3px 0 var(--y)}.fb button.on{background:var(--g);border-color:var(--g);color:var(--bg)}.fb button.on span{color:var(--y)}
.mn{min-height:100vh}.sg{scroll-margin-top:60px}.sc{display:flex;align-items:center;gap:8px;font-size:18px;font-weight:800;margin:28px 0 12px}.sc::before{content:"";width:6px;height:20px;background:var(--y);border-radius:2px}.sc span{font-size:12px;font-weight:700;color:var(--mut);background:var(--ch);padding:2px 9px;border-radius:99px}
.c{background:var(--cd);border:1px solid var(--ln);border-radius:12px;padding:14px 16px;margin:0 0 10px;scroll-margin-top:70px;transition:transform .2s,box-shadow .2s}.c:hover{transform:translateY(-2px);box-shadow:0 8px 20px var(--sh)}.c.k{border-left:4px solid var(--y)}
.ch{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.og{font-size:14.5px;font-weight:800;color:var(--g)}.tgs{display:flex;gap:5px;flex-wrap:wrap}
.ld{font-size:17px;font-weight:800;line-height:1.45;margin:7px 0 6px;letter-spacing:-.01em}.bd{margin:0;font-size:15px;line-height:1.75}
.sr{margin-top:10px;padding-top:9px;border-top:1px dashed var(--ln);font-size:12.5px;color:var(--mut);line-height:1.55}.sr div+div{margin-top:7px}.sr b{color:var(--ink)}.sr em{display:block;font-style:normal;font-size:12px;opacity:.85;margin-top:1px}.sr a{color:var(--ink);font-weight:700;white-space:nowrap}
.wl{background:var(--cd);border:1px solid var(--ln);border-radius:12px;overflow:hidden}.wg{font-size:12px;font-weight:800;letter-spacing:.05em;color:var(--g);background:var(--ch);padding:7px 14px}
.wr{display:grid;grid-template-columns:150px 1fr;gap:4px 12px;padding:10px 14px;border-top:1px solid var(--ln);font-size:14px;line-height:1.55;transition:background .2s}.wr:hover{background:var(--ys)}.wg+.wr{border-top:0}.wr b{color:var(--g)}.wr small{display:block;color:var(--mut);font-size:12px;margin-top:2px}
.qt{background:var(--cd);border:1px solid var(--ln);border-radius:12px;padding:12px 14px}.qt .tgs{margin:6px 0 4px}.qt p{margin:8px 0 0;font-size:12.5px;color:var(--mut)}
.ft{margin-top:32px;padding-top:14px;border-top:1px solid var(--ln);font-size:11.5px;color:var(--mut);line-height:1.6}.ft summary{cursor:pointer;margin-top:6px}
.tt{all:unset;cursor:pointer;position:fixed;right:16px;bottom:18px;width:44px;height:44px;border-radius:50%;background:var(--y);color:#2B2722;font-weight:900;font-size:18px;display:grid;place-items:center;box-shadow:0 6px 16px var(--sh);opacity:0;transform:translateY(12px);pointer-events:none;transition:opacity .25s,transform .25s}.tt.on{opacity:1;transform:none;pointer-events:auto}
.js .rv{opacity:0;transform:translateY(16px);transition:opacity .55s ease,transform .55s cubic-bezier(.2,.7,.2,1)}.js .rv.in{opacity:1;transform:none}
.fi{animation:fi .4s cubic-bezier(.2,.7,.2,1) both}@keyframes fi{from{opacity:0;transform:translateY(10px)}}
.fl{animation:fl 1.6s ease}@keyframes fl{0%,35%{box-shadow:0 0 0 3px var(--y)}100%{box-shadow:0 0 0 0 transparent}}
@media(max-width:480px){body{font-size:15px}.wrap{padding:16px 12px 64px}.fb{margin:8px -12px 0;padding:10px 12px}h1{font-size:20px}.st b{font-size:20px}.st{padding:9px 10px}.ld{font-size:16px}.bd{font-size:14.5px}.c{padding:12px 13px}.wr{grid-template-columns:1fr}.c:hover,.st:hover{transform:none}}
@media print{.js .rv{opacity:1;transform:none}.fb,.tt,.tb{display:none}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before{animation:none!important;transition:none!important}.js .rv{opacity:1;transform:none}}"""
JS="""(function(){var d=document,R=matchMedia('(prefers-reduced-motion: reduce)').matches;d.documentElement.classList.add('js');
var io='IntersectionObserver' in window?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){var t=e.target;t.classList.add('in');io.unobserve(t);setTimeout(function(){t.style.transitionDelay=''},700)}})},{rootMargin:'0px 0px -6% 0px'}):null;
function rv(){d.querySelectorAll('.rv:not(.in)').forEach(function(el,i){if(!io){el.classList.add('in');return}el.style.transitionDelay=(i%4)*70+'ms';io.observe(el)})}rv();
if(!R)d.querySelectorAll('[data-n]').forEach(function(el){var n=+el.dataset.n,t0;if(!n)return;el.textContent='0';requestAnimationFrame(function f(t){t0=t0||t;var p=Math.min((t-t0)/800,1);el.textContent=Math.round(n*(1-Math.pow(1-p,3)));if(p<1)requestAnimationFrame(f)})});
var fb=d.querySelector('.fb'),sn=d.querySelector('.fbs'),bs=[].slice.call(d.querySelectorAll('.fb button')),ss=[].slice.call(d.querySelectorAll('.sg')),cur='all';
function show(g,jump){cur=g;bs.forEach(function(b){b.classList.toggle('on',b.dataset.f===g);b.classList.remove('cur')});ss.forEach(function(s){var on=g==='all'||s.dataset.g===g;s.hidden=!on;if(on&&!R){s.classList.remove('fi');void s.offsetWidth;s.classList.add('fi')}});d.querySelectorAll('.sg:not([hidden]) .rv').forEach(function(el){el.classList.add('in')});
var b=bs.filter(function(x){return x.dataset.f===g})[0];if(b)fb.scrollTo({left:b.offsetLeft-16,behavior:R?'auto':'smooth'});if(jump!==false&&sn)window.scrollTo({top:sn.getBoundingClientRect().top+scrollY,behavior:R?'auto':'smooth'})}
bs.forEach(function(b){b.onclick=function(){show(b.dataset.f)}});d.querySelectorAll('[data-go]').forEach(function(t){t.onclick=function(){show(t.dataset.go)}});
d.querySelectorAll('a[data-ref]').forEach(function(a){a.onclick=function(e){e.preventDefault();if(cur!=='all')show('all',false);var c=d.getElementById(a.dataset.ref);if(!c)return;c.classList.add('in');c.scrollIntoView({behavior:R?'auto':'smooth',block:'center'});c.classList.remove('fl');void c.offsetWidth;c.classList.add('fl')}});
if(io)var sp=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting&&cur==='all'){bs.forEach(function(b){b.classList.toggle('cur',b.dataset.f===e.target.dataset.g)});var b=bs.filter(function(x){return x.dataset.f===e.target.dataset.g})[0];if(b)fb.scrollTo({left:b.offsetLeft-16,behavior:R?'auto':'smooth'})}})},{rootMargin:'-40% 0px -55% 0px'});
if(sp)ss.forEach(function(s){sp.observe(s)});
var tt=d.querySelector('.tt');addEventListener('scroll',function(){var y=scrollY;tt.classList.toggle('on',y>700);if(sn)fb.classList.toggle('stk',sn.getBoundingClientRect().top<0)},{passive:true});tt.onclick=function(){scrollTo({top:0,behavior:R?'auto':'smooth'})}})();"""
def chips(i):
    t=[];g=grp(i)
    if i.get('sec') in TIER:t.append(f'<span class="tg{" t1" if i["sec"]=="major" else ""}">{TIER[i["sec"]]}</span>')
    if g=='klp' and i.get('cat'):t.append(f'<span class="tg">{E(i["cat"])}</span>')
    if i.get('date'):t.append(f'<span class="tg">{E(i["date"])} 보도</span>')
    return ''.join(t)
def a_card(i):
    srcs=''.join(f'<div><b>{E(s["m"])}</b> · {E(s.get("d",""))} · <a href="{E(s["u"])}">원문 보기 ↗</a>'+(f'<em>{E(s["t"])}</em>' if s.get("t") else '')+'</div>' for s in i.get('src',[]))
    k=' k' if (i.get('kr') or grp(i)=='klp') else ''
    return f'<article class="c rv{k}" id="{E(i["id"])}"><div class="ch"><span class="og">{E(i["org"])}</span><span class="tgs">{chips(i)}</span></div><div class="ld">{E(i["lead"])}</div><p class="bd">{E(i["body"])}</p><div class="sr">{srcs}</div></article>'
A=[f'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>KB GIS 대체투자 데일리 {dot}</title><style>{CSS}</style></head><body>']
A.append(f'<div class="top"></div><div class="wrap"><div class="tb"><span class="inf"><a href="{APP}">{APP}</a> 에서 더 많은 정보를 확인할 수 있습니다.</span><a class="mb" href="{APP}">모바일로 조회 ›</a></div>')
A.append(f'<header class="rv"><div class="br"><i></i>KB증권 GIS · GLOBAL ALTERNATIVES DAILY</div><h1>{TITLE}</h1><div class="mt"><b>{E(DT)}</b><br>{E(WIN)}</div><div class="cv"><span class="tg">주요 GP 23</span><span class="tg">일반 GP 52</span><span class="tg">한국 LP 118</span></div></header>')
A.append(f'<div class="sts rv"><button class="st" data-go="all"><b data-n="{NB}">{NB}</b><span>본문 신규</span></button><button class="st k" data-go="klp"><b data-n="{NKL}">{NKL}</b><span>Korea LP</span></button><button class="st" data-go="watch"><b data-n="{len(W)}">{len(W)}</b><span>Watch List</span></button></div>')
def hli(h):
    r=ref(h);kt=HT(h)
    return f'<li>{kt}<a href="#{r}" data-ref="{r}">{E(h["text"])}</a></li>' if r else f'<li>{kt}{E(h["text"])}</li>'
if HL:A.append('<section class="hl rv"><h2>오늘의 헤드라인</h2><ol>'+''.join(hli(h) for h in HL)+'</ol></section>')
if G:A.append(f'<div class="wn rv"><strong>⚠ 금일 수집 제약</strong> — 아래 범위는 검색을 수행하지 못했습니다. 이 범위의 공백은 “뉴스 없음”이 아닙니다.<details><summary>미수집 범위 {len(G)}건 펼치기</summary><ul>'+''.join(f'<li>{E(g)}</li>' for g in G)+'</ul></details></div>')
fbs=[('all','전체',NB+len(W))]+[(g,GL[g],len(BY[g])) for g in GS]+([('watch','Watch List',len(W))] if W else [])
A.append('<div class="fbs"></div><nav class="fb" aria-label="카테고리">'+''.join(f'<button data-f="{k}"{ON if k=="all" else ""}>{t}<span>{n}</span></button>' for k,t,n in fbs)+'</nav>')
A.append('<main class="mn">')
if NB==0:A.append('<div class="c rv"><div class="ld">수집 구간 내 보고 문턱 이상 신규 건이 없습니다.</div><p class="bd">아래 Watch List와 특이사항 없음 목록을 참고하십시오.</p></div>')
for g in GS:A.append(f'<section class="sg" data-g="{g}" id="g-{g}"><div class="sc">{GL[g]}<span>{len(BY[g])}건</span></div>'+''.join(a_card(i) for i in BY[g])+'</section>')
if W:
    A.append(f'<section class="sg" data-g="watch" id="g-watch"><div class="sc">Watch List · 진행 중<span>{len(W)}건</span></div><div class="wl rv">')
    for gp in dict.fromkeys(w['grp'] for w in W):
        A.append(f'<div class="wg">{E(gp)}</div>')
        for w in [x for x in W if x['grp']==gp]:
            s=' · '.join(f'<a href="{E(x["u"])}">{E(x["m"])}</a>' for x in w.get('src',[]))
            A.append(f'<div class="wr"><b>{E(w["org"])}</b><div>{E(w["text"])}<small>{E(w["d"])} · {s}</small></div></div>')
    A.append('</div></section>')
A.append('<section class="sg" data-g="quiet"><div class="sc">금일 특이사항 없음</div><div class="qt rv">')
if Q:A.append(f'<div style="font-size:13px;font-weight:700">주요 GP {len(Q)}개사</div><div class="tgs">'+''.join(f'<span class="tg">{E(q)}</span>' for q in Q)+'</div>')
A.append(''.join(f'<p>{E(n)}</p>' for n in QN)+'</div></section>')
A.append('</main>')
A.append(f'<footer class="ft">{DISC}<details><summary>주요 GP 23개사 명단</summary>{GP23}</details>일반 GP 52개사 및 한국 LP 118개 기관은 별도 명단 기준.</footer></div><button class="tt" aria-label="맨 위로">↑</button><script>{JS}</script></body></html>')
att=''.join(A)
# ================= 메일 본문 HTML (Outlook 호환 table + 인라인) =================
F="font-family:'Malgun Gothic','맑은 고딕','Apple SD Gothic Neo',sans-serif;word-break:keep-all;"
Y,YS,GR,INK,MUT,LN,BG,CH="#FFBC00","#FFF6DB","#60584C","#2B2722","#7A7268","#E7E2DA","#F5F3EF","#F0ECE5"
TB='<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'
def etg(txt,bg=CH,fg=MUT):return f'<span style="display:inline-block;{F}font-size:11px;font-weight:bold;padding:1px 7px;margin-left:4px;border-radius:9px;background:{bg};color:{fg}">{E(txt)}</span>'
KT=etg('Korea LP',Y,INK);GT=etg('Global GP',GR,'#FFFFFF')
def row(inner,pad="0 24px 10px"):return f'<tr><td style="padding:{pad};{F}">{inner}</td></tr>'
def sec(t,n=None):return row(f'{TB}><tr><td width="6" bgcolor="{Y}" style="background:{Y};width:6px;font-size:0">&nbsp;</td><td style="padding:2px 0 2px 9px;{F}font-size:17px;font-weight:bold;color:{INK}">{E(t)}'+(f' <span style="font-size:12px;color:{MUT};font-weight:normal">{n}건</span>' if n is not None else '')+'</td></tr></table>',"22px 24px 10px")
def e_card(i):
    g=grp(i);tg=(etg(TIER[i['sec']],GR,'#FFFFFF') if i.get('sec')=='major' else etg(TIER[i['sec']]) if i.get('sec') in TIER else '')+(etg(i['cat']) if g=='klp' and i.get('cat') else '')+(etg(i['date']+' 보도') if i.get('date') else '')
    srcs=''.join(f'<div style="margin-top:4px"><b style="color:{INK}">{E(s["m"])}</b> · {E(s.get("d",""))} · <a href="{E(s["u"])}" style="color:{INK};font-weight:bold">원문 보기 ↗</a>'+(f'<br><span style="font-size:11.5px">{E(s["t"])}</span>' if s.get("t") else '')+'</div>' for s in i.get('src',[]))
    bl=f'border-left:4px solid {Y};' if (i.get('kr') or g=='klp') else ''
    return row(f'{TB} style="border:1px solid {LN};{bl}"><tr><td style="padding:13px 15px;{F}"><div style="font-size:14px;font-weight:bold;color:{GR}">{E(i["org"])}{tg}</div><div style="font-size:16px;font-weight:bold;color:{INK};line-height:1.45;margin:6px 0 5px">{E(i["lead"])}</div><div style="font-size:14.5px;color:{INK};line-height:1.7">{E(i["body"])}</div><div style="margin-top:9px;padding-top:8px;border-top:1px dashed {LN};font-size:12px;color:{MUT};line-height:1.5">{srcs}</div></td></tr></table>')
BTN=f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="right"><tr><td bgcolor="{Y}" style="background:{Y};border-radius:12px;mso-padding-alt:5px 11px"><a href="{APP}" style="display:inline-block;padding:5px 11px;{F}font-size:12px;font-weight:bold;color:{INK};text-decoration:none;white-space:nowrap">모바일로 조회 &#8250;</a></td></tr></table>'
M=[f'<div style="margin:0;padding:0;background:{BG}">{TB} bgcolor="{BG}" style="background:{BG}"><tr><td align="center" style="padding:16px 8px">',
 '<!--[if mso]><table role="presentation" width="680" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->',
 f'{TB} style="max-width:680px;background:#FFFFFF;border:1px solid {LN}">',
 f'<tr><td height="5" bgcolor="{Y}" style="height:5px;line-height:5px;font-size:0;background:{Y}">&nbsp;</td></tr>',
 row(f'{TB}><tr><td style="{F}font-size:10.5px;color:{MUT};line-height:1.4"><a href="{APP}" style="color:{MUT}">{APP}</a> 에서 더 많은 정보를 확인할 수 있습니다.</td><td align="right" width="110" style="padding-left:8px">{BTN}</td></tr></table>',"10px 24px 0"),
 row(f'<div style="font-size:12px;font-weight:bold;letter-spacing:1px;color:{GR}"><span style="color:{Y}">■</span> KB증권 GIS · GLOBAL ALTERNATIVES DAILY</div><div style="font-size:22px;font-weight:bold;color:{INK};line-height:1.3;margin:6px 0 6px">{TITLE}</div><div style="font-size:12.5px;color:{MUT};line-height:1.6"><b style="color:{INK}">{E(DT)}</b><br>{E(WIN)}<br>커버리지: 주요 GP 23 · 일반 GP 52 · 한국 LP 118</div>',"10px 24px 6px")]
st=lambda n,l,k:f'<td width="33%" style="padding:4px">{TB} style="border:1px solid {LN};{"border-bottom:3px solid "+Y+";" if k else ""}"><tr><td style="padding:9px 12px;{F}"><div style="font-size:22px;font-weight:bold;color:{INK};line-height:1.2">{n}</div><div style="font-size:12px;color:{MUT}">{l}</div></td></tr></table></td>'
M.append(row(f'{TB}><tr>{st(NB,"본문 신규",0)}{st(NKL,"Korea LP",1)}{st(len(W),"Watch List",0)}</tr></table>',"10px 20px 6px"))
if HL:M.append(row(f'{TB} bgcolor="{YS}" style="background:{YS};border-left:4px solid {Y}"><tr><td style="padding:13px 16px;{F}"><div style="font-size:12px;font-weight:bold;letter-spacing:1px;color:{GR};margin-bottom:6px">오늘의 헤드라인</div>'+''.join(f'<div style="font-size:14.5px;color:{INK};line-height:1.5;margin:5px 0"><b style="color:{GR}">{n}.</b> {(KT if hk(h) else GT)+" "}{E(h["text"])}</div>' for n,h in enumerate(HL,1))+'</td></tr></table>',"6px 24px 4px"))
if G:M.append(row(f'{TB} bgcolor="#FCF1EE" style="background:#FCF1EE"><tr><td style="padding:11px 14px;{F}font-size:13px;color:{INK};line-height:1.6"><b style="color:#B5432F">⚠ 금일 수집 제약</b> — 아래 범위는 검색을 수행하지 못했습니다. 이 범위의 공백은 “뉴스 없음”이 아닙니다.'+''.join(f'<div style="margin-top:3px;font-size:12px;color:{MUT}">· {E(g)}</div>' for g in G)+'</td></tr></table>',"6px 24px 8px"))
toc=[(GL[g],len(BY[g])) for g in GS]+([('Watch List',len(W))] if W else [])
if toc:M.append(row(f'<div style="font-size:12px;color:{MUT};line-height:2">카테고리 '+''.join(f'<span style="display:inline-block;border:1px solid {LN};border-radius:12px;padding:0 9px;margin:0 3px 3px 0;color:{INK};font-weight:bold;white-space:nowrap">{E(t)} <span style="color:{MUT};font-weight:normal">{n}</span></span>' for t,n in toc)+'</div>',"8px 24px 0"))
if NB==0:M.append(row(f'{TB} style="border:1px solid {LN}"><tr><td style="padding:13px 15px;{F}font-size:15px;font-weight:bold;color:{INK}">수집 구간 내 보고 문턱 이상 신규 건이 없습니다.</td></tr></table>',"14px 24px 10px"))
for g in GS:M.append(sec(GL[g],len(BY[g]))+''.join(e_card(i) for i in BY[g]))
if W:
    M.append(sec('Watch List · 진행 중',len(W)));rows=''
    for gp in dict.fromkeys(w['grp'] for w in W):
        rows+=f'<tr><td bgcolor="{CH}" style="background:{CH};padding:6px 12px;{F}font-size:11.5px;font-weight:bold;letter-spacing:1px;color:{GR}">{E(gp)}</td></tr>'
        for w in [x for x in W if x['grp']==gp]:
            s=' · '.join(f'<a href="{E(x["u"])}" style="color:{INK}">{E(x["m"])}</a>' for x in w.get('src',[]))
            rows+=f'<tr><td style="padding:9px 12px;border-top:1px solid {LN};{F}font-size:13.5px;color:{INK};line-height:1.55"><b style="color:{GR}">{E(w["org"])}</b> — {E(w["text"])} <span style="font-size:12px;color:{MUT}">({E(w["d"])} · {s})</span></td></tr>'
    M.append(row(f'{TB} style="border:1px solid {LN}">{rows}</table>'))
qi=(f'<div style="font-size:13px;font-weight:bold;color:{INK}">주요 GP {len(Q)}개사</div><div style="font-size:13px;color:{INK};line-height:1.7;margin-top:3px">'+' · '.join(E(q) for q in Q)+'</div>' if Q else '')+''.join(f'<div style="font-size:12px;color:{MUT};margin-top:7px;line-height:1.55">{E(n)}</div>' for n in QN)
M.append(sec('금일 특이사항 없음')+row(f'{TB} style="border:1px solid {LN}"><tr><td style="padding:11px 14px;{F}">{qi}</td></tr></table>'))
M.append(row(f'<div style="border-top:1px solid {LN};padding-top:12px;font-size:11px;color:{MUT};line-height:1.6">{DISC}<br><br><b>주요 GP 23개사</b> — {GP23}<br><br>일반 GP 52개사 및 한국 LP 118개 기관은 별도 명단 기준.</div>',"18px 24px 22px"))
M.append('</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></div>')
mail=''.join(M)
# ================= 플레인텍스트 =================
T=[f"{APP} 에서 더 많은 정보를 확인할 수 있습니다.","",f"KB증권 GIS · {TITLE}",f"{DT} · {WIN}",f"모바일로 조회: {APP}",""]
if HL:T+=["[오늘의 헤드라인]"]+[f"{n}. {'[Korea LP] ' if hk(h) else '[Global GP] '}{h['text']}" for n,h in enumerate(HL,1)]+[""]
if G:T+=["[금일 수집 제약] 아래 범위는 검색 미수행 — 공백은 '뉴스 없음'이 아님"]+[f"- {g}" for g in G]+[""]
for g in GS:
    T.append(f"■ {GL[g]} ({len(BY[g])}건)")
    for i in BY[g]:T+=[f"- {'['+TIER[i['sec']]+'] ' if i.get('sec') in TIER else ''}{i['org']} | {i['lead']}"]+[f"  {s['u']}" for s in i.get('src',[])]
    T.append("")
if W:
    T.append(f"■ Watch List ({len(W)}건)")
    for w in W:T+=[f"- [{w['grp']}] {w['org']}: {w['text']} ({w['d']})"]+[f"  {s['u']}" for s in w.get('src',[])]
    T.append("")
T+=["■ 금일 특이사항 없음"]+([f"주요 GP: {', '.join(Q)}"] if Q else [])+QN+["","---",DISC]
fn=f"KB_GIS_Alts_Daily_{ymd}.html"
open(fn,'w',encoding='utf-8').write(att);open('email.html','w',encoding='utf-8').write(mail);open('body.txt','w',encoding='utf-8').write('\n'.join(T))
open('att.b64','w').write(base64.b64encode(att.encode('utf-8')).decode())
print(f"OK {fn} {len(att.encode())}B / email.html {len(mail.encode())}B / body.txt / att.b64 · 본문{NB} KoreaLP{NKL} Watch{len(W)} 카테고리{len(GS)} 미수집{len(G)}")
