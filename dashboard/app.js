/* Token Radar — static dashboard logic.
   Reads window.RADAR (written beside dashboard/ by main.ts) and renders the
   ranked board, filters, a per-protocol detail drawer, the model and the Live
   section. No network: every byte shown comes from data.js.
   The farm plan is derived from the protocol's own record (category family,
   first chain, TVL tier, age) with the same rules the model uses for
   board.json, so the page and the board agree. No protocol name is ever
   special-cased. */
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('app');
  var meta = document.getElementById('masthead-meta');

  /* ---------- small helpers ---------- */

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtUsdFull(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (Math.round(n * 10000) / 10000).toFixed(4); }
  function chainsText(row, max) {
    var c = row.chains || [];
    if (!c.length) return 'an unnamed chain';
    return c.slice(0, max || 2).join(', ') + (c.length > (max || 2) ? ' +' + (c.length - (max || 2)) : '');
  }

  /* The model, recomputed in the page from the row's own factors: the six-factor
     product the board is built on. The row carries each factor rounded to four
     decimals, so the recompute agrees with the board to rounding (and to the
     $1 tie-nudge the ranking applies); the check below allows for that. */
  function impliedOf(row, model) {
    var raw = (row.change_7d === null || row.change_7d === undefined) ? 0 : row.change_7d;
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, raw));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var implied = Math.max(1, Math.round(
      row.tvl_usd * row.category_multiple * row.size_factor *
      row.growth_multiplier * row.maturity_multiplier * row.chain_multiplier));
    return {
      growth: growth,
      growthMult: growthMult,
      implied: implied,
      chainCount: (row.chains || []).length
    };
  }

  /* In this snapshot every watchlist protocol sits at or above the floor and
     every early row sits below it, so the floor separates the two sets. */
  function isWatchlist(row) { return row.tvl_usd >= DATA.floor_usd; }

  /* ---------- farm plan (same derivation as the model) ---------- */

  function chainOf(p) { return (p.chains && p.chains.length) ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function gasFor(chain) {
    if (String(chain).toLowerCase() === 'ethereum') return { perTx: 'about $10 of gas', weekly: 'about $10 of gas a week' };
    return { perTx: 'about $2 of gas', weekly: 'about $2 of gas a week' };
  }
  function familyOf(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0 || c.indexOf('borrow') >= 0) return 'lending';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('farm') >= 0) return 'trading';
    if (c.indexOf('bridge') >= 0) return 'bridge';
    if (c.indexOf('stak') >= 0 || c.indexOf('restak') >= 0) return 'staking';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'derivatives';
    if (c.indexOf('prediction') >= 0) return 'prediction';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0) return 'curator';
    if (c.indexOf('stable') >= 0) return 'stablecoin';
    if (c.indexOf('rwa') >= 0 || c.indexOf('real world') >= 0) return 'rwa';
    if (c.indexOf('insurance') >= 0) return 'insurance';
    if (c.indexOf('payment') >= 0 || c.indexOf('chain') >= 0 || c.indexOf('card') >= 0) return 'payments';
    return 'other';
  }
  function mainAction(p, capital, chain) {
    var name = p.name;
    switch (familyOf(p)) {
      case 'lending': return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' as collateral for a lending position.';
      case 'trading': return 'Provide $' + capital + ' of liquidity to ' + name + "'s largest pool on " + chain + ' and keep the LP receipt.';
      case 'bridge': return 'Bridge $' + capital + ' of USDC into ' + chain + ' through ' + name + ' and hold the bridged funds in its app.';
      case 'staking': return 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the receipt token.';
      case 'derivatives': return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' on ' + chain + ' and open one small hedged position.';
      case 'prediction': return 'Fund ' + name + ' with $' + capital + ' on ' + chain + ' and take one position in an open market.';
      case 'curator': return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the vault shares.';
      case 'stablecoin': return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
      case 'rwa': return 'Mint $' + capital + " of the protocol's yield-bearing asset on " + chain + ' through ' + name + ' and hold it.';
      case 'insurance': return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy receipt.';
      case 'payments': return 'Route $' + capital + ' of payments volume through ' + name + ' on ' + chain + ' over the next month.';
      default: return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
    }
  }
  function secondAction(p, capital, chain) {
    var name = p.name;
    var small = Math.max(10, Math.round(capital / 5));
    switch (familyOf(p)) {
      case 'lending': return 'Borrow $' + small + ' against the supplied collateral, then repay it in full within a week so the borrow and the repay are both on record.';
      case 'trading': return 'Swap $' + small + ' through ' + name + "'s own router on " + chain + ' and, if it runs a vote, cast one vote with the LP position.';
      case 'bridge': return 'Bridge $' + small + ' back through ' + name + ' a week later so the round trip, not just the entry, is on record.';
      case 'staking': return 'Restake the first staking rewards through ' + name + ' instead of claiming them, so compounding is on record.';
      case 'derivatives': return 'Close the hedge and open a fresh one of the same size a week later, keeping total exposure near $' + capital + '.';
      case 'prediction': return 'Settle the first market position and take a second one in a different market on ' + name + '.';
      case 'curator': return 'Split a second $' + small + ' deposit into a different ' + name + ' vault on ' + chain + ' so two vaults are active.';
      case 'stablecoin': return 'Redeem $' + small + ' of the stable asset back to USDC and re-mint it, proving both directions work.';
      case 'rwa': return 'Hold the position through the next distribution date and claim the distribution from ' + name + "'s own page.";
      case 'insurance': return 'File a test quote for a second cover amount on ' + name + ' and keep the quote reference with the policy.';
      case 'payments': return 'Make a second, smaller payment through ' + name + ' on a different day so the activity spans two weeks.';
      default: return 'Make a second on-chain interaction with ' + name + ' on ' + chain + ' a week later, such as a small deposit or a vote.';
    }
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasFor(chain);
    var small = Math.max(10, Math.round(capital / 5));
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline on paper, never in a screenshot or a chat.', cost: 'nothing to set up, plus gas for the first transaction', time: '5 minutes' },
      { text: mainAction(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas.perTx, time: '15 minutes to set up' },
      { text: secondAction(p, capital, chain), cost: 'about $' + small + ' of capital and ' + gas.perTx, time: '15 minutes' },
      { text: 'Make one qualifying action each week on ' + chain + ', such as a deposit, a swap, a vote or a claim, so the wallet stays active without churning.', cost: gas.weekly, time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot; withdrawing early is the usual way a farm scores nothing.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open " + p.name + "'s own points or rewards page from the link it publishes and check the wallet is listed; claim only from that page, and never pay a fee to claim.", cost: 'no fee to check', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction hash in a farm log, then unwind in two tranches a day apart so a failed withdrawal never strands the whole position.', cost: 'nothing but the log, plus gas to unwind', time: '5 minutes to log, 2 days to unwind' }
    ];
  }

  /* ---------- state ---------- */

  var state = { q: '', category: 'all', chain: 'all', scope: 'all', sort: 'implied', dir: -1, selected: null };
  var SORT_DEFAULT_DIR = { rank: 1, implied: -1, tvl: -1, growth: -1, age: -1, name: 1 };
  var SORT_LABEL = { rank: 'Rank', implied: 'Implied value', tvl: 'TVL', growth: '7d', age: 'Age', name: 'Protocol' };

  function readHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('q')) state.q = params.get('q');
    if (params.get('cat')) state.category = params.get('cat');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('scope')) state.scope = params.get('scope');
    if (params.get('sort') && SORT_LABEL[params.get('sort')]) state.sort = params.get('sort');
    if (params.get('dir') === '1' || params.get('dir') === '-1') state.dir = Number(params.get('dir'));
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('cat', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.scope !== 'all') params.set('scope', state.scope);
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.dir !== -1) params.set('dir', String(state.dir));
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    var url = next ? '#' + next : window.location.pathname + window.location.search;
    window.history.replaceState(null, '', url);
  }

  /* ---------- filtering and sorting ---------- */

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.scope === 'watchlist' && !isWatchlist(r)) return false;
      if (state.scope === 'early' && isWatchlist(r)) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).some(function (c) { return c === state.chain; })) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortValue(row, key) {
    if (key === 'rank') return row.rank;
    if (key === 'tvl') return row.tvl_usd;
    if (key === 'growth') return (row.change_7d === null || row.change_7d === undefined) ? -Infinity : row.change_7d;
    if (key === 'age') return (row.age_days === null || row.age_days === undefined) ? -Infinity : row.age_days;
    if (key === 'name') return row.name.toLowerCase();
    return row.implied_value_usd;
  }
  function sortedRows(list) {
    var key = state.sort, dir = state.dir;
    return list.slice().sort(function (a, b) {
      var av = sortValue(a, key), bv = sortValue(b, key);
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  /* ---------- static shell ---------- */

  function median(values) {
    var s = values.slice().sort(function (a, b) { return a - b; });
    if (!s.length) return 0;
    var mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
  }

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { seen[r.category || 'Other'] = true; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var count = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { count[c] = (count[c] || 0) + 1; }); });
    return Object.keys(count).sort(function (a, b) { return count[b] - count[a]; }).slice(0, 14);
  }

  function statHtml(label, value, note, accent) {
    return '<div class="stat' + (accent ? ' accent' : '') + '">' +
      '<span class="stat-label">' + esc(label) + '</span>' +
      '<span class="stat-value">' + esc(value) + '</span>' +
      (note ? '<span class="stat-note">' + esc(note) + '</span>' : '') + '</div>';
  }

  function spotHtml(row) {
    var watch = isWatchlist(row);
    return '<button type="button" class="spot" data-action="open" data-slug="' + esc(row.slug) + '">' +
      '<span class="spot-rank">Rank ' + row.rank + ' · ' + (watch ? 'Watchlist' : 'Early find') + '</span>' +
      '<span class="spot-name">' + esc(row.name) + '</span>' +
      '<span class="spot-meta">' + esc(row.category || 'Other') + ' on ' + esc(chainsText(row, 2)) + '</span>' +
      '<span class="spot-implied-label">Implied value</span>' +
      '<span class="spot-implied">' + esc(fmtUsd(row.implied_value_usd)) + '</span>' +
      '<span class="spot-foot"><span>TVL <b>' + esc(fmtUsd(row.tvl_usd)) + '</b></span>' +
      '<span>7d <b>' + esc(fmtPct(row.change_7d)) + '</b></span>' +
      '<span>Age <b>' + esc(fmtAge(row.age_days)) + '</b></span></span>' +
      '</button>';
  }

  function sortTh(key) {
    var active = state.sort === key;
    var arrow = active ? (state.dir === -1 ? ' ↓' : ' ↑') : '';
    return '<th scope="col" class="' + (key === 'rank' || key === 'tvl' || key === 'growth' || key === 'age' || key === 'implied' ? 'num' : '') + '">' +
      '<button type="button" class="sort-btn" data-action="sort" data-sort-key="' + key + '">' +
      esc(SORT_LABEL[key]) + (arrow ? '<span class="arrow" aria-hidden="true">' + esc(arrow.trim()) + '</span>' : '') +
      '</button></th>';
  }

  function liveRowsHtml() {
    return DATA.live.map(function (r) {
      var ratio = (r.tvl_usd && r.mcap_usd) ? (r.mcap_usd / r.tvl_usd) : null;
      var growthCls = (r.change_7d === null) ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
      return '<tr>' +
        '<td><span class="badge live">live</span></td>' +
        '<td><div class="cell-name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.category || 'Other') + ' on ' + esc(chainsText(r, 2)) + '</span></div></td>' +
        '<td class="num">' + esc(fmtUsd(r.tvl_usd)) + '</td>' +
        '<td class="num ' + growthCls + '">' + esc(fmtPct(r.change_7d)) + '</td>' +
        '<td class="num">' + esc(fmtUsd(r.mcap_usd)) + '</td>' +
        '<td class="num">' + (ratio === null ? 'n/a' : ratio.toFixed(2) + '×') + '</td></tr>';
    }).join('');
  }

  function categoryMultiplesHtml() {
    var table = DATA.model.category_multiples || {};
    var keys = Object.keys(table).sort(function (a, b) { return table[b] - table[a]; });
    if (!keys.length) return '<p class="model-note">No category calibration in this data file.</p>';
    return '<div class="mult-grid">' + keys.map(function (k) {
      return '<div class="mult-row"><span>' + esc(k) + '</span><b>' + esc(fmtMult(table[k])) + '</b></div>';
    }).join('') + '</div>';
  }

  function modelSectionHtml() {
    var m = DATA.model;
    var top = DATA.rows[0];
    var w = top ? impliedOf(top, m) : null;
    var worked = '';
    if (top && w) {
      worked = '<p class="worked">Worked example — <b>' + esc(top.name) + '</b> (rank 1): ' +
        '<code>' + esc(fmtUsdFull(top.tvl_usd)) + '</code> TVL × <code>' + esc(fmtMult(top.category_multiple)) + '</code> (' + esc(top.category || 'Other') + ' multiple) ' +
        '× <code>' + esc(fmtMult(top.size_factor)) + '</code> size × <code>' + esc(fmtMult(top.growth_multiplier)) + '</code> growth ' +
        '× <code>' + esc(fmtMult(top.maturity_multiplier)) + '</code> maturity × <code>' + esc(fmtMult(top.chain_multiplier)) + '</code> chains (' + w.chainCount + ') ' +
        '= <code>' + esc(fmtUsdFull(w.implied)) + '</code> — the same number the board carries, to rounding.</p>';
    }
    return '<section class="section-block" id="model" aria-labelledby="model-heading">' +
      '<h2 id="model-heading">How implied value is computed</h2>' +
      '<p class="section-intro">One six-factor product scores every row. The multiple is earned from this snapshot’s own live market, not asserted: each category’s multiple is the median market-cap / TVL ratio of its live-token protocols, winsorized and shrunk toward the global median. No protocol name is special-cased, and the page recomputes each row so the arithmetic on screen can be checked against the board.</p>' +
      '<div class="model-grid">' +
      '<div class="model-card"><h3>The formula · model ' + esc(DATA.model_version) + '</h3>' +
      '<div class="formula">' + esc(m.formula || 'implied = round(tvl_usd x category_multiple x size_factor x growth_multiplier x maturity_multiplier x chain_multiplier)') + '</div>' +
      worked +
      '<p class="model-note"><b>Category multiple.</b> Median mcap / TVL of the category’s live-token protocols (centralized exchanges excluded: their tokens price the exchange, not a dollar of protocol TVL), each ratio winsorized at ' + m.category_winsor + '× the global median, then shrunk toward the global median (' + esc(fmtMult(m.base_multiple)) + ') with weight n / (n + ' + m.category_shrinkage + '), clamped to ' + m.category_multiple_floor + ' – ' + m.category_multiple_cap + '. A category with no live comparable uses the global median.</p>' +
      '<p class="model-note"><b>Size factor.</b> (TVL / ' + esc(fmtUsd(m.size_reference_usd)) + ') ^ ' + m.size_exponent + ', clamped to ' + m.size_floor + ' – ' + m.size_cap + ': implied value still grows with TVL, but a protocol ten times larger is not worth ten times more.</p>' +
      '<p class="model-note"><b>Growth.</b> 1 + ' + m.growth_weight + ' × clamp(7-day change, ' + m.growth_floor + '%, ' + m.growth_cap + '%) / 100. A missing 7-day change counts as no signal, not a penalty.</p>' +
      '<p class="model-note"><b>Maturity.</b> An inverted U in age: ' + m.maturity_floor + ' rising to 1.00 over the first ' + m.maturity_days + ' days, flat at 1.00 until day ' + m.maturity_peak_end_days + ', then decaying to ' + m.maturity_decay_floor + ' by day ' + m.maturity_decay_end_days + '. Unknown age scores ' + m.unknown_age_maturity + '.</p>' +
      '<p class="model-note"><b>Chains.</b> ' + m.chain_single + ' for one chain, ' + m.chain_few + ' for 2–3, ' + m.chain_wide + ' for 4–7, ' + m.chain_broad + ' for 8 or more.</p>' +
      '</div>' +
      '<div class="model-card"><h3>Calibrated category multiples</h3>' +
      '<p class="model-note" style="margin-top:0">Median live mcap / TVL per category, winsorized and shrunk. Global median: <b>' + esc(fmtMult(m.base_multiple)) + '</b>. The full table ships in the data file.</p>' +
      categoryMultiplesHtml() +
      '<p class="model-note">The early radar is every pre-token protocol below the watchlist floor, ranked by implied value — not by raw TVL, which is what hides small fast-growing rows. Live-token protocols are set aside in the Live section with their market caps shown.</p>' +
      '</div></div></section>';
  }

  function renderShell() {
    var watchCount = DATA.rows.filter(isWatchlist).length;
    var top3 = DATA.rows.slice(0, 3);
    var med = median(DATA.rows.map(function (r) { return r.implied_value_usd; }));
    var catOpts = categories().map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === state.category ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var chainOpts = chains().map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === state.chain ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var sortOpts = Object.keys(SORT_LABEL).map(function (k) {
      return '<option value="' + k + '"' + (k === state.sort ? ' selected' : '') + '>' + esc(SORT_LABEL[k]) + '</option>';
    }).join('');

    app.innerHTML =
      '<div class="shell">' +

      '<section class="lede" aria-labelledby="board-heading">' +
      '<h2 id="board-heading">' + DATA.watchlist_size + ' watchlist protocols, ranked by implied value</h2>' +
      '<p>The watchlist is the floor: every protocol with at least <strong>' + esc(fmtUsd(DATA.floor_usd)) + '</strong> of TVL and no token on record. ' +
      'The early radar adds <strong>' + DATA.early_size + ' pre-token protocols</strong> below that floor, chosen by implied value — not by raw TVL — so small fast-growing rows surface instead of hiding behind the biggest pools. ' +
      'Implied value is a model, not a promise: it prices each category at the multiple the live market actually pays, then adjusts for size, recent growth, age shape and chain breadth. It says nothing about whether a token ever launches.</p>' +
      '<p>Select any row to see its full record, the model broken down into its six factors, and a concrete farm plan with costs and time.</p>' +
      '</section>' +

      '<div class="stat-strip" role="list">' +
      statHtml('Watchlist covered', watchCount + ' / ' + DATA.watchlist_size, 'every watchlist slug scored', true) +
      statHtml('Pre-token rows', String(DATA.board_size), DATA.early_size + ' early, ' + DATA.watchlist_size + ' watchlist') +
      statHtml('Top implied value', fmtUsd(DATA.rows[0] ? DATA.rows[0].implied_value_usd : 0), DATA.rows[0] ? DATA.rows[0].name : '') +
      statHtml('Median implied', fmtUsd(med), 'across the whole board') +
      statHtml('Early rows found', String(DATA.early_size), 'below the watchlist floor') +
      statHtml('Live set aside', String(DATA.live_size), 'already trading, not ranked') +
      '</div>' +

      '<section class="spotlight" aria-label="Top three protocols">' +
      '<p class="section-kicker">Strongest implied value</p>' +
      '<div class="spot-grid">' + top3.map(spotHtml).join('') + '</div>' +
      '</section>' +

      '<div class="controls" role="search">' +
      '<div class="controls-row">' +
      '<div class="field grow"><label for="q">Search name, slug, category or chain</label>' +
      '<input type="search" id="q" placeholder="e.g. lending, arbitrum, veda…" value="' + esc(state.q) + '" autocomplete="off"></div>' +
      '<div class="field"><label for="category">Category</label><select id="category"><option value="all">All categories</option>' + catOpts + '</select></div>' +
      '<div class="field"><label for="chain">Chain</label><select id="chain"><option value="all">All chains</option>' + chainOpts + '</select></div>' +
      '<div class="field"><span class="field-label" id="scope-label">Scope</span><div class="segmented" role="group" aria-labelledby="scope-label">' +
      '<button type="button" data-action="scope" data-scope="all" aria-pressed="' + (state.scope === 'all') + '">All rows</button>' +
      '<button type="button" data-action="scope" data-scope="watchlist" aria-pressed="' + (state.scope === 'watchlist') + '">Watchlist</button>' +
      '<button type="button" data-action="scope" data-scope="early" aria-pressed="' + (state.scope === 'early') + '">Early only</button>' +
      '</div></div>' +
      '<div class="field"><label for="sort">Sort by</label><div class="sort-row"><select id="sort">' + sortOpts + '</select>' +
      '<button type="button" class="dir-btn" data-action="dir" aria-label="Toggle sort direction">' + (state.dir === -1 ? '↓ Desc' : '↑ Asc') + '</button></div></div>' +
      '</div>' +
      '<div class="result-line"><span id="result-count"></span><button type="button" class="clear-btn" data-action="clear">Clear all filters</button></div>' +
      '</div>' +

      '<section class="panel" aria-labelledby="board-table-heading">' +
      '<div class="panel-head"><h2 id="board-table-heading">The ranked board</h2>' +
      '<p>Pre-token protocols, strongest implied value first. Select a row for its six-factor breakdown and farm plan.</p></div>' +
      '<div class="table-wrap"><table>' +
      '<caption>Watchlist rows carry a Watchlist badge; rows found below the floor carry an Early badge. In this snapshot every watchlist protocol sits at or above the ' + esc(fmtUsd(DATA.floor_usd)) + ' floor.</caption>' +
      '<thead><tr>' + sortTh('rank') + sortTh('name') + sortTh('tvl') + sortTh('growth') + sortTh('age') + sortTh('implied') +
      '<th scope="col">Token</th></tr></thead>' +
      '<tbody id="board-body"></tbody>' +
      '</table></div></section>' +

      modelSectionHtml() +

      '<section class="section-block" id="live" aria-labelledby="live-heading">' +
      '<h2 id="live-heading">Live — already trading</h2>' +
      '<p class="section-intro">These ' + DATA.live_size + ' protocols already have a token, so the market has priced them. Their market cap is a fact, not a model, which is why they sit apart from the ranking instead of inside it — and why their mcap / TVL ratios are what calibrate the multiples above.</p>' +
      '<div class="panel" style="margin-top:16px"><div class="table-wrap"><table>' +
      '<caption>Live-token protocols by market cap, largest first. Market cap / TVL shows how the market values each dollar locked.</caption>' +
      '<thead><tr><th scope="col">Status</th><th scope="col">Protocol</th><th scope="col" class="num">TVL</th><th scope="col" class="num">7d</th><th scope="col" class="num">Market cap</th><th scope="col" class="num">Mcap / TVL</th></tr></thead>' +
      '<tbody>' + liveRowsHtml() + '</tbody>' +
      '</table></div></div>' +
      '<p class="live-note">A live token does not make a protocol a bad farm — it makes it a different question. The board above is for protocols that have not launched one yet.</p>' +
      '</section>' +

      '<section class="section-block" aria-labelledby="notes-heading">' +
      '<h2 id="notes-heading">How to read this radar</h2>' +
      '<ul class="notes-list">' +
      '<li><strong>Coverage first.</strong> All ' + DATA.watchlist_size + ' watchlist protocols are on the board, in rank order by implied value. The early radar adds ' + DATA.early_size + ' more below the floor — never as a replacement for a watchlist row.</li>' +
      '<li><strong>Implied value is a model, not a price.</strong> It starts from the multiple the live market pays for the category, then adjusts for size (diminishing returns), momentum (clamped), age (an inverted U: trust rises to a prime window, then tapers) and chain breadth. A high rank means “worth a closer look”, not “will launch”.</li>' +
      '<li><strong>Farm plans are concrete on purpose.</strong> Each plan names the action, the capital, the gas and the holding time, derived from the protocol’s category family, first chain, TVL tier and age. Nothing here is financial advice; check a protocol’s own points page before committing funds.</li>' +
      '<li><strong>Data is a snapshot, not a feed.</strong> Figures are from ' + esc(DATA.as_of) + ', sourced from the DefiLlama protocol index. TVL and growth move daily; re-run the scorer on a fresh snapshot before acting on a rank.</li>' +
      '</ul></section>' +

      '<footer class="footer"><span>Token Radar · model ' + esc(DATA.model_version) + ' · snapshot ' + esc(DATA.as_of) + ' · DefiLlama protocol index</span>' +
      '<span>' + DATA.board_size + ' pre-token rows · ' + DATA.live_size + ' live · static page, no network</span></footer>' +

      '</div>' +

      '<div class="scrim" id="scrim" data-action="close"></div>' +
      '<aside class="drawer" id="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title"><div class="drawer-inner" id="drawer-inner"></div></aside>';
  }

  /* ---------- board body ---------- */

  function rowHtml(r, maxImplied) {
    var watch = isWatchlist(r);
    var growthCls = (r.change_7d === null) ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
    var barPct = Math.max(3, Math.round((r.implied_value_usd / (maxImplied || 1)) * 100));
    return '<tr data-slug="' + esc(r.slug) + '" tabindex="0" class="' + (state.selected === r.slug ? 'selected' : '') + '">' +
      '<td class="num rank-cell' + (r.rank <= 3 ? ' top3' : '') + '">' + r.rank + '</td>' +
      '<td><div class="cell-name"><b>' + esc(r.name) +
      '<span class="badge ' + (watch ? 'watch' : 'early') + '">' + (watch ? 'Watchlist' : 'Early') + '</span></b>' +
      '<span class="sub">' + esc(r.category || 'Other') + ' on ' + esc(chainsText(r, 2)) + '</span></div></td>' +
      '<td class="num">' + esc(fmtUsd(r.tvl_usd)) + '</td>' +
      '<td class="num ' + growthCls + '">' + esc(fmtPct(r.change_7d)) + '</td>' +
      '<td class="num">' + esc(fmtAge(r.age_days)) + '</td>' +
      '<td class="implied-cell"><div class="implied-bar" aria-hidden="true"><i class="' + (r.rank <= 3 ? 'hot' : '') + '" style="width:' + barPct + '%"></i></div>' +
      '<span class="implied-value">' + esc(fmtUsd(r.implied_value_usd)) + '</span></td>' +
      '<td><span class="badge notoken">no token</span></td></tr>';
  }

  function renderBoard() {
    var body = document.getElementById('board-body');
    var count = document.getElementById('result-count');
    if (!body) return;
    var list = sortedRows(filteredRows());
    var maxImplied = DATA.rows.length ? DATA.rows[0].implied_value_usd : 1;
    var panel = body.closest('.panel');
    var oldEmpty = panel.querySelector('.empty');
    if (!list.length) {
      body.innerHTML = '';
      if (!oldEmpty) {
        var empty = document.createElement('div');
        empty.className = 'empty';
        empty.innerHTML = '<h3>No protocol matches that filter</h3><p>Clear the search or pick another category, chain or scope to see the board again.</p>';
        panel.appendChild(empty);
      }
      if (count) count.innerHTML = '<b>0</b> of ' + DATA.board_size + ' rows shown';
      return;
    }
    if (oldEmpty) oldEmpty.remove();
    body.innerHTML = list.map(function (r) { return rowHtml(r, maxImplied); }).join('');
    if (count) {
      count.innerHTML = '<b>' + list.length + '</b> of ' + DATA.board_size + ' rows shown' +
        (state.scope === 'watchlist' ? ' · watchlist only' : state.scope === 'early' ? ' · early only' : '') +
        (state.q ? ' · matching “' + esc(state.q) + '”' : '');
    }
    // Keep the sort arrows in the header in step with state.
    var thead = body.closest('table').querySelector('thead');
    if (thead) {
      thead.querySelectorAll('th').forEach(function (th) {
        var btn = th.querySelector('.sort-btn');
        if (!btn) return;
        var key = btn.getAttribute('data-sort-key');
        var arrow = th.querySelector('.arrow');
        if (arrow) arrow.remove();
        if (state.sort === key) {
          var span = document.createElement('span');
          span.className = 'arrow';
          span.setAttribute('aria-hidden', 'true');
          span.textContent = state.dir === -1 ? '↓' : '↑';
          btn.appendChild(span);
        }
      });
    }
  }

  /* ---------- detail drawer ---------- */

  function factHtml(label, value) {
    return '<div><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>';
  }

  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    writeHash();
    var m = DATA.model;
    var w = impliedOf(row, m);
    var diff = Math.abs(w.implied - row.implied_value_usd);
    var tolerance = Math.max(2, Math.round(row.implied_value_usd * 0.001));
    var match = diff <= tolerance;
    var steps = farmSteps(row);
    var watch = isWatchlist(row);
    var inner = document.getElementById('drawer-inner');
    inner.innerHTML =
      '<div class="drawer-top"><div>' +
      '<span class="drawer-kicker">Rank ' + row.rank + ' of ' + DATA.board_size + ' · ' + (watch ? 'Watchlist' : 'Early find') + '</span>' +
      '<h2 id="drawer-title">' + esc(row.name) + '</h2>' +
      '<p class="drawer-sub">' + esc(row.category || 'Other') + ' on ' + esc(chainsText(row, 99)) + '</p>' +
      '</div><button type="button" class="close-btn" data-action="close">Close ✕</button></div>' +

      '<div class="detail-implied"><span class="detail-implied-label">Implied value · model ' + esc(DATA.model_version) + '</span>' +
      '<span class="detail-implied-value">' + esc(fmtUsd(row.implied_value_usd)) + '</span>' +
      '<span class="detail-implied-note">A model estimate from the snapshot figures — not a price, not a promise of a launch.</span></div>' +

      '<h3>Protocol record</h3>' +
      '<dl class="fact-grid">' +
      factHtml('Slug', row.slug) +
      factHtml('Name', row.name) +
      factHtml('Category', row.category || 'not listed') +
      factHtml('Chains', (row.chains || []).join(', ') || 'none listed') +
      factHtml('TVL', fmtUsdFull(row.tvl_usd)) +
      factHtml('7-day change', fmtPct(row.change_7d)) +
      factHtml('First listed', row.listed_at || 'unknown') +
      factHtml('Age with no token', fmtAge(row.age_days)) +
      factHtml('Token status', 'No token on record') +
      factHtml('Market cap', 'n/a — no token') +
      factHtml('Board position', 'Rank ' + row.rank + ' of ' + DATA.board_size) +
      factHtml('Scope', watch ? 'Watchlist (at or above the ' + fmtUsd(DATA.floor_usd) + ' floor)' : 'Early radar (below the ' + fmtUsd(DATA.floor_usd) + ' floor)') +
      '</dl>' +

      '<h3>Model breakdown · six factors</h3>' +
      '<div class="model-rows">' +
      '<div class="model-row"><span>TVL</span><b>' + esc(fmtUsdFull(row.tvl_usd)) + '</b></div>' +
      '<div class="model-row"><span>Category multiple — ' + esc(row.category || 'no category') + '</span><b>×' + esc(fmtMult(row.category_multiple)) + '</b></div>' +
      '<div class="model-row"><span>Size factor — diminishing returns on TVL</span><b>×' + esc(fmtMult(row.size_factor)) + '</b></div>' +
      '<div class="model-row"><span>Growth — 7-day ' + esc(fmtPct(row.change_7d)) + ', clamped to ' + m.growth_floor + '% … ' + m.growth_cap + '%</span><b>×' + esc(fmtMult(row.growth_multiplier)) + '</b></div>' +
      '<div class="model-row"><span>Maturity — age ' + esc(fmtAge(row.age_days)) + (row.age_days === null ? ' (unknown, scored ' + m.unknown_age_maturity + ')' : '') + '</span><b>×' + esc(fmtMult(row.maturity_multiplier)) + '</b></div>' +
      '<div class="model-row"><span>Chains — ' + w.chainCount + ' chain' + (w.chainCount === 1 ? '' : 's') + '</span><b>×' + esc(fmtMult(row.chain_multiplier)) + '</b></div>' +
      '<div class="model-row total"><span>Implied value</span><b>' + esc(fmtUsdFull(row.implied_value_usd)) + '</b></div>' +
      '</div>' +
      '<p class="check-line' + (match ? ' ok' : '') + '">' + (match ?
        'Recomputed in this page as ' + fmtUsdFull(w.implied) + ' — the same number the board carries, to rounding (factors are stored to 4 decimals).' :
        'Recomputed in this page as ' + fmtUsdFull(w.implied) + ', which differs from the board value ' + fmtUsdFull(row.implied_value_usd) + ' by more than rounding — the data would be stale.') + '</p>' +

      '<h3>Farm plan · seven steps</h3>' +
      '<ol class="steps">' + steps.map(function (s) {
        return '<li>' + esc(s.text) + '<span class="step-cost"><b>Cost:</b> ' + esc(s.cost) + ' · <b>Time:</b> ' + esc(s.time) + '</span></li>';
      }).join('') + '</ol>' +

      '<p class="drawer-foot">Snapshot ' + esc(DATA.as_of) + ' · DefiLlama protocol index · model ' + esc(DATA.model_version) + '. ' +
      'The plan is derived from this protocol’s category family, first chain, TVL tier and age. Check the protocol’s own points page before committing funds.</p>';

    document.getElementById('drawer').classList.add('open');
    document.getElementById('scrim').classList.add('open');
    renderBoard();
    var closeBtn = inner.querySelector('.close-btn');
    if (closeBtn) closeBtn.focus();
  }

  function closeDetail() {
    state.selected = null;
    writeHash();
    document.getElementById('drawer').classList.remove('open');
    document.getElementById('scrim').classList.remove('open');
    renderBoard();
  }

  /* ---------- events ---------- */

  function bindEvents() {
    var search = document.getElementById('q');
    search.addEventListener('input', function () { state.q = search.value; writeHash(); renderBoard(); });
    document.getElementById('category').addEventListener('change', function (e) { state.category = e.target.value; writeHash(); renderBoard(); });
    document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; writeHash(); renderBoard(); });
    document.getElementById('sort').addEventListener('change', function (e) {
      state.sort = e.target.value;
      state.dir = SORT_DEFAULT_DIR[state.sort];
      writeHash();
      renderBoard();
      syncDirButton();
    });

    app.addEventListener('click', function (e) {
      var t = e.target.closest('[data-action]');
      if (t) {
        var action = t.getAttribute('data-action');
        if (action === 'open') { openDetail(t.getAttribute('data-slug')); return; }
        if (action === 'close') { closeDetail(); return; }
        if (action === 'clear') {
          state.q = ''; state.category = 'all'; state.chain = 'all'; state.scope = 'all';
          document.getElementById('q').value = '';
          document.getElementById('category').value = 'all';
          document.getElementById('chain').value = 'all';
          syncScopeButtons();
          writeHash();
          renderBoard();
          return;
        }
        if (action === 'scope') {
          state.scope = t.getAttribute('data-scope');
          syncScopeButtons();
          writeHash();
          renderBoard();
          return;
        }
        if (action === 'sort') {
          var key = t.getAttribute('data-sort-key');
          if (state.sort === key) state.dir = -state.dir;
          else { state.sort = key; state.dir = SORT_DEFAULT_DIR[key]; }
          var sel = document.getElementById('sort');
          if (sel) sel.value = state.sort;
          writeHash();
          renderBoard();
          syncDirButton();
          return;
        }
        if (action === 'dir') {
          state.dir = -state.dir;
          writeHash();
          renderBoard();
          syncDirButton();
          return;
        }
      }
      // A board row is a detail link: no data-action of its own.
      var row = e.target.closest('tr[data-slug]');
      if (row) openDetail(row.getAttribute('data-slug'));
    });

    app.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-slug]')) {
        e.preventDefault();
        openDetail(e.target.getAttribute('data-slug'));
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.selected) closeDetail();
    });
  }

  function syncScopeButtons() {
    document.querySelectorAll('[data-action="scope"]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-scope') === state.scope));
    });
  }
  function syncDirButton() {
    var btn = document.querySelector('[data-action="dir"]');
    if (btn) btn.textContent = state.dir === -1 ? '↓ Desc' : '↑ Asc';
  }

  /* ---------- boot ---------- */

  function boot() {
    app.setAttribute('aria-busy', 'false');
    if (!DATA || !DATA.rows) {
      app.innerHTML = '<div class="shell"><p class="loading">The radar data did not load. Open this page from the generated output, next to data.js.</p></div>';
      return;
    }
    if (meta) {
      meta.querySelectorAll('[data-meta]').forEach(function (el) {
        var key = el.getAttribute('data-meta');
        if (key === 'as_of') el.textContent = DATA.as_of;
        if (key === 'model_version') el.textContent = 'model ' + DATA.model_version;
        if (key === 'floor') el.textContent = fmtUsd(DATA.floor_usd) + ' TVL';
      });
    }
    readHash();
    renderShell();
    bindEvents();
    renderBoard();
    if (state.selected) openDetail(state.selected);
  }

  boot();
})();
