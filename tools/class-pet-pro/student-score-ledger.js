/* Student score accounts are stored in the existing class state and sync payload. */
function scoreLedgerDate() {
    const d = new Date(), pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function scoreLedgerEscape(value) {
    return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function normalizeStudentScoreAccounts() {
    if (state.scoreLedgerVersion !== 1) return;
    state.students.forEach(s => {
        if (!Number.isFinite(s.todayPts)) s.todayPts = 0;
        if (!Number.isFinite(s.redeemPoints)) s.redeemPoints = Number(s.pts) || 0;
    });
    if (!Array.isArray(state.dailyScoreHistory)) state.dailyScoreHistory = [];
    if (!state.dailyScoreDate) state.dailyScoreDate = scoreLedgerDate();
}

function requireStudentScoreAccounts() {
    if (state.scoreLedgerVersion === 1) {
        normalizeStudentScoreAccounts();
        return true;
    }
    openScoreLedgerSetup();
    return false;
}

function changeStudentScoreAccounts(student, change) {
    student.pts += change;
    student.todayPts += change;
    student.redeemPoints += change;
}

function scoreLedgerModal(title, body) {
    let overlay = document.getElementById('scoreLedgerModal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'scoreLedgerModal';
        overlay.className = 'modal-overlay';
        overlay.style.zIndex = '12000';
        document.body.appendChild(overlay);
    }
    overlay.innerHTML = `<div class="modal" style="width:min(760px,94vw);max-width:760px;max-height:88vh;overflow-y:auto;text-align:left;"><h2>${scoreLedgerEscape(title)}</h2>${body}<button class="modal-btn" style="background:#a4b0be;margin-top:16px;" onclick="closeModal('scoreLedgerModal')">關閉</button></div>`;
    overlay.classList.add('active');
}

let scoreLedgerSetupClassId = null;
let scoreLedgerSetupStudents = [];
function openScoreLedgerSetup() {
    if (state.scoreLedgerVersion === 1) return;
    scoreLedgerSetupClassId = appConfig.currentClassId;
    scoreLedgerSetupStudents = state.students.map(s => ({id:s.id, name:s.name, pts:s.pts}));
    scoreLedgerModal('啟用今日計分', `
        <p>現有分數將保留為可兌換點數，今日分數從 0 開始。</p>
        <p>舊資料無法還原過去已兌換的點數。請確認下方累積總分；若有過往紀錄，可在此補填。未修改時，以現有分數為起始總分。</p>
        <div class="score-ledger-table-wrap"><table class="score-ledger-table"><thead><tr><th>學生</th><th>可兌換點數（保留）</th><th>累積總分</th></tr></thead><tbody>${state.students.map((s,i) => `<tr><td>${scoreLedgerEscape(s.name)}</td><td>${s.pts}</td><td><input class="score-ledger-opening-total" data-index="${i}" type="number" step="1" value="${s.pts}" aria-label="${scoreLedgerEscape(s.name)}累積總分" style="width:100px;max-width:100%;"></td></tr>`).join('')}</tbody></table></div>
        <p id="scoreLedgerSetupError" role="alert" style="color:#c0392b;"></p>
        <button class="modal-btn" onclick="confirmScoreLedgerSetup()">確認並啟用</button>`);
}

function confirmScoreLedgerSetup() {
    if (state.scoreLedgerVersion === 1) return;
    const error = document.getElementById('scoreLedgerSetupError');
    if (scoreLedgerSetupClassId !== appConfig.currentClassId || JSON.stringify(scoreLedgerSetupStudents) !== JSON.stringify(state.students.map(s => ({id:s.id,name:s.name,pts:s.pts})))) {
        error.textContent = '班級或分數已更新，請關閉後重新啟用，以免覆蓋最新資料。';
        return;
    }
    const inputs = [...document.querySelectorAll('.score-ledger-opening-total')];
    const totals = inputs.map(input => input.value.trim() === '' ? NaN : Number(input.value));
    if (inputs.length !== state.students.length || totals.some(n => !Number.isSafeInteger(n))) {
        error.textContent = '每位學生的累積總分都必須填入整數。';
        return;
    }
    // Preserve the pre-migration balances before separating earned and spendable points.
    state.scoreLedgerOpening = { at:new Date().toISOString(), students:state.students.map(s => ({id:s.id,name:s.name,pts:s.pts})) };
    state.students.forEach((s,i) => { s.redeemPoints = s.pts; s.pts = totals[i]; s.todayPts = 0; });
    state.scoreLedgerVersion = 1;
    state.dailyScoreDate = scoreLedgerDate();
    state.dailyScoreHistory = [];
    normalizeStudentScoreAccounts();
    closeModal('scoreLedgerModal');
    addHistory('已啟用今日計分：保留可兌換點數，確認累積總分，今日從 0 開始');
    saveData();
    renderStudents();
}

function renderScoreLedgerControls() {
    const host = document.getElementById('studentScoreLedgerControls');
    if (!host) return;
    const active = state.scoreLedgerVersion === 1;
    normalizeStudentScoreAccounts();
    document.getElementById('studentList').classList.toggle('score-ledger-enabled', active);
    host.innerHTML = active
        ? `<button class="sys-btn" onclick="resetTodayStudentScores()">今日歸零</button><button class="sys-btn" onclick="openDailyScoreHistory()">每日紀錄</button><span class="score-ledger-period">本輪起日：${scoreLedgerEscape(state.dailyScoreDate)}</span>`
        : '<button class="sys-btn" onclick="openScoreLedgerSetup()">啟用今日計分</button>';
}

function studentScoreAccountMarkup(s) {
    if (state.scoreLedgerVersion !== 1) return `<span class="student-pts">${s.pts} 分</span>`;
    return `<span class="student-score-accounts"><span class="student-pts">今日 ${s.todayPts} 分</span><small>累積 ${s.pts} 分</small><small>可兌換 ${s.redeemPoints} 點</small></span>`;
}

function resetTodayStudentScores() {
    if (!requireStudentScoreAccounts()) return;
    if (!state.students.length) return showModal('目前沒有學生', '請先新增或匯入學生。');
    if (state.students.every(s => s.todayPts === 0)) return showModal('今日分數已為 0', '不需再次歸零；累積總分與可兌換點數均保留。');
    if (!confirm('確定將全班今日分數歸零？\n歸零前會保存本輪紀錄。累積總分、可兌換點數及寵物進度都不變。')) return;
    const record = {
        at:new Date().toISOString(), from:state.dailyScoreDate, date:scoreLedgerDate(),
        students:state.students.map(s => ({id:s.id,name:s.name,todayPts:s.todayPts,pts:s.pts,redeemPoints:s.redeemPoints}))
    };
    state.dailyScoreHistory.unshift(record);
    state.students.forEach(s => { s.todayPts = 0; });
    state.dailyScoreDate = record.date;
    addHistory('全班今日分數歸零（已保存每日紀錄，累積總分及可兌換點數不變）');
    saveData();
    renderStudents();
}

function openDailyScoreHistory() {
    if (!requireStudentScoreAccounts()) return;
    const records = state.dailyScoreHistory;
    scoreLedgerModal('每日計分紀錄', `<button class="sys-btn" onclick="downloadStudentScoreSummary()">匯出目前總分 CSV</button>${records.length ? records.map((r,i) => `<details style="margin-top:12px;"><summary>${scoreLedgerEscape(r.from)} 至 ${scoreLedgerEscape(r.date)}（${scoreLedgerEscape(new Date(r.at).toLocaleTimeString('zh-TW'))} 歸零）</summary><div class="score-ledger-table-wrap"><table class="score-ledger-table"><thead><tr><th>學生</th><th>本輪分數</th><th>當時累積總分</th><th>當時可兌換點數</th></tr></thead><tbody>${r.students.map(s => `<tr><td>${scoreLedgerEscape(s.name)}</td><td>${s.todayPts}</td><td>${s.pts}</td><td>${s.redeemPoints}</td></tr>`).join('')}</tbody></table></div><button class="sys-btn" onclick="downloadStudentScoreSummary(${i})">匯出這筆紀錄 CSV</button></details>`).join('') : '<p>尚無歸零紀錄。</p>'}`);
}

function downloadStudentScoreSummary(index) {
    if (!requireStudentScoreAccounts()) return;
    const record = Number.isInteger(index) ? state.dailyScoreHistory[index] : null;
    if (Number.isInteger(index) && !record) return;
    const students = record ? record.students : state.students;
    const csvCell = value => '"' + String(value).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"';
    const rows = [['學生','今日／本輪分數','累積總分','可兌換點數'], ...students.map(s => [s.name,s.todayPts,s.pts,s.redeemPoints])];
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = `student-scores-${record ? record.date : scoreLedgerDate()}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const scoreLedgerStyles = document.createElement('style');
scoreLedgerStyles.textContent = `
    #studentScoreLedgerControls { display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px; }
    #studentScoreLedgerControls .sys-btn { width:auto;flex:none;margin:0;padding:6px 10px; }
    .score-ledger-period { font-size:0.8rem; }
    .student-score-accounts { display:flex;flex-direction:column;gap:3px;margin-right:5px;white-space:nowrap; }
    .student-score-accounts small { font-size:0.75rem;line-height:1.3;color:var(--ui-border); }
    .score-ledger-enabled .student-item { flex-wrap:wrap;gap:6px; }
    .score-ledger-enabled .student-item > div:first-child { min-width:80px; }
    .score-ledger-enabled .student-actions { flex-wrap:wrap;gap:4px;max-width:100%; }
    .score-ledger-enabled .student-actions button { margin-left:0; }
    .score-ledger-table-wrap { overflow-x:auto; }
    .score-ledger-table { width:100%;border-collapse:collapse;font-size:0.9rem; }
    .score-ledger-table th,.score-ledger-table td { padding:8px;border-bottom:1px solid #bbb;text-align:left; }
`;
document.head.appendChild(scoreLedgerStyles);
