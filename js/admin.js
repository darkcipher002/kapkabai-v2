// ── Firebase init ──
const firebaseConfig = {
    apiKey: "AIzaSyALoHT8xxViQTT1C18a-_6agkyR9XeMCMc",
    authDomain: "smartcampus-dbit.firebaseapp.com",
    projectId: "smartcampus-dbit",
    storageBucket: "smartcampus-dbit.firebasestorage.app",
    messagingSenderId: "6366353979",
    appId: "1:6366353979:web:2091fcb2cb478774bcda1e",
    measurementId: "G-K5DVBYWQRS"
};
let db = null, auth = null, firebaseReady = false;
try { firebase.initializeApp(firebaseConfig); db = firebase.firestore(); auth = firebase.auth(); firebaseReady = true; }
catch(e) { console.warn('Firebase unavailable, demo mode:', e.message); }

// ── State ──
let targetModalContext = '', currentOrderFilter = 'all';
let labourRates = { general:150, skilled:250, supervisor:400 };
let enterprises = [];
let costChartInstance=null, trendChartInstance=null, enterpriseChartInstance=null;
let pendingDeleteCollection=null, pendingDeleteId=null;
let membersData=[], currentMembersTab='pending', pendingApproveMemberId=null, editingProductId=null, editingProductAvailable=true;
let costEntries=[], productsData=[];
const COST_CATEGORIES = ['Seeds','Fertiliser','Labour','Fuel','Water','Other'];

// ── Auth Gate ──
// Access to this dashboard is controlled ONLY by Firebase Authentication + a
// whitelist document in the "admins" collection (keyed by the user's Auth UID).
// To grant someone access: create their login in Firebase Console → Authentication
// → Add user, then create a document in Firestore at admins/{that user's UID}
// with any content (e.g. {name:"Mark"}). No one else can ever reach the dashboard,
// even if they have this URL, unless both of those exist.
function showGateView(view) {
    ['gate-loading','gate-login-form','gate-denied'].forEach(id=>document.getElementById(id).classList.add('hidden'));
    document.getElementById(view).classList.remove('hidden');
}
function gateSignOut() { if(auth) auth.signOut(); }
async function attemptAdminLogin() {
    const email=document.getElementById('gate-email').value.trim();
    const pass=document.getElementById('gate-password').value;
    const errBox=document.getElementById('gate-error');
    errBox.classList.add('hidden');
    if(!email||!pass){ errBox.textContent='Enter your admin email and password.'; errBox.classList.remove('hidden'); return; }
    const btn=document.getElementById('gate-login-btn');
    btn.disabled=true; btn.innerHTML='<span class="material-symbols-outlined animate-spin" style="font-size:17px">progress_activity</span> Signing in…';
    try {
        await auth.signInWithEmailAndPassword(email, pass);
        // onAuthStateChanged below handles the rest (whitelist check + workspace reveal)
    } catch(e) {
        let msg='Sign-in failed. Check your email and password.';
        if(e.code==='auth/invalid-credential'||e.code==='auth/wrong-password') msg='Incorrect email or password.';
        if(e.code==='auth/user-not-found') msg='No admin account found for that email.';
        if(e.code==='auth/too-many-requests') msg='Too many attempts. Please wait and try again.';
        errBox.textContent=msg; errBox.classList.remove('hidden');
        btn.disabled=false; btn.innerHTML='<span class="material-symbols-outlined" style="font-size:17px">lock_open</span> Sign In to Dashboard';
    }
}
function revealWorkspace(user) {
    document.getElementById('admin-login-gate').classList.add('hidden');
    document.getElementById('admin-workspace').classList.remove('hidden');
    document.getElementById('user-display-name').textContent = (user && (user.displayName||user.email)) || 'Farm Administrator';
    initApp();
}
function initApp() {
    try {
        const r = localStorage.getItem('kapkabaiLabourRates');
        if(r) { labourRates=JSON.parse(r); document.getElementById('rate-general').value=labourRates.general; document.getElementById('rate-skilled').value=labourRates.skilled; document.getElementById('rate-supervisor').value=labourRates.supervisor; }
    } catch(e){}
    initSync(); loadEnterprises(); fetchFarmWeather();
}

// ── Init ──
window.onload = function() {
    if(!firebaseReady){
        // Production behavior: if Firebase can't initialize, show a clear error
        // instead of a fake data mode or a way to skip the login screen.
        showGateView('gate-denied');
        document.getElementById('gate-denied-icon').textContent='wifi_off';
        document.getElementById('gate-denied-title').textContent='Connection Error';
        document.getElementById('gate-denied-desc').textContent='Could not connect to Firebase. Check your internet connection and reload — there is no offline mode for this dashboard.';
        document.getElementById('gate-denied-btn').textContent='Reload';
        document.getElementById('gate-denied-btn').setAttribute('onclick','location.reload()');
        return;
    }
    showGateView('gate-loading');
    auth.onAuthStateChanged(async function(user){
        if(!user){ showGateView('gate-login-form'); document.getElementById('gate-login-btn').removeAttribute('disabled'); document.getElementById('gate-login-btn').innerHTML='<span class="material-symbols-outlined" style="font-size:17px">lock_open</span> Sign In to Dashboard'; return; }
        try {
            const adminDoc = await db.collection('admins').doc(user.uid).get();
            if(adminDoc.exists) { revealWorkspace(user); }
            else { showGateView('gate-denied'); }
        } catch(e) {
            console.warn('Admin whitelist check failed:', e.message);
            showGateView('gate-denied');
        }
    });
};

// ── Toast ──
function showToast(msg, type='default') {
    const t=document.getElementById('toast');
    t.textContent=msg;
    t.style.background = type==='error'?'#dc2626':type==='success'?'#059669':'#1a1c18';
    t.classList.add('show');
    clearTimeout(t._t);
    t._t=setTimeout(()=>t.classList.remove('show'),3000);
}

// ── Session ──
function terminateAdminSession() {
    localStorage.removeItem('activeKapkabaiUser');
    if(auth && auth.currentUser){ auth.signOut().finally(()=>window.location.href='index.html'); }
    else { window.location.href='index.html'; }
}

