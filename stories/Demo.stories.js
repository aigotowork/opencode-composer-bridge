import { expect, fn } from 'storybook/test';
import { mountDemo, demoTokens } from '../demo-ui.mjs';

const connected = { available: true, target: { label: 'Fixture session' }, capabilities: { note: true, image: null } };
function render({ reason, image = true, outcome = 'success', pending = false, comparison = false }) {
  const root = document.createElement(comparison ? 'section' : 'main');
  const probe = fn(async () => reason ? { available: false, reason } : { ...connected, capabilities: { note: true, image: image ? { mime: 'image/png', maxBytes: 524288, maxCount: 1 } : null } });
  let attempt = 0;
  const attach = fn(async ({ images }) => {
    if (pending) return new Promise(() => {});
    if (outcome !== 'success' && attempt++ === 0) throw Object.assign(new Error(outcome), { code: outcome });
    return { images: images.length };
  });
  mountDemo(root, { probe, attach });
  return root;
}
async function prepare({ canvas, userEvent }) {
  await userEvent.click(canvas.getByRole('button', { name: '保存设置' }));
  await userEvent.type(canvas.getByLabelText('评论'), '请检查保存设置后的反馈。');
}
const meta = {
  render, tags: ['autodocs'],
  args: { image: true, outcome: 'success', pending: false },
  argTypes: { image: { control: 'boolean' }, outcome: { control: 'select', options: ['success', 'unconfirmed', 'image_unsupported', 'unreachable'] } },
   parameters: { docs: { description: { component: 'Canonical demo UI uses the ComposerPort contract. Stories provide an in-memory implementation without network requests or draft mutations.' } } },
};
export default meta;
export const Connected = {};
export const TextOnly = { args: { image: false }, play: async ({ canvas }) => { await expect(canvas.getByLabelText('同时附上示例图片')).toBeDisabled(); } };
export const SessionChanged = { args: { outcome: 'session_changed' }, play: async (context) => {
  await prepare(context);
  await context.userEvent.click(context.canvas.getByRole('button', { name: '加入 Composer' }));
  await expect(context.canvas.getByText('写入期间会话发生变化。请检查当前会话后再试。')).toBeVisible();
} };
export const ImageUnreachable = { args: { outcome: 'image_unreachable' }, play: async (context) => {
  await prepare(context);
  await context.userEvent.click(context.canvas.getByRole('button', { name: '加入 Composer' }));
  await expect(context.canvas.getByText('无法读取图片 URL，请检查图片地址和跨源访问权限。')).toBeVisible();
} };
export const ComposerUnavailable = { args: { reason: 'composer_unavailable' } };
export const Unreachable = { args: { reason: 'unreachable' } };
export const Success = { play: async (context) => {
  await prepare(context);
  await context.userEvent.click(context.canvas.getByRole('button', { name: '加入 Composer' }));
  await expect(context.canvas.getByText('已加入 Composer 草稿，尚未发送。')).toBeVisible();
  await expect(context.canvas.getByLabelText('评论')).toHaveValue('');
} };
export const ImageSuccess = { play: async (context) => {
  await prepare(context);
  await context.userEvent.click(context.canvas.getByLabelText('同时附上示例图片'));
  await context.userEvent.click(context.canvas.getByRole('button', { name: '加入 Composer' }));
  await expect(await context.canvas.findByText('已加入评论和图片，尚未发送。')).toBeVisible();
} };
export const Pending = { args: { pending: true }, play: async (context) => {
  await prepare(context);
  await context.userEvent.click(context.canvas.getByRole('button', { name: '加入 Composer' }));
  await expect(context.canvas.getByText('正在加入…')).toBeVisible();
  await expect(context.canvas.getByRole('button', { name: '加入 Composer' })).toBeDisabled();
} };
export const Unconfirmed = { args: { outcome: 'unconfirmed' }, play: async (context) => {
  await prepare(context);
  await context.userEvent.click(context.canvas.getByRole('button', { name: '加入 Composer' }));
  await expect(context.canvas.getByText(/未确认全部内容已加入/)).toBeVisible();
  await expect(context.canvas.getByLabelText('评论')).toHaveValue('请检查保存设置后的反馈。');
} };
export const ErrorRecovery = { args: { outcome: 'image_unsupported' }, play: async (context) => {
  await prepare(context);
  await context.userEvent.click(context.canvas.getByRole('button', { name: '加入 Composer' }));
  await expect(context.canvas.getByText('当前 Composer 不支持这个图片附件。')).toBeVisible();
  await context.userEvent.click(context.canvas.getByRole('button', { name: '加入 Composer' }));
  await expect(context.canvas.getByText('已加入 Composer 草稿，尚未发送。')).toBeVisible();
} };
export const LongComment = { play: async (context) => { await prepare(context); await context.userEvent.type(context.canvas.getByLabelText('评论'), '这是一段用于检查换行和可编辑性的长评论。'.repeat(30)); } };

