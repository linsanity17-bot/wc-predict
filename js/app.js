/**
 * 三分析师世界杯预测面板 v3
 * 3图表(每模型1图×3线) + 正确率 + PNG头像
 */

// ═══════════ Icons ═══════════
const ICONS = {
    target:   '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
    calendar: '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    mapPin:   '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 1 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
};

const ANALYSTS = {
    jiahao:  { name: '嘉豪', title: '战术博弈师', avatar: 'assets/jiahao.png', color: '#3B82F6' },
    laok:    { name: '老K', title: '冷酷量化派', avatar: 'assets/laok.png',   color: '#10B981' },
    qiushu:  { name: '球叔', title: '江湖直觉派', avatar: 'assets/qiushu.png', color: '#F59E0B' },
};

const MODELS = ['deepseek', 'gpt', 'claude'];
const MODEL_LABELS = { deepseek: 'DeepSeek', gpt: 'GPT-5.1', claude: 'Claude Opus' };

// PNG model logos (in assets/) — wrapped so they receive a colored chip background
const MODEL_LOGOS = {
    deepseek: '<img src="assets/deepseek.png" alt="DeepSeek" class="model-logo-img" loading="lazy">',
    gpt:      '<img src="assets/gpt.png"      alt="GPT-5.1"  class="model-logo-img" loading="lazy">',
    claude:   '<img src="assets/claude.png"   alt="Claude"   class="model-logo-img" loading="lazy">',
};
const MODEL_COLOR_BG = { deepseek: '#2563EB', gpt: '#16A34A', claude: '#D97706' };

const PLAY_NAMES = { SPF: '胜平负', RQSPF: '让球胜平负', BF: '比分', JQS: '总进球', BQC: '半全场' };
const OPTION_LABELS = {
    H: '主胜', D: '平局', A: '客胜',
    'H/H':'主/主','H/D':'主/平','H/A':'主/客',
    'D/H':'平/主','D/D':'平/平','D/A':'平/客',
    'A/H':'客/主','A/D':'客/平','A/A':'客/客',
};

let allMatches = [];
let balanceTrends = null;
let accuracyStats = {};
let currentStage = 'all';

// ═══════════ Main ═══════════
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const [indexResp, trendsResp] = await Promise.all([
            fetch('data/index.json'),
            fetch('data/llm_balance_trends.json'),
        ]);
        if (!indexResp.ok) throw new Error(`HTTP ${indexResp.status}`);
        const data = await indexResp.json();
        allMatches = (data.matches || []).sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at));
        if (trendsResp.ok) balanceTrends = await trendsResp.json();

        const timeEl = document.getElementById('update-time');
        if (timeEl && data.generated_at) timeEl.textContent = new Date(data.generated_at).toLocaleString('zh-CN');

        calcAccuracy();
        renderHero();
        renderKpis();
        renderModelShowdown();
        renderCharts();
        renderHeatmap();
        renderStageTabs();
        renderMatches();
        renderAnalystCompare();
        bindTopTabs();
    } catch (e) {
        console.error(e);
        document.getElementById('matches-container').innerHTML =
            `<div class="no-predict"><p>数据加载失败</p><p style="font-size:0.8rem;">${e.message||e}</p><pre style="font-size:0.65rem;color:var(--text-muted);text-align:left;max-width:100%;overflow:auto;">${e.stack||''}</pre></div>`;
    }
});

// ═══════════ Accuracy Calculation ═══════════
function calcAccuracy() {
    // { model: { analyst: { correct, total } } }
    const stats = {};
    for (const m of MODELS) {
        stats[m] = {};
        for (const a of Object.keys(ANALYSTS)) {
            stats[m][a] = { correct: 0, total: 0 };
        }
    }

    for (const match of allMatches) {
        const score = match.score;
        if (!score || score.team_a == null) continue;
        const actual = score.team_a > score.team_b ? 'H' : score.team_a < score.team_b ? 'A' : 'D';

        const bets = match.bets || {};
        for (const [analyst, sides] of Object.entries(bets)) {
            if (!stats) continue;
            for (const [side, models] of Object.entries(sides)) {
                for (const model of models) {
                    if (stats[model] && stats[model][analyst]) {
                        stats[model][analyst].total++;
                        if (side === actual) stats[model][analyst].correct++;
                    }
                }
            }
        }
    }
    accuracyStats = stats;
}

function getAccuracy(model, analyst) {
    const s = accuracyStats[model]?.[analyst];
    if (!s || s.total === 0) return null;
    return { pct: Math.round(s.correct / s.total * 100), correct: s.correct, total: s.total };
}

function accClass(pct) {
    if (pct >= 75) return 'good';
    if (pct >= 50) return 'ok';
    return 'bad';
}

// ═══════════ Charts — 6 total: 3 model-view + 3 analyst-view ═══════════
const CHART_COLORS_A = { jiahao: '#3B82F6', laok: '#10B981', qiushu: '#F59E0B' };
const CHART_COLORS_M = {
    jiahao:  { deepseek: '#3B82F6', gpt: '#6366F1', claude: '#8B5CF6' },
    laok:    { deepseek: '#10B981', gpt: '#14B8A6', claude: '#06B6D4' },
    qiushu:  { deepseek: '#F59E0B', gpt: '#F97316', claude: '#EF4444' },
};
const MDL = { deepseek: 'DeepSeek', gpt: 'GPT-5.1', claude: 'Claude Opus' };

function renderCharts() {
    var grid = document.getElementById('charts-grid');
    if (!balanceTrends || !balanceTrends.datetimes || balanceTrends.datetimes.length === 0) {
        if (grid) grid.innerHTML = '<div class="no-predict" style="grid-column:1/-1;">暂无走势数据</div>';
        return;
    }
    var times = balanceTrends.datetimes;
    var ad = balanceTrends.analysts || {};

    var configs = [
        { id: 'm-ds', title: 'DeepSeek', s: getMS('deepseek', ad), cm: CHART_COLORS_A },
        { id: 'm-gpt', title: 'GPT-5.1', s: getMS('gpt', ad), cm: CHART_COLORS_A },
        { id: 'm-cl', title: 'Claude Opus', s: getMS('claude', ad), cm: CHART_COLORS_A },
        { id: 'a-jh', title: '嘉豪 · 战术博弈师', s: getAS('jiahao', ad), cm: CHART_COLORS_M['jiahao'] },
        { id: 'a-lk', title: '老K · 冷酷量化派', s: getAS('laok', ad), cm: CHART_COLORS_M['laok'] },
        { id: 'a-qs', title: '球叔 · 江湖直觉派', s: getAS('qiushu', ad), cm: CHART_COLORS_M['qiushu'] },
    ];

    grid.innerHTML = configs.map(function(c) { return rcc(c, times); }).join('');
    renderRanking(ad);
    bindCarouselWheel();
}

function bindCarouselWheel() {
    var track = document.getElementById('charts-grid');
    if (!track || track.dataset.wheelBound === '1') return;
    track.dataset.wheelBound = '1';
    track.addEventListener('wheel', function(e) {
        if (e.shiftKey) return;
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        // Only scroll-hijack when grid is in horizontal-scroll mode (mobile fallback)
        if (track.scrollWidth <= track.clientWidth) return;
        var step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        track.scrollLeft += step;
        e.preventDefault();
    }, { passive: false });
}

