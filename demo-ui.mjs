export const demoTokens = {
  accent: '#1961c4', space: '16px', font: '16px', ink: '#17212b', paper: '#fff',
  lineHeight: '1.55', maxWidth: '34rem', pageSpace: '1.5rem', inputGap: '.25rem',
  outlineWidth: '2px', outlineOffset: '3px', fontFamily: 'system-ui, sans-serif',
};
const demoVariables = Object.entries(demoTokens).map(([name, value]) =>
  `--demo-${name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase())}: ${value};`).join(' ');
export const demoStyles = `
 .composer-demo { ${demoVariables} color: var(--demo-ink); background: var(--demo-paper); font: var(--demo-font)/var(--demo-line-height) var(--demo-font-family); max-width: var(--demo-max-width); padding: var(--demo-page-space); margin: auto; }
 .composer-demo fieldset { padding: var(--demo-space); margin: var(--demo-space) 0; }
 .composer-demo button, .composer-demo textarea { font: inherit; }
 .composer-demo textarea { display: block; width: 100%; box-sizing: border-box; margin: var(--demo-input-gap) 0 var(--demo-space); }
 .composer-demo [aria-pressed="true"] { outline: var(--demo-outline-width) solid var(--demo-accent); outline-offset: var(--demo-outline-offset); }`;
export const demoMarkup = `
  <h1>Composer 页面附加测试</h1>
  <p id="connection" role="status">正在检查连接…</p>
  <button id="check" type="button">检查 Composer 连接</button>
  <form>
    <fieldset>
      <legend>选择目标元素</legend>
      <button id="save-settings" type="button" aria-pressed="false">保存设置</button>
      <button id="reset-settings" type="button" aria-pressed="false">重置设置</button>
    </fieldset>
    <label for="comment">评论</label>
    <textarea id="comment" required maxlength="2000" rows="3"></textarea>
    <p><label><input id="include-image" type="checkbox" disabled> 同时附上示例图片</label></p>
    <button type="submit" disabled>加入 Composer</button>
  </form>
  <p id="result" role="status"></p>
`;

export function mountDemo(root, composer) {
  root.classList.add("composer-demo");
  root.innerHTML = `<style>${demoStyles}</style>${demoMarkup}`;


  const form = root.querySelector('form');
  const targets = [...form.querySelectorAll('fieldset button')];
  const comment = root.querySelector('#comment');
  const image = root.querySelector('#include-image');
  const submit = form.querySelector('[type=submit]');
  const result = root.querySelector('#result');
  const connection = root.querySelector('#connection');
  const check = root.querySelector('#check');
  const messages = {
    not_paired: '页面尚未配对。请在目标 OpenCode 会话中运行「Composer：打开已配对网页」。',
    expired: '配对链接已过期。请在目标会话重新打开页面。',
    session_changed: '配对的会话已离开。请在目标会话重新配对。',
    composer_unavailable: '目标 Composer 暂不可用。请回到可编辑的普通会话。',
    unreachable: '无法连接桌面接收端。请检查 OpenCode 插件或浏览器的本机网络权限。',
    busy: '上一条请求还在处理。',
    unconfirmed: '未确认全部内容已加入；请先检查左侧草稿，避免重复添加。',
    image_unsupported: '当前 Composer 不支持这个图片附件。',
    invalid_payload: '评论或图片格式不符合要求。',
  };
  let selected;
  let available = false;
  let busy = false;

  function updateButton() {
    submit.disabled = !available || busy || !selected || !comment.value.trim();
  }

  async function refresh() {
    check.disabled = true;
    const status = await composer.probe();
    available = status.available;
    image.disabled = !status.available || !status.capabilities.image;
    if (image.disabled) image.checked = false;
    connection.textContent = available ? '已连接：' + status.target.label : messages[status.reason] || 'Composer 不可用。';
    check.disabled = false;
    updateButton();
  }

  for (const button of targets) {
    button.addEventListener('click', () => {
      selected = button;
      for (const target of targets) target.setAttribute('aria-pressed', String(target === selected));
      updateButton();
    });
  }
  comment.addEventListener('input', updateButton);
  check.addEventListener('click', refresh);

  function sampleImage(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 120;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#e7efff';
    ctx.fillRect(0, 0, 360, 120);
    ctx.fillStyle = '#153570';
    ctx.fillRect(24, 25, 312, 70);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 180, 60);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    busy = true;
    updateButton();
    const value = comment.value;
    const label = selected.textContent.trim();
    const source = { label, selector: '#' + selected.id, text: label, url: location.href };
    result.textContent = '正在加入…';
    try {
      const receipt = await composer.attach({ comment: value, source, images: image.checked ? [await sampleImage(label)] : [] });
      if (comment.value === value) comment.value = '';
      result.textContent = receipt.images ? '已加入评论和图片，尚未发送。' : '已加入 Composer 草稿，尚未发送。';
    } catch (error) {
      result.textContent = messages[error.code] || '未能确认提交结果。';
      await refresh();
    } finally {
      busy = false;
      updateButton();
    }
  });

  void refresh();

}