// ── Navigation ──
function switchPanelSection(name) {
    document.querySelectorAll('.section').forEach(el=>el.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(el=>el.classList.remove('active'));
    const panel=document.getElementById('panel-'+name); if(panel) panel.classList.add('active');
    const tab=document.getElementById('tab-'+name); if(tab) tab.classList.add('active');

    // Mobile nav highlight
    document.querySelectorAll('.mobile-nav-btn').forEach(btn=>{
        btn.querySelectorAll('span.material-symbols-outlined').forEach(s=>{s.style.color='';s.classList.add('text-gray-400');});
        btn.querySelectorAll('span:not(.material-symbols-outlined):not(.nav-dot)').forEach(s=>{s.style.color='';s.classList.add('text-gray-400');});
        const d=btn.querySelector('.nav-dot'); if(d) d.style.opacity='0';
    });
    const mb=document.getElementById('mob-tab-'+name);
    if(mb){
        mb.querySelectorAll('span.material-symbols-outlined').forEach(s=>{s.classList.remove('text-gray-400');s.style.color='#012d1d';});
        mb.querySelectorAll('span:not(.material-symbols-outlined):not(.nav-dot)').forEach(s=>{s.classList.remove('text-gray-400');s.style.color='#012d1d';});
        const d=mb.querySelector('.nav-dot'); if(d) d.style.opacity='1';
    }
    if(window.innerWidth<1024) window.scrollTo(0,0);
    if(name==='dashboard'||name==='profitability') setTimeout(()=>renderDashboardCharts(),120);
    if(name==='profitability'&&enterprises.length>0) setTimeout(()=>renderSingleEnterpriseBreakdown(enterprises[0]),150);
}

// ── Mobile Menu ──
function toggleMobileMenu(){ document.getElementById('mobile-drawer').classList.toggle('hidden'); }
function closeMobileMenu(){ document.getElementById('mobile-drawer').classList.add('hidden'); }

// ── Metrics ──
function toggleMetricsOverlay(show){ document.getElementById('modal-metrics-overlay').classList.toggle('hidden',!show); }
async function commitAggregatedMetrics() {
    const milk=parseFloat(document.getElementById('input-milk-yield').value)||0;
    const prog=Math.min(parseFloat(document.getElementById('input-harvest-progress').value)||0,100);
    try { await db.collection('farm_metrics').doc('live_summary').set({milkYield:milk,harvestProgress:prog},{merge:true}); toggleMetricsOverlay(false); showToast('Metrics synchronized','success'); }
    catch(e){ showToast('Failed: '+e.message,'error'); }
}

// ── Contextual Weather (Open-Meteo, free/no API key — Eldoret, Kenya coords) ──
function fetchFarmWeather() {
    const el=document.getElementById('farm-weather-text'); if(!el) return;
    fetch('https://api.open-meteo.com/v1/forecast?latitude=0.5143&longitude=35.2698&current=temperature_2m,precipitation,weather_code&timezone=Africa%2FNairobi')
        .then(r=>r.json())
        .then(d=>{
            const c=d.current; if(!c){ el.textContent='Weather unavailable right now.'; return; }
            const rain=c.precipitation>0?` · ${c.precipitation}mm rain now`:'';
            el.textContent=`Eldoret farm area: ${c.temperature_2m}°C${rain} — plan fieldwork accordingly.`;
        })
        .catch(()=>{ el.textContent='Weather unavailable right now.'; });
}

// ── Firebase Sync ──
function initSync() {
    db.collection('farm_metrics').doc('live_summary').onSnapshot(doc=>{
        if(doc.exists){ const m=doc.data(); document.getElementById('metric-milk').textContent=m.milkYield||0; document.getElementById('metric-harvest').textContent=m.harvestProgress||0; document.getElementById('harvest-progress-bar').style.width=(m.harvestProgress||0)+'%'; }
    },e=>console.warn(e));
    db.collection('labour_logs').onSnapshot(snap=>{ document.getElementById('metric-staff').textContent=snap.size; labourData=snap.docs.map(d=>({id:d.id,...d.data()})); renderLabourTable(snap); populateEnterpriseLayouts(); },e=>console.warn(e));
    db.collection('production_logs').orderBy('date','desc').onSnapshot(snap=>{ productionData=snap.docs.map(d=>({id:d.id,...d.data()})); renderProductionTable(snap); populateEnterpriseLayouts(); },e=>console.warn(e));
    db.collection('inventory_items').onSnapshot(snap=>{ inventoryData=snap.docs.map(d=>({id:d.id,...d.data()})); renderInventoryTable(snap); renderUnifiedAlerts(); },e=>console.warn(e));
    db.collection('orders').orderBy('date','desc').onSnapshot(snap=>{ ordersData=snap.docs.map(d=>({id:d.id,...d.data()})); renderOrders(snap); populateEnterpriseLayouts(); renderUnifiedAlerts(); },e=>console.warn(e));
    db.collection('products').onSnapshot(snap=>{ productsData=snap.docs.map(d=>({id:d.id,...d.data()})); renderCatalog(snap); populateEnterpriseLayouts(); renderUnifiedAlerts(); },e=>console.warn(e));
    db.collection('members').onSnapshot(snap=>{ membersData=snap.docs.map(d=>({id:d.id,...d.data()})); renderMembersTables(); renderUnifiedAlerts(); },e=>console.warn(e));
    db.collection('farm_blocks').orderBy('name').onSnapshot(snap=>{ farmBlocks=snap.docs.map(d=>({id:d.id,...d.data()})); renderFarmBlocks(); },e=>console.warn(e));
    db.collection('cost_entries').onSnapshot(snap=>{ costEntries=snap.docs.map(d=>({id:d.id,...d.data()})); populateEnterpriseLayouts(); renderCostEntriesList(); },e=>console.warn(e));
}
let productionData=[], inventoryData=[], ordersData=[], labourData=[];

// ── Farm Areas / Blocks (used by production.html's block selector too) ──
let farmBlocks=[];
function renderFarmBlocks() {
    const list=document.getElementById('farm-blocks-list');
    const empty=document.getElementById('farm-blocks-empty');
    if(!list) return;
    list.innerHTML='';
    empty.classList.toggle('hidden', farmBlocks.length>0);
    farmBlocks.forEach(b=>{
        list.insertAdjacentHTML('beforeend',`<span class="inline-flex items-center gap-1.5 bg-[#edefe7] text-primary text-xs font-bold px-3 py-1.5 rounded-full">${b.name}<button onclick="deleteFarmBlock('${b.id}','${(b.name||'').replace(/'/g,"\\'")}')" class="text-muted hover:text-red-600" title="Remove area"><span class="material-symbols-outlined" style="font-size:14px">close</span></button></span>`);
    });
}
async function addFarmBlock() {
    const input=document.getElementById('new-block-name');
    const name=input.value.trim();
    if(!name){ showToast('Enter an area name first','error'); return; }
    if(farmBlocks.some(b=>b.name.toLowerCase()===name.toLowerCase())){ showToast('That area already exists','error'); return; }
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    try { await db.collection('farm_blocks').add({name, createdAt:new Date().toISOString()}); input.value=''; showToast('Area added','success'); }
    catch(e){ showToast('Failed: '+e.message,'error'); }
}
async function deleteFarmBlock(id, name) {
    if(!confirm(`Remove "${name}" from Farm Areas? Existing production logs that reference it will keep the name as text.`)) return;
    try { await db.collection('farm_blocks').doc(id).delete(); showToast('Area removed','success'); }
    catch(e){ showToast('Failed: '+e.message,'error'); }
}

// ── Production Table ──
function renderProductionTable(snapshot) {
    const pb=document.getElementById('table-production-body');
    const db2=document.getElementById('dashboard-production-rows');
    const ep=document.getElementById('prod-empty');
    const ed=document.getElementById('dash-prod-empty');
    pb.innerHTML=''; db2.innerHTML='';
    if(snapshot.size===0){ ep.classList.remove('hidden'); ed.classList.remove('hidden'); return; }
    ep.classList.add('hidden'); ed.classList.add('hidden');
    let i=0;
    snapshot.forEach(doc=>{
        const d=doc.data();
        pb.insertAdjacentHTML('beforeend',`<tr class="border-b hover:bg-gray-50/50">
            <td class="p-4 font-mono text-xs" data-label="Date">${d.date?new Date(d.date).toLocaleString('en-KE'):'-'}</td>
            <td class="p-4 font-bold" data-label="Commodity">${d.commodity||'-'}</td>
            <td class="p-4" data-label="Quantity">${d.quantity||'-'}</td>
            <td class="p-4" data-label="Block"><span class="bg-[#edefe7] px-2 py-1 rounded-lg text-xs font-medium">${d.block||'-'}</span></td>
            <td class="p-4 text-xs" data-label="Logged By">${d.loggedByName||'<span class="text-muted">Legacy entry</span>'}</td>
            <td class="p-4 text-xs text-muted" data-label="Notes">${d.notes||'-'}</td>
            <td class="p-4" data-label="Action"><button onclick="confirmDelete('production_logs','${doc.id}','production log')" class="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"><span class="material-symbols-outlined" style="font-size:17px">delete</span></button></td>
        </tr>`);
        if(i<5) db2.insertAdjacentHTML('beforeend',`<tr class="border-b text-xs"><td class="p-3 font-mono" data-label="Date">${d.date||'-'}</td><td class="p-3 font-bold text-primary" data-label="Commodity">${d.commodity||'-'}</td><td class="p-3 font-mono" data-label="Volume">${d.quantity||'-'}</td><td class="p-3" data-label="Block">${d.block||'-'}</td></tr>`);
        i++;
    });
}

// ── Inventory Table ──
function renderInventoryTable(snapshot) {
    const ib=document.getElementById('table-inventory-body');
    const al=document.getElementById('sidebar-alert-list');
    const ab=document.getElementById('inventory-alert-banner');
    const sa=document.getElementById('sidebar-alerts');
    const ei=document.getElementById('inv-empty');
    ib.innerHTML=''; al.innerHTML='';
    let low=0;
    if(snapshot.size===0){ ei.classList.remove('hidden'); } else { ei.classList.add('hidden'); }
    snapshot.forEach(doc=>{
        const d=doc.data();
        const isLow=d.currentUnits<=d.minThreshold;
        if(isLow){ low++; al.insertAdjacentHTML('beforeend',`<div class="p-2 bg-red-50 text-red-900 text-xs rounded-lg border border-red-200 flex justify-between items-center"><span class="font-semibold truncate">${d.itemName}</span><span class="font-mono bg-red-200 px-1.5 py-0.5 rounded text-[10px] font-bold ml-2 flex-shrink-0">${d.currentUnits} left</span></div>`); }
        ib.insertAdjacentHTML('beforeend',`<tr class="border-b ${isLow?'bg-red-50/40':''}">
            <td class="p-4 font-bold" data-label="Material">${d.itemName||'-'}</td>
            <td class="p-4 text-xs" data-label="Sector">${d.sector||'-'}</td>
            <td class="p-4 font-mono text-sm" data-label="Available">${d.currentUnits} ${d.unit||'units'}</td>
            <td class="p-4 font-mono text-xs text-muted" data-label="Threshold">${d.minThreshold}</td>
            <td class="p-4" data-label="Status"><span class="status-badge ${isLow?'bg-red-100 text-red-700':'bg-green-100 text-green-700'}">${isLow?'CRITICAL':'OK'}</span></td>
            <td class="p-4" data-label="Action"><button onclick="confirmDelete('inventory_items','${doc.id}','inventory item')" class="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"><span class="material-symbols-outlined" style="font-size:17px">delete</span></button></td>
        </tr>`);
    });
    if(low>0){ ab.classList.remove('hidden'); sa.classList.remove('hidden'); document.getElementById('inventory-alert-count').textContent=`${low} item${low>1?'s':''} below threshold`; }
    else { ab.classList.add('hidden'); sa.classList.add('hidden'); }
}

// ── Unified Alerts & Notifications ──
// Pulls together every "you should look at this" condition across the whole
// system into one list, shown both on the dashboard's Active Alerts card and
// in the notification bell dropdown available from any tab.
function computeActiveAlerts() {
    const alerts = [];
    inventoryData.forEach(d=>{
        if(d.currentUnits<=d.minThreshold) alerts.push({ icon:'inventory_2', text:`${d.itemName}: only ${d.currentUnits} ${d.unit||'units'} left (below threshold of ${d.minThreshold})`, severity:'critical', tab:'inventory' });
    });
    productsData.forEach(p=>{
        if(p.stockQuantity!=null && p.lowStockThreshold!=null && p.stockQuantity<=p.lowStockThreshold){
            alerts.push({ icon:'production_quantity_limits', text:`${p.name}: storefront stock is low (${p.stockQuantity} left)`, severity:'critical', tab:'ecommerce' });
        }
    });
    enterprises.forEach(ent=>{
        const fin=getEnterpriseFinancials(ent);
        if(fin.unitCost!=null){
            productsData.filter(p=>p.enterpriseId===ent.id && (p.price||0)<fin.unitCost).forEach(p=>{
                alerts.push({ icon:'trending_down', text:`${p.name} is priced below the KES ${fin.unitCost.toFixed(2)} break-even cost for ${ent.name}`, severity:'warning', tab:'profitability' });
            });
        }
    });
    const pendingMembers = membersData.filter(m=>(m.status||'pending')==='pending').length;
    if(pendingMembers>0) alerts.push({ icon:'how_to_reg', text:`${pendingMembers} member/employee sign-up${pendingMembers>1?'s':''} awaiting approval`, severity:'info', tab:'members' });
    const pendingOrders = ordersData.filter(o=>o.status!=='Dispatched').length;
    if(pendingOrders>0) alerts.push({ icon:'local_shipping', text:`${pendingOrders} order${pendingOrders>1?'s':''} awaiting dispatch`, severity:'info', tab:'sales' });
    const conflictOrders = ordersData.filter(o=>o.stockConflict).length;
    if(conflictOrders>0) alerts.push({ icon:'report', text:`${conflictOrders} order${conflictOrders>1?'s were':' was'} oversold (paid before stock ran out) — needs follow-up`, severity:'critical', tab:'sales' });
    return alerts;
}
function renderUnifiedAlerts() {
    const alerts = computeActiveAlerts();
    const sevRank = { critical:0, warning:1, info:2 };
    alerts.sort((a,b)=>sevRank[a.severity]-sevRank[b.severity]);
    const sevStyle = { critical:'bg-red-50 border-red-100 text-red-900 text-red-600', warning:'bg-amber-50 border-amber-100 text-amber-900 text-amber-600', info:'bg-blue-50 border-blue-100 text-blue-900 text-blue-600' };
    const dash=document.getElementById('dashboard-alerts');
    if(dash){
        if(alerts.length===0){
            dash.innerHTML='<div class="text-sm text-muted text-center py-6 flex flex-col items-center gap-2"><span class="material-symbols-outlined text-green-400" style="font-size:32px">check_circle</span>All systems normal</div>';
        } else {
            dash.innerHTML = alerts.slice(0,6).map(a=>{
                const c=sevStyle[a.severity].split(' ');
                return `<div class="p-2.5 ${c[0]} border ${c[1]} rounded-xl text-xs ${c[2]} flex items-start gap-2 cursor-pointer" onclick="switchPanelSection('${a.tab}')"><span class="material-symbols-outlined ${c[3]} flex-shrink-0" style="font-size:16px">${a.icon}</span><div>${a.text}</div></div>`;
            }).join('');
        }
    }
    const badge=document.getElementById('notif-badge');
    if(badge){ badge.textContent=alerts.length; badge.classList.toggle('hidden', alerts.length===0); }
    const panelList=document.getElementById('notif-panel-list');
    if(panelList){
        panelList.innerHTML = alerts.length===0
            ? '<div class="text-xs text-muted text-center py-6">No notifications right now.</div>'
            : alerts.map(a=>{
                const c=sevStyle[a.severity].split(' ');
                return `<div class="p-2.5 ${c[0]} border ${c[1]} rounded-xl text-xs ${c[2]} flex items-start gap-2 cursor-pointer hover:opacity-80" onclick="switchPanelSection('${a.tab}');toggleNotificationPanel(true)"><span class="material-symbols-outlined ${c[3]} flex-shrink-0" style="font-size:16px">${a.icon}</span><div>${a.text}</div></div>`;
            }).join('');
    }
}
function toggleNotificationPanel(forceClose) {
    const p=document.getElementById('notif-panel');
    if(forceClose===true){ p.classList.add('hidden'); return; }
    p.classList.toggle('hidden');
}
document.addEventListener('click', function(e){
    const panel=document.getElementById('notif-panel');
    const bell=e.target.closest('button[onclick="toggleNotificationPanel()"]');
    if(panel && !panel.classList.contains('hidden') && !panel.contains(e.target) && !bell) panel.classList.add('hidden');
});

// ── Labour Table ──
function renderLabourTable(snapshot) {
    const lb=document.getElementById('table-labour-body');
    const el=document.getElementById('lab-empty');
    lb.innerHTML='';
    let hrs=0,cost=0,cnt=0;
    if(snapshot.size===0){ el.classList.remove('hidden'); return; } else { el.classList.add('hidden'); }
    snapshot.forEach(doc=>{
        const d=doc.data();
        const rate=labourRates[d.skillLevel]||labourRates.general;
        const c=(d.hoursRendered||0)*rate;
        hrs+=(d.hoursRendered||0); cost+=c; cnt++;
        lb.insertAdjacentHTML('beforeend',`<tr class="border-b hover:bg-gray-50/50">
            <td class="p-4 font-bold" data-label="Staff">${d.workerName||'-'}</td>
            <td class="p-4 text-xs text-primary font-medium" data-label="Task">${d.taskDescription||'-'}</td>
            <td class="p-4 font-mono" data-label="Hours">${d.hoursRendered||0} hrs</td>
            <td class="p-4 font-mono text-xs text-muted" data-label="Rate">KES ${rate}/hr</td>
            <td class="p-4 font-mono font-bold text-red-700" data-label="Cost">KES ${c.toLocaleString()}</td>
            <td class="p-4 text-xs font-mono text-muted" data-label="Date">${d.date||'-'}</td>
            <td class="p-4" data-label="Action"><button onclick="confirmDelete('labour_logs','${doc.id}','labour entry')" class="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"><span class="material-symbols-outlined" style="font-size:17px">delete</span></button></td>
        </tr>`);
    });
    document.getElementById('labour-hours-total').textContent=hrs;
    document.getElementById('labour-cost-total').textContent=cost.toLocaleString();
    document.getElementById('labour-avg-rate').textContent=cnt>0&&hrs>0?Math.round(cost/hrs):labourRates.general;
}

// ── Orders ──
// NOTE: shop.html writes each order with a "buyerName" field (plus buyerEmail/
// buyerPhone/deliveryAddress) — not "customerName". We read buyerName first so
// customer names actually show up, falling back to legacy field names just in case.
function orderCustomerName(o){ return o.buyerName || o.customerName || '-'; }
function isWithinDateRange(dateStr, range) {
    if(range==='all'||!dateStr) return true;
    const d=new Date(dateStr); if(isNaN(d)) return true;
    const now=new Date();
    if(range==='today') return d.toDateString()===now.toDateString();
    if(range==='week') { const wk=new Date(now); wk.setDate(now.getDate()-7); return d>=wk; }
    if(range==='month') { const mo=new Date(now); mo.setMonth(now.getMonth()-1); return d>=mo; }
    if(range==='custom') {
        const from=document.getElementById('date-range-from')?.value;
        const to=document.getElementById('date-range-to')?.value;
        if(from && d<new Date(from)) return false;
        if(to && d>new Date(to+'T23:59:59')) return false;
        return true;
    }
    return true;
}
let latestOrdersSnapshot=null;
function renderOrders(snapshot) {
    latestOrdersSnapshot=snapshot;
    const sb=document.getElementById('table-sales-body');
    const es=document.getElementById('sales-empty');
    sb.innerHTML='';
    let rev=0, vis=0, pendingCt=0, dispatchedCt=0;
    snapshot.forEach(doc=>{
        const o=doc.data();
        if(currentOrderFilter!=='all'&&o.status!==currentOrderFilter) return;
        if(!isWithinDateRange(o.date, currentDateRange)) return;
        vis++;
        const amt=o.totalAmount||0; rev+=amt;
        if(o.status==='Dispatched') dispatchedCt++; else pendingCt++;
        const sc=o.status==='Dispatched'?'bg-green-100 text-green-800':'bg-amber-100 text-amber-800';
        const conflictBadge = o.stockConflict ? '<span class="px-2 py-0.5 rounded-full text-[9px] font-bold bg-red-100 text-red-700 ml-1" title="Stock ran out after this order was placed and paid for">OVERSOLD</span>' : '';
        const db_btn=o.status!=='Dispatched'?`<button onclick="dispatchBuyerOrder('${doc.id}')" class="text-xs bg-emerald-700 text-white px-2 py-1 rounded-lg font-bold hover:bg-emerald-800 transition-colors">Dispatch</button>`:'';
        const contact=`${o.buyerPhone?o.buyerPhone:''}${o.buyerEmail?(o.buyerPhone?'<br>':'')+o.buyerEmail:''}`||'-';
        sb.insertAdjacentHTML('beforeend',`<tr class="border-b hover:bg-gray-50/50">
            <td class="p-4 font-bold" data-label="Customer">${orderCustomerName(o)}<div class="text-[10px] font-mono font-normal text-muted">${o.date?new Date(o.date).toLocaleString('en-KE'):''}</div></td>
            <td class="p-4 text-xs text-muted" data-label="Contact">${contact}</td>
            <td class="p-4 text-xs" data-label="Items">${(o.items||[]).map(i=>`${i.name} ×${i.quantity}`).join(', ')||'-'}</td>
            <td class="p-4 font-mono font-bold" data-label="Total">KES ${amt.toLocaleString()}</td>
            <td class="p-4" data-label="Status"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${sc}">${o.status||'Pending'}</span>${conflictBadge}</td>
            <td class="p-4" data-label="Actions"><div class="row-actions"><button onclick="generateInvoice('${doc.id}')" class="text-xs border px-2 py-1 rounded-lg font-semibold hover:bg-gray-100 flex items-center gap-1 transition-colors"><span class="material-symbols-outlined" style="font-size:13px">receipt_long</span>Invoice</button>${db_btn}</div></td>
        </tr>`);
    });
    es.classList.toggle('hidden', vis>0);
    const ordRev=document.getElementById('order-revenue-stat'); if(ordRev) ordRev.textContent=rev.toLocaleString();
    const ordPend=document.getElementById('order-pending-stat'); if(ordPend) ordPend.textContent=pendingCt;
    const ordDisp=document.getElementById('order-dispatched-stat'); if(ordDisp) ordDisp.textContent=dispatchedCt;
}

let currentDateRange='all';
function setDateRange(range) {
    currentDateRange=range;
    document.getElementById('custom-date-inputs')?.classList.toggle('hidden', range!=='custom');
    ['all','today','week','month','custom'].forEach(r=>{
        const btn=document.getElementById('daterange-'+r); if(!btn) return;
        btn.className='px-3 py-1.5 rounded-lg text-xs font-bold transition-colors '+(r===range?'bg-primary text-white':'border border-gray-200 text-gray-600');
    });
    if(latestOrdersSnapshot) renderOrders(latestOrdersSnapshot);
}

function filterOrders(status) {
    currentOrderFilter=status;
    ['all','Pending','Dispatched'].forEach(s=>{
        const btn=document.getElementById('filter-'+s); if(!btn) return;
        btn.className='px-3 py-1.5 rounded-lg text-xs font-bold transition-colors '+(s===status?(s==='all'?'bg-primary text-white':s==='Pending'?'bg-amber-100 text-amber-800':'bg-green-100 text-green-800'):'border border-gray-200 text-gray-600');
    });
    if(latestOrdersSnapshot) renderOrders(latestOrdersSnapshot);
}

// ── Catalog ──
function renderCatalog(snapshot) {
    const cb=document.getElementById('catalog-table-body');
    const ec=document.getElementById('catalog-empty');
    cb.innerHTML='';
    document.getElementById('catalog-count').textContent=`${snapshot.size} item${snapshot.size!==1?'s':''}`;
    ec.classList.toggle('hidden', snapshot.size>0);
    snapshot.forEach(doc=>{
        const p=doc.data();
        const img=p.imageUrl?`<img src="${p.imageUrl}" class="prod-img" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2248%22 height=%2248%22><rect width=%2248%22 height=%2248%22 fill=%22%23f3f4f6%22/><text x=%2224%22 y=%2228%22 text-anchor=%22middle%22 font-size=%228%22 fill=%22%239ca3af%22>NO IMG</text></svg>'">`:`<div class="prod-img flex items-center justify-center bg-gray-100 text-gray-400 text-[9px] font-mono">NO IMG</div>`;
        const isAvail = p.available!==false;
        const hasStock = p.stockQuantity!=null;
        const isLowStock = hasStock && p.lowStockThreshold!=null && p.stockQuantity<=p.lowStockThreshold;
        const stockCell = hasStock
            ? `<span class="font-mono font-bold ${isLowStock?'text-red-600':''}">${p.stockQuantity}</span>${isLowStock?' <span class="status-badge bg-red-100 text-red-700 ml-1">LOW</span>':''}`
            : `<span class="text-muted text-[11px]">Not tracked</span>`;
        cb.insertAdjacentHTML('beforeend',`<tr class="border-b hover:bg-gray-50 text-xs ${isLowStock?'bg-red-50/40':''}">
            <td class="p-3" data-label="Image">${img}</td>
            <td class="p-3 font-bold text-primary text-sm" data-label="Product">${p.name||'-'}</td>
            <td class="p-3 text-muted font-semibold" data-label="Category">${p.category||'-'}</td>
            <td class="p-3 font-mono font-bold" data-label="Price">KES ${(p.price||0).toLocaleString()}</td>
            <td class="p-3" data-label="Stock">${stockCell}</td>
            <td class="p-3" data-label="Availability">
                <div class="flex items-center gap-2">
                    <button class="avail-toggle ${isAvail?'on':'off'}" onclick="toggleProductAvailability('${doc.id}',${isAvail})" title="Toggle availability"></button>
                    <span class="text-[10px] font-bold ${isAvail?'text-emerald-700':'text-red-600'}">${isAvail?'AVAILABLE':'SOLD OUT'}</span>
                </div>
            </td>
            <td class="p-3" data-label="Action">
                <div class="row-actions">
                    <button onclick='openEditProductModal(${JSON.stringify(doc.id)}, ${p.price||0}, ${isAvail})' class="text-primary hover:opacity-70 p-1 rounded hover:bg-gray-100 transition-colors" title="Edit price / availability"><span class="material-symbols-outlined" style="font-size:17px">edit</span></button>
                    <button onclick="confirmDelete('products','${doc.id}','product')" class="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors" title="Delete"><span class="material-symbols-outlined" style="font-size:17px">delete</span></button>
                </div>
            </td>
        </tr>`);
    });
}

// ── Members ──
function setMembersTab(tab) {
    currentMembersTab=tab;
    document.getElementById('members-tab-pending').className='px-3 py-1.5 rounded-lg text-xs font-bold transition-colors '+(tab==='pending'?'bg-primary text-white':'border border-gray-200 text-gray-600');
    document.getElementById('members-tab-approved').className='px-3 py-1.5 rounded-lg text-xs font-bold transition-colors '+(tab==='approved'?'bg-primary text-white':'border border-gray-200 text-gray-600');
    document.getElementById('members-view-pending').classList.toggle('hidden', tab!=='pending');
    document.getElementById('members-view-approved').classList.toggle('hidden', tab!=='approved');
}

function renderMembersTables() {
    // Pending
    const pending = membersData.filter(m=>(m.status||'pending')==='pending');
    const pb=document.getElementById('table-pending-body');
    const pe=document.getElementById('pending-empty');
    document.getElementById('pending-count').textContent=`${pending.length} pending`;
    pb.innerHTML='';
    pe.classList.toggle('hidden', pending.length>0);
    pending.forEach(m=>{
        pb.insertAdjacentHTML('beforeend',`<tr class="border-b hover:bg-gray-50/50 text-xs">
            <td class="p-3 font-bold text-primary text-sm" data-label="Name">${m.fullName||'-'}</td>
            <td class="p-3" data-label="Contact"><div>${m.email||'-'}</div><div class="text-muted font-mono">${m.phone||'-'}</div></td>
            <td class="p-3" data-label="Role"><span class="bg-[#edefe7] px-2 py-1 rounded-lg text-xs font-medium">${m.role||'-'}</span></td>
            <td class="p-3" data-label="Location">${m.location||'-'}${m.county?', '+m.county:''}</td>
            <td class="p-3 font-mono text-muted" data-label="Requested">${m.joinedAt?new Date(m.joinedAt).toLocaleDateString('en-KE'):'-'}</td>
            <td class="p-3" data-label="Action">
                <div class="row-actions">
                    <button onclick="openApproveModal('${m.id}')" class="bg-primary text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:opacity-90 flex items-center gap-1"><span class="material-symbols-outlined" style="font-size:14px">verified_user</span> Approve</button>
                    <button onclick="confirmDelete('members','${m.id}','join request')" class="text-red-500 hover:text-red-700 p-1.5 rounded hover:bg-red-50 transition-colors"><span class="material-symbols-outlined" style="font-size:17px">close</span></button>
                </div>
            </td>
        </tr>`);
    });

    // Approved — customers only (Employees tab covers Farm Worker / Partner Farmer / Business Partner)
    const EMPLOYEE_ROLES=['Farm Worker','Partner Farmer','Business Partner'];
    const approved = membersData.filter(m=>m.status==='approved' && !EMPLOYEE_ROLES.includes(m.role));
    const ab=document.getElementById('table-approved-body');
    const ae=document.getElementById('approved-empty');
    document.getElementById('approved-count').textContent=`${approved.length} member${approved.length!==1?'s':''}`;
    ab.innerHTML='';
    ae.classList.toggle('hidden', approved.length>0);
    approved.forEach(m=>renderApprovedRow(ab, m, 'members'));

    // Employees — Farm Workers, Partner Farmers, Business Partners (any status)
    const employees = membersData.filter(m=>EMPLOYEE_ROLES.includes(m.role));
    const eb=document.getElementById('table-employees-body');
    const ee=document.getElementById('employees-empty');
    if(eb){
        eb.innerHTML='';
        ee.classList.toggle('hidden', employees.length>0);
        employees.forEach(m=>{
            if((m.status||'pending')==='pending'){
                eb.insertAdjacentHTML('beforeend',`<tr class="border-b hover:bg-gray-50/50 text-xs">
                    <td class="p-3 font-bold text-primary text-sm" data-label="Name">${m.fullName||'-'}</td>
                    <td class="p-3" data-label="Contact"><div>${m.email||'-'}</div><div class="text-muted font-mono">${m.phone||'-'}</div></td>
                    <td class="p-3" data-label="Role"><span class="bg-[#edefe7] px-2 py-1 rounded-lg text-xs font-medium">${m.role||'-'}</span></td>
                    <td class="p-3 font-mono" data-label="Joined">${m.joinedAt?new Date(m.joinedAt).toLocaleDateString('en-KE'):'-'}</td>
                    <td class="p-3" data-label="Status"><span class="status-badge bg-amber-100 text-amber-800">AWAITING APPROVAL</span></td>
                    <td class="p-3" data-label="Action">
                        <div class="row-actions">
                            <button onclick="openApproveModal('${m.id}')" class="bg-primary text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:opacity-90 flex items-center gap-1"><span class="material-symbols-outlined" style="font-size:14px">verified_user</span> Approve</button>
                            <button onclick="confirmDelete('members','${m.id}','join request')" class="text-red-500 hover:text-red-700 p-1.5 rounded hover:bg-red-50 transition-colors"><span class="material-symbols-outlined" style="font-size:17px">close</span></button>
                        </div>
                    </td>
                </tr>`);
            } else {
                renderApprovedRow(eb, m, 'employees');
            }
        });
    }

    const pendingCount = pending.length + employees.filter(m=>(m.status||'pending')==='pending').length;
    [document.getElementById('members-pending-badge'), document.getElementById('members-pending-badge-mobile')].forEach(b=>{
        if(!b) return;
        b.textContent = pendingCount;
        b.classList.toggle('hidden', pendingCount===0);
    });
}

// Shared row renderer for any approved person (customer or employee) with
// enable/disable, edit, and delete actions. Login for everyone is their own
// email + password from signup — there's no separate username/credential
// system to display here.
function renderApprovedRow(tbody, m, context) {
    const disabled = m.disabled===true;
    const joined = m.joinedAt ? new Date(m.joinedAt).toLocaleDateString('en-KE') : '-';
    tbody.insertAdjacentHTML('beforeend',`<tr class="border-b hover:bg-gray-50/50 text-xs ${disabled?'bg-red-50/40':''}">
        <td class="p-3" data-label="Member"><div class="flex items-center gap-1.5 font-bold text-primary text-sm">${m.fullName||'-'}<span class="verified-badge" title="Verified member"><span class="material-symbols-outlined">check</span></span></div></td>
        <td class="p-3" data-label="Contact"><div>${m.email||'-'}</div><div class="text-muted font-mono">${m.phone||'-'}</div></td>
        <td class="p-3" data-label="Role"><span class="bg-[#edefe7] px-2 py-1 rounded-lg text-xs font-medium">${m.role||'-'}</span></td>
        <td class="p-3 font-mono" data-label="Joined">${joined}</td>
        <td class="p-3" data-label="Status">${disabled?'<span class="status-badge bg-red-100 text-red-700">DISABLED</span>':'<span class="status-badge bg-green-100 text-green-800">ACTIVE</span>'}</td>
        <td class="p-3" data-label="Action">
            <div class="row-actions">
                <button onclick="openEditMemberModal('${m.id}')" class="text-primary hover:opacity-70 p-1 rounded hover:bg-gray-100 transition-colors" title="Edit details"><span class="material-symbols-outlined" style="font-size:17px">edit</span></button>
                <button onclick="toggleMemberActive('${m.id}',${disabled})" class="text-xs px-2 py-1 rounded-lg font-bold ${disabled?'bg-green-100 text-green-800 hover:bg-green-200':'bg-amber-100 text-amber-800 hover:bg-amber-200'} transition-colors">${disabled?'Enable':'Disable'}</button>
                <button onclick="confirmDelete('members','${m.id}','account')" class="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors" title="Delete"><span class="material-symbols-outlined" style="font-size:17px">delete</span></button>
            </div>
        </td>
    </tr>`);
}

// ── Create Worker Account (admin-only path — join.html is customer-only now) ──
// Firebase signs in as the NEW user the instant createUserWithEmailAndPassword
// runs. To avoid kicking the admin out of their own session, we spin up a
// second, throwaway Firebase app instance just for this one call, then tear
// it down immediately — the admin's real session in the primary app is never touched.
function openCreateWorkerModal() {
    document.getElementById('new-worker-name').value='';
    document.getElementById('new-worker-phone').value='';
    document.getElementById('new-worker-email').value='';
    document.getElementById('new-worker-password').value='';
    document.getElementById('worker-pw-fill').style.width='0%';
    document.getElementById('create-worker-error').classList.add('hidden');
    document.getElementById('create-worker-modal').classList.remove('hidden');
}
function closeCreateWorkerModal(){ document.getElementById('create-worker-modal').classList.add('hidden'); }
function isStrongWorkerPassword(v){ return v.length>=8 && /[A-Z]/.test(v) && /[0-9]/.test(v) && /[^A-Za-z0-9]/.test(v); }
function updateWorkerPasswordStrength(){
    const v=document.getElementById('new-worker-password').value;
    let score=0; if(v.length>=8)score++; if(/[A-Z]/.test(v))score++; if(/[0-9]/.test(v))score++; if(/[^A-Za-z0-9]/.test(v))score++;
    const pct=[0,25,50,75,100][score]; const colors=['#e2e3db','#dc2626','#f59e0b','#f59e0b','#16a34a'];
    const fill=document.getElementById('worker-pw-fill'); fill.style.width=pct+'%'; fill.style.background=colors[score];
}
function generateWorkerPassword(){
    const upper='ABCDEFGHJKLMNPQRSTUVWXYZ', lower='abcdefghjkmnpqrstuvwxyz', nums='23456789', syms='!@#$%&*';
    const all=upper+lower+nums+syms;
    let pw = upper[Math.floor(Math.random()*upper.length)] + nums[Math.floor(Math.random()*nums.length)] + syms[Math.floor(Math.random()*syms.length)];
    for(let i=0;i<7;i++) pw += all[Math.floor(Math.random()*all.length)];
    pw = pw.split('').sort(()=>Math.random()-0.5).join('');
    document.getElementById('new-worker-password').value = pw;
    updateWorkerPasswordStrength();
}

async function submitCreateWorker() {
    const name=document.getElementById('new-worker-name').value.trim();
    const phone=document.getElementById('new-worker-phone').value.trim();
    const role=document.getElementById('new-worker-role').value;
    const email=document.getElementById('new-worker-email').value.trim().toLowerCase();
    const password=document.getElementById('new-worker-password').value;
    const errBox=document.getElementById('create-worker-error');
    errBox.classList.add('hidden');

    if(name.length<3){ errBox.textContent='Enter their full name.'; errBox.classList.remove('hidden'); return; }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){ errBox.textContent='Enter a valid email address.'; errBox.classList.remove('hidden'); return; }
    if(!isStrongWorkerPassword(password)){ errBox.textContent='Password must be 8+ characters with an uppercase letter, a number, and a symbol.'; errBox.classList.remove('hidden'); return; }
    if(!firebaseReady){ errBox.textContent='Firebase not connected.'; errBox.classList.remove('hidden'); return; }

    const btn=document.getElementById('create-worker-btn');
    btn.disabled=true; btn.innerHTML='<span class="material-symbols-outlined animate-spin" style="font-size:16px">progress_activity</span> Creating…';

    const secondaryApp = firebase.initializeApp(firebaseConfig, 'WorkerCreation-'+Date.now());
    try {
        const secondaryAuth = secondaryApp.auth();
        const cred = await secondaryAuth.createUserWithEmailAndPassword(email, password);
        const uid = cred.user.uid;
        await db.collection('members').doc(uid).set({
            fullName:name, phone, email, role,
            status:'approved', disabled:false,
            joinedAt:new Date().toISOString(), source:'admin-created'
        });
        await secondaryAuth.signOut();
        closeCreateWorkerModal();
        document.getElementById('wc-name').textContent=name;
        document.getElementById('wc-email').textContent=email;
        document.getElementById('wc-password').textContent=password;
        document.getElementById('worker-created-modal').classList.remove('hidden');
        showToast('Worker account created','success');
    } catch(e) {
        let msg = e.message || 'Something went wrong.';
        if(e.code==='auth/email-already-in-use') msg='That email already has an account.';
        if(e.code==='auth/weak-password') msg='Password is too weak.';
        errBox.textContent=msg; errBox.classList.remove('hidden');
    } finally {
        try { await secondaryApp.delete(); } catch(_){}
        btn.disabled=false; btn.innerHTML='<span class="material-symbols-outlined" style="font-size:16px">person_add</span> Create Account';
    }
}
function closeWorkerCreatedModal(){ document.getElementById('worker-created-modal').classList.add('hidden'); }
function copyWorkerCredentials(){
    const e=document.getElementById('wc-email').textContent, p=document.getElementById('wc-password').textContent;
    const text=`Kapkabai Farm — Workforce Portal Login\nGo to: production.html\nEmail: ${e}\nPassword: ${p}`;
    navigator.clipboard.writeText(text).then(()=>showToast('Credentials copied','success')).catch(()=>showToast('Could not copy — copy manually','error'));
}