function getMS(model, ad) { var s = {}; for (var a of Object.keys(ANALYSTS)) { var v = ad[a] && ad[a][model]; if (v && v.length >= 2) s[a] = v; } return s; }
function getAS(analyst, ad) { var s = {}; for (var m of MODELS) { var v = ad[analyst] && ad[analyst][m]; if (v && v.length >= 2) s[m] = v; } return s; }

function rcc(cfg, times) {
    var maxP = 2;
    for (var k in cfg.s) { maxP = Math.max(maxP, cfg.s[k].length); }
    var W = 320, H = 200, Pl = 44, Pr = 16, Pt = 12, Pb = 30;
    var PW = W - Pl - Pr, PH = H - Pt - Pb;

    var allV = [0];
    for (var k in cfg.s) { allV = allV.concat(cfg.s[k]); }
    var minY = Math.min.apply(null, allV), maxY = Math.max.apply(null, allV);
    if (minY === maxY) { minY -= 500; maxY += 500; }
    var pad = Math.max(100, (maxY - minY) * 0.12); minY -= pad; maxY += pad;
    var xF = function(i) { return Pl + (i / Math.max(1, maxP - 1)) * PW; };
    var yF = function(v) { return Pt + PH - ((v - minY) / (maxY - minY)) * PH; };
    var fY = function(v) { return (v >= 0 ? '+' : '') + Math.round(v); };

    var svg = '';
    for (var i = 0; i <= 3; i++) {
        var val = minY + (maxY - minY) * (i / 3), y = yF(val);
        svg += '<line x1="' + Pl + '" y1="' + y + '" x2="' + (W-Pr) + '" y2="' + y + '" stroke="var(--border-default)" stroke-width="0.5" stroke-dasharray="3 3"/>';
        svg += '<text x="' + (Pl-5) + '" y="' + (y+4) + '" text-anchor="end" fill="var(--text-muted)" font-size="9" font-family="monospace">' + fY(val) + '</text>';
    }
    if (minY < 0 && maxY > 0) {
        svg += '<line x1="' + Pl + '" y1="' + yF(0) + '" x2="' + (W-Pr) + '" y2="' + yF(0) + '" stroke="var(--text-muted)" stroke-width="0.8"/>';
    }
    for (var i = 0; i < maxP; i++) {
        svg += '<text x="' + xF(i) + '" y="' + (H-Pb+14) + '" text-anchor="middle" fill="var(--text-muted)" font-size="9" font-family="monospace">' + (i===0?'初始':'第'+i+'场') + '</text>';
    }
    for (var k in cfg.s) {
        var vals = cfg.s[k], color = cfg.cm[k] || '#888', d = '';
        for (var i = 0; i < vals.length; i++) { d += (i === 0 ? 'M' : 'L') + xF(i).toFixed(1) + ',' + yF(vals[i]).toFixed(1); }
        var dash = '';
        if (cfg.id && cfg.id.indexOf('analyst-') === 0) {
            var keys = Object.keys(cfg.s);
            var idx = keys.indexOf(k);
            if (idx === 0) dash = '';
            else if (idx === 1) dash = ' stroke-dasharray="6 3"';
            else dash = ' stroke-dasharray="2 2"';
        }
        svg += '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round"' + dash + '/>';
        for (var i = 0; i < vals.length; i++) {
            svg += '<circle cx="' + xF(i).toFixed(1) + '" cy="' + yF(vals[i]).toFixed(1) + '" r="2.5" fill="' + color + '"><title>' + k + ': ' + fY(vals[i]) + '</title></circle>';
        }
    }

    var legend = '';
    for (var k in cfg.s) {
        var vv = cfg.s[k], last = vv[vv.length-1], sign = last >= 0 ? '+' : '';
        var label = (ANALYSTS[k] && ANALYSTS[k].name) || (MDL[k]) || k;
        legend += '<div class="legend-item"><span class="legend-line" style="background:' + (cfg.cm[k]||'#888') + '"></span>' + label + ' <span style="color:' + (last>=0?'#10B981':'#EF4444') + '">' + sign + Math.round(last) + '</span></div>';
    }

    return '<div class="chart-card"><div class="chart-card-header"><span class="chart-card-title">' + cfg.title + '</span></div><div class="chart-legend-row">' + legend + '</div><svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + cfg.title + ' 收益走势">' + svg + '</svg></div>';
}

// ═══════════ Ranking Bar Chart ═══════════
function renderRanking(ad) {
    var entries = [];
    var aC = { jiahao: '#3B82F6', laok: '#10B981', qiushu: '#F59E0B' };
    for (var a in ad) {
        if (!ANALYSTS[a]) continue;
        for (var m in ad[a]) {
            var vals = ad[a][m];
            if (vals.length > 1) {
                entries.push({ label: ANALYSTS[a].name + ' · ' + (MDL[m]||m), profit: vals[vals.length-1], color: aC[a]||'#888' });
            }
        }
    }
    entries.sort(function(a,b) { return b.profit - a.profit; });
    var maxAbs = 1;
    for (var i = 0; i < entries.length; i++) { maxAbs = Math.max(maxAbs, Math.abs(entries[i].profit)); }

    var html = '';
    for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var pct = Math.abs(e.profit) / maxAbs * 100;
        var bc = e.profit >= 0 ? '#00C853' : '#FF3D3D';
        var sign = e.profit >= 0 ? '+' : '';
        var rankColors = ['#F59E0B','#94A3B8','#CD7F32'];
        var rankColor = i < 3 ? rankColors[i] : '#555D6B';
        html += '<div class="ranking-row">';
        html += '<div class="ranking-label"><span style="color:' + rankColor + ';font-size:0.7rem;font-weight:700;">#' + (i+1) + '</span> ' + e.label + '</div>';
        html += '<div class="ranking-bar-wrap"><div class="ranking-bar" style="width:' + pct + '%;background:' + bc + ';"></div></div>';
        html += '<span class="ranking-val ' + (e.profit>=0?'positive':'negative') + '">' + sign + Math.round(e.profit) + '</span>';
        html += '</div>';
    }
    document.getElementById('ranking-bars').innerHTML = html;
}

// ═══════════ Stage Tabs ═══════════
function renderStageTabs() {
    var stages = Array.from(new Set(allMatches.map(function(m) { return m.stage || '未知'; })));
    var allBtn = '<button class="tab' + (currentStage==='all'?' active':'') + '" data-stage="all" type="button">全部</button>';
    document.getElementById('stage-tabs').innerHTML = allBtn +
        stages.map(function(s) { return '<button class="tab' + (s===currentStage?' active':'') + '" data-stage="' + s + '" type="button">' + s + '</button>'; }).join('');
    // Bind click + keyboard
    document.getElementById('stage-tabs').querySelectorAll('.tab').forEach(function(btn) {
        btn.addEventListener('click', function() { filterStage(this.dataset.stage); });
        btn.addEventListener('keydown', function(e) { if (e.key==='Enter'||e.key===' ') { e.preventDefault(); filterStage(this.dataset.stage); } });
    });
}

function filterStage(stage) {
    currentStage = stage;
    renderStageTabs();
    renderMatches();
    // Sync to URL hash
    if (window.history && window.history.replaceState) {
        var url = new URL(window.location);
        url.hash = stage === 'all' ? '' : 'stage-' + encodeURIComponent(stage);
        window.history.replaceState({}, '', url);
    }
}

