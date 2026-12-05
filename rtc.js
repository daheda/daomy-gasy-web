// Daomy Gasy (web) - voice and video between the people at an online table.
//
// Browser to browser (WebRTC); the game server only passes the set-up on
// (its RTC messages), and a TURN server relays calls when phones cannot reach
// each other directly. Nothing is on until a person turns their own
// microphone or camera on, and only the people at the same table receive it.
//
// The game (C++, web/src/SaryFeoWeb.cpp) drives it every frame:
//   ice(json), izaho(seat), mpiara(seat, present, generation)   who is at the table
//   raiso(from, json) / manaraka()                              set-up messages in / out
//   mikro(on), kamera(on), apetraho(seat, x, y, w, h, self)     buttons and pictures
//   feo(seat), misySary(seat), hafatra()                        what to draw
(function () {
  'use strict';
  var R = {
    iceServers: [], izaho: -1,
    pc: {},            // seat -> {pc, polite, making, ignore, senders, cands, timer, gen}
    gen: {},           // seat -> connection generation (a new page = a new call)
    out: [],           // "seat\njson" messages for the game to send
    local: new MediaStream(), audio: null, video: null, pending: { audio: false, video: false },
    remote: {},        // seat -> MediaStream
    els: {},           // key -> <video>
    seen: {},          // key -> last time placed
    ac: null, an: {},  // AudioContext, seat -> {analyser, buf, level, stream}
    notice: ''
  };

  // ------------------------------------------------------------ the pictures

  function video(key, self) {
    var v = R.els[key];
    if (v) return v;
    v = document.createElement('video');
    v.autoplay = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    if (self) { v.muted = true; v.style.transform = 'scaleX(-1)'; }
    v.style.cssText += ';position:fixed;z-index:1;display:none;pointer-events:none;object-fit:cover;' +
      'border-radius:10px;background:#000;';
    document.body.appendChild(v);
    R.els[key] = v;
    return v;
  }

  function hasVideo(stream) {
    if (!stream) return false;
    var t = stream.getVideoTracks();
    for (var i = 0; i < t.length; i++) if (t[i].readyState === 'live' && !t[i].muted && t[i].enabled) return true;
    return false;
  }

  function place(seat, x, y, w, h, self) {
    var key = self ? 'izaho' : String(seat);
    var v = video(key, self);
    var stream = self ? (R.video ? R.local : null) : R.remote[seat];
    if (v.srcObject !== stream) { v.srcObject = stream || null; if (stream) v.play().catch(function () {}); }
    var c = Module.canvas.getBoundingClientRect();
    var s = Math.min(c.width / 1280, c.height / 800);
    var ox = c.left + Math.floor((c.width - 1280 * s) / 2), oy = c.top + Math.floor((c.height - 800 * s) / 2);
    v.style.left = (ox + x * s) + 'px';
    v.style.top = (oy + y * s) + 'px';
    v.style.width = (w * s) + 'px';
    v.style.height = (h * s) + 'px';
    v.style.display = hasVideo(stream) ? 'block' : 'none';
    R.seen[key] = performance.now();
  }

  // Pictures the game did not place lately are hidden (a menu is open, the game ended...).
  // (A hidden element still plays its sound.)
  function hideOld() {
    var now = performance.now();
    for (var k in R.els) if (now - (R.seen[k] || 0) > 150) R.els[k].style.display = 'none';
    requestAnimationFrame(hideOld);
  }
  requestAnimationFrame(hideOld);

  // ------------------------------------------------------------ who is talking

  function audioContext() {
    if (!R.ac) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      R.ac = new AC();
    }
    if (R.ac.state === 'suspended') R.ac.resume().catch(function () {});
    return R.ac;
  }

  function listen(seat, stream) {
    var a = R.an[seat];
    if (a && a.stream === stream && a.tracks === stream.getAudioTracks().length) return;
    if (!stream.getAudioTracks().length) { delete R.an[seat]; return; }
    var ac = audioContext();
    if (!ac) return;
    try {
      var src = ac.createMediaStreamSource(stream);
      var an = ac.createAnalyser();
      an.fftSize = 512;
      src.connect(an); // not to the speakers: the <video> element plays the sound
      R.an[seat] = { analyser: an, buf: new Uint8Array(an.fftSize), level: 0, stream: stream,
                     tracks: stream.getAudioTracks().length };
    } catch (e) {}
  }

  function level(seat) {
    var a = R.an[seat];
    if (!a) return 0;
    a.analyser.getByteTimeDomainData(a.buf);
    var sum = 0;
    for (var i = 0; i < a.buf.length; i++) { var d = (a.buf[i] - 128) / 128; sum += d * d; }
    var rms = Math.sqrt(sum / a.buf.length);
    a.level = Math.max(rms, a.level * 0.85); // falls slowly: the ring does not flicker
    return a.level;
  }

  // ------------------------------------------------------------ calls

  function send(seat, obj) {
    var s = JSON.stringify(obj);
    if (s.length <= 11000) R.out.push(seat + '\n' + s);
  }

  function close(seat) {
    var st = R.pc[seat];
    if (st) { try { st.pc.close(); } catch (e) {} clearTimeout(st.timer); }
    delete R.pc[seat];
    delete R.remote[seat];
    delete R.an[seat];
    var v = R.els[String(seat)];
    if (v) v.srcObject = null;
  }

  function addLocal(st, kind) {
    var track = R[kind];
    if (!track || st.senders[kind]) return;
    st.senders[kind] = st.pc.addTrack(track, R.local);
    if (kind === 'video') { // small pictures: little data on phone networks
      setTimeout(function () {
        try {
          var p = st.senders.video.getParameters();
          if (!p.encodings || !p.encodings.length) p.encodings = [{}];
          p.encodings[0].maxBitrate = 250000;
          st.senders.video.setParameters(p).catch(function () {});
        } catch (e) {}
      }, 1000);
    }
  }

  function connect(seat) {
    var pc;
    try { pc = new RTCPeerConnection({ iceServers: R.iceServers }); } catch (e) { return null; }
    var st = { pc: pc, polite: R.izaho < seat, making: false, ignore: false, senders: {}, cands: [], timer: 0,
               gen: R.gen[seat] };
    pc.onicecandidate = function (e) {
      if (!e.candidate) return;
      st.cands.push(e.candidate.toJSON());
      if (!st.timer) st.timer = setTimeout(function () { send(seat, { c: st.cands }); st.cands = []; st.timer = 0; }, 250);
    };
    pc.onnegotiationneeded = function () {
      st.making = true;
      pc.setLocalDescription()
        .then(function () { send(seat, { d: pc.localDescription }); })
        .catch(function () {})
        .then(function () { st.making = false; });
    };
    pc.ontrack = function (e) {
      var stream = R.remote[seat];
      if (!stream) stream = R.remote[seat] = new MediaStream();
      if (e.track.kind !== 'audio' && e.track.kind !== 'video') return;
      // One sound and one picture per person: a newer track replaces the older one.
      stream.getTracks().forEach(function (t) { if (t.kind === e.track.kind && t !== e.track) stream.removeTrack(t); });
      if (stream.getTracks().indexOf(e.track) < 0) stream.addTrack(e.track);
      e.track.onended = function () { stream.removeTrack(e.track); listen(seat, stream); };
      var v = video(String(seat), false);
      if (v.srcObject !== stream) v.srcObject = stream;
      v.play().catch(function () {});
      listen(seat, stream);
    };
    pc.onconnectionstatechange = function () {
      if (pc.connectionState === 'failed' && pc.restartIce) pc.restartIce();
    };
    R.pc[seat] = st;
    addLocal(st, 'audio');
    addLocal(st, 'video');
    return st;
  }

  // "Perfect negotiation": either side may start; the polite one gives way on a collision.
  function receive(seat, msg) {
    var st = R.pc[seat] || connect(seat);
    if (!st) return;
    var pc = st.pc;
    if (msg.d && (msg.d.type === 'offer' || msg.d.type === 'answer') && typeof msg.d.sdp === 'string') {
      var offer = msg.d.type === 'offer';
      var collision = offer && (st.making || pc.signalingState !== 'stable');
      st.ignore = !st.polite && collision;
      if (st.ignore) return;
      pc.setRemoteDescription({ type: msg.d.type, sdp: msg.d.sdp })
        .then(function () {
          if (offer) return pc.setLocalDescription().then(function () { send(seat, { d: pc.localDescription }); });
        })
        .catch(function () {});
    } else if (Array.isArray(msg.c)) {
      msg.c.slice(0, 50).forEach(function (c) {
        pc.addIceCandidate(c).catch(function () {});
      });
    }
  }

  // ------------------------------------------------------------ your microphone and camera

  function turn(kind, on) {
    if (!on) {
      var t = R[kind];
      R[kind] = null;
      R.pending[kind] = false;
      if (!t) return;
      for (var s in R.pc) {
        var st = R.pc[s];
        if (st.senders[kind]) { try { st.pc.removeTrack(st.senders[kind]); } catch (e) {} delete st.senders[kind]; }
      }
      R.local.removeTrack(t);
      t.stop(); // the camera light goes off
      if (kind === 'audio') delete R.an[R.izaho];
      return;
    }
    if (R[kind] || R.pending[kind]) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      R.notice = 'Tsy azo atao amin\'ity navigateur ity';
      return;
    }
    audioContext(); // created during the tap, so sound is allowed
    R.pending[kind] = true;
    var want = kind === 'audio'
      ? { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }
      : { video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 20 } } };
    navigator.mediaDevices.getUserMedia(want).then(function (stream) {
      var t = kind === 'audio' ? stream.getAudioTracks()[0] : stream.getVideoTracks()[0];
      if (!R.pending[kind] || !t) { stream.getTracks().forEach(function (x) { x.stop(); }); return; }
      R.pending[kind] = false;
      R[kind] = t;
      R.local.addTrack(t);
      for (var s in R.pc) addLocal(R.pc[s], kind);
      if (kind === 'audio') listen(R.izaho, R.local);
    }).catch(function (e) {
      R.pending[kind] = false;
      R.notice = e && e.name === 'NotAllowedError'
        ? (kind === 'audio' ? 'Tsy nomena alalana ny mikro' : 'Tsy nomena alalana ny fakan-tsary')
        : (kind === 'audio' ? 'Tsy hita ny mikro' : 'Tsy hita ny fakan-tsary');
    });
  }

  // ------------------------------------------------------------ for the game

  window.daomyRtc = {
    ice: function (json) {
      try {
        var v = JSON.parse(json);
        if (Array.isArray(v)) R.iceServers = v;
      } catch (e) {}
    },
    izaho: function (seat) { R.izaho = seat; },
    mpiara: function (seat, present, gen) {
      R.gen[seat] = gen;
      var st = R.pc[seat];
      if (!present) { if (st) close(seat); return; }
      if (st && st.gen !== gen) close(seat);   // they came back with a new page
      if (!R.pc[seat] && (R.audio || R.video)) connect(seat); // we have something to send
    },
    raiso: function (seat, json) {
      var msg;
      try { msg = JSON.parse(json); } catch (e) { return; }
      if (msg && typeof msg === 'object') receive(seat, msg);
    },
    manaraka: function () { return R.out.length ? R.out.shift() : null; },
    mikro: function (on) { turn('audio', !!on); },
    kamera: function (on) { turn('video', !!on); },
    mikroVelona: function () { return !!(R.audio || R.pending.audio); },
    kameraVelona: function () { return !!(R.video || R.pending.video); },
    apetraho: place,
    feo: function (seat) { return seat === R.izaho ? (R.audio ? level(seat) : 0) : level(seat); },
    misySary: function (seat) { return seat === R.izaho ? !!R.video : hasVideo(R.remote[seat]); },
    hafatra: function () { var n = R.notice; R.notice = ''; return n; }
  };
})();