async function toggleMemberActive(memberId, currentlyDisabled) {
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    try {
        await db.collection('members').doc(memberId).update({ disabled: !currentlyDisabled });
        showToast(currentlyDisabled?'Account re-enabled':'Account disabled — this person can no longer sign in','success');
    } catch(e){ showToast('Update failed: '+e.message,'error'); }
}

let editingMemberId=null;
function openEditMemberModal(memberId) {
    const m=membersData.find(x=>x.id===memberId); if(!m) return;
    editingMemberId=memberId;
    document.getElementById('edit-member-name').value=m.fullName||'';
    document.getElementById('edit-member-phone').value=m.phone||'';
    document.getElementById('edit-member-email').value=m.email||'';
    document.getElementById('edit-member-role').value=m.role||'Customer';
    document.getElementById('edit-member-modal').classList.remove('hidden');
}
function closeEditMemberModal(){ document.getElementById('edit-member-modal').classList.add('hidden'); editingMemberId=null; }
async function saveMemberEdit() {
    if(!editingMemberId) return;
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    const fullName=document.getElementById('edit-member-name').value.trim();
    if(!fullName){ showToast('Name is required','error'); return; }
    try {
        await db.collection('members').doc(editingMemberId).update({
            fullName, phone:document.getElementById('edit-member-phone').value.trim(),
            email:document.getElementById('edit-member-email').value.trim(),
            role:document.getElementById('edit-member-role').value
        });
        closeEditMemberModal();
        showToast('Member details updated','success');
    } catch(e){ showToast('Update failed: '+e.message,'error'); }
}

