import { useEffect, useState } from 'react';
import { api, ApiError } from './api';

type Endpoint = { baseUrl: string; model: string; hasKey: boolean; apiKey?: string; vision?: boolean; format?: 'openai' | 'xai' };
type Providers = { chat: Endpoint; image: Endpoint };

export function ProviderSettings({ onSave }: { onSave: () => Promise<void> }) {
  const [settings, setSettings] = useState<Providers>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    api<Providers>('/api/settings').then(data => { if (active) setSettings(data); })
      .catch(e => { if (active) setError(e instanceof ApiError && e.status === 404
        ? '请重启本地绘图室以启用新版配置。在运行服务的终端按 Ctrl+C，然后运行 npm start。' : e.message); });
    return () => { active = false; };
  }, []);
  function edit(kind: keyof Providers, fields: Partial<Endpoint>) {
    setSettings(old => old && ({ ...old, [kind]: { ...old[kind], ...fields } }));
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      const updated = await api<Providers>('/api/settings', { method: 'PUT', body: JSON.stringify(settings) });
      setSettings(updated);
      await onSave();
    } catch (error) { setError(error instanceof Error ? error.message : '保存失败。'); }
    finally { setSaving(false); }
  }
  return <form className="provider-form" onSubmit={save}>
    {settings && (['chat', 'image'] as const).map(kind => {
      const item = settings[kind];
      return <fieldset key={kind} disabled={saving}><legend>{kind === 'chat' ? '对话' : '绘图'}</legend>
        {kind === 'image' && <label>接口格式<select value={item.format} onChange={e => edit(kind, { format: e.target.value as Endpoint['format'] })}>
          <option value="xai">xAI Images</option><option value="openai">OpenAI GPT Image</option>
        </select></label>}
        <label>API 地址<input required type="url" spellCheck={false} value={item.baseUrl} onChange={e => edit(kind, { baseUrl: e.target.value })}/></label>
        <label>模型<input type="text" maxLength={200} required={kind === 'image'} spellCheck={false} value={item.model} placeholder={kind === 'chat' ? '支持工具调用的模型 ID' : '绘图模型 ID'} onChange={e => edit(kind, { model: e.target.value })}/></label>
        <label>API Key<input type="password" autoComplete="new-password" spellCheck={false} value={item.apiKey || ''} placeholder={item.apiKey === '' ? '保存后清除' : item.hasKey ? '已配置 · 输入新密钥可替换' : '输入服务商提供的密钥'} onChange={e => edit(kind, { apiKey: e.target.value || undefined })}/></label>
        {item.hasKey && <button className="clear-provider-key" type="button" onClick={() => edit(kind, { apiKey: item.apiKey === '' ? undefined : '' })}>{item.apiKey === '' ? '保留现有密钥' : '清除已存密钥'}</button>}
        {kind === 'chat' && <label className="provider-check"><input type="checkbox" checked={item.vision} onChange={e => edit(kind, { vision: e.target.checked })}/>向支持视觉的模型发送参考图缩略图</label>}
      </fieldset>;
    })}
    {!settings && !error && <p role="status">正在读取配置…</p>}
    {error && <p role="alert" className="studio-error">{error}</p>}
    {settings && <footer><small>密钥仅保存在本机。更换 API 地址时需重新输入。</small><button disabled={saving} type="submit">{saving ? '保存中…' : '保存配置'}</button></footer>}
  </form>;
}
