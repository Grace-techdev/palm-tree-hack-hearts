/* The words families hear when a clinic approves a call, and the clinic it points them to.
   One shared copy: the clinic app shows and sends this text, and alerts/scripts/list_call_messages.js
   uses the same function to record the voice ahead of time, so the two never drift apart.
   Works in the browser (window.CallMessage) and in Node (require). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CallMessage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function km(a, b) {
    var p = Math.PI / 180, x = Math.pow(Math.sin(((b.lat - a.lat) * p) / 2), 2) + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.pow(Math.sin(((b.lon - a.lon) * p) / 2), 2);
    return 2 * 6371 * Math.asin(Math.sqrt(x));
  }
  function testsOnSite(D, c, month) { return !!c.poct_start && c.poct_start.slice(0, 7) <= D.months[month]; }
  function status(c, month, win) { return c.w[win].status[month]; }
  // Where to send families: a clinic in the region that tests on the spot and is not busier than its own usual, nearest first.
  // "Room" means quieter than or as usual for that clinic: the dataset has no appointment data.
  function suggest(D, meId, month, win) {
    var me = D.clinics.filter(function (c) { return c.id === meId; })[0];
    var ok = D.clinics.filter(function (c) { return c.region === me.region && testsOnSite(D, c, month) && status(c, month, win) !== "busier"; })
      .sort(function (a, b) { return km(me, a) - km(me, b); });
    return ok[0] || me;
  }
  // Spoken distance set by hand for the demo, where the team wants a different figure from the one the
  // (invented) map coordinates give. Key: "from clinic > suggested clinic". Everything else is measured.
  var SPOKEN_KM = { "C022>C021": 10 };   // Banksia Beach -> Mangrove Gorge: the coordinates give about 40
  function build(D, meId, month, win) {
    var me = D.clinics.filter(function (c) { return c.id === meId; })[0], to = suggest(D, meId, month, win), busy = status(me, month, win) === "busier";
    var where = to.id === me.id ? me.clinic + " has room this month" : to.clinic + ", about " + (SPOKEN_KM[me.id + ">" + to.id] || Math.round(km(me, to) / 5) * 5) + " kilometres away, has room this month";
    var text = "Hello. This is " + me.clinic + " with a message for families in " + me.community + ". " +
      (busy ? "More people than usual are coming in with skin sores and sore throats. " : "Skin sores and sore throats are going around. ") +
      "These can be Strep A, which spreads from person to person. If your child has skin sores or a sore throat, please get them checked soon. " +
      where + (testsOnSite(D, to, month) ? ", and the test takes about an hour" : "") + ". Treating it early protects the heart.";
    return { text: text, to: to };
  }
  // Short fingerprint of the exact words, used to find the matching recording (FNV-1a, 32 bit).
  function hash(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ("0000000" + h.toString(16)).slice(-8);
  }
  return { build: build, suggest: suggest, hash: hash, km: km };
});