function openApproveModal(memberId) {
    const m=membersData.find(x=>x.id===memberId); if(!m) return;
    pendingApproveMemberId=memberId;
    document.getElementById('approve-member-name').textContent=m.fullName||'this member';
    document.getElementById('approve-modal').classList.remove('hidden');
}
function closeApproveModal(){ document.getElementById('approve-modal').classList.add('hidden'); pendingApproveMemberId=null; }

async function confirmApproveMember() {
    if(!pendingApproveMemberId) return;
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    const m=membersData.find(x=>x.id===pendingApproveMemberId); if(!m) return;
    try {
        await db.collection('members').doc(m.id).update({status:'approved', approvedAt:new Date().toISOString()});
        closeApproveModal();
        showToast(`${m.fullName||'Member'} approved — they can now sign in with their own account`,'success');
    } catch(e){ showToast('Approval failed: '+e.message,'error'); }
}

// ── Product Availability / Editing ──
async function toggleProductAvailability(productId, currentlyAvailable) {
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    try {
        await db.collection('products').doc(productId).update({available: !currentlyAvailable});
        showToast(!currentlyAvailable?'Marked as available':'Marked as sold out','success');
    } catch(e){ showToast('Update failed: '+e.message,'error'); }
}
function openEditProductModal(productId, price, available) {
    editingProductId=productId; editingProductAvailable=available;
    document.getElementById('edit-prod-price').value=price;
    const prod = productsData.find(p=>p.id===productId);
    document.getElementById('edit-prod-stock').value = prod && prod.stockQuantity!=null ? prod.stockQuantity : '';
    document.getElementById('edit-prod-threshold').value = prod && prod.lowStockThreshold!=null ? prod.lowStockThreshold : '';
    updateEditAvailabilityUI();
    document.getElementById('edit-product-modal').classList.remove('hidden');
}
function closeEditProductModal(){ document.getElementById('edit-product-modal').classList.add('hidden'); editingProductId=null; }
function toggleEditAvailability(){ editingProductAvailable=!editingProductAvailable; updateEditAvailabilityUI(); }
function updateEditAvailabilityUI(){
    const t=document.getElementById('edit-prod-avail-toggle'), l=document.getElementById('edit-prod-avail-label');
    t.className='avail-toggle '+(editingProductAvailable?'on':'off');
    l.textContent=editingProductAvailable?'Available on storefront':'Sold out / hidden';
    l.className='text-sm font-bold '+(editingProductAvailable?'text-emerald-700':'text-red-600');
}
async function saveProductEdit() {
    if(!editingProductId) return;
    const price=parseFloat(document.getElementById('edit-prod-price').value)||0;
    if(price<=0){ showToast('Please enter a valid price','error'); return; }
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    const stockVal=document.getElementById('edit-prod-stock').value;
    const threshVal=document.getElementById('edit-prod-threshold').value;
    const update={price, available:editingProductAvailable};
    if(stockVal!=='') update.stockQuantity=parseFloat(stockVal)||0;
    if(threshVal!=='') update.lowStockThreshold=parseFloat(threshVal)||0;
    try {
        await db.collection('products').doc(editingProductId).update(update);
        closeEditProductModal();
        showToast('Product updated','success');
    } catch(e){ showToast('Update failed: '+e.message,'error'); }
}

