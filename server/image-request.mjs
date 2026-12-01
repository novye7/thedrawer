// GPT Image accepts fixed landscape/portrait sizes and multipart edits. The xAI
// gateway accepts aspect ratios and a data URL inside a JSON edit request.
export function imageRequest({ format, model, apiKey }, job, source) {
  const headers = { Authorization: 'Bearer ' + apiKey };
  const payload = { model, prompt: job.prompt, n: 1 };
  if (format === 'openai') {
    payload.size = { '1:1': '1024x1024', '4:3': '1536x1024', '3:4': '1024x1536' }[job.ratio];
    if (source) {
      const form = new FormData();
      for (const [key, value] of Object.entries(payload)) form.set(key, String(value));
      form.set('image', new Blob([source.bytes], { type: source.mime }), 'reference.' + source.extension);
      return { headers, body: form };
    }
  } else {
    payload.aspect_ratio = job.ratio;
    payload.response_format = 'b64_json';
    if (source) payload.image = { type: 'image_url', url: 'data:' + source.mime + ';base64,' + source.bytes.toString('base64') };
  }
  return { headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
}