function jumpToLatest() {
    const latest = allMatches.find(m => !m.score || m.score.team_a == null) || allMatches[allMatches.length - 1];
    if (!latest) return;
    currentStage = 'all'; renderStageTabs(); renderMatches();
    setTimeout(() => {
        const cards = document.querySelectorAll('.match-card');
        const idx = allMatches.findIndex(m => m.match_id === latest.match_id);
        if (cards[idx]) {
            cards[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
            cards[idx].style.boxShadow = '0 0 0 2px #3B82F6, 0 8px 32px rgba(37,99,235,0.3)';
            setTimeout(() => { cards[idx].style.boxShadow = ''; }, 2000);
        }
    }, 100);
}

// ═══════════ Match Cards ═══════════
function renderMatches() {
    const filtered = currentStage === 'all' ? allMatches : allMatches.filter(m => m.stage === currentStage);
    document.getElementById('matches-container').innerHTML =
        filtered.length === 0 ? '<div class="no-predict"><p>暂无比赛数据</p></div>'
        : filtered.map(m => renderMatchCard(m)).join('');
}

function renderMatchCard(match) {
    const hasScore = match.score && match.score.team_a != null;
    const scoreText = hasScore ? `${match.score.team_a} - ${match.score.team_b}` : 'vs';
    const isFinished = hasScore;
    const isLive = !hasScore && new Date(match.kickoff_at).getTime() <= Date.now();
    const statusClass = isFinished ? 'finished' : (isLive ? 'live' : 'upcoming');
    const statusText = isFinished ? '已结束' : (isLive ? '进行中' : '未开始');

    let resultLabel = '';
    if (isFinished) {
        const spf = match.actual_spf || (match.score.team_a > match.score.team_b ? 'H' : match.score.team_a < match.score.team_b ? 'A' : 'D');
        resultLabel = ` · 赛果: ${{H:'主胜',D:'平局',A:'客胜'}[spf]}`;
    }

    const consensus = match.consensus || {};
    let signalHtml = '';
    if (consensus.signal) {
        const sigClass = consensus.signal.includes('极强') ? 'signal-strong'
                       : consensus.signal.includes('不确定') ? 'signal-none' : 'signal-weak';
        signalHtml = `<span class="signal-badge ${sigClass}">${consensus.signal}</span>`;
    }

    // Settlement summary
    let settleSummary = '';
    if (match.settled) {
        const totals = {};
        for (const [a, models] of Object.entries(match.bet_details || {})) {
            totals[a] = Object.values(models).reduce((s, x) => s + (x.profit || 0), 0);
        }
        const parts = Object.entries(ANALYSTS).map(([slug, info]) => {
            const v = totals[slug] || 0;
            return `<span style="color:${info.color};font-weight:600;">${info.name}</span>
                <span style="font-family:var(--font-mono);color:${v>=0?'#10B981':'#EF4444'}">${v>=0?'+':''}${v}</span>`;
        });
        settleSummary = `<div style="font-size:0.78rem;margin-top:6px;display:flex;gap:16px;flex-wrap:wrap;">${parts.join('')}</div>`;
    }

    const analystHtml = match.has_predict
        ? Object.entries(ANALYSTS).map(([slug,info]) => renderAnalystPanel(slug, info, match)).join('')
        : `<div class="no-predict"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:36px;height:36px;opacity:0.2;"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg><p style="font-size:0.85rem;">待 AI 分析</p></div>`;

    return `
    <div class="match-card">
        <div class="match-header">
            <div>
                <div class="match-teams">
                    <span class="match-team-name">${match.team_a}</span>
                    <span class="match-score-badge ${isLive?'live':''}">${scoreText}</span>
                    <span class="match-team-name">${match.team_b}</span>
                </div>
                <div class="match-meta">
                    ${ICONS.calendar} ${match.stage||''}
                    <span class="match-meta-dot"></span>${match.kickoff_at?.slice(0,10)||''}
                    <span class="match-meta-dot"></span>${ICONS.mapPin} ${match.venue||'待定'}
                    <span class="status-badge ${statusClass}">${isLive?'<span class="status-dot live"></span>':''}${statusText}${resultLabel}</span>
                </div>
                ${settleSummary}
            </div>
            ${signalHtml}
        </div>
        <div class="analyst-panels">${analystHtml}</div>
    </div>`;
}

// ═══════════ Analyst Panel (PNG avatar) ═══════════
function renderAnalystPanel(slug, info, match) {
    const bets = match.bets?.[slug] || { H: [], D: [], A: [] };
    const comments = match.comments?.[slug] || {};
    const betDetails = match.bet_details?.[slug] || {};
    const settled = match.settled;

    const allVotes = [];
    for (const [side, models] of Object.entries(bets))
        for (const model of models) allVotes.push({ model, side });

    const counts = { H: bets.H.length, D: bets.D.length, A: bets.A.length };
    const verdict = counts.H >= counts.D && counts.H >= counts.A ? 'H' : counts.D >= counts.A ? 'D' : 'A';
    const sideLabels = { H: `${match.team_a}胜`, D: '平局', A: `${match.team_b}胜` };

    const voteTags = allVotes.map(v => {
        let hitClass = '';
        if (match.score && match.score.team_a != null) {
            const actual = match.score.team_a > match.score.team_b ? 'H'
                         : match.score.team_a < match.score.team_b ? 'A' : 'D';
            hitClass = v.side === actual ? 'hit' : 'miss';
        }
        return `<span class="model-tag ${hitClass}">${v.model}: ${sideLabels[v.side]}</span>`;
    }).join('');

    const commentEntries = Object.entries(comments).filter(([,t]) => t && t.trim());
    const commentHtml = commentEntries.map(([model, text]) => {
        const isLong = text.length > 120;
        const preview = isLong ? text.slice(0, 120).replace(/\n/g,' ') + '…' : text;
        return `<div class="analyst-comment${isLong?' truncatable':''}" data-model="${model}" data-analyst="${slug}" data-full="${text.replace(/"/g,'&quot;').replace(/\n/g,'<br>')}" onclick="showCommentDetail(this)" title="点击查看完整分析">
            <strong>${model}:</strong> <span>${preview}</span>
            ${isLong ? '<div class="comment-expand-hint"><svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> 点击展开完整分析（' + text.length + '字）→</div>' : ''}
        </div>`;
    }).join('');

    const betHtml = renderBetDetails(betDetails, settled);

    return `
    <div class="analyst-panel ${slug}">
        <div class="analyst-header">
            <img src="${info.avatar}" alt="${info.name}" class="analyst-avatar ${slug}" width="40" height="40">
            <div>
                <div class="analyst-name">${info.name}</div>
                <div class="analyst-title">${info.title}</div>
            </div>
        </div>
        <span class="analyst-verdict ${slug}">${ICONS.target} ${sideLabels[verdict]} · ${counts[verdict]}/${allVotes.length}票</span>
        <div class="model-votes">${voteTags || '<span style="font-size:0.7rem;color:var(--text-muted);">--</span>'}</div>
        ${commentHtml}
        ${betHtml}
    </div>`;
}

// ═══════════ Bet Details (odds + settlement) ═══════════
// ═══════════ Comment Detail Modal ═══════════
var prevFocusedEl = null;

function closeModal(overlay) {
    if (!overlay) return;
    overlay.remove();
    if (prevFocusedEl) { prevFocusedEl.focus(); prevFocusedEl = null; }
}

function showCommentDetail(el) {
    var model = el.dataset.model;
    var analyst = el.dataset.analyst;
    var fullText = el.dataset.full;
    var info = ANALYSTS[analyst] || {};

    prevFocusedEl = document.activeElement;

    var overlay = document.createElement('div');
    overlay.className = 'comment-modal-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', info.name + ' · ' + model + ' 分析详情');
    overlay.addEventListener('click', function(e) { if (e.target === overlay) closeModal(overlay); });

    overlay.innerHTML = '<div class="comment-modal" style="position:relative;">' +
        '<button class="cm-close" aria-label="关闭" type="button">&times;</button>' +
        '<h3 style="color:' + (info.color||'#fff') + '">' + info.name + ' · ' + info.title + '</h3>' +
        '<div class="cm-subtitle">' + model + ' 分析详情 · ' + fullText.length + '字</div>' +
        '<div class="cm-text">' + fullText.replace(/\n/g, '<br>') + '</div>' +
    '</div>';
    document.body.appendChild(overlay);

    // Bind close button
    var closeBtn = overlay.querySelector('.cm-close');
    closeBtn.addEventListener('click', function() { closeModal(overlay); });

    // Focus trap: focus the close button
    closeBtn.focus();
}