// ── Invoice ──
async function generateInvoice(orderId) {
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    const doc=await db.collection('orders').doc(orderId).get();
    if(!doc.exists) return;
    const o=doc.data();
    const inv=o.invoiceNumber || ('KAP-'+Date.now().toString().slice(-6));
    const date=new Date().toLocaleDateString('en-KE');
    let rows=''; let sub=0;
    (o.items||[]).forEach(item=>{ const t=(item.price||0)*(item.quantity||1); sub+=t; rows+=`<tr><td class="py-2 border-b border-gray-100">${item.name}</td><td class="py-2 border-b border-gray-100 text-right">${item.quantity}</td><td class="py-2 border-b border-gray-100 text-right">KES ${(item.price||0).toFixed(2)}</td><td class="py-2 border-b border-gray-100 text-right font-bold">KES ${t.toFixed(2)}</td></tr>`; });
    const vat=sub*0.16; const total=sub+vat;
    document.getElementById('invoice-content').innerHTML=`<div class="space-y-4"><div class="flex justify-between items-start border-b-2 border-[#012d1d] pb-4"><div><div class="text-xl font-bold text-[#012d1d] uppercase">Kapkabai Farm</div><div class="text-xs text-gray-500">Horticulture & Dairy Specialists</div><div class="text-xs text-gray-500">P.O Box 12-30100, Eldoret, Kenya</div></div><div class="text-right"><div class="text-base font-bold">TAX INVOICE</div><div class="text-xs">Invoice #: ${inv}</div><div class="text-xs">Date: ${date}</div></div></div><div class="text-xs"><span class="font-bold text-gray-500 uppercase block mb-1">Billed To:</span><div class="font-bold text-sm">${orderCustomerName(o)}</div><div class="text-gray-500">${o.deliveryAddress||o.shippingAddress||'Direct Storefront Order'}</div><div class="text-gray-500">${o.buyerPhone||''}${o.buyerPhone&&o.buyerEmail?' · ':''}${o.buyerEmail||''}</div></div><table class="w-full text-left text-xs mt-2"><thead><tr class="border-b bg-gray-50 font-bold text-gray-700"><th class="py-2">Description</th><th class="py-2 text-right">Qty</th><th class="py-2 text-right">Unit Price</th><th class="py-2 text-right">Total</th></tr></thead><tbody>${rows}</tbody></table><div class="border-t pt-4 text-xs space-y-1.5 w-56 ml-auto"><div class="flex justify-between"><span>Subtotal:</span><span>KES ${sub.toFixed(2)}</span></div><div class="flex justify-between"><span>VAT (16%):</span><span>KES ${vat.toFixed(2)}</span></div><div class="flex justify-between font-bold text-sm border-t-2 border-[#012d1d] pt-1 text-[#012d1d]"><span>Amount Due:</span><span>KES ${total.toFixed(2)}</span></div></div><div class="text-[10px] text-center text-gray-400 border-t pt-3">Thank you for partnering with Kapkabai Farm. Payment: COD / M-Pesa.</div></div>`;
    document.getElementById('invoice-modal').classList.remove('hidden');
}
function closeInvoiceModal(){ document.getElementById('invoice-modal').classList.add('hidden'); }
function printInvoice(){
    const c=document.getElementById('invoice-content').innerHTML;
    const w=window.open('','_blank');
    w.document.write(`<html><head><title>Kapkabai Invoice</title><style>body{font-family:'Courier New',monospace;padding:40px;max-width:800px;margin:0 auto}table{width:100%;border-collapse:collapse}th,td{padding:6px 4px}.text-right{text-align:right}.font-bold{font-weight:bold}.border-b{border-bottom:1px solid #e5e7eb}</style></head><body>${c}</body></html>`);
    w.document.close(); w.print();
}

// ── Enterprises ──
function loadEnterprises() {
    db.collection('enterprises').onSnapshot(snap=>{
        enterprises=[];
        snap.forEach(doc=>enterprises.push({id:doc.id,...doc.data()}));
        populateEnterpriseLayouts();
    }, e=>{
        console.warn('Enterprise sync error:', e.message);
        showToast('Could not load enterprises: '+e.message,'error');
    });
}

// ── Real P&L aggregation ──
// Total cost per enterprise = structured input costs (cost_entries: seeds,
// fertiliser, fuel, water, other) + labour cost (labour_logs, cost computed
// at entry time from hours × rate). Falls back to any legacy static
// ent.costs object only for enterprises created before this feature existed
// and that have no cost_entries recorded yet, so old data isn't zeroed out.
function getEnterpriseCostBreakdown(entId) {
    const breakdown = { Seeds:0, Fertiliser:0, Labour:0, Fuel:0, Water:0, Other:0 };
    let any = false;
    costEntries.forEach(c=>{
        if(c.enterpriseId!==entId) return;
        const cat = COST_CATEGORIES.includes(c.category) ? c.category : 'Other';
        breakdown[cat] += (c.amount||0); any = true;
    });
    labourData.forEach(l=>{
        if(l.enterpriseId!==entId) return;
        breakdown.Labour += (l.cost!=null ? l.cost : (l.hoursRendered||0)*(labourRates[l.skillLevel]||labourRates.general)); any = true;
    });
    const total = Object.values(breakdown).reduce((a,b)=>a+b,0);
    return { breakdown, total, hasStructuredData: any };
}
function getEnterpriseLegacyCostTotal(ent) {
    return Object.values(ent.costs||{}).reduce((a,b)=>a+b,0);
}
function getEnterpriseYield(entId) {
    let qty=0, unit='';
    productionData.forEach(p=>{
        if(p.enterpriseId!==entId) return;
        if(typeof p.quantityValue==='number'){ qty+=p.quantityValue; if(!unit) unit=p.unit||''; }
    });
    return { qty, unit };
}
function getEnterpriseOrderRevenue(entId) {
    let rev=0;
    ordersData.forEach(o=>{
        if(o.paymentStatus!=='Paid') return;
        (o.items||[]).forEach(item=>{
            const prod = productsData.find(p=>p.id===item.id);
            if(prod && prod.enterpriseId===entId) rev += (item.price||0)*(item.quantity||0);
        });
    });
    return rev;
}
// Full computed P&L snapshot for one enterprise: real yields, real costs,
// real order revenue, plus any manually-entered offline/cash sales revenue,
// combined into one profit/loss figure — this is what ties costs + yields +
// sales together as one number instead of three disconnected ones.
function getEnterpriseFinancials(ent) {
    const cb = getEnterpriseCostBreakdown(ent.id);
    const totalCost = cb.hasStructuredData ? cb.total : getEnterpriseLegacyCostTotal(ent);
    const orderRevenue = getEnterpriseOrderRevenue(ent.id);
    const manualRevenue = (ent.manualRevenue!=null ? ent.manualRevenue : (ent.revenue||0));
    const totalRevenue = orderRevenue + manualRevenue;
    const yieldInfo = getEnterpriseYield(ent.id);
    const unitCost = yieldInfo.qty>0 ? (totalCost/yieldInfo.qty) : null;
    const marginPct = ent.marginPct!=null ? ent.marginPct : 20;
    const suggestedPrice = unitCost!=null ? unitCost*(1+marginPct/100) : null;
    const profit = totalRevenue - totalCost;
    return { costBreakdown: cb.breakdown, totalCost, orderRevenue, manualRevenue, totalRevenue, yieldInfo, unitCost, marginPct, suggestedPrice, profit };
}

function populateEnterpriseLayouts() {
    const lc=document.getElementById('enterprise-list');
    const sc=document.getElementById('enterprise-snapshot');
    const ps=document.getElementById('be-enterprise');
    lc.innerHTML=''; sc.innerHTML=''; ps.innerHTML='<option value="">Select enterprise...</option>';
    if(enterprises.length===0){
        lc.innerHTML='<div class="text-xs text-muted py-4 text-center">No enterprises yet.<br>Use "Define New Enterprise" below to add your first one.</div>';
        sc.innerHTML='<div class="md:col-span-3 text-center py-10 text-muted flex flex-col items-center gap-2"><span class="material-symbols-outlined text-gray-300" style="font-size:36px">storefront</span>No enterprises defined yet — add one to start tracking P&amp;L.</div>';
        const mr=document.getElementById('metric-revenue'); if(mr) mr.textContent='0';
        const pm=document.getElementById('profit-margin'); if(pm) pm.innerHTML='<span class="material-symbols-outlined" style="font-size:14px">payments</span> No enterprises defined yet';
        return;
    }
    let totalRevenue=0, totalProfit=0;
    enterprises.forEach((ent,i)=>{
        const fin = getEnterpriseFinancials(ent);
        const profit = fin.profit;
        const margin = fin.totalRevenue>0?((profit/fin.totalRevenue)*100).toFixed(1):0;
        const pc=profit>=0?'text-emerald-700':'text-red-700';
        const badge=profit>=0?`<span class="status-badge bg-emerald-100 text-emerald-800">PROFIT</span>`:`<span class="status-badge bg-red-100 text-red-700">LOSS</span>`;
        totalRevenue+=fin.totalRevenue; totalProfit+=profit;
        lc.insertAdjacentHTML('beforeend',`<div onclick="selectEnterprise(${i})" class="ent-item ${i===0?'selected':''}"><div><span class="font-bold text-sm block">${ent.name}</span><span class="text-[10px] text-muted tracking-wider uppercase">${ent.category}</span></div><div class="font-mono text-xs font-bold ${pc}">${margin}%</div></div>`);
        const o=document.createElement('option'); o.value=ent.id; o.textContent=ent.name; ps.appendChild(o);
        sc.insertAdjacentHTML('beforeend',`<div class="bg-surface rounded-xl p-4 border border-[#e2e3db] hover:border-primary/30 transition-colors relative group"><button onclick="deleteEnterprise('${ent.id}','${(ent.name||'').replace(/'/g,"\\'")}')" class="absolute top-3 right-3 text-muted hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity" title="Delete enterprise"><span class="material-symbols-outlined" style="font-size:17px">delete</span></button><div class="flex items-center justify-between pr-6"><div class="font-bold text-primary text-sm">${ent.name}</div>${badge}</div><div class="text-xs text-muted uppercase font-bold mt-0.5">${ent.category}</div><div class="text-xl font-bold font-mono mt-2 ${pc}">KES ${profit.toLocaleString()}</div><div class="text-xs text-[#4b5049] mt-1">Rev: KES ${fin.totalRevenue.toLocaleString()} · Costs: KES ${fin.totalCost.toLocaleString()}</div></div>`);
    });
    // Keep the top "Total Revenue" KPI in sync with the exact same enterprise
    // records that drive the P&L snapshot cards below it, instead of a separate
    // (and previously inconsistent) number.
    const mr=document.getElementById('metric-revenue'); if(mr) mr.textContent=totalRevenue.toLocaleString();
    const pm=document.getElementById('profit-margin');
    if(pm) pm.innerHTML=`<span class="material-symbols-outlined" style="font-size:14px">payments</span> Net ${totalProfit>=0?'profit':'loss'}: KES ${Math.abs(totalProfit).toLocaleString()} across ${enterprises.length} enterprise${enterprises.length!==1?'s':''}`;
    populateProductEnterpriseOptions();
    if(enterprises.length>0){ selectEnterprise(0); setTimeout(()=>renderDashboardCharts(),200); }
}

