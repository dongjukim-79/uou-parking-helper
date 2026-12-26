// 시험·시연용 가짜 할인 시스템 + 가짜 응답 시트(CSV). 실제 사이트에는 접속하지 않는다.
// 자동화 엔진이 쓰는 id·구조만 흉내 냈고, 차량번호·이름·입차 시각은 모두 지어낸 값이다.
import http from 'node:http';

export const LOGIN = { id: 'demo-user', pw: 'demo-pass-1!' };
export const SHEET = [
  ['12가3456', '김하늘'], ['34나5678', '이바다'], ['없음', '박구름'], ['56다 7890', '최나무'],
  ['울산78라1234', '정노을'], ['90마1234', '한새벽'], ['23바9999', '<img src=x onerror=window.__xss=1>'], ['45사2468', '오가람'],
];
// 주차장에 들어와 있는 차. 23바9999는 아직 안 들어옴, 1234는 세 대(뒤 네 자리 같음)
const PARKED = ['12가3456', '34나5678', '56다7890', '11아1234', '90마1234', '78라1234', '45사2468'];
const TICKETS = ['1시간 무료', '5시간 유료', '10시간 유료', '종일권 유료', '5시간 후불권 유료', '10시간 후불권 유료'];

const page = (body, script = '') => `<!doctype html><html lang="ko"><meta charset="utf-8"><title>가상 주차할인 시스템(시연용)</title>
<style>body{margin:0;font-family:Pretendard,"Malgun Gothic",sans-serif;background:#eef1f4;color:#223}header{background:#34495e;color:#fff;padding:14px 24px;font-size:20px;display:flex;justify-content:space-between}
main{padding:24px;display:flex;gap:24px}.box{background:#fff;border:1px solid #ccd3da;border-radius:8px;padding:20px}input[type=button],button{font-size:20px;padding:12px;border:1px solid #b9c2cb;background:#f7f9fb;border-radius:6px}
.pad{display:grid;grid-template-columns:repeat(3,72px);gap:8px;margin-top:12px}.w2window,#mf_wfm_body_carListLayer{position:fixed;left:50%;top:30%;transform:translateX(-50%);background:#fff;border:2px solid #34495e;border-radius:8px;padding:24px;z-index:9}
.dc{border:1px solid #ccd3da;border-radius:6px;padding:14px;margin-bottom:8px;width:240px;background:#fff;cursor:pointer}td{padding:6px 14px}[hidden]{display:none!important}</style>${body}<script>${script}</script></html>`;

const loginPage = page(`<header>가상 주차할인 시스템 <small>시연용</small></header><main><form class="box" method="post" action="/login">
<p>아이디 <input id="mf_wfm_body_ibx_empCd" name="id"></p><p>비밀번호 <input id="mf_wfm_body_sct_password" name="pw" type="password"></p>
<button id="mf_wfm_body_btn_login">로그인</button></form></main>`);

const mainPage = page(`<header>가상 주차할인 시스템 <button id="mf_wfm_header_btn_logout">로그아웃</button></header><main>
<div class="box"><div>차량번호 뒤 4자리</div><div id="code" style="font-size:36px;height:48px;letter-spacing:8px"></div><div class="pad">
${['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'OK'].map((v) => `<input type="button" value="${v}">`).join('')}<input type="button" value="한 글자씩 삭제" style="font-size:11px"></div></div>
<div class="box" style="width:300px"><b>차량 정보</b><p><span id="plate" style="font-size:28px"></span></p><p><span id="intime"></span></p></div>
<div>${TICKETS.map((t, i) => `<div class="dc" id="mf_wfm_body_gen_dcTkList_${i}_discountTkGrp">${t}</div>`).join('')}</div></main>
<div id="mf_wfm_body_carListLayer" hidden><table id="grid"></table><button id="mf_wfm_body_btnNextCar">다음</button></div>`, `
const P=${JSON.stringify(PARKED)},$=s=>document.querySelector(s);let code='',list=[],pg=0;
const show=p=>{$('#plate').textContent=p;$('#intime').textContent=p?'2026-12-01 09:30':''};
function alertBox(m){const w=document.createElement('div');w.className='w2window';w.id='alert_'+Date.now();w.innerHTML='<div class="w2window_body"></div><input type="button" id="btn_'+Date.now()+'" value="확인">';w.firstChild.textContent=m;w.lastChild.onclick=()=>w.remove();document.body.append(w)}
function grid(){const L=$('#mf_wfm_body_carListLayer');L.hidden=false;$('#grid').innerHTML=list.slice(pg*2,pg*2+2).map((p,i)=>'<tr><td id="mf_wfm_body_list_carGridView_cell_'+i+'_1"><nobr>'+p+'</nobr></td><td><button>선택</button></td></tr>').join('');
 [...$('#grid').querySelectorAll('button')].forEach((b,i)=>b.onclick=()=>{const p=list[pg*2+i];$('#grid').innerHTML='';L.hidden=true;show(p)});$('#mf_wfm_body_btnNextCar').hidden=(pg+1)*2>=list.length}
$('#mf_wfm_body_btnNextCar').onclick=()=>{pg++;grid()};
document.querySelectorAll('.pad input').forEach(b=>b.onclick=()=>{const v=b.value;if(v==='OK'){show('');list=P.filter(p=>p.endsWith(code));code='';$('#code').textContent='';pg=0;
 setTimeout(()=>list.length===0?alertBox('검색된 차량이 없습니다.'):list.length===1?show(list[0]):grid(),250)}else{code=v.length>1?code.slice(0,-1):(code+v).slice(-4);$('#code').textContent=code}});
document.querySelectorAll('.dc').forEach(d=>d.onclick=()=>{const p=$('#plate').textContent;if(!p)return;fetch('/apply',{method:'POST',body:JSON.stringify({plate:p,ticket:d.textContent})}).then(()=>setTimeout(()=>show(''),200))});`);

/** @returns {Promise<{url, sheetUrl, applied:Array<{plate,ticket}>, close}>} */
export function startFakeSite(port = 0) {
  const applied = [];
  const server = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const html = (h) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(h); };
    if (req.url === '/sheet.csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      return res.end('타임스탬프,차량번호,이름\n' + SHEET.map(([p, n]) => `2026-12-01,${p},"${n.replace(/"/g, '""')}"`).join('\n'));
    }
    if (req.url === '/login') {
      const f = new URLSearchParams(body);
      const ok = f.get('id') === LOGIN.id && f.get('pw') === LOGIN.pw;
      res.writeHead(302, ok ? { Location: '/', 'Set-Cookie': 'sid=demo-session-cookie; Path=/; Max-Age=3600' } : { Location: '/' });
      return res.end();
    }
    if (req.url === '/apply') { applied.push(JSON.parse(body)); return res.end('ok'); }
    return html(/sid=demo-session-cookie/.test(req.headers.cookie || '') ? mainPage : loginPage);
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/`;
    r({ url, sheetUrl: `${url}sheet.csv`, applied, close: () => server.close() });
  }));
}