// Close modal on Escape
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
        var overlay = document.querySelector('.comment-modal-overlay');
        closeModal(overlay);
    }
});

function renderBetDetails(betDetails, settled) {
    if (!betDetails || Object.keys(betDetails).length === 0)
        return '<div class="bet-details"><span style="color:var(--text-muted);font-size:0.72rem;">暂无下注明细</span></div>';

    let html = '<div class="bet-details"><div class="bet-details-title">下注明细 · 500元/人</div>';

    for (const [modelSlug, info] of Object.entries(betDetails)) {
        const bets = Array.isArray(info) ? info : (info.bets || []);
        const profit = (typeof info.profit === 'number') ? info.profit : null;
        if (bets.length === 0) continue;

        html += `<div class="bet-model-group"><div class="bet-model-label">${modelSlug}</div>`;

        for (const bet of bets) {
            const playName = PLAY_NAMES[bet.play] || bet.play;
            const optLabel = OPTION_LABELS[bet.option] || bet.option;
            const odds = bet.odds || null;
            const isHit = bet.hit === true;
            const hasResult = bet.payout !== undefined;
            const oddsStr = odds ? ` @${odds.toFixed(2)}` : '';

            let resultHtml = '';
            if (settled && hasResult) {
                resultHtml = isHit
                    ? `<span class="bet-result win">+${bet.payout - bet.amount}</span>`
                    : `<span class="bet-result lose">-${bet.amount}</span>`;
            } else if (odds) {
                resultHtml = `<span style="color:var(--text-muted);font-size:0.7rem;">待结算</span>`;
            } else {
                resultHtml = `<span style="color:var(--text-muted);font-size:0.7rem;">--</span>`;
            }

            html += `
            <div class="bet-row">
                <span class="bet-play">${playName}${oddsStr}</span>
                <span class="bet-option">${optLabel}</span>
                <span class="bet-amount">${bet.amount}元</span>
                ${resultHtml}
            </div>`;
        }

        if (profit !== null) {
            const cls = profit >= 0 ? 'positive' : 'negative';
            html += `<div class="bet-summary"><span>小计</span><span class="${cls}">${profit>=0?'+':''}${profit}元</span></div>`;
        }
        html += '</div>';
    }
    html += '</div>';
    return html;
}

// ═══════════ KPI Aggregation (Overview Tab) ═══════════
function renderKpis() {
    var grid = document.getElementById('kpi-grid');
    if (!grid) return;

    var settled = 0, pending = 0, totalProfit = 0;
    var totalCorrect = 0, totalBets = 0;

    for (var i = 0; i < allMatches.length; i++) {
        var m = allMatches[i];
        if (m.settled) settled++;
        if (!m.has_predict) continue;
        if (!m.score || m.score.team_a == null) {
            pending++;
        }
    }

    // Sum profit + accuracy from balanceTrends (single source of truth)
    if (balanceTrends && balanceTrends.analysts) {
        for (var a in balanceTrends.analysts) {
            for (var k in balanceTrends.analysts[a]) {
                var v = balanceTrends.analysts[a][k];
                if (v && v.length) totalProfit += v[v.length - 1];
            }
        }
    }

    // Accuracy from accuracyStats
    for (var m2 in accuracyStats) {
        for (var a2 in accuracyStats[m2]) {
            totalCorrect += accuracyStats[m2][a2].correct;
            totalBets += accuracyStats[m2][a2].total;
        }
    }
    var accPct = totalBets > 0 ? Math.round(totalCorrect / totalBets * 100) : null;
    var profitClass = totalProfit > 0 ? 'positive' : (totalProfit < 0 ? 'negative' : '');
    var profitSign = totalProfit > 0 ? '+' : '';
    var profitTxt = Math.round(totalProfit).toLocaleString('en-US');

    var kpis = [
        { label: '已结算', value: settled, sub: '场', cls: '' },
        { label: '总盈亏', value: profitSign + profitTxt, sub: '元 · 9路合计', cls: profitClass },
        { label: '整体命中率', value: accPct == null ? '--' : accPct + '%', sub: totalBets ? totalCorrect + ' / ' + totalBets : '暂无数据', cls: '' },
        { label: '待预测/进行中', value: pending, sub: '场', cls: '' },
    ];

    grid.innerHTML = kpis.map(function(k) {
        return '<div class="kpi-card">' +
            '<div class="kpi-label">' + k.label + '</div>' +
            '<div class="kpi-value ' + k.cls + '">' + k.value + '</div>' +
            '<div class="kpi-sub">' + k.sub + '</div>' +
        '</div>';
    }).join('');

    // Predictions tab count badge
    var predCount = document.getElementById('top-tab-count-pred');
    if (predCount) predCount.textContent = String(allMatches.length);
}