// ── Utility: merge duplicate/legacy enterprise entities ──
// Some farms accumulate near-duplicate rows (e.g. "Milk" and "Dairy" both
// tracking dairy income separately, causing double-counted or confusing totals).
// This finds any enterprises whose names match a known alias group and merges
// their revenue/costs into a single canonical enterprise document.
const ENTERPRISE_ALIAS_GROUPS = [
    { canonical:'Dairy Enterprise', category:'DAIRY', aliases:['milk','dairy','milk retail','milk retail sales','dairy production'] }
];
async function deleteEnterprise(id, name) {
    if(!confirm(`Delete "${name}"? This removes it from your P&L permanently — this can't be undone.`)) return;
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    try { await db.collection('enterprises').doc(id).delete(); showToast('Enterprise deleted','success'); }
    catch(e){ showToast('Failed: '+e.message,'error'); }
}

async function mergeDuplicateEnterprises() {
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    let mergedAny=false;
    for(const group of ENTERPRISE_ALIAS_GROUPS) {
        const matches=enterprises.filter(e=>group.aliases.includes((e.name||'').toLowerCase().trim()));
        if(matches.length<2) continue;
        const merged={ name:group.canonical, category:group.category, manualRevenue:0, marginPct:20 };
        matches.forEach(m=>{ merged.manualRevenue += (m.manualRevenue!=null?m.manualRevenue:(m.revenue||0)); });
        try {
            const newRef = await db.collection('enterprises').add(merged);
            const matchIds = matches.map(m=>m.id);
            // Re-point every linked record to the new merged enterprise so cost
            // history, yields, and product stock attribution aren't lost.
            for(const col of ['cost_entries','labour_logs','production_logs','products']){
                const snap = await db.collection(col).where('enterpriseId','in',matchIds.slice(0,10)).get();
                const batch = db.batch();
                snap.forEach(doc=>batch.update(doc.ref,{enterpriseId:newRef.id}));
                if(!snap.empty) await batch.commit();
            }
            for(const m of matches) await db.collection('enterprises').doc(m.id).delete();
            mergedAny=true;
        } catch(e){ showToast('Merge failed: '+e.message,'error'); return; }
    }
    if(mergedAny){ showToast('Duplicate enterprises merged — linked costs, yields and products moved across','success'); loadEnterprises(); }
    else { showToast('No duplicate enterprises found (looked for Milk/Dairy overlap)'); }
}

function selectEnterprise(idx) {
    document.querySelectorAll('.ent-item').forEach((el,i)=>el.classList.toggle('selected',i===idx));
    const ent=enterprises[idx]; if(!ent) return;
    currentSelectedEnterpriseId = ent.id;
    const fin = getEnterpriseFinancials(ent);
    const profit = fin.profit;
    const margin = fin.totalRevenue>0?((profit/fin.totalRevenue)*100).toFixed(1):0;
    const ok=profit>=0;
    document.getElementById('pl-enterprise-name').textContent=ent.name+' Enterprise';
    document.getElementById('pl-revenue').textContent='KES '+fin.totalRevenue.toLocaleString();
    document.getElementById('pl-revenue-split').textContent=`Storefront: KES ${fin.orderRevenue.toLocaleString()} · Manual: KES ${fin.manualRevenue.toLocaleString()}`;
    document.getElementById('pl-costs').textContent='KES '+fin.totalCost.toLocaleString();
    document.getElementById('pl-net').textContent=(ok?'+':'')+'KES '+profit.toLocaleString();
    document.getElementById('pl-net').className='text-xl font-bold font-mono '+(ok?'text-emerald-700':'text-red-700');
    document.getElementById('pl-margin').textContent=margin+'%';
    document.getElementById('pl-margin').className='text-3xl font-bold font-mono '+(ok?'text-emerald-700':'text-red-700');
    document.getElementById('cost-seeds').textContent='KES '+(fin.costBreakdown.Seeds||0).toLocaleString();
    document.getElementById('cost-fertilizer').textContent='KES '+(fin.costBreakdown.Fertiliser||0).toLocaleString();
    document.getElementById('cost-labour').textContent='KES '+(fin.costBreakdown.Labour||0).toLocaleString();
    document.getElementById('cost-fuel').textContent='KES '+(fin.costBreakdown.Fuel||0).toLocaleString();
    document.getElementById('cost-water').textContent='KES '+(fin.costBreakdown.Water||0).toLocaleString();
    document.getElementById('cost-other').textContent='KES '+(fin.costBreakdown.Other||0).toLocaleString();
    document.getElementById('cost-total').textContent='KES '+fin.totalCost.toLocaleString();
    const pct=fin.totalRevenue>0?Math.min(Math.max(((profit/fin.totalRevenue)+0.5)*100,2),98):50;
    const bar=document.getElementById('pl-progress');
    bar.style.width=pct+'%';
    bar.className='h-3 rounded-full transition-all duration-700 '+(ok?'bg-emerald-500':'bg-red-500');

    // Unit cost & pricing guidance
    document.getElementById('pl-margin-input').value = fin.marginPct;
    document.getElementById('pl-yield').textContent = fin.yieldInfo.qty>0 ? `${fin.yieldInfo.qty.toLocaleString()} ${fin.yieldInfo.unit||''}`.trim() : 'No production logged yet';
    document.getElementById('pl-unit-cost').textContent = fin.unitCost!=null ? `KES ${fin.unitCost.toFixed(2)}${fin.yieldInfo.unit?'/'+fin.yieldInfo.unit:''}` : '—';
    document.getElementById('pl-suggested-price').textContent = fin.suggestedPrice!=null ? `KES ${fin.suggestedPrice.toFixed(2)}${fin.yieldInfo.unit?'/'+fin.yieldInfo.unit:''}` : '—';

    // Pricing risk: flag any linked product priced below the computed break-even unit cost
    const riskBox = document.getElementById('pl-pricing-risk');
    if(fin.unitCost!=null){
        const linkedLow = productsData.filter(p=>p.enterpriseId===ent.id && (p.price||0) < fin.unitCost);
        if(linkedLow.length>0){
            riskBox.classList.remove('hidden');
            document.getElementById('pl-pricing-risk-text').textContent = `${linkedLow.map(p=>p.name).join(', ')} ${linkedLow.length>1?'are':'is'} listed below the KES ${fin.unitCost.toFixed(2)} break-even cost — you may be selling at a loss.`;
        } else { riskBox.classList.add('hidden'); }
    } else { riskBox.classList.add('hidden'); }

    renderCostEntriesList();
    setTimeout(()=>renderSingleEnterpriseBreakdown(ent),50);
}
function updateEnterpriseMargin() {
    const ent = enterprises.find(e=>e.id===currentSelectedEnterpriseId); if(!ent||!firebaseReady) return;
    const pct = parseFloat(document.getElementById('pl-margin-input').value)||0;
    db.collection('enterprises').doc(ent.id).update({marginPct:pct}).catch(e=>showToast('Failed: '+e.message,'error'));
}
let currentSelectedEnterpriseId = null;

// ── Cost Entries (structured per-enterprise input costs) ──
function openCostEntryModal() {
    if(!currentSelectedEnterpriseId){ showToast('Select an enterprise first','error'); return; }
    const ent = enterprises.find(e=>e.id===currentSelectedEnterpriseId);
    document.getElementById('cost-entry-enterprise-name').textContent = ent?ent.name:'';
    document.getElementById('cost-entry-amount').value='';
    document.getElementById('cost-entry-notes').value='';
    document.getElementById('cost-entry-date').value=new Date().toISOString().split('T')[0];
    document.getElementById('cost-entry-modal').classList.remove('hidden');
}
function closeCostEntryModal(){ document.getElementById('cost-entry-modal').classList.add('hidden'); }
async function submitCostEntry() {
    if(!currentSelectedEnterpriseId){ showToast('Select an enterprise first','error'); return; }
    const category = document.getElementById('cost-entry-category').value;
    const amount = parseFloat(document.getElementById('cost-entry-amount').value)||0;
    const date = document.getElementById('cost-entry-date').value || new Date().toISOString().split('T')[0];
    const notes = document.getElementById('cost-entry-notes').value.trim();
    if(amount<=0){ showToast('Enter a valid amount','error'); return; }
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    try {
        await db.collection('cost_entries').add({ enterpriseId: currentSelectedEnterpriseId, category, amount, date, notes, createdAt: new Date().toISOString() });
        closeCostEntryModal();
        showToast('Cost entry logged','success');
    } catch(e){ showToast('Failed: '+e.message,'error'); }
}
function renderCostEntriesList() {
    const list = document.getElementById('cost-entries-list'); if(!list) return;
    list.innerHTML='';
    if(!currentSelectedEnterpriseId) return;
    const mine = costEntries.filter(c=>c.enterpriseId===currentSelectedEnterpriseId).sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,8);
    mine.forEach(c=>{
        list.insertAdjacentHTML('beforeend',`<div class="flex justify-between items-center text-[11px] px-2 py-1.5 hover:bg-gray-50 rounded-lg"><span class="text-muted">${c.date||''} · ${c.category}</span><span class="flex items-center gap-2"><span class="font-mono font-bold">KES ${(c.amount||0).toLocaleString()}</span><button onclick="confirmDelete('cost_entries','${c.id}','cost entry')" class="text-red-400 hover:text-red-600"><span class="material-symbols-outlined" style="font-size:13px">close</span></button></span></div>`);
    });
}

// ── Charts ──
function renderSingleEnterpriseBreakdown(ent) {
    const ctx=document.getElementById('enterpriseChart'); if(!ctx) return;
    if(enterpriseChartInstance) enterpriseChartInstance.destroy();
    const fin = getEnterpriseFinancials(ent);
    const net=Math.max(fin.profit,0);
    enterpriseChartInstance=new Chart(ctx,{type:'doughnut',data:{labels:['Seeds','Fertiliser','Labour','Fuel','Water','Other','Net Profit'],datasets:[{data:[fin.costBreakdown.Seeds,fin.costBreakdown.Fertiliser,fin.costBreakdown.Labour,fin.costBreakdown.Fuel,fin.costBreakdown.Water,fin.costBreakdown.Other,net],backgroundColor:['#3b82f6','#8b5cf6','#f59e0b','#ef4444','#0ea5e9','#9ca3af','#10b981'],borderWidth:0,hoverOffset:6}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'right',labels:{font:{size:10,family:'JetBrains Mono'},padding:10}}},cutout:'65%'}});
}

function renderDashboardCharts() {
    if(enterprises.length===0) return;
    const fins = enterprises.map(e=>getEnterpriseFinancials(e));
    const cc=document.getElementById('costChart');
    if(cc){ if(costChartInstance) costChartInstance.destroy();
        costChartInstance=new Chart(cc,{type:'bar',data:{labels:enterprises.map(e=>e.name),datasets:[{label:'Seeds',data:fins.map(f=>f.costBreakdown.Seeds),backgroundColor:'#3b82f6',borderRadius:4},{label:'Fertiliser',data:fins.map(f=>f.costBreakdown.Fertiliser),backgroundColor:'#8b5cf6',borderRadius:4},{label:'Labour',data:fins.map(f=>f.costBreakdown.Labour),backgroundColor:'#f59e0b',borderRadius:4},{label:'Fuel',data:fins.map(f=>f.costBreakdown.Fuel),backgroundColor:'#ef4444',borderRadius:4},{label:'Water',data:fins.map(f=>f.costBreakdown.Water),backgroundColor:'#0ea5e9',borderRadius:4},{label:'Other',data:fins.map(f=>f.costBreakdown.Other),backgroundColor:'#9ca3af',borderRadius:4}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{font:{size:10},padding:8}}},scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,ticks:{callback:v=>'KES '+(v/1000).toFixed(0)+'k',font:{size:10}}}}}});
    }
    const tc=document.getElementById('trendChart');
    if(tc){ if(trendChartInstance) trendChartInstance.destroy();
        trendChartInstance=new Chart(tc,{type:'bar',data:{labels:enterprises.map(e=>e.name),datasets:[{label:'Revenue',data:fins.map(f=>f.totalRevenue),backgroundColor:'#10b981',borderRadius:6},{label:'Total Costs',data:fins.map(f=>f.totalCost),backgroundColor:'#ef4444',borderRadius:6}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{font:{size:10},padding:8}}},scales:{x:{grid:{display:false}},y:{ticks:{callback:v=>'KES '+(v/1000).toFixed(0)+'k',font:{size:10}}}}}}); 
    }
}

