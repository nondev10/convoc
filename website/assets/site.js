// 平台跑马灯：按视口逐项补齐，保证一组宽度 >= 视口，滚到后半程也不会右侧露白。
// 两组等宽 + translateX(-50%) 才是无缝循环；一组不够宽就会出现「一去不复返」的空档。
(function () {
  var track = document.querySelector('.platform-track');
  if (!track) return;
  var group = track.querySelector('.platform-group');
  if (!group) return;
  var seed = Array.prototype.slice.call(group.children);
  if (!seed.length) return;

  function fill() {
    // 已经补到够宽就不再动，避免窗口反复缩放时无限克隆
    if (group.scrollWidth >= window.innerWidth + 80) return;
    // 逐项补齐，而不是一次粘一整段：少依赖固定项数，宽屏也鲁棒
    var guard = 0;
    while (group.scrollWidth < window.innerWidth + 80 && guard++ < 40) {
      var copy = seed[guard % seed.length].cloneNode(true);
      group.appendChild(copy);
      var mirror = track.querySelectorAll('.platform-group')[1];
      var mirrorCopy = copy.cloneNode(true);
      mirror.appendChild(mirrorCopy);
    }
  }
  fill();
  var t;
  window.addEventListener('resize', function () {
    clearTimeout(t);
    t = setTimeout(fill, 150);
  });
})();

// 下载入口占位：v0.1.0 尚未上传到 GitHub Releases。
// 发布后把 data-download 元素换成 <a href="Releases 地址"> 即可，这里可整体删除。
document.querySelectorAll('[data-download]').forEach(function (button) {
  button.addEventListener('click', function () {
    var name = button.getAttribute('data-download') || '安装包';
    window.alert(
      'v0.1.0 尚未上传到 GitHub Releases，下载入口暂为占位。\n\n' +
      name + '\n\n发布后请到项目 Releases 页面获取。'
    );
  });
});
