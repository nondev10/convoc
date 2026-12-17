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