// ── Break-Even ──
function loadEnterpriseCosts() {
    const id=document.getElementById('be-enterprise').value;
    const ent=enterprises.find(e=>e.id===id);
    if(!ent){ document.getElementById('be-auto-cost').textContent='KES 0'; return; }
    const fin=getEnterpriseFinancials(ent);
    document.getElementById('be-auto-cost').textContent='KES '+fin.totalCost.toLocaleString();
    // Pre-fill yield/unit from real recorded production so the operator isn't
    // forced to re-type a number that's already logged elsewhere in the system.
    if(fin.yieldInfo.qty>0){
        document.getElementById('be-yield').value=fin.yieldInfo.qty;
        const unitSel=document.getElementById('be-unit');
        if(unitSel && [...unitSel.options].some(o=>o.value===fin.yieldInfo.unit)) unitSel.value=fin.yieldInfo.unit;
    }
}
function calculateBreakEven() {
    const id=document.getElementById('be-enterprise').value;
    const qty=parseFloat(document.getElementById('be-yield').value)||0;
    const unit=document.getElementById('be-unit').value;
    const markup=parseFloat(document.getElementById('be-markup').value)||25;
    if(!id){ showToast('Please select an enterprise','error'); return; }
    if(qty<=0){ showToast('Please enter a valid yield amount','error'); return; }
    const ent=enterprises.find(e=>e.id===id); if(!ent) return;
    const fin=getEnterpriseFinancials(ent);
    const tc=fin.totalCost;
    const be=tc/qty; const rec=be*(1+markup/100);
    document.getElementById('be-break-even').textContent='KES '+be.toFixed(2);
    document.getElementById('be-recommended').textContent='KES '+rec.toFixed(2);
    document.getElementById('be-unit-display').textContent=unit;
    document.getElementById('be-markup-display').textContent=markup;
    document.getElementById('be-result').classList.remove('hidden');
    const h=document.getElementById('pricing-history');
    if(h.querySelector('.text-center')) h.innerHTML='';
    h.insertAdjacentHTML('afterbegin',`<div class="price-hist-item"><div><div class="font-bold text-sm">${ent.name}</div><div class="text-xs text-muted">${qty} ${unit} · ${new Date().toLocaleDateString('en-KE')}</div></div><div class="text-right"><div class="font-mono font-bold text-primary">KES ${rec.toFixed(2)}</div><div class="text-[10px] text-muted">B/E: KES ${be.toFixed(2)}</div></div></div>`);
    showToast('Break-even calculated','success');
}

// ── E-commerce ──
async function deployStorefrontProduct() {
    const name=document.getElementById('prod-name').value.trim();
    const cat=document.getElementById('prod-category').value;
    const price=parseFloat(document.getElementById('prod-price').value)||0;
    const imgUrl=document.getElementById('prod-img-url').value.trim();
    const desc=document.getElementById('prod-description').value.trim();
    const enterpriseId=document.getElementById('prod-enterprise').value||null;
    const stockQuantity=parseFloat(document.getElementById('prod-stock').value)||0;
    const lowStockThreshold=parseFloat(document.getElementById('prod-threshold').value)||0;
    if(!name){ showToast('Produce name required','error'); return; }
    if(price<=0){ showToast('Please enter a valid price','error'); return; }
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    try {
        await db.collection('products').add({name,category:cat,price,imageUrl:imgUrl,description:desc,enterpriseId,stockQuantity,lowStockThreshold,soldCount:0,timestamp:new Date().toISOString(),status:'Active',available:true});
        document.getElementById('prod-name').value='';
        document.getElementById('prod-price').value='';
        document.getElementById('prod-img-url').value='';
        document.getElementById('prod-description').value='';
        document.getElementById('prod-stock').value='';
        document.getElementById('prod-threshold').value='';
        resetProductImageDropzone();
        showToast('Product published to storefront','success');
    } catch(e){ showToast('Failed: '+e.message,'error'); }
}
function populateProductEnterpriseOptions() {
    const sel=document.getElementById('prod-enterprise'); if(!sel) return;
    const current=sel.value;
    sel.innerHTML='<option value="">— None (not tracked in P&amp;L stock/yield) —</option>'+enterprises.map(e=>`<option value="${e.id}">${e.name}</option>`).join('');
    if(enterprises.some(e=>e.id===current)) sel.value=current;
}

