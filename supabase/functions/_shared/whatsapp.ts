// A small client for Meta's WhatsApp Cloud API (graph.facebook.com).
// https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages

export interface Button { id: string; title: string } // title: 20 characters at most
export interface ListRow { id: string; title: string; description?: string } // title 24, description 72
export interface TemplateParam { name?: string; text: string }

export interface WhatsApp {
  text(to: string, body: string): Promise<string>;
  image(to: string, link: string, caption?: string): Promise<string>;
  buttons(to: string, body: string, buttons: Button[], footer?: string): Promise<string>;
  list(to: string, body: string, button: string, rows: ListRow[], footer?: string): Promise<string>;
  template(to: string, name: string, opts: { image?: string; body: string[]; buttons?: string[]; lang?: string }): Promise<string>;
  markRead(messageId: string): Promise<void>;
}

export class CloudApi implements WhatsApp {
  constructor(
    private token: string,
    private phoneNumberId: string,
    private version = 'v23.0',
  ) {}

  private async post(payload: Record<string, unknown>): Promise<string> {
    const res = await fetch(`https://graph.facebook.com/${this.version}/${this.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${JSON.stringify(json.error ?? json)}`);
    return json.messages?.[0]?.id ?? '';
  }

  text(to: string, body: string) {
    return this.post({ to, type: 'text', text: { body, preview_url: false } });
  }

  image(to: string, link: string, caption?: string) {
    return this.post({ to, type: 'image', image: { link, ...(caption ? { caption } : {}) } });
  }

  buttons(to: string, body: string, buttons: Button[], footer?: string) {
    return this.post({
      to, type: 'interactive',
      interactive: {
        type: 'button', body: { text: body }, ...(footer ? { footer: { text: footer } } : {}),
        action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
      },
    });
  }

  list(to: string, body: string, button: string, rows: ListRow[], footer?: string) {
    return this.post({
      to, type: 'interactive',
      interactive: {
        type: 'list', body: { text: body }, ...(footer ? { footer: { text: footer } } : {}),
        action: {
          button: button.slice(0, 20),
          sections: [{ title: 'Choose one', rows: rows.slice(0, 10).map((r) => ({ id: r.id, title: r.title.slice(0, 24), ...(r.description ? { description: r.description.slice(0, 72) } : {}) })) }],
        },
      },
    });
  }

  template(to: string, name: string, opts: { image?: string; body: string[]; buttons?: string[]; lang?: string }) {
    const components: unknown[] = [];
    if (opts.image) components.push({ type: 'header', parameters: [{ type: 'image', image: { link: opts.image } }] });
    components.push({ type: 'body', parameters: opts.body.map((text) => ({ type: 'text', text })) });
    (opts.buttons ?? []).forEach((payload, index) =>
      components.push({ type: 'button', sub_type: 'quick_reply', index: String(index), parameters: [{ type: 'payload', payload }] })
    );
    return this.post({ to, type: 'template', template: { name, language: { code: opts.lang ?? 'en' }, components } });
  }

  async markRead(messageId: string) {
    await this.post({ status: 'read', message_id: messageId }).catch(() => {});
  }
}

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export async function validSignature(body: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!header?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  const hex = Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