// ═══════════ Analyst Compare (Tab 3) — 9 routes, sorted by profit ═══════════
function renderAnalystCompare() {
    var grid = document.getElementById('analyst-compare');
    if (!grid) return;

    // Build all 9 routes
    var routes = [];
    for (var slug in ANALYSTS) {
        for (var i = 0; i < MODELS.length; i++) {
            var model = MODELS[i];
            routes.push(computeRoute(slug, model));
        }
    }
    routes.sort(function(a, b) { return b.profit - a.profit; });

    var html = routes.map(function(r, idx) {
        var info = ANALYSTS[r.slug] || {};
        var modelLabel = MODEL_LABELS[r.model] || r.model;
        var modelBg = MODEL_COLOR_BG[r.model] || '#2563EB';
        var profitCls = r.profit > 0 ? 'positive' : (r.profit < 0 ? 'negative' : '');
        var profitSign = r.profit > 0 ? '+' : '';
        var profitTxt = Math.round(r.profit).toLocaleString('en-US');
        var accColor = r.accPct >= 60 ? 'var(--green)' : r.accPct >= 40 ? 'var(--gold)' : 'var(--red)';
        var rank = idx + 1;
        var rankCls = rank === 1 ? 'rank-gold' : rank === 2 ? 'rank-silver' : rank === 3 ? 'rank-bronze' : '';
        // mini sparkline (24-wide compact)
        var sparkSvg = buildMiniSpark(r.trend, r.profit);

        return '<article class="ac-row" data-slug="' + r.slug + '" data-model="' + r.model + '">' +
            '<button class="ac-row-head" type="button" aria-expanded="false" onclick="toggleRouteRow(this)">' +
                '<span class="ac-rank ' + rankCls + '">' + rank + '</span>' +
                '<img class="ac-avatar" src="' + info.avatar + '" alt="' + info.name + '">' +
                '<span class="ac-route-name">' +
                    '<span class="ac-analyst">' + info.name + '</span>' +
                    '<span class="ac-route-sub">' + info.title + '</span>' +
                '</span>' +
                '<span class="ac-model-tag" style="background:' + modelBg + ';">' +
                    '<span class="ac-model-logo">' + MODEL_LOGOS[r.model] + '</span>' +
                    '<span>' + modelLabel + '</span>' +
                '</span>' +
                '<span class="ac-spark">' + sparkSvg + '</span>' +
                '<span class="ac-acc">' +
                    '<span class="ac-acc-pct">' + (r.totalBets ? r.accPct + '%' : '--') + '</span>' +
                    '<span class="ac-acc-bar-wrap"><span class="ac-acc-bar" style="width:' + (r.totalBets ? r.accPct : 0) + '%;background:' + accColor + ';"></span></span>' +
                    '<span class="ac-acc-detail">' + r.totalBets + ' 注</span>' +
                '</span>' +
                '<span class="ac-profit ' + profitCls + '">' + profitSign + profitTxt + '</span>' +
                '<svg class="ac-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>' +
            '</button>' +
            '<div class="ac-row-body" hidden></div>' +
        '</article>';
    }).join('');

    grid.innerHTML = html;
}