// ── Product photo upload (drag & drop → Firebase Storage) ──
function togglePasteImageUrl() {
    document.getElementById('prod-img-url').classList.toggle('hidden');
    document.getElementById('prod-img-url').focus();
}
function resetProductImageDropzone() {
    document.getElementById('prod-image-file').value='';
    document.getElementById('prod-image-preview').classList.add('hidden');
    document.getElementById('prod-image-placeholder-icon').classList.remove('hidden');
    document.getElementById('prod-image-status').textContent='Drag & drop a photo here, or click to browse';
    document.getElementById('prod-img-url').classList.add('hidden');
}
async function handleProductImageFile(file) {
    if(!file) return;
    if(!file.type.startsWith('image/')){ showToast('Please choose an image file','error'); return; }
    if(file.size > 5*1024*1024){ showToast('Image must be under 5MB','error'); return; }
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    const statusEl=document.getElementById('prod-image-status');
    statusEl.textContent='Uploading…';
    try {
        const storage = firebase.storage();
        const path = `products/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;
        const ref = storage.ref(path);
        await ref.put(file);
        const url = await ref.getDownloadURL();
        document.getElementById('prod-img-url').value = url;
        const preview=document.getElementById('prod-image-preview');
        preview.src = url; preview.classList.remove('hidden');
        document.getElementById('prod-image-placeholder-icon').classList.add('hidden');
        statusEl.textContent='Photo uploaded ✓ — '+file.name;
        showToast('Photo uploaded','success');
    } catch(e) {
        console.error(e);
        statusEl.textContent='Upload failed — try again or paste a link instead';
        showToast('Upload failed: '+e.message,'error');
    }
}
(function setupProductDropzone(){
    document.addEventListener('DOMContentLoaded', ()=>{
        const zone=document.getElementById('prod-image-dropzone');
        if(!zone) return;
        ['dragenter','dragover'].forEach(evt=>zone.addEventListener(evt, e=>{ e.preventDefault(); e.stopPropagation(); zone.classList.add('border-primary'); }));
        ['dragleave','drop'].forEach(evt=>zone.addEventListener(evt, e=>{ e.preventDefault(); e.stopPropagation(); zone.classList.remove('border-primary'); }));
        zone.addEventListener('drop', e=>{
            const file = e.dataTransfer.files && e.dataTransfer.files[0];
            if(file) handleProductImageFile(file);
        });
    });
})();

// ── Delete ──
function confirmDelete(col, id, label) {
    pendingDeleteCollection=col; pendingDeleteId=id;
    document.getElementById('confirm-message').textContent=`Delete this ${label}? This cannot be undone.`;
    document.getElementById('confirm-modal').classList.remove('hidden');
}
function closeConfirmModal(){ document.getElementById('confirm-modal').classList.add('hidden'); pendingDeleteCollection=null; pendingDeleteId=null; }
async function confirmDeleteAction() {
    if(!pendingDeleteCollection||!pendingDeleteId) return;
    if(!firebaseReady){ showToast('Firebase not connected'); closeConfirmModal(); return; }
    try { await db.collection(pendingDeleteCollection).doc(pendingDeleteId).delete(); showToast('Record deleted','success'); }
    catch(e){ showToast('Delete failed: '+e.message,'error'); }
    closeConfirmModal();
}

// ── Dispatch ──
async function dispatchBuyerOrder(id) {
    if(!firebaseReady){ showToast('Firebase not connected'); return; }
    try { await db.collection('orders').doc(id).update({status:'Dispatched',dispatchedAt:new Date().toISOString()}); showToast('Order dispatched','success'); }
    catch(e){ showToast('Failed: '+e.message,'error'); }
}

// ── Enterprise Modal ──
function openEnterpriseModal(){ document.getElementById('enterprise-modal').classList.remove('hidden'); }
function closeEnterpriseModal(){ document.getElementById('enterprise-modal').classList.add('hidden'); }
async function submitNewEnterprise() {
    const name=document.getElementById('ent-name').value.trim();
    if(!name){ showToast('Enterprise name required','error'); return; }
    const cat=document.getElementById('ent-category').value;
    const rev=parseFloat(document.getElementById('ent-rev').value)||0;
    const obj={name,category:cat,manualRevenue:rev,marginPct:20};
    try { const r=await db.collection('enterprises').add(obj); enterprises.push({id:r.id,...obj}); closeEnterpriseModal(); populateEnterpriseLayouts(); showToast('Enterprise defined','success'); }
    catch(e){ showToast('Failed: '+e.message,'error'); }
}

// ── Labour Rates ──
function openRateModal(){ document.getElementById('rate-general').value=labourRates.general; document.getElementById('rate-skilled').value=labourRates.skilled; document.getElementById('rate-supervisor').value=labourRates.supervisor; document.getElementById('rate-modal').classList.remove('hidden'); }
function closeRateModal(){ document.getElementById('rate-modal').classList.add('hidden'); }
function saveLabourRates(){
    labourRates.general=parseFloat(document.getElementById('rate-general').value)||150;
    labourRates.skilled=parseFloat(document.getElementById('rate-skilled').value)||250;
    labourRates.supervisor=parseFloat(document.getElementById('rate-supervisor').value)||400;
    localStorage.setItem('kapkabaiLabourRates',JSON.stringify(labourRates));
    closeRateModal(); showToast('Labour rates saved','success');
    if(firebaseReady) db.collection('labour_logs').get().then(snap=>renderLabourTable(snap));
}

// ── Form Modal ──
function openFormModal(ctx) {
    targetModalContext=ctx;
    const modal=document.getElementById('generic-creation-modal');
    const inner=document.getElementById('modal-inner-content');
    modal.classList.remove('hidden');
    const handle='<div class="modal-handle md:hidden"></div>';
    if(ctx==='production'){
        const entOptions = enterprises.length ? enterprises.map(e=>`<option value="${e.id}">${e.name}</option>`).join('') : '<option value="">Define an enterprise first (P&amp;L tab)</option>';
        inner.innerHTML=handle+`<h3 class="text-lg font-bold text-primary mb-4">Record New Field Yield</h3><div class="space-y-3">
            <div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Enterprise</label><select id="form-prod-enterprise" class="form-input" onchange="updateProdReplenishOptions()">${entOptions}</select></div>
            <div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Commodity</label><input type="text" id="form-prod-commodity" placeholder="e.g. Whole Raw Milk, Red Beans" class="form-input"></div>
            <div class="grid grid-cols-2 gap-3">
                <div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Quantity</label><input type="number" step="0.01" id="form-prod-qty-value" placeholder="450" class="form-input"></div>
                <div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Unit</label><select id="form-prod-unit" class="form-input"><option>Litres</option><option>Kg</option><option>Bags</option><option>Crates</option><option>Trays</option><option>Units</option></select></div>
            </div>
            <div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Production Block / Farm Section</label><select id="form-prod-block" class="form-input">${farmBlocks.length?farmBlocks.map(b=>`<option value="${b.name}">${b.name}</option>`).join(''):'<option value="">No areas defined yet — add one in the Farm Areas panel</option>'}</select></div>
            <div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Replenish Product Stock (optional)</label><select id="form-prod-replenish" class="form-input"><option value="">Don't update any product's stock</option></select><p class="text-[11px] text-muted mt-1">If this harvest restocks a listed product, pick it here and its storefront stock count increases automatically.</p></div>
            <div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Notes (optional)</label><textarea id="form-prod-notes" rows="2" placeholder="Quality checks, moisture content..." class="form-input"></textarea></div>
        </div><div class="flex gap-3 pt-4"><button onclick="closeFormModal()" class="flex-1 border border-gray-200 py-2.5 rounded-xl text-sm font-bold hover:bg-gray-50">Cancel</button><button onclick="submitCreationForm()" class="flex-1 bg-primary text-white py-2.5 rounded-xl text-sm font-bold hover:opacity-90">Save Entry</button></div>`;
        setTimeout(updateProdReplenishOptions, 0);
    } else if(ctx==='inventory'){
        inner.innerHTML=handle+`<h3 class="text-lg font-bold text-primary mb-4">Register Supply Item</h3><div class="space-y-3"><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Material Name</label><input type="text" id="form-inv-name" placeholder="e.g. NPK Fertilizer, Bovine Feed" class="form-input"></div><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Sector Allocation</label><input type="text" id="form-inv-sector" placeholder="e.g. Dairy, Maize Block A" class="form-input"></div><div class="grid grid-cols-2 gap-3"><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Initial Stock</label><input type="number" id="form-inv-qty" placeholder="100" class="form-input"></div><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Unit</label><input type="text" id="form-inv-unit" placeholder="bags, kg, litres" class="form-input"></div></div><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Minimum Alert Threshold</label><input type="number" id="form-inv-threshold" placeholder="15" class="form-input"></div></div><div class="flex gap-3 pt-4"><button onclick="closeFormModal()" class="flex-1 border border-gray-200 py-2.5 rounded-xl text-sm font-bold hover:bg-gray-50">Cancel</button><button onclick="submitCreationForm()" class="flex-1 bg-primary text-white py-2.5 rounded-xl text-sm font-bold hover:opacity-90">Save Item</button></div>`;
    } else if(ctx==='labour'){
        inner.innerHTML=handle+`<h3 class="text-lg font-bold text-primary mb-4">Log Workforce Entry</h3><div class="space-y-3"><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Enterprise</label><select id="form-lab-enterprise" class="form-input">${enterprises.length?enterprises.map(e=>`<option value="${e.id}">${e.name}</option>`).join(''):'<option value="">Define an enterprise first (P&amp;L tab)</option>'}</select></div><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Staff Name</label><input type="text" id="form-lab-name" placeholder="e.g. Titus Kiprop" class="form-input"></div><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Task Description</label><input type="text" id="form-lab-task" placeholder="e.g. Greenhouse 2 Drip Setup" class="form-input"></div><div class="grid grid-cols-2 gap-3"><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Hours Worked</label><input type="number" id="form-lab-hours" placeholder="8" class="form-input"></div><div><label class="block text-xs font-bold text-muted uppercase mb-1.5">Skill Level</label><select id="form-lab-skill" class="form-input"><option value="general">General Hand</option><option value="skilled">Skilled Operator</option><option value="supervisor">Supervisor</option></select></div></div></div><div class="flex gap-3 pt-4"><button onclick="closeFormModal()" class="flex-1 border border-gray-200 py-2.5 rounded-xl text-sm font-bold hover:bg-gray-50">Cancel</button><button onclick="submitCreationForm()" class="flex-1 bg-primary text-white py-2.5 rounded-xl text-sm font-bold hover:opacity-90">Log Hours</button></div>`;
    }
}
function closeFormModal(){ document.getElementById('generic-creation-modal').classList.add('hidden'); }
async function submitCreationForm() {
    const todayISO=new Date().toISOString();
    if(!firebaseReady){ showToast('Firebase not connected','error'); return; }
    try {
        if(targetModalContext==='production'){
            const commodity=document.getElementById('form-prod-commodity').value.trim();
            const enterpriseId=document.getElementById('form-prod-enterprise').value;
            const quantityValue=parseFloat(document.getElementById('form-prod-qty-value').value)||0;
            const unit=document.getElementById('form-prod-unit').value;
            const replenishProductId=document.getElementById('form-prod-replenish').value;
            if(!commodity){ showToast('Commodity name required','error'); return; }
            if(!enterpriseId){ showToast('Select which enterprise this yield belongs to','error'); return; }
            if(quantityValue<=0){ showToast('Enter a valid quantity','error'); return; }
            await db.collection('production_logs').add({commodity,enterpriseId,quantityValue,unit,quantity:`${quantityValue} ${unit}`,block:document.getElementById('form-prod-block').value.trim(),notes:document.getElementById('form-prod-notes').value.trim(),loggedByName:'Admin (manual entry)',date:todayISO});
            if(replenishProductId){
                await db.collection('products').doc(replenishProductId).update({ stockQuantity: firebase.firestore.FieldValue.increment(quantityValue) });
                showToast('Yield logged and product stock replenished','success');
            }
        } else if(targetModalContext==='inventory'){
            const itemName=document.getElementById('form-inv-name').value.trim();
            if(!itemName){ showToast('Material name required','error'); return; }
            await db.collection('inventory_items').add({itemName,sector:document.getElementById('form-inv-sector').value.trim(),currentUnits:parseInt(document.getElementById('form-inv-qty').value)||0,unit:document.getElementById('form-inv-unit').value.trim(),minThreshold:parseInt(document.getElementById('form-inv-threshold').value)||0});
        } else if(targetModalContext==='labour'){
            const workerName=document.getElementById('form-lab-name').value.trim();
            const enterpriseId=document.getElementById('form-lab-enterprise').value;
            if(!workerName){ showToast('Worker name required','error'); return; }
            if(!enterpriseId){ showToast('Select which enterprise this labour supports','error'); return; }
            const hours=parseFloat(document.getElementById('form-lab-hours').value)||0;
            const skill=document.getElementById('form-lab-skill').value;
            const cost=hours*(labourRates[skill]||labourRates.general);
            await db.collection('labour_logs').add({workerName,enterpriseId,taskDescription:document.getElementById('form-lab-task').value.trim(),hoursRendered:hours,skillLevel:skill,cost,date:todayISO});
        }
        closeFormModal();
        showToast('Record saved successfully','success');
    } catch(e){ showToast('Save failed: '+e.message,'error'); }
}
function updateProdReplenishOptions() {
    const entSel=document.getElementById('form-prod-enterprise');
    const repSel=document.getElementById('form-prod-replenish');
    if(!entSel||!repSel) return;
    const entId=entSel.value;
    const linked=productsData.filter(p=>p.enterpriseId===entId);
    repSel.innerHTML='<option value="">Don\'t update any product\'s stock</option>'+linked.map(p=>`<option value="${p.id}">${p.name} (currently ${p.stockQuantity||0} in stock)</option>`).join('');
}

// ── Export ──
function exportFarmReport() {
    let csv='KAPKABAI FARM — ENTERPRISE P&L REPORT\nGenerated: '+new Date().toLocaleDateString('en-KE')+'\n\nEnterprise,Category,Revenue (KES),Total Costs (KES),Net Profit (KES),Margin %,Recorded Yield,Unit Cost (KES),Suggested Min. Price (KES)\n';
    enterprises.forEach(e=>{
        const f=getEnterpriseFinancials(e);
        const m=f.totalRevenue>0?((f.profit/f.totalRevenue)*100).toFixed(1):0;
        csv+=`${e.name},${e.category},${f.totalRevenue},${f.totalCost},${f.profit},${m},"${f.yieldInfo.qty} ${f.yieldInfo.unit}",${f.unitCost!=null?f.unitCost.toFixed(2):''},${f.suggestedPrice!=null?f.suggestedPrice.toFixed(2):''}\n`;
    });
    const blob=new Blob([csv],{type:'text/csv'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=url; a.download=`Kapkabai_Report_${new Date().toISOString().split('T')[0]}.csv`; a.click();
    URL.revokeObjectURL(url);
    showToast('Report exported','success');
}

// ── PDF Export ──
// ── Generic table PDF export (Members, Employees, Orders, Production, Inventory) ──
function exportTablePDF(type) {
    if(typeof window.jspdf==='undefined'){ showToast('PDF library did not load — check your connection','error'); return; }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const today=new Date().toLocaleDateString('en-KE');
    let title='', head=[], rows=[];
    const EMPLOYEE_ROLES=['Farm Worker','Partner Farmer','Business Partner'];

    if(type==='members'){
        title='Kapkabai Farm — Members List';
        head=[['Name','Email','Phone','Joined','Status']];
        rows=membersData.filter(m=>!EMPLOYEE_ROLES.includes(m.role)).map(m=>[
            m.fullName||'-', m.email||'-', m.phone||'-',
            m.joinedAt?new Date(m.joinedAt).toLocaleDateString('en-KE'):'-',
            m.disabled?'Disabled':(m.status==='approved'?'Active':'Pending')
        ]);
    } else if(type==='employees'){
        title='Kapkabai Farm — Employees List';
        head=[['Name','Email','Phone','Role','Joined','Status']];
        rows=membersData.filter(m=>EMPLOYEE_ROLES.includes(m.role)).map(m=>[
            m.fullName||'-', m.email||'-', m.phone||'-', m.role||'-',
            m.joinedAt?new Date(m.joinedAt).toLocaleDateString('en-KE'):'-',
            m.disabled?'Disabled':(m.status==='approved'?'Active':'Pending')
        ]);
    } else if(type==='orders'){
        title='Kapkabai Farm — Orders';
        head=[['Customer','Contact','Total (KES)','Status','Date']];
        rows=ordersData.map(o=>[
            orderCustomerName(o), o.buyerPhone||o.buyerEmail||'-',
            (o.totalAmount||0).toLocaleString(), o.status||'Pending',
            o.date?new Date(o.date).toLocaleDateString('en-KE'):'-'
        ]);
    } else if(type==='production_logs'){
        title='Kapkabai Farm — Production Logs';
        head=[['Date','Commodity','Quantity','Block','Logged By','Notes']];
        rows=productionData.map(d=>[
            d.date?new Date(d.date).toLocaleDateString('en-KE'):'-', d.commodity||'-', d.quantity||'-',
            d.block||'-', d.loggedByName||'Legacy entry', d.notes||'-'
        ]);
    } else if(type==='inventory'){
        title='Kapkabai Farm — Inventory';
        head=[['Item','Current Units','Min Threshold','Category']];
        rows=inventoryData.map(d=>[d.name||'-', d.currentUnits??'-', d.minThreshold??'-', d.category||'-']);
    } else { showToast('Unknown export type','error'); return; }

    doc.setFontSize(16); doc.setTextColor(1,45,29); doc.text(title, 14, 18);
    doc.setFontSize(9); doc.setTextColor(100); doc.text('Generated: '+today, 14, 24);
    doc.autoTable({ head, body: rows, startY: 30, theme:'grid', headStyles:{ fillColor:[1,45,29] }, styles:{ fontSize:8.5 } });
    doc.save(`Kapkabai_${type}_${new Date().toISOString().split('T')[0]}.pdf`);
    showToast('PDF downloaded','success');
}

function exportFarmReportPDF() {
    if(typeof window.jspdf==='undefined'){ showToast('PDF library did not load — check your connection','error'); return; }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const today=new Date().toLocaleDateString('en-KE');
    doc.setFontSize(16); doc.setTextColor(1,45,29); doc.text('Kapkabai Farm — Enterprise P&L Report', 14, 18);
    doc.setFontSize(9); doc.setTextColor(100); doc.text('Generated: '+today, 14, 24);

    let totalRevenue=0, totalCosts=0;
    const rows = enterprises.map(e=>{
        const f=getEnterpriseFinancials(e);
        const m=f.totalRevenue>0?((f.profit/f.totalRevenue)*100).toFixed(1):'0';
        totalRevenue+=f.totalRevenue; totalCosts+=f.totalCost;
        return [e.name, e.category, 'KES '+f.totalRevenue.toLocaleString(), 'KES '+f.totalCost.toLocaleString(), 'KES '+f.profit.toLocaleString(), m+'%', f.unitCost!=null?'KES '+f.unitCost.toFixed(2):'—'];
    });
    doc.autoTable({
        head:[['Enterprise','Category','Revenue','Costs','Net Profit','Margin','Unit Cost']],
        body: rows, startY: 30, theme:'grid',
        headStyles:{ fillColor:[1,45,29] }, styles:{ fontSize:9 }
    });
    let y = (doc.lastAutoTable?.finalY || 30) + 10;
    doc.setFontSize(11); doc.setTextColor(1,45,29);
    doc.text('Total Revenue: KES '+totalRevenue.toLocaleString(), 14, y);
    doc.text('Total Costs: KES '+totalCosts.toLocaleString(), 14, y+7);
    doc.text('Net Position: KES '+(totalRevenue-totalCosts).toLocaleString(), 14, y+14);
    doc.save(`Kapkabai_Report_${new Date().toISOString().split('T')[0]}.pdf`);
    showToast('PDF report downloaded','success');
}
