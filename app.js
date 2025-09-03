(function(){
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const byId = id => document.getElementById(id);

  // PWA skeleton
  const installBtn = byId('installBtn');
  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; if (installBtn) installBtn.style.display='inline-block'; });
  installBtn && installBtn.addEventListener('click', async () => { if(!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt=null; installBtn.style.display='none'; });
  if('serviceWorker' in navigator){ navigator.serviceWorker.register('./sw.js'); }

  // Helpers
  const DIGIT_MAP={'٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9'};
  const normalizeDigits = s => String(s).replace(/[٠-٩۰-۹]/g, ch => DIGIT_MAP[ch] ?? ch);
  const normalizeNumericInput = el => el.addEventListener('input', ()=>{ const cur=el.value, norm=normalizeDigits(cur); if(cur!==norm){ const p=el.selectionStart; el.value=norm; try{ el.setSelectionRange(p,p);}catch{} } });
  const slugify = s => (s||'').trim().toLowerCase().replace(/\s+/g,'-').replace(/[^-\w\u0590-\u05FF\u0600-\u06FF]/g,'');

  // Versioned prefixes to collect in full backup
  const PREFIXES = ['attendance_v7_3','attendance_v7_2','attendance_v7_1','attendance_v7_0','attendance_v6_9','attendance_v6_8','attendance_v6_7','attendance_v6_6','attendance_v6_5','attendance_v6_3'];
  const storageKey = ctx => ctx.slug ? `attendance_v7_3::${ctx.mode}::${ctx.slug}` : null;
  const WORKERS_KEY = 'attendance_v6_3::workers';
  const SITES_KEY = 'attendance_v6_3::sites';
  const AUTO_CFG_KEY = 'attendance_v7_2::autoBackupCfg';

  // UI elements
  const newWorkerName = byId('newWorkerName'); const addWorkerBtn = byId('addWorkerBtn');
  const newSiteName = byId('newSiteName'); const addSiteBtn = byId('addSiteBtn');
  const workersList = byId('workersList'); const sitesList = byId('sitesList');
  const siteAllSelect = byId('siteAllSelect');
  const entryNameEl = byId('entryName'); const entryDefaultCountEl = byId('entryDefaultCount'); const entrySiteSelect = byId('entrySiteSelect');
  const enterBtn = byId('enterBtn'); const entryError = byId('entryError'); const sitePickerRow = byId('sitePickerRow');
  const contextBar = byId('contextBar'); const contextText = byId('contextText'); const switchBtn = byId('switchBtn'); const exitBtn = byId('exitBtn');
  const monthEl = byId('month'); const yearEl = byId('year'); const defaultWageEl = byId('defaultWage');
  const workerFromEl = byId('workerFrom'); const workerToEl = byId('workerTo');
  const buildBtn = byId('buildBtn'); const tableContainer = byId('tableContainer'); const grandTotalEl = byId('grandTotal'); const extraSummaryEl = byId('extraSummary');
  const openPdfWorkerBtn = byId('openPdfWorkerBtn'); const openPdfWorkerRangeBtn = byId('openPdfWorkerRangeBtn');
  const openPdfSiteBtn = byId('openPdfSiteBtn'); const openPdfSiteAllBtn = byId('openPdfSiteAllBtn'); const openPdfSiteAllBtn2 = byId('openPdfSiteAllBtn2'); const exportSiteAllCsvBtn = byId('exportSiteAllCsvBtn');
  const saveBtn = byId('saveBtn'); const exportCsvBtn = byId('exportCsvBtn');
  const backupSpaceBtn = byId('backupSpaceBtn'); const importInput = byId('importInput');
  const backupAllBtn = byId('backupAllBtn'); const backupAllIcloudBtn = byId('backupAllIcloudBtn'); const importAllInput = byId('importAllInput');
  const autoBackupWeekly = byId('autoBackupWeekly'); const resetBtn = byId('resetBtn');
  const printOverlay = byId('printOverlay'); const printFrame = byId('printFrame'); const printNowBtn = byId('printNowBtn'); const printCloseBtn = byId('printCloseBtn');

  ;[entryDefaultCountEl, monthEl, yearEl, defaultWageEl].forEach(normalizeNumericInput);

  // Registries
  const loadWorkers = () => { try{return JSON.parse(localStorage.getItem(WORKERS_KEY)||'[]')}catch{return[]} };
  const saveWorkers = list => localStorage.setItem(WORKERS_KEY, JSON.stringify(list));
  const loadSites = () => { try{return JSON.parse(localStorage.getItem(SITES_KEY)||'[]')}catch{return[]} };
  const saveSites = list => localStorage.setItem(SITES_KEY, JSON.stringify(list));

  function renderWorkers(){
    workersList.innerHTML='';
    loadWorkers().forEach((name, idx)=>{
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip-name" title="اضغط للدخول">${name}</span>
        <button class="enter">دخول</button>
        <button class="delete" data-idx="${idx}">حذف</button>`;
      li.querySelector('.enter').addEventListener('click', ()=> quickEnterWorker(name));
      li.querySelector('.chip-name').addEventListener('click', ()=> quickEnterWorker(name));
      li.querySelector('.delete').addEventListener('click', ()=>{
        const list = loadWorkers(); list.splice(idx,1); saveWorkers(list); renderWorkers();
      });
      workersList.appendChild(li);
    });
  }
  function renderSites(){
    sitesList.innerHTML='';
    siteAllSelect.innerHTML = `<option value="">— اختر —</option>`;
    loadSites().forEach((name, idx)=>{
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip-name">${name}</span>
        <button class="delete" data-idx="${idx}">حذف</button>`;
      li.querySelector('.delete').addEventListener('click', ()=>{
        const list = loadSites(); list.splice(idx,1); saveSites(list); renderSites(); fillSitesSelects();
      });
      sitesList.appendChild(li);
      const opt=document.createElement('option'); opt.value=name; opt.textContent=name; siteAllSelect.appendChild(opt);
    });
    fillSitesSelects();
  }
  function fillSitesSelects(){
    const names = loadSites();
    const sel = byId('entrySiteSelect');
    sel.innerHTML = `<option value="">— اختر —</option>` + names.map(n=>`<option>${n}</option>`).join('');
  }

  // Context & entry
  let ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' };
  $$('input[name="mode"]').forEach(r => r.addEventListener('change', ()=>{
    ctx.mode = r.value; sitePickerRow.classList.toggle('hidden', ctx.mode!=='site');
  }));
  function setContext(mode, name, defCount=0, siteName=''){
    ctx.mode = mode; ctx.name = name; ctx.slug = slugify(name); ctx.defaultCount = +normalizeDigits(defCount)||0; ctx.siteForSiteMode = siteName||'';
    if(!ctx.slug){ alert('الاسم غير صالح'); return false; }
    contextText.textContent = (ctx.mode==='worker'?'عامل رئيسي: ':'مكان عمل: ') + ctx.name;
    contextBar.classList.remove('hidden');
    return true;
  }
  function buildIfPossible(){
    const key = storageKey(ctx);
    const saved = key ? localStorage.getItem(key) : null;
    if(saved){ loadState(); }
    else { const now = new Date(); monthEl.value = now.getMonth()+1; yearEl.value = now.getFullYear(); buildTable(now.getFullYear(), now.getMonth()+1); recalc(); }
  }
  function quickEnterWorker(name){ if(setContext('worker', name, 0)){ buildIfPossible(); } }
  enterBtn.addEventListener('click', ()=>{
    entryError.textContent='';
    const name = entryNameEl.value.trim();
    const defCount = +normalizeDigits(entryDefaultCountEl.value||'0')||0;
    if(!name){ entryError.textContent='اكتب الاسم أولاً'; return; }
    const siteName = (ctx.mode==='site') ? (entrySiteSelect.value || name) : '';
    if(setContext(ctx.mode, name, defCount, siteName)){ buildIfPossible(); }
  });
  switchBtn.addEventListener('click', ()=>{ contextBar.classList.add('hidden'); ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' }; });
  exitBtn.addEventListener('click', ()=>{ saveState(); contextBar.classList.add('hidden'); ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' }; });

  // Build table
  buildBtn.addEventListener('click', ()=>{
    if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; }
    const m = +normalizeDigits(monthEl.value), y = +normalizeDigits(yearEl.value);
    if(!m || !y){ alert('أدخل الشهر والسنة'); return; }
    buildTable(y,m); loadState(); recalc();
  });
  const weekdayName = d => ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][d.getDay()];
  function buildTable(y,m){
    const days = new Date(y,m,0).getDate();
    const table = document.createElement('table'); table.className='table';
    const thirdHeader = (ctx.mode==='worker') ? 'مكان العمل' : 'ملاحظة';
    table.innerHTML = `<thead><tr><th>التاريخ</th><th>اليوم</th><th>${thirdHeader}</th><th>عدد العمال</th><th>اليومية (₪)</th><th>المجموع (₪)</th><th>+</th></tr></thead><tbody></tbody><tfoot><tr><td colspan="5">الإجمالي</td><td id="totalCell">0</td><td></td></tr></tfoot>`;
    const tbody = table.querySelector('tbody'); tableContainer.innerHTML=''; tableContainer.appendChild(table);
    for(let d=1; d<=days; d++){ const date=new Date(y,m-1,d); const dn=date.getDay(); if(dn===5||dn===6) continue; addRow(tbody,y,m,d); }
  }
  const siteDropdownHtml = () => { const names=loadSites(); const opts=['<option value="">— اختر —</option>',...names.map(n=>`<option>${n}</option>`)].join(''); return `<select class="siteSelect">${opts}</select>`; };
  function addRow(tbody,y,m,d,rowData){
    const tr=document.createElement('tr'); const dateStr=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const thirdCell = (ctx.mode==='worker') ? siteDropdownHtml()+`<input type="text" class="siteInput" placeholder="أو اكتب مكانًا">` : `<input type="text" class="noteInput" placeholder="ملاحظة">`;
    tr.innerHTML = `<td class="date">${dateStr}</td><td class="day">${weekdayName(new Date(y,m-1,d))}</td><td>${thirdCell}</td><td><input type="number" min="0" step="1" class="count" placeholder="0" value="${ctx.defaultCount}" inputmode="numeric"></td><td><input type="number" min="0" step="0.01" class="wage" placeholder="0" inputmode="decimal"></td><td class="rowTotal">0</td><td><button class="add-row">+</button></td>`;
    tbody.appendChild(tr);
    const wage=tr.querySelector('.wage'), count=tr.querySelector('.count');
    [wage,count].forEach(normalizeNumericInput);
    const onChange=()=>{ recalc(); saveStateDebounced(); };
    [wage,count].forEach(el=>el.addEventListener('input', onChange));
    if(ctx.mode==='worker'){ const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); sel.addEventListener('change', onChange); txt.addEventListener('input', onChange); }
    else { tr.querySelector('.noteInput').addEventListener('input', onChange); }
    tr.querySelector('.wage').value = normalizeDigits(defaultWageEl.value || '');
    tr.querySelector('.add-row').addEventListener('click', ()=>{ addRow(tbody,y,m,d); recalc(); saveStateDebounced(); });
    if(rowData){
      count.value = normalizeDigits(rowData.count ?? ctx.defaultCount);
      wage.value = normalizeDigits(rowData.wage ?? (defaultWageEl.value || ''));
      if(ctx.mode==='worker'){ const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); const sites=loadSites(); if(rowData.site && sites.includes(rowData.site)) sel.value=rowData.site; else { sel.value=''; txt.value=rowData.site||''; } }
      if(ctx.mode==='site' && rowData.note) tr.querySelector('.noteInput').value=rowData.note;
    }
  }
  const uniqueKeyForRow = tr => tr.querySelector('.date').textContent;
  function checkDuplicates(){ const map=new Map(); let dup=false; $$('#tableContainer tbody tr').forEach(tr=>{ tr.classList.remove('dup'); const key=uniqueKeyForRow(tr); if(map.has(key)){ tr.classList.add('dup'); dup=true; } else map.set(key,true); }); return dup; }
  function recalc(){
    let total=0, days=0, workers=0;
    $$('#tableContainer tbody tr').forEach(tr=>{
      const c=+normalizeDigits(tr.querySelector('.count').value||'0')||0;
      const w=+normalizeDigits(tr.querySelector('.wage').value||'0')||0;
      const t=c*w; tr.querySelector('.rowTotal').textContent=t.toFixed(2);
      total+=t; if(c>0) days+=1; workers+=c;
    });
    const totalCell=byId('totalCell'); if(totalCell) totalCell.textContent=total.toFixed(2);
    grandTotalEl.textContent = total ? `المجموع الكلي للشهر: ₪ ${total.toFixed(2)}` : '';
    extraSummaryEl.textContent = `عدد أيام الدوام: ${days} — مجموع عدد العمال: ${workers}`;
    checkDuplicates();
  }

  // Save & autosave
  function storageKey(ctxRef=ctx){ return ctxRef.slug ? `attendance_v7_3::${ctxRef.mode}::${ctxRef.slug}` : null; }
  function saveState(ctxRef=ctx){
    const key=storageKey(ctxRef); if(!key) return;
    const state={ ctx: ctxRef, month:+normalizeDigits(monthEl.value||'0')||null, year:+normalizeDigits(yearEl.value||'0')||null, defaultWage:+normalizeDigits(defaultWageEl.value||'0')||0, rows: collectRows() };
    localStorage.setItem(key, JSON.stringify(state));
  }
  function collectRows(){
    const rows=[];
    $$('#tableContainer tbody tr').forEach(tr=>{
      const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput');
      const site = sel ? (sel.value || txt.value || '') : '';
      rows.push({ date: tr.querySelector('.date').textContent, day: tr.querySelector('.day').textContent, site, note: tr.querySelector('.noteInput')?.value || '', count:+normalizeDigits(tr.querySelector('.count').value||'0')||0, wage:+normalizeDigits(tr.querySelector('.wage').value||'0')||0, total:+tr.querySelector('.rowTotal').textContent||0 });
    });
    return rows;
  }
  let saveTimer=null; const saveStateDebounced = ()=>{ clearTimeout(saveTimer); saveTimer=setTimeout(()=>saveState(),250); };
  ['visibilitychange','pagehide','beforeunload'].forEach(ev=>{ window.addEventListener(ev, ()=>{ try{ saveState(); }catch{} }); });

  // Timestamp helper
  function ts(){ const d=new Date(); const pad=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'_'+pad(d.getHours())+'-'+pad(d.getMinutes()); }

  // Manual Save
  saveBtn.addEventListener('click', ()=>{ saveState(); alert('تم الحفظ.'); });

  // Space-level backup (timestamped)
  backupSpaceBtn.addEventListener('click', ()=>{
    const key=storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; }
    const raw=localStorage.getItem(key)||'{}';
    const blob=new Blob([raw],{type:'application/json;charset=utf-8;'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=url; a.download=`backup_space_${ctx.mode}_${ctx.slug}_${ts()}.json`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  });
  importInput.addEventListener('change', e=>{
    if(!e.target.files[0]) return;
    const reader=new FileReader(); reader.onload=()=>{ try{ const data=JSON.parse(reader.result); const key=storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; } localStorage.setItem(key, JSON.stringify(data)); alert('تم الاستيراد لهذه المساحة.'); location.reload(); }catch{ alert('ملف غير صالح'); } };
    reader.readAsText(e.target.files[0],'utf-8');
  });

  // FULL BACKUP (timestamped filename)
  function collectAllData(){
    const snapshot = { meta: { app:'attendance', version:'7.3', exportedAt: new Date().toISOString() }, store: {} };
    for(let i=0;i<localStorage.length;i++){
      const k = localStorage.key(i); if(!k) continue;
      if(PREFIXES.some(p => k.startsWith(p+'::') || k===p+'::workers' || k===p+'::sites') || k===WORKERS_KEY || k===SITES_KEY || k===AUTO_CFG_KEY){
        try{ snapshot.store[k] = localStorage.getItem(k); }catch{}
      }
    }
    return snapshot;
  }
  function doFullBackup(customName){
    const data = JSON.stringify(collectAllData(), null, 2);
    const blob = new Blob([data], {type:'application/json;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const fname = customName || `backup_full_attendance_${ts()}.json`;
    const a=document.createElement('a'); a.href=url; a.download=fname; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  backupAllBtn.addEventListener('click', ()=> doFullBackup());
  // iCloud button uses same download but label guides user to choose iCloud Drive from Safari dialog
  backupAllIcloudBtn.addEventListener('click', ()=>{
    doFullBackup(); // filename already has timestamp
    setTimeout(()=>{
      alert('لحفظ النسخة على iCloud: اختر "Save to Files" ثم "iCloud Drive" وحدّد مجلدك.');
    }, 200);
  });

  // FULL IMPORT (unchanged)
  importAllInput.addEventListener('change', e=>{
    if(!e.target.files[0]) return;
    const reader=new FileReader();
    reader.onload=()=>{
      try{
        const dump = JSON.parse(reader.result);
        if(!dump || typeof dump !== 'object' || !dump.store){ alert('ملف غير صالح'); return; }
        const keys = Object.keys(dump.store);
        if(!keys.length){ alert('الملف لا يحتوي بيانات'); return; }
        if(!confirm('سيتم استبدال/إضافة مفاتيح في مساحة التخزين المحلية. متابعة؟')) return;
        keys.forEach(k => { try{ localStorage.setItem(k, dump.store[k]); }catch{} });
        alert('تم الاستيراد الشامل بنجاح. سيتم تحديث الصفحة.');
        location.reload();
      }catch{ alert('ملف JSON غير صالح'); }
    };
    reader.readAsText(e.target.files[0],'utf-8');
  });

  // CSV current context
  exportCsvBtn.addEventListener('click', ()=>{
    if(checkDuplicates()){ alert('هناك تكرار في نفس اليوم. أصلحه قبل التصدير.'); return; }
    const rows=collectRows();
    const headers=['المساحة','التاريخ','اليوم','مكان العمل/ملاحظة','عدد العمال','اليومية','المجموع'];
    const lines=[headers.join(',')];
    rows.forEach(r=>{
      const space=`${ctx.mode}:${ctx.name}`;
      const cell3=(ctx.mode==='worker')?r.site:r.note;
      const line=[space,r.date,r.day,cell3,r.count,r.wage,r.total].map(v=>`"${String(v).replace(/"/g,'""')}"`).join(',');
      lines.push(line);
    });
    const csv=lines.join('\\n'); const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`سجل_${ctx.mode}_${ctx.slug}_${ts()}.csv`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  });

  // Reports (as V7.2)
  function parseISODate(s){ try{ return new Date(s+'T00:00:00'); } catch{ return null; } }
  function inRange(d, from, to){ if(!from && !to) return true; const t=d.getTime(); if(from && t<from.getTime()) return false; if(to && t>to.getTime()) return false; return true; }
  function monthMatches(dateStr, m, y){ const d=parseISODate(dateStr); if(!d) return false; return (d.getMonth()+1)===+m && d.getFullYear()===+y; }

  function printableHtml(titleMain, titleSub, headers, rows){
    const brand = window.__BRAND__ || '';
    function trRow(arr){ return '<tr>' + arr.map(td=>`<td style="border:1px solid #ddd;padding:6px;text-align:center">${td}</td>`).join('') + '</tr>'; }
    let table = '<table style="width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed;word-wrap:break-word">';
    table += '<thead><tr>' + headers.map(h=>`<th style="border:1px solid #ddd;padding:6px;background:#f3f3f3">${h}</th>`).join('') + '</tr></thead>';
    table += '<tbody>' + rows.map(r=>trRow(r)).join('') + '</tbody></table>';
    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head>
      <meta charset="UTF-8"><title>تقرير</title>
      <style>
        @page {{ size: A4; margin: 12mm; }}
        :root {{ --print-w: 703px; --print-h: 1032px; }}
        html, body {{ background:#ffffff; color:#000; font-size:14px; }}
        body {{ margin:0; padding:0; }}
        .paper {{ width: var(--print-w); min-height: var(--print-h); margin: 0 auto; }}
        .scale-box {{ transform-origin: top right; }}
        .head {{ display:flex; align-items:center; justify-content:space-between; gap:10px; }}
        .brand-text {{ font-weight:800; font-size:16px; color:#222; }}
        .title-block {{ margin-top:8px; }}
        .title-main {{ font-size:20px; font-weight:800; }}
        .title-sub {{ color:#444; margin-top:2px; }}
        .muted {{ color:#666; }}
        table {{ font-size:14px; }}
        @media print {{ html,body {{ width:auto; height:auto; }} }}
      </style>
    </head><body>
      <div class="paper">
        <div id="scaleRoot" class="scale-box">
          <div class="head">
            <div class="brand-text">{brand}</div>
            <div class="muted">التاريخ: ${new Date().toISOString().slice(0,10)}</div>
          </div>
          <div class="title-block">
            <div class="title-main">${titleMain}</div>
            <div class="title-sub">${titleSub}</div>
          </div>
          ${table}
        </div>
      </div>
      <script>
        (function(){{
          const W = 703; const H = 1032;
          function doScale(){{
            const root = document.getElementById('scaleRoot');
            const box = root.getBoundingClientRect();
            const sx = W / box.width;
            const sy = H / box.height;
            const s = Math.min(sx, sy, 1);
            root.style.transform = 'scale(' + s + ')';
          }}
          window.addEventListener('load', doScale);
          window.addEventListener('resize', doScale);
          setTimeout(doScale, 0);
        }})();
      </script>
    </body></html>`;
    return html;
  }

  function openHtmlInNewTab(html){
    try{
      const blob = new Blob([html], {type:'text/html'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(url), 30000);
    }catch(e){
      byId('printOverlay').classList.remove('hidden');
      const doc = byId('printFrame').contentWindow.document; doc.open(); doc.write(html); doc.close();
    }
  }

  function buildReportWorkerMonth(){
    const y=+normalizeDigits(yearEl.value||''); const m=+normalizeDigits(monthEl.value||'');
    const rows=collectRows().filter(r=>monthMatches(r.date, m, y));
    const headers=['التاريخ','اليوم','مكان العمل','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const body = rows.map(r=>[r.date,r.day,(r.site||''),r.count,r.wage,(+r.total).toFixed(2)]);
    const total = rows.reduce((s,r)=>s+(+r.total||0),0);
    const days = rows.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
    const workers = rows.reduce((s,r)=> s + (+r.count||0), 0);
    body.push(['','','الإجمالي','', '', total.toFixed(2)]);
    body.push(['','','عدد أيام الدوام', days, 'مجموع عدد العمال', workers]);
    const titleMain='العامل الرئيسي: ' + (ctx.name||'');
    const titleSub='حسب شهر: '+m+' / سنة: '+y;
    return printableHtml(titleMain, titleSub, headers, body);
  }

  function buildReportWorkerRange(){
    const df = byId('workerFrom').value || '';
    const dt = byId('workerTo').value || '';
    if(!df && !dt){ return buildReportWorkerMonth(); }
    const from = df ? new Date(df+'T00:00:00') : null;
    const to   = dt ? new Date(dt+'T23:59:59') : null;
    const headers=['التاريخ','اليوم','مكان العمل','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const rowsAll = collectRows();
    const rows = rowsAll.filter(r=>{
      const d = new Date(r.date+'T00:00:00'); return (!from || d>=from) && (!to || d<=to);
    });
    const body = rows.map(r=>[r.date,r.day,(r.site||''),r.count,r.wage,(+r.total).toFixed(2)]);
    const total = rows.reduce((s,r)=>s+(+r.total||0),0);
    const days = rows.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
    const workers = rows.reduce((s,r)=> s + (+r.count||0), 0);
    body.push(['','','الإجمالي','', '', total.toFixed(2)]);
    body.push(['','','عدد أيام الدوام', days, 'مجموع عدد العمال', workers]);
    const titleMain='العامل الرئيسي: ' + (ctx.name||'');
    const titleSub='نطاق تواريخ: ' + (df||'…') + ' → ' + (dt||'…');
    return printableHtml(titleMain, titleSub, headers, body);
  }

  function buildReportSiteCurrentCtx(){
    const y=+normalizeDigits(yearEl.value||''); const m=+normalizeDigits(monthEl.value||'');
    const rows=collectRows().filter(r=>monthMatches(r.date, m, y));
    const siteName = ctx.mode==='site' ? (ctx.siteForSiteMode||ctx.name) : prompt('اكتب اسم مكان العمل للطباعة:');
    if(!siteName) return null;
    const filtered = rows.filter(r => (r.site||'').trim()===siteName.trim());
    const headers=['التاريخ','اليوم','العامل الرئيسي / ملاحظة','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const body = filtered.map(r=>[r.date,r.day,(ctx.mode==='worker'?ctx.name:(r.note||'')),r.count,r.wage,(+r.total).toFixed(2)]);
    const total = filtered.reduce((s,r)=>s+(+r.total||0),0);
    const days = filtered.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
    const workers = filtered.reduce((s,r)=> s + (+r.count||0), 0);
    body.push(['','','الإجمالي','', '', total.toFixed(2)]);
    body.push(['','','عدد أيام الدوام', days, 'مجموع عدد العمال', workers]);
    const titleMain='العامل الرئيسي: ' + (ctx.mode==='worker'?ctx.name:'—');
    const titleSub='حسب شهر/سنة — مكان العمل: ' + siteName;
    return printableHtml(titleMain, titleSub, headers, body);
  }

  function parseDateInput(id){ const v=byId(id).value||''; return v? new Date(v+'T00:00:00') : null; }
  function getAllWorkersRowsForSite(siteName, m, y, fromDate, toDate){
    const workers = loadWorkers();
    const collect = [];
    workers.forEach(wName=>{
      const slug=slugify(wName);
      const keys=[`attendance_v7_3::worker::${slug}`,`attendance_v7_2::worker::${slug}`,`attendance_v7_1::worker::${slug}`,`attendance_v7_0::worker::${slug}`];
      let raw=null; for(const k of keys){ raw = localStorage.getItem(k); if(raw) break; }
      if(!raw) return;
      try{
        const s=JSON.parse(raw); const rows=(s.rows||[]);
        rows.forEach(r=>{
          if((r.site||'').trim()!==siteName.trim()) return;
          const d = new Date(r.date+'T00:00:00');
          if(fromDate || toDate){
            if(!((!fromDate || d>=fromDate) && (!toDate || d<=toDate))) return;
          } else {
            if((d.getMonth()+1)!==+m || d.getFullYear()!==+y) return;
          }
          collect.push({ worker:wName, date:r.date, day:r.day, count:r.count, wage:r.wage, total:r.total });
        });
      }catch{}
    });
    return collect;
  }
  function buildReportSiteAllWorkers(){
    let m = +normalizeDigits(monthEl.value||''); let y = +normalizeDigits(yearEl.value||'');
    const from = parseDateInput('dateFrom'); const to = (byId('dateTo').value? new Date(byId('dateTo').value+'T23:59:59') : null);
    if(!(from||to)){ if(!m || !y){ const now=new Date(); m=now.getMonth()+1; y=now.getFullYear(); monthEl.value=m; yearEl.value=y; } }
    const siteName = siteAllSelect.value || prompt('اختر/اكتب اسم مكان العمل:');
    if(!siteName){ alert('اختر اسم المكان أولاً'); return null; }
    const allRows = getAllWorkersRowsForSite(siteName, m, y, from, to);

    const byWorker = {}; allRows.forEach(r=>{ (byWorker[r.worker]=byWorker[r.worker]||[]).push(r); });
    const headers=['التاريخ','اليوم','العامل الرئيسي','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const body = [];
    let grandTotal=0, grandDays=0, grandWorkers=0;
    Object.keys(byWorker).sort().forEach(name=>{
      const list = byWorker[name];
      body.push(['—','—',`▼ ${name}`,'—','—','—']);
      list.forEach(r=>{ body.push([r.date,r.day,name,r.count,r.wage,(+r.total).toFixed(2)]); });
      const subTotal = list.reduce((s,r)=>s+(+r.total||0),0);
      const subDays = list.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
      const subWorkers = list.reduce((s,r)=> s + (+r.count||0), 0);
      grandTotal += subTotal; grandDays += subDays; grandWorkers += subWorkers;
      body.push(['','','إجمالي '+name,'', '', subTotal.toFixed(2)]);
    });
    body.push(['','','الإجمالي العام','', '', grandTotal.toFixed(2)]);
    body.push(['','','عدد أيام الدوام (عام)', grandDays, 'مجموع عدد العمال (عام)', grandWorkers]);

    const titleMain='مكان العمل: ' + siteName;
    const titleSub = (from||to) ?
      ('جميع العمال — نطاق التواريخ: ' + (byId('dateFrom').value||'…') + ' → ' + (byId('dateTo').value||'…')) :
      ('جميع العمال — الشهر: '+m+' / السنة: '+y);
    return printableHtml(titleMain, titleSub, headers, body);
  }

  // Openers
  openPdfWorkerBtn.addEventListener('click', ()=>{ const html = buildReportWorkerMonth(); if(html) openHtmlInNewTab(html); });
  openPdfWorkerRangeBtn.addEventListener('click', ()=>{ const html = buildReportWorkerRange(); if(html) openHtmlInNewTab(html); });
  openPdfSiteBtn.addEventListener('click', ()=>{ const html = buildReportSiteCurrentCtx(); if(html) openHtmlInNewTab(html); });
  openPdfSiteAllBtn.addEventListener('click', ()=>{ const html = buildReportSiteAllWorkers(); if(html) openHtmlInNewTab(html); });
  openPdfSiteAllBtn2.addEventListener('click', ()=>{ const html = buildReportSiteAllWorkers(); if(html) openHtmlInNewTab(html); });

  // Reset current space
  resetBtn.addEventListener('click', ()=>{
    const key=storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; }
    if(confirm('مسح بيانات هذه المساحة؟')){ localStorage.removeItem(key); location.reload(); }
  });

  // Load saved state
  function loadState(){
    const key=storageKey(ctx); if(!key) return;
    const raw=localStorage.getItem(key); if(!raw) return;
    try{
      const s=JSON.parse(raw);
      if(s.month) monthEl.value=s.month; if(s.year) yearEl.value=s.year; if(s.defaultWage!==undefined) defaultWageEl.value=s.defaultWage;
      if(s.month && s.year){
        buildTable(s.year,s.month);
        const tbody=$('#tableContainer tbody'); const byDate={};
        (s.rows||[]).forEach(r=>{ if(!byDate[r.date]) byDate[r.date]=[]; byDate[r.date].push(r); });
        Object.entries(byDate).forEach(([date,list])=>{
          const [yy,mm,dd]=date.split('-').map(Number);
          const have = Array.from(tbody.querySelectorAll('tr')).filter(tr=>tr.querySelector('.date').textContent===date).length;
          for(let i=have;i<list.length;i++) addRow(tbody,yy,mm,dd);
          const rowsForDate = Array.from(tbody.querySelectorAll('tr')).filter(tr=>tr.querySelector('.date').textContent===date);
          list.forEach((r,idx)=>{
            const tr=rowsForDate[idx];
            tr.querySelector('.count').value=normalizeDigits(r.count||0);
            tr.querySelector('.wage').value=normalizeDigits(r.wage||0);
            if(ctx.mode==='worker'){
              const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); const sites=loadSites();
              if(r.site && sites.includes(r.site)) sel.value=r.site; else { sel.value=''; txt.value=r.site||''; }
            }
            if(ctx.mode==='site') tr.querySelector('.noteInput').value=r.note||'';
          });
        });
        recalc();
      }
    }catch(e){ console.error(e); }
  }

  // Footer + defaults
  byId('yearNow').textContent = new Date().getFullYear();
  const now = new Date(); monthEl.value = now.getMonth()+1; yearEl.value = now.getFullYear();
  renderWorkers(); renderSites();
  ['month','year','defaultWage'].forEach(id=>{ const el=byId(id); normalizeNumericInput(el); el.addEventListener('input', ()=>{ recalc(); saveStateDebounced(); }); });
  loadState();
})();