export const DesignBoard = {
  render: () => {
    const board = document.createElement('section');
    board.innerHTML = '<style>.demo-comparisons { --board-min: 260px; --board-gap: 16px; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--board-min)), 1fr)); gap: var(--board-gap); align-items: start; }.demo-comparisons .composer-demo { margin: 0; min-width: 0; }</style><h1>Composer demo · token board</h1><p>Preview-only experiments on canonical demo variables.</p><label>Accent <input aria-label="Accent" type="color"></label> <label>Spacing <input aria-label="Spacing" type="number" min="8" max="32"></label> <button type="button">Reset tokens</button><div class="demo-comparisons"></div>';
    const samples = board.querySelector('.demo-comparisons');
    const scenarios = [
      { label: 'Ready · text and image', args: {}, ready: true },
      { label: 'Pending · text only', args: { image: false, pending: true }, ready: true, pending: true },
      { label: 'Unavailable · desktop offline', args: { reason: 'unreachable' } },
    ];
    for (const [index, scenario] of scenarios.entries()) {
      const args = scenario.args;
      const sample = render({ ...args, comparison: true });
      const header = document.createElement('h2');
      header.textContent = scenario.label;
      sample.prepend(header);
      sample.querySelectorAll('[id]').forEach((element) => {
        const label = sample.querySelector(`[for="${element.id}"]`);
        element.id += '-' + index;
        if (label) label.htmlFor = element.id;
      });
      samples.append(sample);
      if (scenario.ready) {
        sample.querySelector('[aria-pressed]').click();
        const comment = sample.querySelector('textarea');
        comment.value = '请核对保存设置后的反馈。';
        comment.dispatchEvent(new Event('input', { bubbles: true }));
        if (scenario.pending) queueMicrotask(() => sample.querySelector('form').requestSubmit());
      }
    }
    const accent = board.querySelector('[aria-label=Accent]');
    const spacing = board.querySelector('[aria-label=Spacing]');
    accent.value = demoTokens.accent;
    spacing.value = String(parseFloat(demoTokens.space));
    const apply = () => samples.querySelectorAll('.composer-demo').forEach((sample) => {
      sample.style.setProperty('--demo-accent', accent.value);
      sample.style.setProperty('--demo-space', spacing.value + 'px');
    });
    accent.addEventListener('input', apply); spacing.addEventListener('input', apply);
    board.querySelector('button').onclick = () => { accent.value = demoTokens.accent; spacing.value = String(parseFloat(demoTokens.space)); apply(); };
    return board;
  },
  play: async ({ canvas, userEvent }) => {
    const spacing = canvas.getByRole('spinbutton', { name: 'Spacing' });
    const accent = canvas.getByLabelText('Accent');
    const selected = canvas.getAllByRole('button', { name: '保存设置', pressed: true })[0];
    await expect(selected).toHaveStyle({ outlineColor: 'rgb(25, 97, 196)' });
    accent.value = '#b02030';
    accent.dispatchEvent(new Event('input', { bubbles: true }));
    await expect(selected).toHaveStyle({ outlineColor: 'rgb(176, 32, 48)' });
    await userEvent.clear(spacing); await userEvent.type(spacing, '20');
    await expect(spacing).toHaveValue(20);
    await expect(canvas.getAllByRole('group')[0]).toHaveStyle({ padding: '20px' });
    await userEvent.click(canvas.getByRole('button', { name: 'Reset tokens' }));
    await expect(spacing).toHaveValue(16);
    await expect(canvas.getAllByRole('group')[0]).toHaveStyle({ padding: '16px' });
    await expect(selected).toHaveStyle({ outlineColor: 'rgb(25, 97, 196)' });
  },
};
