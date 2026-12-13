/* Our Community: a phone-first Strep A update for families.
   All figures arrive already aggregated and worded from build_data.py;
   this file only chooses words and draws the screens. */
(function () {
  "use strict";

  var DATA = window.COMMUNITY_DATA;
  var KEY = "palm-tree-community";
  var ALERT_KEY = "palm-tree-alert-optin";   // holds the community id when the family opted in
  var ALERT_EVENT = "palm-tree:alert-optin"; // fired on window when the choice changes
  var PHONE_KEY = "palm-tree-alert-phone";   // the number given at sign-up (demo number only)
  var ASKED_KEY = "palm-tree-alert-asked";   // community id once the sign-up step has been answered
  var DEMO_PHONE = "0400 000 000";           // not a real number; nothing is ever dialled
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];

  var screen = document.getElementById("screen");
  var tabs = document.getElementById("tabs");
  var toast = document.getElementById("toast");

  var state = {
    community: null,
    month: DATA.now,
    tab: "month",
    speaking: false,
    signup: false
  };

  var LEVELS = {
    more: {
      word: "More than usual",
      forecast: "High",
      say: "More families than usual came to the clinic with skin sores or sore throats. Now is a good time to look at your kids' skin and ask about sore throats.",
      short: "more than usual"
    },
    usual: {
      word: "About usual",
      forecast: "Normal",
      say: "About the usual number of families came to the clinic with skin sores or sore throats. Keep looking at skin and asking about sore throats.",
      short: "about usual"
    },
    less: {
      word: "Less than usual",
      forecast: "Low",
      say: "Fewer families than usual came to the clinic with skin sores or sore throats. That can mean less sickness around, or that it was hard to get to the clinic. Sores and sore throats still need a check.",
      short: "less than usual"
    }
  };

  var ICON = {
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 5-5 4 4 7-8"/><path d="M14.500 7H20v5.500"/></svg>',
    usual: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9.500h14M5 14.500h14"/></svg>',
    less: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 8 5 5 4-4 7 8"/><path d="M14.500 17H20v-5.500"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 3.500h3l1.500 4-2 1.500a11 11 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2 2A15.500 15.500 0 0 1 4.500 5.500a2 2 0 0 1 2-2z"/></svg>',
    wx_more: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="11"/><g class="rays"><path d="M32 7v8M32 49v8M7 32h8M49 32h8M14.300 14.300l5.700 5.700M44 44l5.700 5.700M14.300 49.700 20 44M44 20l5.700-5.700"/></g></svg>',
    wx_usual: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="41" cy="22" r="8"/><path d="M41 7v4M56 22h-4M51.600 11.400l-2.800 2.800M30.400 11.400l2.800 2.800"/><path class="cloud" d="M19 52h26a9 9 0 0 0 .8-18 13 13 0 0 0-25-3A10.500 10.500 0 0 0 19 52z"/></svg>',
    wx_less: '<svg viewBox="0 0 64 64" aria-hidden="true"><path class="cloud" d="M17 46h28a10 10 0 0 0 .9-20 14.500 14.500 0 0 0-27.900-3.300A11.700 11.700 0 0 0 17 46z"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.500 3 3 5-6"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/></svg>',
    clinic: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v9H4z"/><path d="M12 11v6M9 14h6"/></svg>',
    speak: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16.500 9a4 4 0 0 1 0 6M19 6.500a7.500 7.500 0 0 1 0 11"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="2.500"/><circle cx="18" cy="6" r="2.500"/><circle cx="18" cy="18" r="2.500"/><path d="m8.200 11 7.600-4M8.200 13l7.600 4"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.500-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.500-7 10-7 10z"/></svg>',
    sore: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M9 39 25 11.500c2-3.500 6.200-4.600 9.500-2.700s4.400 6 2.500 9.500L21 46"/><circle class="spot" cx="27" cy="19" r="3.200"/><circle class="spot" cx="21.500" cy="29" r="2.400"/><circle class="spot" cx="30" cy="27.500" r="1.700"/></svg>',
    throat: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M18 5v13c0 4-3 6.200-8 8.200C6.800 27.500 5 30 5 34v9M30 5v13c0 4 3 6.200 8 8.200 3.200 1.300 5 3.800 5 7.800v9"/><circle class="spot" cx="24" cy="19" r="3.600"/><path d="M24 9.500v3M24 25.500v3M16.500 19h-0.100M31.500 19h0.100"/></svg>',
    joint: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 6v14l10 6 10 16M26 6v10"/><circle class="spot" cx="24" cy="24" r="5"/></svg>'
  };

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch];
    });
  }
  function monthName(ym) { return MONTHS[Number(ym.slice(5, 7)) - 1]; }
  function monthLabel(ym) { return monthName(ym) + " " + ym.slice(0, 4); }
  function dateLabel(iso) {
    return Number(iso.slice(8, 10)) + " " + MONTHS[Number(iso.slice(5, 7)) - 1] + " " + iso.slice(0, 4);
  }
  function community() {
    return DATA.communities.filter(function (c) { return c.id === state.community; })[0];
  }
  function hasPoct(c) { return !!c.poct_start; }
  function poctLive(c, ym) { return hasPoct(c) && c.poct_start.slice(0, 7) <= ym; }

  function testLine(c) {
    return hasPoct(c)
      ? "The test takes about an hour and treatment can start the same day."
      : "The clinic takes a swab and sends it to a lab. Come in early so care can start sooner.";
  }

  /* Circular run of months of one kind, e.g. "December to April". */
  function seasonRange(kind) {
    var s = DATA.season, n = s.length, start = -1, i;
    for (i = 0; i < n; i++) {
      if (s[i].kind === kind && s[(i + n - 1) % n].kind !== kind) { start = i; break; }
    }
    if (start < 0) { return ""; }
    var end = start;
    while (s[(end + 1) % n].kind === kind && (end + 1) % n !== start) { end = (end + 1) % n; }
    return s[start].month + " to " + s[end].month;
  }

  function showToast(msg, ms) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(showToast.t);
    showToast.t = setTimeout(function () { toast.classList.remove("show"); }, ms || 2600);
  }

  /* ---------- alert opt-in (hook for the family alert call module in alerts/) ---------- */

  // Connection line under the switch, reported by the alert module (if it is loaded).
  var ALERT_STATUS = {
    "relay": "Connected to the clinic.",
    "live": "Connected to the clinic.",
    "tab-only": "Demo: calls reach this device only.",
    "reconnecting": "Reconnecting to the clinic."
  };
  var alertStatus = "";

  function optedIn() {
    try { return !!state.community && localStorage.getItem(ALERT_KEY) === state.community; }
    catch (err) { return false; }
  }

  function alertDetail() {
    var c = state.community && community();
    return {
      optedIn: optedIn(),
      communityId: c ? c.id : null,
      communityName: c ? c.name : null,
      clinic: c ? c.clinic : null
    };
  }

  function announceOptIn() {
    try { window.dispatchEvent(new CustomEvent(ALERT_EVENT, { detail: alertDetail() })); }
    catch (err) { /* old browser */ }
  }

  function setOptIn(on) {
    try {
      if (on) { localStorage.setItem(ALERT_KEY, state.community); } else { localStorage.removeItem(ALERT_KEY); }
    } catch (err) { /* private mode */ }
    announceOptIn();
  }

  function phoneNumber() {
    try { return localStorage.getItem(PHONE_KEY) || DEMO_PHONE; } catch (err) { return DEMO_PHONE; }
  }

  function asked() {
    try { return !!state.community && localStorage.getItem(ASKED_KEY) === state.community; }
    catch (err) { return true; }
  }

  /* Sign up once (or turn calls off); after that the app listens in the background. */
  function signUp(on) {
    try {
      localStorage.setItem(ASKED_KEY, state.community);
      if (on) { localStorage.setItem(PHONE_KEY, DEMO_PHONE); }
    } catch (err) { /* private mode */ }
    setOptIn(on);
  }

  /* Quiet status line on "This month": Calls on · number · Change. */
  function callLine() {
    var on = optedIn();
    return '<div class="calls' + (on ? " on" : "") + '" id="alert-optin">' + ICON.phone +
      '<div class="calls-text">' + (on
        ? '<b>Calls on</b> · ' + esc(phoneNumber())
        : '<b>Calls off</b>') +
        '<span class="calls-conn" id="alert-status">' + (on ? esc(ALERT_STATUS[alertStatus] || "") : "") + '</span></div>' +
      '<button class="link-btn" id="calls-change">' + (on ? "Change" : "Turn on") + '</button></div>';
  }

  function renderSignup(c) {
    var on = optedIn();
    tabs.hidden = true;
    screen.innerHTML =
      '<p class="kicker">Stay in the loop</p>' +
      '<h1 class="title">Get a call from your clinic</h1>' +
      '<p class="lead">If something serious is happening in ' + esc(c.name) + ', ' + esc(c.clinic) +
        ' can ring you with a short spoken message. You do not need to keep checking the app.</p>' +
      '<section class="card signup">' +
        '<label class="field-label" for="su-phone">Your mobile number</label>' +
        '<input class="search field" id="su-phone" type="tel" value="' + esc(phoneNumber()) + '" readonly aria-describedby="su-phone-help">' +
        '<p class="small" id="su-phone-help">Demo number. It is not a real number and nothing is dialled.</p>' +
        '<label class="check"><input type="checkbox" id="su-consent" checked>' +
          '<span>Call me if something serious is happening in ' + esc(c.name) + '</span></label>' +
      '</section>' +
      '<button class="primary-btn" id="su-yes">' + ICON.phone + '<span>Yes, call me</span></button>' +
      '<button class="link-btn link-center" id="su-no">' + (on ? "Turn calls off" : "Not now") + '</button>' +
      '<p class="small" style="text-align:center">You can change this any time on the "This month" screen.</p>';
    var yes = document.getElementById("su-yes");
    var consent = document.getElementById("su-consent");
    consent.addEventListener("change", function () { yes.disabled = !consent.checked; });
    function done(turnOn) {
      signUp(turnOn);
      state.signup = false;
      render();
      screen.scrollTop = 0;
      showToast(turnOn ? "Calls are on for " + c.name + "." : "Calls are off. You can turn them on any time.");
    }
    yes.addEventListener("click", function () { done(true); });
    document.getElementById("su-no").addEventListener("click", function () { done(false); });
  }

  /* ---------- screens ---------- */

  function renderPicker() {
    tabs.hidden = true;
    screen.innerHTML =
      '<p class="kicker">Our Community</p>' +
      '<h1 class="title">Choose your community</h1>' +
      '<p class="lead">See what your clinic is sharing about skin sores and sore throats where you live.</p>' +
      '<input class="search" id="search" type="search" placeholder="Type a name" aria-label="Search for your community" autocomplete="off">' +
      '<div class="pick-list" id="pick-list"></div>';
    var list = document.getElementById("pick-list");
    function draw(q) {
      q = q.trim().toLowerCase();
      var items = DATA.communities.filter(function (c) {
        return !q || c.name.toLowerCase().indexOf(q) >= 0;
      });
      list.innerHTML = items.map(function (c) {
        return '<button class="pick" data-id="' + c.id + '"><span><b>' + esc(c.name) + '</b><small>' +
          esc(c.clinic) + '</small></span>' + ICON.chevron + '</button>';
      }).join("") || '<p class="small">No community with that name. Try fewer letters.</p>';
    }
    draw("");
    document.getElementById("search").addEventListener("input", function (e) { draw(e.target.value); });
    list.addEventListener("click", function (e) {
      var b = e.target.closest(".pick");
      if (!b) { return; }
      state.community = b.getAttribute("data-id");
      state.tab = "month";
      state.month = DATA.now;
      try { localStorage.setItem(KEY, state.community); } catch (err) { /* private mode */ }
      state.signup = !asked();
      render();
      screen.scrollTop = 0;
    });
  }

  function topbar(c) {
    return '<div class="topbar"><div class="place">' + ICON.pin + '<span>' + esc(c.name) +
      '</span></div><button class="link-btn" id="change">Change</button></div>';
  }

  function actions() {
    var can = "speechSynthesis" in window;
    return '<div class="actions">' +
      (can ? '<button class="act' + (state.speaking ? " on" : "") + '" id="speak">' + ICON.speak +
        '<span>' + (state.speaking ? "Stop" : "Read aloud") + '</span></button>' : "") +
      '<button class="act" id="share">' + ICON.share + '<span>Share with family</span></button></div>';
  }

  function renderMonth(c) {
    var idx = DATA.months.indexOf(state.month);
    var u = c.updates[state.month];
    var L = LEVELS[u.level];
    var isNow = state.month === DATA.now;

    // Forecast strip: the last 12 months ending at the chosen month, with the
    // same month a year earlier shown faintly underneath.
    var from = Math.max(0, idx - 11);
    var run = DATA.months.slice(from, idx + 1);
    var strip = run.map(function (ym, i) {
      var lv = c.updates[ym].level;
      var lastYm = (Number(ym.slice(0, 4)) - 1) + ym.slice(4);
      var last = c.updates[lastYm];
      return '<div class="fc-col' + (ym === state.month ? " now" : "") + '" style="--i:' + i + '" title="' +
        monthLabel(ym) + ": " + LEVELS[lv].forecast + (last ? ". A year earlier: " + LEVELS[last.level].forecast : "") + '">' +
        '<span class="fc-m">' + monthName(ym).slice(0, 1) + '</span>' +
        '<span class="fc-pill ' + lv + '"><i></i></span>' +
        '<span class="fc-last ' + (last ? last.level : "none") + '"><i></i></span></div>';
    }).join("");

    var streak = 1;
    while (idx - streak >= 0 && c.updates[DATA.months[idx - streak]].level === u.level) { streak++; }
    var trend;
    if (streak >= 3) {
      trend = "It has been " + L.short + " for " + Math.min(streak, 12) + " months in a row.";
    } else if (idx > 0 && c.updates[DATA.months[idx - 1]].level !== u.level) {
      trend = "The month before it was " + LEVELS[c.updates[DATA.months[idx - 1]].level].short + ".";
    } else {
      trend = "It was the same the month before.";
    }

    var visits = u.visits === "none"
      ? "No clinic visits for skin sores or sore throats were recorded in these three months."
      : "In these three months there were " + u.visits + " clinic visits for skin sores or sore throats.";

    var m = Number(state.month.slice(5, 7)) - 1;
    var kind = DATA.season[m].kind;
    var busy = seasonRange("busier"), quiet = seasonRange("quieter");
    var seasonSay = kind === "busier"
      ? monthName(state.month) + " is usually one of the busier months."
      : kind === "quieter"
        ? monthName(state.month) + " is usually one of the quieter months."
        : monthName(state.month) + " sits between the quieter and the busier months.";
    var maxRel = Math.max.apply(null, DATA.season.map(function (s) { return s.rel; }));
    var season = DATA.season.map(function (s, i) {
      return '<div class="col ' + s.kind + (i === m ? " now" : "") + '"><div class="bar" style="height:' +
        Math.round(46 * s.rel / maxRel) + 'px"></div><div class="lab">' + s.month.slice(0, 1) + '</div></div>';
    }).join("");

    screen.innerHTML =
      '<section class="fc-hero ' + u.level + '">' +
        '<div class="fc-top"><div class="place">' + ICON.pin + '<span>' + esc(c.name) + '</span></div>' +
          '<button class="link-btn" id="change">Change</button></div>' +
        '<div class="fc-step">' +
          '<button id="prev" aria-label="Earlier month"' + (idx === 0 ? " disabled" : "") + '>' + ICON.back + '</button>' +
          '<div class="when">' + monthLabel(state.month) + '<small>' + (isNow ? "Latest update" : "Earlier update") + '</small></div>' +
          '<button id="next" aria-label="Later month"' + (isNow ? " disabled" : "") + '>' + ICON.chevron + '</button>' +
        '</div>' +
        '<div class="fc-main">' +
          '<div class="fc-words">' +
            '<h1 class="fc-head" data-speak><span class="fc-label">Strep A<span class="vh">: </span></span>' +
              '<span class="fc-level">' + L.forecast + '</span></h1>' +
            '<p class="fc-sub" data-speak>' + L.word + ' for ' + esc(c.name) + ' this time of year</p>' +
          '</div>' +
          '<div class="fc-icon">' + ICON["wx_" + u.level] + '</div>' +
        '</div>' +
        '<div class="fc-band">' + ICON.check + '<span data-speak>Shared by ' + esc(c.clinic) + ' on ' + u.shared_on + '.</span></div>' +
      '</section>' +
      '<section class="card fc-card">' +
        '<h3>Your community, month by month</h3>' +
        '<div class="fc-strip" role="img" aria-label="Level for each of the last ' + run.length +
          ' months, with the same month a year earlier underneath">' + strip + '</div>' +
        '<div class="legend fc-legend"><span class="more"><i></i>High</span><span class="usual"><i></i>Normal</span>' +
          '<span class="less"><i></i>Low</span><span class="lastyear"><i></i>A year earlier</span></div>' +
        '<p class="fc-trend" data-speak>' + trend + '</p>' +
      '</section>' +
      '<button class="cta fc-cta" id="go-look">' + ICON.clinic +
        '<span><b data-speak>Sores or a sore throat? Come in today.</b>' +
        '<span data-speak>' + esc(c.clinic) + ' · ' + (hasPoct(c) ? "results in about an hour" : "come in early, swabs go to a lab") + '</span></span></button>' +
      callLine() +
      '<section class="card"><h3>What this means</h3>' +
        '<p data-speak>' + L.say + '</p>' +
        '<p class="small" style="margin-top:10px">' + visits + ' Each month looks at three months together and compares them with the same months in other years.</p>' +
      '</section>' +
      '<section class="card"><h3>Time of year</h3>' +
        '<p data-speak>' + seasonSay + ' Skin sores and sore throats are usually busier from ' + busy + ' and quieter from ' + quiet + '.</p>' +
        '<div class="season" role="img" aria-label="Usual pattern through the year across all clinics in the program">' + season + '</div>' +
        '<p class="small" style="margin-top:10px">Pattern across all clinics in the program. Sores and sore throats need a check in every season.</p>' +
      '</section>' +
      actions();

    document.getElementById("prev").addEventListener("click", function () { step(-1); });
    document.getElementById("next").addEventListener("click", function () { step(1); });
    document.getElementById("go-look").addEventListener("click", function () { go("look"); });
  }

  function renderLook(c) {
    screen.innerHTML = topbar(c) +
      '<p class="kicker">What to look out for</p>' +
      '<h1 class="title" data-speak>You know your kids best</h1>' +
      '<p class="lead" data-speak>Two things to look for. Both are common, and both can be treated.</p>' +
      '<section class="card sign"><div class="icon">' + ICON.sore + '</div><div>' +
        '<h3 data-speak>Skin sores</h3>' +
        '<p data-speak>Sores, scabs or crusty spots on the skin, often on arms and legs. They can be itchy, weepy or sore.</p></div></section>' +
      '<section class="card sign"><div class="icon">' + ICON.throat + '</div><div>' +
        '<h3 data-speak>Sore throat</h3>' +
        '<p data-speak>It hurts to swallow, or your child does not want to eat or drink. Sometimes there is a fever too.</p></div></section>' +
      '<section class="come">' +
        '<h3>What to do</h3>' +
        '<p data-speak>If your child has these, come to ' + esc(c.clinic) + '.</p>' +
        '<p data-speak>' + testLine(c) + '</p>' +
      '</section>' +
      '<section class="card"><h3>Simple steps</h3><ol class="steps">' +
        '<li data-speak>Look at your kids\' skin, like after a wash or a swim.</li>' +
        '<li data-speak>Ask if their throat is sore.</li>' +
        '<li data-speak>Come in early. No need to wait and see if it goes away.</li>' +
      '</ol></section>' +
      '<section class="card sign"><div class="icon">' + ICON.joint + '</div><div>' +
        '<h3 data-speak>Come in straight away</h3>' +
        '<p data-speak>If your child has sore or swollen joints, or a fever that will not go away.</p></div></section>' +
      '<section class="card"><h3>Why come early?</h3>' +
        '<p data-speak>Treating skin sores and sore throats early helps keep kids\' hearts strong.</p>' +
        '<p class="small" style="margin-top:8px">Across all clinics in the program, about ' + DATA.found_in_10 +
        ' in 10 tests find Strep A, at any time of year. Only the clinic can tell, with a test.</p>' +
      '</section>' +
      actions();
  }

  function renderClinic(c) {
    var u = c.updates[state.month];
    var testing;
    if (hasPoct(c)) {
      testing = '<div class="fact">' + ICON.clock + '<div><b data-speak>Test result in about an hour</b>' +
        '<span data-speak>On-the-spot Strep A testing at this clinic since ' + dateLabel(c.poct_start) + '.</span>' +
        (!poctLive(c, state.month) ? '<span>In ' + monthLabel(state.month) + ', before this, swabs went to a lab and took a few days.</span>' : "") +
        '</div></div>' +
        '<div class="fact">' + ICON.heart + '<div><b data-speak>Treatment can start the same day</b>' +
        '<span data-speak>You can wait at the clinic for the result.</span></div></div>';
    } else {
      testing = '<div class="fact">' + ICON.clock + '<div><b data-speak>Swabs go to a lab</b>' +
        '<span data-speak>This clinic does not have on-the-spot testing yet. Results take a few days, so come in early.</span></div></div>' +
        '<div class="fact">' + ICON.heart + '<div><b data-speak>The clinic will look after you</b>' +
        '<span data-speak>Staff can check your child on the day and tell you what happens next.</span></div></div>';
    }
    screen.innerHTML = topbar(c) +
      '<p class="kicker">Your clinic</p>' +
      '<section class="clinic-card">' +
        '<div class="name" data-speak>' + esc(c.clinic) + '</div>' +
        '<div class="where" data-speak>' + esc(c.name) + '</div>' +
        testing +
      '</section>' +
      '<section class="card"><h3>Who shares these updates?</h3>' +
        '<p data-speak>' + esc(c.clinic) + ' decides what goes out to families each month.</p>' +
        '<div class="shared">' + ICON.check + '<span>Latest update shared on ' + c.updates[DATA.now].shared_on + '.</span></div>' +
      '</section>' +
      '<section class="card"><h3>What this app does not do</h3>' +
        '<ul class="plain-list">' +
          '<li>It does not show names or anything about one person.</li>' +
          '<li>It does not show small numbers. It says "a few" instead.</li>' +
          '<li>It cannot tell you if your child is sick. Only a check at the clinic can.</li>' +
          '<li>It only compares ' + esc(c.name) + ' with ' + esc(c.name) + ', never with other places.</li>' +
        '</ul>' +
        '<p class="small" style="margin-top:10px">Demo built on synthetic data. No real people or communities.</p>' +
      '</section>' +
      actions();
    void u;
  }

  /* ---------- actions ---------- */

  function stopSpeaking() {
    if ("speechSynthesis" in window) { window.speechSynthesis.cancel(); }
    state.speaking = false;
  }

  function speak() {
    if (state.speaking) { stopSpeaking(); syncSpeakButton(); return; }
    var parts = [].map.call(screen.querySelectorAll("[data-speak]"), function (el) {
      var t = el.textContent.trim();
      return /[.?!]$/.test(t) ? t : t + ".";
    });
    var utter = new SpeechSynthesisUtterance(parts.join(" "));
    utter.lang = "en-AU";
    utter.rate = 0.92;
    utter.onend = utter.onerror = function () { state.speaking = false; syncSpeakButton(); };
    state.speaking = true;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
    syncSpeakButton();
  }

  function syncSpeakButton() {
    var b = document.getElementById("speak");
    if (!b) { return; }
    b.classList.toggle("on", state.speaking);
    b.querySelector("span").textContent = state.speaking ? "Stop" : "Read aloud";
  }

  function shareText(c) {
    var u = c.updates[state.month];
    return c.name + ", " + monthLabel(state.month) + ": skin sores and sore throats are " +
      LEVELS[u.level].short + " for this time of year. If your child has skin sores or a sore throat, come to " +
      c.clinic + ". " + testLine(c) + " Shared by " + c.clinic + " on " + u.shared_on + ". (Demo, synthetic data.)";
  }

  function share() {
    var c = community(), text = shareText(c);
    if (navigator.share) {
      navigator.share({ title: c.name + " community update", text: text }).catch(function () { /* closed */ });
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { showToast("Copied to send to family: " + text, 7000); },
        function () { showToast(text, 7000); }
      );
    } else {
      showToast(text, 7000);
    }
  }

  function step(k) {
    var i = DATA.months.indexOf(state.month) + k;
    if (i < 0 || i >= DATA.months.length) { return; }
    state.month = DATA.months[i];
    stopSpeaking();
    var top = screen.scrollTop;
    render();
    screen.scrollTop = top;
  }

  function go(tab) {
    state.tab = tab;
    stopSpeaking();
    render();
    screen.scrollTop = 0;
  }

  function render() {
    var c = state.community && community();
    if (!c) { renderPicker(); return; }
    if (state.signup) { renderSignup(c); return; }
    tabs.hidden = false;
    [].forEach.call(tabs.querySelectorAll(".tab"), function (t) {
      var on = t.getAttribute("data-tab") === state.tab;
      t.classList.toggle("on", on);
      if (on) { t.setAttribute("aria-current", "page"); } else { t.removeAttribute("aria-current"); }
    });
    if (state.tab === "look") { renderLook(c); } else if (state.tab === "clinic") { renderClinic(c); } else { renderMonth(c); }
    document.getElementById("change").addEventListener("click", function () {
      stopSpeaking();
      state.community = null;
      try {
        localStorage.removeItem(KEY); localStorage.removeItem(ALERT_KEY); localStorage.removeItem(ASKED_KEY);
      } catch (err) { /* private mode */ }
      announceOptIn();
      render();
      screen.scrollTop = 0;
    });
    var cc = document.getElementById("calls-change");
    if (cc) {
      cc.addEventListener("click", function () {
        stopSpeaking();
        state.signup = true;
        render();
        screen.scrollTop = 0;
      });
    }
    var sp = document.getElementById("speak");
    if (sp) { sp.addEventListener("click", speak); }
    document.getElementById("share").addEventListener("click", share);
  }

  tabs.addEventListener("click", function (e) {
    var t = e.target.closest(".tab");
    if (t) { go(t.getAttribute("data-tab")); }
  });

  // Left and right arrow keys step through months (handy on a projector).
  document.addEventListener("keydown", function (e) {
    if (!state.community || state.signup || state.tab !== "month" || e.target.tagName === "INPUT") { return; }
    if (e.key === "ArrowLeft") { step(-1); }
    if (e.key === "ArrowRight") { step(1); }
  });

  try { state.community = localStorage.getItem(KEY); } catch (err) { /* private mode */ }
  // Demo shortcuts: /#C050 opens a community directly, and that link or ?demo lands already
  // signed up for calls, so in a pitch the phone simply rings when the clinic presses the button.
  var demo = /[?&]demo\b/.test(location.search);
  if (location.hash.length > 1 || demo) {
    if (location.hash.length > 1) { state.community = location.hash.slice(1); }
    if (!state.community || !community()) { state.community = "C050"; }
    try {
      localStorage.setItem(KEY, state.community);
      localStorage.setItem(ASKED_KEY, state.community);
      localStorage.setItem(PHONE_KEY, DEMO_PHONE);
      localStorage.setItem(ALERT_KEY, state.community);
      // Keep ?room= (the live room the clinic's QR code points to); drop the rest.
      var room = new URLSearchParams(location.search).get("room");
      history.replaceState(null, "", location.pathname + (room ? "?room=" + encodeURIComponent(room) : ""));
    } catch (err) { /* private mode */ }
  } else if (state.community && community() && !asked()) {
    state.signup = true;
  }
  window.addEventListener("pagehide", stopSpeaking);
  window.addEventListener("palm-tree:alert-status", function (e) {
    alertStatus = (e.detail && e.detail.status) || "";
    var el = document.getElementById("alert-status");
    if (el) { el.textContent = optedIn() ? (ALERT_STATUS[alertStatus] || "") : ""; }
  });

  // Small public hook so the alert call module can read the family's choice
  // and mount its incoming-call screen inside the phone (#alert-mount).
  window.PalmTreeCommunity = {
    alertKey: ALERT_KEY,
    alertEvent: ALERT_EVENT,
    current: alertDetail,
    setOptIn: function (on) { if (state.community) { setOptIn(!!on); render(); } },
    mount: function () { return document.getElementById("alert-mount"); }
  };

  render();
  announceOptIn();
})();
