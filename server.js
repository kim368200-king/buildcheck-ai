// BuildCheck AI 백엔드 — 외부 패키지 없이 Node 18+ 만 필요. 인증키는 .env(서버)에서만 읽고 브라우저로 보내지 않는다.
const http=require('http'),fs=require('fs'),path=require('path');
try{fs.readFileSync(path.join(__dirname,'.env'),'utf8').split(/\r?\n/).forEach(l=>{const m=l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^["']|["']$/g,'')})}catch{}
const E=process.env,HUB='https://apis.data.go.kr/1613000/',PUB=path.join(__dirname,'public');
// verified=공식 페이지에서 확인한 서비스 URL/오퍼레이션. 오퍼레이션명이 비어 있으면 호출하지 않고 "설정 필요"로 표시한다.
const DEF={
 ledger:{name:'건축HUB 건축물대장정보',svc:'BldRgstHubService',op:E.LEDGER_OP||'getBrTitleInfo',tp:'_type',verified:true},
 permit:{name:'건축HUB 건축인허가(기본개요)',svc:'ArchPmsHubService',op:E.PERMIT_OP||'getApBasisOulnInfo',tp:'_type',verified:true},
 repair:{name:'건축HUB 건축인허가(대수선)',svc:'ArchPmsHubService',op:E.PERMIT_REPAIR_OP,tp:'_type'},
 inspect:{name:'건축HUB 건축물유지점검(정기점검이력)',svc:'MtnChkHubService',op:E.INSPECT_OP,tp:'returnType'},
 elec:{name:'건축HUB 건물에너지(전기)',svc:'BldEngyHubService',op:E.ENERGY_ELEC_OP,tp:'_type',energy:1},
 gas:{name:'건축HUB 건물에너지(가스)',svc:'BldEngyHubService',op:E.ENERGY_GAS_OP,tp:'_type',energy:1}};
const clean=s=>String(s||'').split(E.DATA_GO_KR_KEY||'\0').join('***').slice(0,200);
async function raw(u){let r,t;for(let i=0;i<3;i++){r=await fetch(u,{signal:AbortSignal.timeout(12000)});t=await r.text();if(t.trim())break;await new Promise(f=>setTimeout(f,700*(i+1)))}return{r,t}}
async function hub(d,p){
 if(!E.DATA_GO_KR_KEY)return{status:'nokey',msg:'DATA_GO_KR_KEY 미설정',rows:[]};
 if(!d.op)return{status:'noop',msg:'오퍼레이션명 미설정 — 공공데이터포털 활용가이드에서 확인 후 .env에 입력',rows:[]};
 const q=new URLSearchParams({serviceKey:E.DATA_GO_KR_KEY,...p,[d.tp]:'json',numOfRows:'100',pageNo:'1'});
 try{const{r,t}=await raw(HUB+d.svc+'/'+d.op+'?'+q);let j;
  try{j=JSON.parse(t)}catch{const m=t.match(/<(?:returnAuthMsg|errMsg|resultMsg)>([^<]*)/);return{status:'error',msg:clean('HTTP '+r.status+' '+(m?m[1]:'JSON이 아닌 응답: '+t.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,150))),rows:[]}}
  const x=j.response||j,h=x.header||x.cmmMsgHeader||{};
  if(h.resultCode&&h.resultCode!=='00')return{status:'error',msg:clean(h.resultCode+' '+(h.resultMsg||'')),rows:[]};
  let it=x.body?.items;it=it?.item??it;const rows=it===''||it==null?[]:Array.isArray(it)?it:[it];
  return{status:rows.length?'ok':'empty',msg:rows.length?'':'조회 결과 없음 (해당 필지에 대한 데이터가 없거나 API 제공 범위 밖일 수 있음)',rows,total:x.body?.totalCount}}
 catch(e){return{status:'error',msg:clean('호출 실패: '+(e.name=='TimeoutError'?'시간 초과':e.message)),rows:[]}}}
async function kakao(q){
 if(!E.KAKAO_REST_KEY)return{status:'nokey',msg:'KAKAO_REST_KEY 미설정'};
 try{const r=await fetch('https://dapi.kakao.com/v2/local/search/address.json?query='+encodeURIComponent(q),{headers:{Authorization:'KakaoAK '+E.KAKAO_REST_KEY},signal:AbortSignal.timeout(8000)});
  if(!r.ok)return{status:'error',msg:'HTTP '+r.status+' (키·카카오 로컬 사용 설정 확인)'};
  const d=(await r.json()).documents?.[0];if(!d)return{status:'empty',msg:'주소 검색 결과 없음'};
  const a=d.address;if(!a||!a.b_code)return{status:'error',msg:'지번 주소·법정동코드를 얻지 못함 (지번 주소로 다시 검색)'};
  const p4=s=>String(+s||0).padStart(4,'0');
  return{status:'ok',msg:'',addr:d.address_name,x:d.x,y:d.y,codes:{sigunguCd:a.b_code.slice(0,5),bjdongCd:a.b_code.slice(5,10),platGbCd:a.mountain_yn=='Y'?'1':'0',bun:p4(a.main_address_no),ji:p4(a.sub_address_no)}}}
 catch(e){return{status:'error',msg:clean('호출 실패: '+e.message)}}}
async function lookup(q,res){
 const k=await kakao(q),S=[{id:'kakao',name:'카카오 로컬(주소→좌표·법정동코드)',...k}];
 if(k.status!='ok')return send(res,200,{sources:S,unified:null,note:'주소를 변환하지 못해 공공 API를 호출하지 않았습니다.'});
 const c=k.codes,base={sigunguCd:c.sigunguCd,bjdongCd:c.bjdongCd,platGbCd:c.platGbCd,bun:c.bun,ji:c.ji},R={};
 const now=new Date(),yms=[...Array(+E.ENERGY_MONTHS||3)].map((_,i)=>{const d=new Date(now.getFullYear(),now.getMonth()-1-i,1);return d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')});
 await Promise.all(Object.keys(DEF).map(async id=>{const d=DEF[id];
  if(d.energy){const rs=await Promise.all(yms.map(ym=>hub(d,{...base,useYm:ym}).then(r=>({...r,ym}))));const ok=rs.filter(r=>r.rows.length);
   R[id]={status:ok.length?'ok':rs[0].status=='error'||rs[0].status=='nokey'||rs[0].status=='noop'?rs[0].status:'empty',msg:ok.length?'':rs[0].msg,rows:ok.map(r=>({useYm:r.ym,items:r.rows}))}}
  else R[id]=await hub(d,id=='inspect'?{sigunguCd:c.sigunguCd,bjdongCd:c.bjdongCd,bun:c.bun,ji:c.ji}:base)}));
 let derived=false;
 if(!DEF.repair.op){derived=true;const rr=R.permit.rows.filter(r=>JSON.stringify(r).includes('대수선'));
  R.repair={status:R.permit.status=='ok'?(rr.length?'ok':'empty'):R.permit.status,msg:R.permit.status=='ok'&&!rr.length?'인허가 기본개요 응답에 대수선 허가 기록 없음 (등재 누락 가능, 이력 없음을 의미하지 않음)':R.permit.status=='ok'?'':R.permit.msg,rows:rr}}
 for(const id in DEF)S.push({id,name:id=='repair'&&derived?'건축HUB 건축인허가(대수선) — 기본개요 응답에서 추출':DEF[id].name,status:R[id].status,msg:R[id].msg,count:R[id].rows.length,verified:!!DEF[id].verified});
 const t=R.ledger.rows[0],n=v=>v===undefined||v===''||v===null?null:Number(v);
 const unified={address:k.addr,coord:{x:k.x,y:k.y},codes:c,
  building:t?{name:t.bldNm||null,addr:t.platPlc||t.newPlatPlc||null,year:t.useAprDay?+String(t.useAprDay).slice(0,4)||null:null,use:t.mainPurpsCdNm||null,struct:t.strctCdNm||null,floors:n(t.grndFlrCnt),underFloors:n(t.ugrndFlrCnt),area:n(t.totArea),elevators:t.rideUseElvtCnt==null&&t.emgenUseElvtCnt==null?null:(n(t.rideUseElvtCnt)||0)+(n(t.emgenUseElvtCnt)||0),candidates:R.ledger.rows.length}:null,
  permits:R.permit.rows.slice(0,20),repairs:R.repair.rows.slice(0,20),inspections:R.inspect.rows.slice(0,20),energy:{electric:R.elec.rows,gas:R.gas.rows}};
 send(res,200,{sources:S,unified,note:t?'':'건축물대장에서 해당 필지의 표제부를 조회하지 못했습니다. 직접 입력하거나 지번을 확인하세요.'})}
const hits=new Map(),LIM=+E.RATE_LIMIT_PER_HOUR||30;
function limited(req){const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim(),n=Date.now(),a=(hits.get(ip)||[]).filter(t=>n-t<36e5);a.push(n);hits.set(ip,a);return a.length>LIM}
const send=(res,code,o)=>{res.writeHead(code,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(o))};
http.createServer((req,res)=>{const u=new URL(req.url,'http://x');
 if(u.pathname=='/api/health')return send(res,200,{dataGoKr:!!E.DATA_GO_KR_KEY,kakao:!!E.KAKAO_REST_KEY});
 if(u.pathname=='/api/lookup'&&limited(req))return send(res,429,{sources:[{id:'rate',name:'BuildCheck 서버',status:'error',msg:'요청이 너무 많습니다. 잠시 후 다시 시도하세요.'}],unified:null});
 if(u.pathname=='/api/lookup')return lookup((u.searchParams.get('q')||'').slice(0,200),res);
 const f=path.join(PUB,u.pathname=='/'?'index.html':u.pathname);
 if(!f.startsWith(PUB))return send(res,403,{});
 fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);return res.end('Not found')}res.writeHead(200,{'content-type':f.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream'});res.end(d)})
}).listen(E.PORT||3000,()=>console.log('BuildCheck AI http://localhost:'+(E.PORT||3000)));
