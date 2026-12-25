(function () {
  var avatar = document.getElementById('avatar');
  if (!avatar) return;

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  var leftEl = avatar.querySelector('[data-tuft="left"]');
  var topEl = avatar.querySelector('[data-tuft="top"]');
  var rightEl = avatar.querySelector('[data-tuft="right"]');
  if (!leftEl || !topEl || !rightEl) return;

  var frontLeftEl = avatar.querySelector('[data-tuft="front-left"]');
  var frontTopEl = avatar.querySelector('[data-tuft="front-top"]');
  var frontRightEl = avatar.querySelector('[data-tuft="front-right"]');

  // Each outer tuft has its own natural stiffness, subtle max angle (deg), skew, spatial breeze lag,
  // and an optional paired foreground hanging lock (smaller amplitude since it lies closer to the face).
  var tufts = [
    { el: leftEl,  frontEl: frontLeftEl,  frontScale: 0.62, maxRot: 2.6, maxSkew: 1.1, lag: 0.00, freq1: 1.35, freq2: 2.65, phase: 0.4, pos: 0, vel: 0, stiff: 14, damp: 4.8 },
    { el: topEl,   frontEl: frontTopEl,   frontScale: 0.55, maxRot: 2.2, maxSkew: 1.0, lag: 0.22, freq1: 1.15, freq2: 2.30, phase: 1.9, pos: 0, vel: 0, stiff: 16, damp: 5.2 },
    { el: rightEl, frontEl: frontRightEl, frontScale: 0.54, maxRot: 3.4, maxSkew: 1.4, lag: 0.42, freq1: 0.95, freq2: 2.05, phase: 3.3, pos: 0, vel: 0, stiff: 11, damp: 4.1 }
  ];

  // Wind state: alternates randomly between calm lulls and gentle gusts
  var windHistory = [];
  var HISTORY_SPAN = 0.6; // seconds of wind history for spatial lag across tufts
  var windCurrent = 0;
  var windTarget = 0;
  var nextGustAt = 0;
  var rafId = null;
  var lastTime = 0;
  var elapsed = 0;
  var flutterClock = 0;

  // Hover boost & badge-switch velocity energy
  var HOVER_BOOST = 1.55;
  var boost = 1;
  var boostTarget = 1;
  var hoverResetTimer = null;

  var energy = 0; // 0..1, rises with faster switching between different badges, decays smoothly
  var lastLink = null;
  var lastSwitchTime = 0;
  var lastLinkX = 0;

  var links = document.querySelectorAll('.main-link');
  for (var j = 0; j < links.length; j++) {
    (function (link) {
      var onEnter = function () {
        if (hoverResetTimer) {
          clearTimeout(hoverResetTimer);
          hoverResetTimer = null;
        }
        boostTarget = HOVER_BOOST;

        var nowMs = performance.now ? performance.now() : Date.now();
        var rect = link.getBoundingClientRect();
        var centerX = rect.left + rect.width / 2;

        if (lastLink && lastLink !== link && lastSwitchTime > 0) {
          var switchDt = nowMs - lastSwitchTime;
          if (switchDt < 900) {
            var dtSec = Math.max(switchDt, 45) / 1000;
            var dist = Math.abs(centerX - lastLinkX);
            // Combine horizontal swipe speed (px/s) and switch cadence (switches/s)
            var speedScore = Math.min(1, (dist / dtSec) / 950 * 0.65 + (1 / dtSec) / 7 * 0.35);
            energy = Math.min(1, Math.max(energy * 0.75 + speedScore * 0.65, speedScore));

            // Gentle directional breeze kick following the mouse sweep direction
            var swipeDir = centerX >= lastLinkX ? 1 : -1;
            windTarget = swipeDir * Math.min(1.15, 0.55 + energy * 0.6);
            nextGustAt = elapsed + 0.7 + Math.random() * 1.1;
          }
        }

        lastLink = link;
        lastSwitchTime = nowMs;
        lastLinkX = centerX;

        // If wind is currently in a calm lull, gently stir a light gust so the effect is felt
        if (Math.abs(windTarget) < 0.55) {
          var dir = windTarget >= 0 ? 1 : -1;
          windTarget = dir * (0.6 + Math.random() * 0.35);
          nextGustAt = elapsed + 1.0 + Math.random() * 1.4;
        }
      };
      var onLeave = function () {
        if (hoverResetTimer) clearTimeout(hoverResetTimer);
        hoverResetTimer = setTimeout(function () {
          hoverResetTimer = null;
          boostTarget = 1;
        }, 120);
      };
      link.addEventListener('mouseenter', onEnter);
      link.addEventListener('mouseleave', onLeave);
      link.addEventListener('focus', onEnter);
      link.addEventListener('blur', onLeave);
    })(links[j]);
  }

  function pickNextGust(now) {
    // 35% chance of a calm lull at rest; stay gently breezy while hovering a badge
    var roll = Math.random();
    if (boostTarget <= 1 && roll < 0.35) {
      windTarget = (Math.random() - 0.5) * 0.25;
      nextGustAt = now + 1.4 + Math.random() * 2.4;
    } else {
      var dir = Math.random() < 0.65 ? 1 : -1;
      var strength = 0.4 + Math.random() * 0.6;
      windTarget = dir * strength;
      nextGustAt = now + 0.9 + Math.random() * 2.1;
    }
  }

  function sampleWind(t) {
    if (!windHistory.length) return windCurrent;
    for (var i = windHistory.length - 1; i >= 0; i--) {
      if (windHistory[i].t <= t) return windHistory[i].v;
    }
    return windHistory[0].v;
  }

  function step(ts) {
    if (!lastTime) lastTime = ts;
    var dt = Math.min((ts - lastTime) / 1000, 0.05);
    lastTime = ts;
    elapsed += dt;

    // Smoothly decay switch-speed energy when not rapidly switching badges
    energy *= Math.exp(-dt * 2.1);
    if (energy < 0.005) energy = 0;

    // Advance flutter phase faster when switch energy is high (continuous, no phase jump)
    var speedMult = 1 + energy * 1.8;
    flutterClock += dt * speedMult;

    if (elapsed >= nextGustAt) {
      pickNextGust(elapsed);
    }

    // Smoothly drift wind toward current gust target and ease hover + velocity boost
    var windRate = 1.8 + energy * 3.2;
    windCurrent += (windTarget - windCurrent) * (1 - Math.exp(-dt * windRate));
    var effectiveBoostTarget = boostTarget + energy * 0.4;
    boost += (effectiveBoostTarget - boost) * (1 - Math.exp(-dt * 4.5));
    windHistory.push({ t: elapsed, v: windCurrent });

    // Trim old wind samples
    var cutoff = elapsed - HISTORY_SPAN - 0.1;
    while (windHistory.length > 2 && windHistory[0].t < cutoff) {
      windHistory.shift();
    }

    for (var i = 0; i < tufts.length; i++) {
      var tuft = tufts[i];
      var localWind = sampleWind(elapsed - tuft.lag / (1 + energy * 0.8));

      // Subtle organic micro-flutter scaled by breeze presence + hover/switch liveliness
      var flutter =
        0.55 * Math.sin(flutterClock * tuft.freq1 + tuft.phase) +
        0.45 * Math.sin(flutterClock * tuft.freq2 + tuft.phase * 1.7);
      var flutterAmp = (0.14 + Math.abs(localWind) * 0.28) * (1 + (boost - 1) * 0.45);
      var target = localWind + flutter * flutterAmp;

      // Damped spring integration (slightly brisker response during fast badge switches)
      var stiff = tuft.stiff * (1 + energy * 0.9);
      var damp = tuft.damp * (1 + energy * 0.35);
      var acc = (target - tuft.pos) * stiff - tuft.vel * damp;
      tuft.vel += acc * dt;
      tuft.pos += tuft.vel * dt;

      // Clamp to subtle realistic range, gently scaled up during badge hover & fast sweeps
      var clamped = Math.max(-1.25, Math.min(1.25, tuft.pos));
      var rot = clamped * tuft.maxRot * boost;
      var skew = clamped * tuft.maxSkew * boost;
      tuft.el.style.transform =
        'rotate(' + rot.toFixed(2) + 'deg) skewX(' + skew.toFixed(2) + 'deg)';

      if (tuft.frontEl) {
        var fRot = rot * tuft.frontScale;
        var fSkew = skew * tuft.frontScale;
        tuft.frontEl.style.transform =
          'rotate(' + fRot.toFixed(2) + 'deg) skewX(' + fSkew.toFixed(2) + 'deg)';
      }
    }

    rafId = requestAnimationFrame(step);
  }

  function start() {
    if (rafId !== null) return;
    lastTime = 0;
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    if (rafId === null) return;
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop();
    else start();
  });

  pickNextGust(0);
  start();
})();