function buildMiniSpark(trend, profit) {
    if (!trend || trend.length < 2) return '<svg viewBox="0 0 60 24" preserveAspectRatio="none"></svg>';
    var W = 60, H = 24, P = 2;
    var lo = Math.min.apply(null, trend), hi = Math.max.apply(null, trend);
    if (lo === hi) { lo -= 50; hi += 50; }
    var pad = (hi - lo) * 0.1;
    lo -= pad; hi += pad;
    var pts = trend.map(function(v, i) {
        var x = P + (i / (trend.length - 1)) * (W - 2 * P);
        var y = P + (H - 2 * P) * (1 - (v - lo) / (hi - lo));
        return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    var color = profit >= 0 ? 'var(--green)' : 'var(--red)';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

function toggleRouteRow(btn) {
    var row = btn.closest('.ac-row');
    if (!row) return;
    var body = row.querySelector('.ac-row-body');
    var open = btn.getAttribute('aria-expanded') === 'true';
    if (open) {
        btn.setAttribute('aria-expanded', 'false');
        body.hidden = true;
        row.classList.remove('open');
    } else {
        // Lazy fill on first open
        if (!body.dataset.filled) {
            body.innerHTML = buildRouteDetailHtml(row.dataset.slug, row.dataset.model);
            body.dataset.filled = '1';
        }
        btn.setAttribute('aria-expanded', 'true');
        body.hidden = false;
        row.classList.add('open');
    }
}

function buildRouteDetailHtml(slug, model) {
    var info = ANALYSTS[slug] || {};
    var r = computeRoute(slug, model);
    var profitCls = r.profit > 0 ? 'positive' : (r.profit < 0 ? 'negative' : '');
    var profitSign = r.profit > 0 ? '+' : '';

    var kpis = [
        { label: '总盈亏', value: profitSign + Math.round(r.profit), cls: profitCls, sub: '元' },
        { label: 'ROI', value: (r.roi > 0 ? '+' : '') + r.roi + '%', cls: r.roi > 0 ? 'positive' : (r.roi < 0 ? 'negative' : ''), sub: '回报率' },
        { label: '总投注', value: Math.round(r.totalStake), cls: '', sub: '元' },
        { label: '命中率', value: r.totalBets ? r.accPct + '%' : '--', cls: '', sub: r.totalBets ? r.hitBets + ' / ' + r.totalBets : '暂无' },
        { label: '平均赔率', value: r.avgOdds ? r.avgOdds.toFixed(2) : '--', cls: '', sub: r.oddsCount + ' 注' },
        { label: '最大单场', value: (r.bestMatchProfit > 0 ? '+' : '') + Math.round(r.bestMatchProfit), cls: r.bestMatchProfit > 0 ? 'positive' : '', sub: r.bestMatchLabel },
    ];
    var kpiHtml = kpis.map(function(k) {
        return '<div class="rd-kpi"><div class="rd-kpi-label">' + k.label + '</div>' +
            '<div class="rd-kpi-value ' + k.cls + '">' + k.value + '</div>' +
            '<div class="rd-kpi-sub">' + k.sub + '</div></div>';
    }).join('');

    var playOrder = ['SPF', 'RQSPF', 'BF', 'JQS', 'BQC'];

    var stakeBars = '';
    playOrder.forEach(function(p) {
        var d = r.plays[p];
        if (!d || !d.stake) return;
        var pct = d.stake / r.totalStake * 100;
        stakeBars += '<div class="rd-bar-row">' +
            '<span class="rd-bar-label">' + (PLAY_NAMES[p] || p) + '</span>' +
            '<span class="rd-bar-wrap"><span class="rd-bar" style="width:' + pct + '%;background:var(--primary);"></span></span>' +
            '<span class="rd-bar-val">' + Math.round(d.stake) + ' (' + pct.toFixed(0) + '%)</span>' +
        '</div>';
    });

    var accBars = '';
    playOrder.forEach(function(p) {
        var d = r.plays[p];
        if (!d || !d.total) return;
        var pct = Math.round(d.hit / d.total * 100);
        var color = pct >= 60 ? 'var(--green)' : pct >= 40 ? 'var(--gold)' : 'var(--red)';
        accBars += '<div class="rd-bar-row">' +
            '<span class="rd-bar-label">' + (PLAY_NAMES[p] || p) + '</span>' +
            '<span class="rd-bar-wrap"><span class="rd-bar" style="width:' + pct + '%;background:' + color + ';"></span></span>' +
            '<span class="rd-bar-val">' + pct + '% (' + d.hit + '/' + d.total + ')</span>' +
        '</div>';
    });

    var profitRows = '';
    playOrder.forEach(function(p) {
        var d = r.plays[p];
        if (!d || !d.total) return;
        var profit = d.returns - d.stake;
        var cls = profit > 0 ? 'positive' : (profit < 0 ? 'negative' : '');
        var sign = profit > 0 ? '+' : '';
        profitRows += '<div class="rd-prof-row">' +
            '<span>' + (PLAY_NAMES[p] || p) + '</span>' +
            '<span>投 ' + Math.round(d.stake) + '</span>' +
            '<span>回 ' + Math.round(d.returns) + '</span>' +
            '<span class="' + cls + '" style="font-weight:600">' + sign + Math.round(profit) + '</span>' +
        '</div>';
    });

    var recentHtml = r.recent.map(function(c) {
        return '<span class="compare-recent-cell ' + c + '" title="' + (c==='hit'?'命中':c==='miss'?'未中':'无数据') + '"></span>';
    }).join('');

    var spark = '';
    if (r.trend.length >= 2) {
        var W = 320, H = 60, P = 4;
        var lo = Math.min.apply(null, r.trend), hi = Math.max.apply(null, r.trend);
        if (lo === hi) { lo -= 50; hi += 50; }
        var pad = (hi - lo) * 0.1;
        lo -= pad; hi += pad;
        var pts = r.trend.map(function(v, i) {
            var x = P + (i / (r.trend.length - 1)) * (W - 2*P);
            var y = P + (H - 2*P) * (1 - (v - lo) / (hi - lo));
            return x.toFixed(1) + ',' + y.toFixed(1);
        }).join(' ');
        var lastClass = r.profit >= 0 ? 'var(--green)' : 'var(--red)';
        spark = '<svg class="rd-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
            '<polyline points="' + pts + '" fill="none" stroke="' + lastClass + '" stroke-width="2"/>' +
        '</svg>';
    }

    return '<div class="rd-kpi-grid">' + kpiHtml + '</div>' +
        (spark ? '<div class="rd-section"><div class="rd-section-title">盈亏走势</div>' + spark + '</div>' : '') +
        (stakeBars ? '<div class="rd-section"><div class="rd-section-title">投注类型分布</div>' + stakeBars + '</div>' : '') +
        (accBars ? '<div class="rd-section"><div class="rd-section-title">各玩法命中率</div>' + accBars + '</div>' : '<div class="rd-section"><div class="rd-section-title">各玩法命中率</div><div class="rd-empty">暂无已结算数据</div></div>') +
        (profitRows ? '<div class="rd-section"><div class="rd-section-title">各玩法盈亏贡献</div><div class="rd-prof-head"><span>玩法</span><span>投入</span><span>回收</span><span>盈亏</span></div>' + profitRows + '</div>' : '') +
        '<div class="rd-section"><div class="rd-section-title">最近 8 场战绩</div><div class="compare-recent">' + recentHtml + '</div></div>';
}

// Aggregate one route (analyst × model) — used by both compact card and detail modal
function computeRoute(slug, model) {
    var r = {
        slug: slug, model: model,
        profit: 0, totalStake: 0, totalReturn: 0,
        totalBets: 0, hitBets: 0,
        plays: {},          // { SPF: { stake, returns, hit, total }, ... }
        recent: [],         // recent N hit/miss flags
        oddsSum: 0, oddsCount: 0,
        bestMatchProfit: -Infinity, bestMatchLabel: '',
        worstMatchProfit: Infinity, worstMatchLabel: '',
        trend: [],          // balance over time for sparkline
    };
    if (balanceTrends && balanceTrends.analysts && balanceTrends.analysts[slug] && balanceTrends.analysts[slug][model]) {
        r.trend = balanceTrends.analysts[slug][model].slice();
        if (r.trend.length) r.profit = r.trend[r.trend.length - 1];
    }
    for (var i = 0; i < allMatches.length; i++) {
        var m = allMatches[i];
        if (!m.has_predict || !m.bet_details) continue;
        var info = m.bet_details[slug] && m.bet_details[slug][model];
        if (!info) continue;
        var bets = Array.isArray(info) ? info : (info.bets || []);
        var matchProfit = (typeof info.profit === 'number') ? info.profit : null;
        if (matchProfit !== null && m.settled) {
            if (matchProfit > r.bestMatchProfit) { r.bestMatchProfit = matchProfit; r.bestMatchLabel = m.team_a + ' vs ' + m.team_b; }
            if (matchProfit < r.worstMatchProfit) { r.worstMatchProfit = matchProfit; r.worstMatchLabel = m.team_a + ' vs ' + m.team_b; }
        }
        for (var j = 0; j < bets.length; j++) {
            var b = bets[j];
            r.totalStake += b.amount || 0;
            if (b.odds) { r.oddsSum += b.odds; r.oddsCount++; }
            var play = b.play;
            if (!r.plays[play]) r.plays[play] = { stake: 0, returns: 0, hit: 0, total: 0 };
            r.plays[play].stake += b.amount || 0;
            if (m.settled && b.payout !== undefined) {
                r.totalBets++;
                r.plays[play].total++;
                r.totalReturn += b.payout || 0;
                r.plays[play].returns += b.payout || 0;
                if (b.hit) { r.hitBets++; r.plays[play].hit++; }
            }
        }
    }
    if (r.bestMatchProfit === -Infinity)  { r.bestMatchProfit = 0; r.bestMatchLabel = '--'; }
    if (r.worstMatchProfit === Infinity) { r.worstMatchProfit = 0; r.worstMatchLabel = '--'; }
    r.accPct = r.totalBets > 0 ? Math.round(r.hitBets / r.totalBets * 100) : 0;
    r.roi = r.totalStake > 0 ? Math.round((r.totalReturn - r.totalStake) / r.totalStake * 100) : 0;
    r.avgOdds = r.oddsCount > 0 ? (r.oddsSum / r.oddsCount) : 0;
    r.recent = computeRouteRecentHits(slug, model, 8);
    return r;
}

function computeRouteRecentHits(slug, model, n) {
    var out = [];
    var settled = allMatches.filter(function(m) { return m.score && m.score.team_a != null && m.has_predict && m.bet_details && m.bet_details[slug] && m.bet_details[slug][model]; });
    settled = settled.slice(-n);
    for (var i = 0; i < settled.length; i++) {
        var m = settled[i];
        var info = m.bet_details[slug][model];
        var bets = Array.isArray(info) ? info : (info.bets || []);
        // Use SPF bet outcome as the headline win/loss, fallback to overall match profit sign
        var spf = bets.find ? bets.find(function(b) { return b.play === 'SPF'; }) : null;
        if (spf && typeof spf.hit === 'boolean') out.push(spf.hit ? 'hit' : 'miss');
        else if (typeof info.profit === 'number') out.push(info.profit > 0 ? 'hit' : info.profit < 0 ? 'miss' : '');
        else out.push('');
    }
    while (out.length < n) out.unshift('');
    return out;
}

// ═══════════ Route Detail Modal ═══════════
// (deprecated — replaced by inline-expand `toggleRouteRow` + `buildRouteDetailHtml`)



function computeRecentHits(slug, n) {
    // For each settled match (most recent N), aggregate the analyst's vote across 3 models;
    // count as 'hit' if majority of models hit, 'miss' if not, '' if no prediction.
    var out = [];
    var settled = allMatches.filter(function(m) { return m.score && m.score.team_a != null && m.has_predict; });
    settled = settled.slice(-n);
    for (var i = 0; i < settled.length; i++) {
        var m = settled[i];
        var actual = m.score.team_a > m.score.team_b ? 'H' : m.score.team_a < m.score.team_b ? 'A' : 'D';
        var bets = (m.bets && m.bets[slug]) || { H: [], D: [], A: [] };
        var hitCount = 0, totalModels = 0;
        for (var side in bets) {
            for (var j = 0; j < bets[side].length; j++) {
                totalModels++;
                if (side === actual) hitCount++;
            }
        }
        if (totalModels === 0) out.push('');
        else if (hitCount * 2 >= totalModels) out.push('hit');
        else out.push('miss');
    }
    // Pad with empty cells if fewer than n
    while (out.length < n) out.unshift('');
    return out;
}

// ═══════════ Top Tabs (3 module switch) ═══════════
function bindTopTabs() {
    var tabs = document.querySelectorAll('.top-tab');
    if (!tabs.length) return;

    function activate(panelId) {
        tabs.forEach(function(t) {
            var on = t.dataset.panel === panelId;
            t.classList.toggle('active', on);
            t.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        document.querySelectorAll('.tab-panel').forEach(function(p) {
            p.classList.toggle('active', p.id === 'panel-' + panelId);
        });
        if (window.history && window.history.replaceState) {
            var url = new URL(window.location);
            url.hash = panelId === 'predictions' ? '' : '/' + panelId;
            window.history.replaceState({}, '', url);
        }
    }

    tabs.forEach(function(t) {
        t.addEventListener('click', function() { activate(this.dataset.panel); });
    });

    // Initial state from URL hash
    var hash = window.location.hash.replace(/^#\/?/, '');
    if (hash === 'overview' || hash === 'analysts' || hash === 'predictions') {
        activate(hash);
    }
    // Otherwise default (Predictions, set by HTML) stays
}

// ═══════════ Hero Row: Next Match + Signal Board ═══════════
function renderHero() {
    var host = document.getElementById('hero-row');
    if (!host) return;

    // Find earliest unfinished match
    var now = Date.now();
    var upcoming = allMatches.filter(function(m) {
        return !m.score || m.score.team_a == null;
    });
    upcoming.sort(function(a, b) { return new Date(a.kickoff_at) - new Date(b.kickoff_at); });

    var next = upcoming[0];
    var nextHtml = '';
    if (next) {
        var t = new Date(next.kickoff_at).getTime();
        var diff = t - now;
        var status = '';
        if (diff <= 0) status = '<span class="hero-live"><span class="status-dot live"></span>进行中</span>';
        else if (diff < 86400000) status = '<span class="hero-soon">' + fmtCountdown(diff) + '后开赛</span>';
        else status = '<span class="hero-soon">' + fmtCountdown(diff) + '后开赛</span>';

        var consensus = next.consensus || {};
        var verdicts = consensus.verdicts || {};
        var counts = { H: 0, D: 0, A: 0 };
        for (var k in verdicts) { if (counts[verdicts[k]] != null) counts[verdicts[k]]++; }
        var sideLabels = { H: next.team_a + '胜', D: '平局', A: next.team_b + '胜' };
        var voteHtml = '';
        var sigClass = 'signal-none';
        if (consensus.signal) {
            sigClass = consensus.signal.indexOf('极强') >= 0 ? 'signal-strong'
                     : consensus.signal.indexOf('不确定') >= 0 ? 'signal-none' : 'signal-weak';
        }

        // Per-analyst vote chips
        var analystVotes = '';
        for (var slug in ANALYSTS) {
            var v = verdicts[slug];
            var info = ANALYSTS[slug];
            analystVotes += '<div class="hero-vote"><img src="' + info.avatar + '" alt="' + info.name + '" class="hero-vote-avatar"><span class="hero-vote-name">' + info.name + '</span><span class="hero-vote-pick">' + (v ? sideLabels[v] : '--') + '</span></div>';
        }

        nextHtml =
            '<div class="hero-card hero-next">' +
                '<div class="hero-card-header">' +
                    '<span class="hero-eyebrow">下一场比赛</span>' +
                    status +
                '</div>' +
                '<div class="hero-match">' +
                    '<span class="hero-team">' + next.team_a + '</span>' +
                    '<span class="hero-vs">VS</span>' +
                    '<span class="hero-team">' + next.team_b + '</span>' +
                '</div>' +
                '<div class="hero-sub">' + (next.stage || '') + ' · ' + next.kickoff_at.slice(0, 16).replace('T', ' ') + (next.venue ? ' · ' + next.venue : '') + '</div>' +
                (consensus.signal ? '<div class="hero-signal-row"><span class="signal-badge ' + sigClass + '">' + consensus.signal + '</span></div>' : '') +
                '<div class="hero-votes">' + analystVotes + '</div>' +
            '</div>';
    } else {
        nextHtml = '<div class="hero-card hero-next hero-empty"><span class="hero-eyebrow">下一场比赛</span><div class="no-predict">暂无未开赛的比赛</div></div>';
    }

    // Strong signals board: top N upcoming matches with strong/weak signals
    var strong = upcoming.filter(function(m) { return m.consensus && m.consensus.signal && m.consensus.signal.indexOf('不确定') < 0; }).slice(0, 5);
    var sigRowsHtml = strong.length ? strong.map(function(m) {
        var v = (m.consensus && m.consensus.verdicts) || {};
        var counts = { H: 0, D: 0, A: 0 };
        for (var k in v) { if (counts[v[k]] != null) counts[v[k]]++; }
        var pick = counts.H >= counts.D && counts.H >= counts.A ? 'H' : counts.D >= counts.A ? 'D' : 'A';
        var pickLabel = pick === 'H' ? '主胜' : pick === 'A' ? '客胜' : '平局';
        var pickTeam = pick === 'H' ? m.team_a : pick === 'A' ? m.team_b : '平局';
        var sigClass = m.consensus.signal.indexOf('极强') >= 0 ? 'signal-strong' : 'signal-weak';
        var ko = new Date(m.kickoff_at);
        var dateStr = (ko.getMonth() + 1) + '/' + ko.getDate() + ' ' + String(ko.getHours()).padStart(2, '0') + ':' + String(ko.getMinutes()).padStart(2, '0');
        return '<div class="signal-row">' +
            '<div class="signal-row-match"><span class="signal-row-teams">' + m.team_a + ' <span class="signal-row-vs">vs</span> ' + m.team_b + '</span><span class="signal-row-date">' + dateStr + '</span></div>' +
            '<div class="signal-row-pick"><span class="signal-row-pick-team">' + pickTeam + '</span><span class="signal-row-pick-tag">推 ' + pickLabel + '</span></div>' +
            '<span class="signal-badge ' + sigClass + '" style="font-size:0.62rem;padding:2px 8px;">' + (m.consensus.signal.indexOf('极强') >= 0 ? '极强 9/9' : '一致') + '</span>' +
        '</div>';
    }).join('') : '<div class="no-predict" style="padding:24px;">暂无强信号比赛</div>';

    var signalBoardHtml =
        '<div class="hero-card hero-signals">' +
            '<div class="hero-card-header">' +
                '<span class="hero-eyebrow">强信号榜</span>' +
                '<span class="hero-count">' + strong.length + ' 场</span>' +
            '</div>' +
            '<div class="signal-board">' + sigRowsHtml + '</div>' +
        '</div>';

    host.innerHTML = nextHtml + signalBoardHtml;
}

function fmtCountdown(ms) {
    if (ms <= 0) return '已开始';
    var d = Math.floor(ms / 86400000);
    var h = Math.floor((ms % 86400000) / 3600000);
    var m = Math.floor((ms % 3600000) / 60000);
    if (d > 0) return d + ' 天 ' + h + ' 小时';
    if (h > 0) return h + ' 小时 ' + m + ' 分';
    return m + ' 分钟';
}

// ═══════════ Model Showdown (Overview) ═══════════
function renderModelShowdown() {
    var host = document.getElementById('model-showdown');
    if (!host) return;

    var ad = (balanceTrends && balanceTrends.analysts) || {};

    var html = '';
    for (var i = 0; i < MODELS.length; i++) {
        var model = MODELS[i];
        var label = MODEL_LABELS[model] || model;
        var bg = MODEL_COLOR_BG[model] || '#2563EB';

        // Aggregate per-analyst figures for this model
        var totalProfit = 0, totalCorrect = 0, totalBets = 0;
        var perAnalyst = [];
        for (var slug in ANALYSTS) {
            var v = ad[slug] && ad[slug][model];
            var p = (v && v.length) ? v[v.length - 1] : 0;
            totalProfit += p;
            var s = accuracyStats[model] && accuracyStats[model][slug];
            if (s) { totalCorrect += s.correct; totalBets += s.total; }
            perAnalyst.push({ slug: slug, name: ANALYSTS[slug].name, profit: p });
        }
        var accPct = totalBets > 0 ? Math.round(totalCorrect / totalBets * 100) : null;
        // Best analyst
        perAnalyst.sort(function(a, b) { return b.profit - a.profit; });
        var top = perAnalyst[0];
        var profitCls = totalProfit > 0 ? 'positive' : (totalProfit < 0 ? 'negative' : '');
        var profitSign = totalProfit > 0 ? '+' : '';

        var perAnalystHtml = perAnalyst.map(function(a) {
            var c = a.profit > 0 ? 'positive' : (a.profit < 0 ? 'negative' : '');
            var s = a.profit > 0 ? '+' : '';
            return '<div class="ms-analyst"><span class="ms-analyst-name">' + a.name + '</span><span class="ms-analyst-profit ' + c + '">' + s + Math.round(a.profit) + '</span></div>';
        }).join('');

        html += '<div class="ms-card">' +
            '<div class="ms-head" style="background:' + bg + ';">' +
                '<span class="ms-logo">' + MODEL_LOGOS[model] + '</span>' +
                '<span class="ms-name">' + label + '</span>' +
            '</div>' +
            '<div class="ms-body">' +
                '<div class="ms-profit-row">' +
                    '<div><div class="ms-profit-label">总盈亏</div><div class="ms-profit ' + profitCls + '">' + profitSign + Math.round(totalProfit) + '</div></div>' +
                    '<div><div class="ms-profit-label">命中率</div><div class="ms-profit">' + (accPct == null ? '--' : accPct + '%') + '</div></div>' +
                '</div>' +
                '<div class="ms-section-title">最佳搭档</div>' +
                '<div class="ms-best">' + (top ? top.name + ' · ' + (top.profit >= 0 ? '+' : '') + Math.round(top.profit) : '--') + '</div>' +
                '<div class="ms-section-title">三分析师下表现</div>' +
                '<div class="ms-analysts">' + perAnalystHtml + '</div>' +
            '</div>' +
        '</div>';
    }
    host.innerHTML = html;
}

// ═══════════ Calendar Heatmap (Overview) ═══════════
function renderHeatmap() {
    var host = document.getElementById('heatmap-card');
    if (!host) return;

    // Collect settled matches with their date + 9-route total profit
    var byDate = {};  // 'YYYY-MM-DD' → { profit, count, matches: [] }
    for (var i = 0; i < allMatches.length; i++) {
        var m = allMatches[i];
        if (!m.settled || !m.bet_details) continue;
        var dateKey = (m.kickoff_at || '').slice(0, 10);
        if (!dateKey) continue;
        var profit = 0;
        for (var slug in m.bet_details) {
            for (var model in m.bet_details[slug]) {
                var info = m.bet_details[slug][model];
                if (typeof info.profit === 'number') profit += info.profit;
            }
        }
        if (!byDate[dateKey]) byDate[dateKey] = { profit: 0, count: 0, matches: [] };
        byDate[dateKey].profit += profit;
        byDate[dateKey].count++;
        byDate[dateKey].matches.push(m.team_a + ' vs ' + m.team_b);
    }

    // Build a 30-day window ending today (or last match date if newer)
    var dates = Object.keys(byDate);
    var today = new Date();
    var endDate = today;
    if (dates.length) {
        var lastMatch = new Date(Math.max.apply(null, dates.map(function(d) { return new Date(d).getTime(); })));
        if (lastMatch > today) endDate = lastMatch;
    }
    var days = 30;
    var cells = [];
    var maxAbs = 1;
    for (var j = days - 1; j >= 0; j--) {
        var d = new Date(endDate);
        d.setDate(d.getDate() - j);
        var key = d.toISOString().slice(0, 10);
        var rec = byDate[key];
        if (rec) maxAbs = Math.max(maxAbs, Math.abs(rec.profit));
        cells.push({ key: key, date: d, rec: rec || null });
    }

    var cellsHtml = cells.map(function(c) {
        if (!c.rec) {
            return '<div class="hm-cell hm-empty" title="' + c.key + ' · 无比赛"></div>';
        }
        var ratio = Math.min(1, Math.abs(c.rec.profit) / maxAbs);
        var alpha = 0.15 + ratio * 0.85;
        var color = c.rec.profit >= 0 ? 'rgba(22,163,74,' + alpha.toFixed(2) + ')' : 'rgba(220,38,38,' + alpha.toFixed(2) + ')';
        var sign = c.rec.profit >= 0 ? '+' : '';
        var title = c.key + ' · ' + c.rec.count + ' 场 · ' + sign + Math.round(c.rec.profit) + '元\n' + c.rec.matches.join(', ');
        return '<div class="hm-cell" style="background:' + color + ';" title="' + title + '"></div>';
    }).join('');

    // Legend & summary
    var totalDays = cells.filter(function(c) { return c.rec; }).length;
    var positiveDays = cells.filter(function(c) { return c.rec && c.rec.profit > 0; }).length;
    var negativeDays = cells.filter(function(c) { return c.rec && c.rec.profit < 0; }).length;
    var startLabel = cells[0].date.getMonth() + 1 + '/' + cells[0].date.getDate();
    var endLabel = cells[cells.length - 1].date.getMonth() + 1 + '/' + cells[cells.length - 1].date.getDate();

    host.innerHTML =
        '<div class="hm-summary">' +
            '<div><span class="hm-summary-label">区间</span><span class="hm-summary-val">' + startLabel + ' — ' + endLabel + '</span></div>' +
            '<div><span class="hm-summary-label">有比赛</span><span class="hm-summary-val">' + totalDays + ' 天</span></div>' +
            '<div><span class="hm-summary-label">盈利日</span><span class="hm-summary-val positive">' + positiveDays + '</span></div>' +
            '<div><span class="hm-summary-label">亏损日</span><span class="hm-summary-val negative">' + negativeDays + '</span></div>' +
        '</div>' +
        '<div class="hm-grid">' + cellsHtml + '</div>' +
        '<div class="hm-legend">' +
            '<span class="hm-legend-label">少 ←</span>' +
            '<span class="hm-legend-cell" style="background:rgba(220,38,38,0.85);"></span>' +
            '<span class="hm-legend-cell" style="background:rgba(220,38,38,0.45);"></span>' +
            '<span class="hm-legend-cell" style="background:rgba(220,38,38,0.18);"></span>' +
            '<span class="hm-legend-cell hm-empty"></span>' +
            '<span class="hm-legend-cell" style="background:rgba(22,163,74,0.18);"></span>' +
            '<span class="hm-legend-cell" style="background:rgba(22,163,74,0.45);"></span>' +
            '<span class="hm-legend-cell" style="background:rgba(22,163,74,0.85);"></span>' +
            '<span class="hm-legend-label">→ 多</span>' +
            '<span class="hm-legend-spacer"></span>' +
            '<span class="hm-legend-label" style="margin-left:auto;color:var(--red);">亏损</span>' +
            '<span class="hm-legend-label" style="color:var(--green);">盈利</span>' +
        '</div>';
}
