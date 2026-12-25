(function () {
  var avatar = document.getElementById('avatar');
  if (!avatar) return;

  var leftPupil = avatar.querySelector('[data-eye="left"]');
  var rightPupil = avatar.querySelector('[data-eye="right"]');
  if (!leftPupil || !rightPupil) return;

  var links = document.querySelectorAll('.main-link');
  if (!links.length) return;

  // Geometry in the 512x512 SVG viewBox coordinate space
  var EYES = [
    { el: leftPupil, cx: 192, cy: 223, restX: 155, restY: 214, rx: 32, ry: 13 },
    { el: rightPupil, cx: 349, cy: 216, restX: 337, restY: 225, rx: 31, ry: 13 }
  ];

  var resetTimer = null;

  function lookAt(targetEl) {
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }

    var avatarRect = avatar.getBoundingClientRect();
    var targetRect = targetEl.getBoundingClientRect();
    var targetX = targetRect.left + targetRect.width / 2;
    var targetY = targetRect.top + targetRect.height / 2;

    // Account for the 4px padding around the 512x512 SVG inside .logo
    var pad = 4;
    var contentLeft = avatarRect.left + pad;
    var contentTop = avatarRect.top + pad;
    var contentW = avatarRect.width - pad * 2;
    var contentH = avatarRect.height - pad * 2;

    for (var i = 0; i < EYES.length; i++) {
      var eye = EYES[i];
      var eyeScreenX = contentLeft + (eye.cx / 512) * contentW;
      var eyeScreenY = contentTop + (eye.cy / 512) * contentH;

      var angle = Math.atan2(targetY - eyeScreenY, targetX - eyeScreenX);
      var goalX = eye.cx + Math.cos(angle) * eye.rx;
      var goalY = eye.cy + Math.sin(angle) * eye.ry;

      var dx = goalX - eye.restX;
      var dy = goalY - eye.restY;
      eye.el.style.transform = 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px)';
    }
  }

  function scheduleReset() {
    if (resetTimer) clearTimeout(resetTimer);
    resetTimer = setTimeout(function () {
      resetTimer = null;
      for (var i = 0; i < EYES.length; i++) {
        EYES[i].el.style.transform = '';
      }
    }, 120);
  }

  for (var i = 0; i < links.length; i++) {
    (function (link) {
      link.addEventListener('mouseenter', function () {
        lookAt(link);
      });
      link.addEventListener('mouseleave', scheduleReset);
      link.addEventListener('focus', function () {
        lookAt(link);
      });
      link.addEventListener('blur', scheduleReset);
    })(links[i]);
  }
})();
